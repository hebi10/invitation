import { DEFAULT_INVITATION_PRODUCT_TIER, INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS } from '@/lib/invitationProductPolicy';
import { NextResponse } from 'next/server';

import { getAllWeddingPageSeeds } from '@/config/weddingPages';
import { DEFAULT_INVITATION_THEME, isInvitationThemeKey } from '@/lib/invitationThemes';
import {
  getInvitationPageSlugValidationErrorMessage,
  validateInvitationPageSlugBase,
} from '@/lib/invitationPageSlug';
import { GENERIC_SERVER_ERROR_MESSAGE } from '@/server/apiErrorResponse';
import { CLIENT_EDITOR_OWNER_SESSION_VERSION } from '@/server/clientEditorSession';
import {
  buildMobileInvitationLinks,
  createServerBackedMobileClientEditorSession,
  MOBILE_CLIENT_EDITOR_SESSION_TTL_SECONDS,
  readMobileClientEditorDeviceId,
  resolveMobileClientEditorPermissions,
} from '@/server/clientEditorMobileApi';
import {
  canCreateCustomerOwnedInvitation,
  CUSTOMER_EMAIL_VERIFICATION_REQUIRED_MESSAGE,
} from '@/server/customerAuthVerification';
import {
  CustomerApiAuthError,
  verifyCustomerRequest,
} from '@/server/customerApiAuth';
import {
  createServerInvitationPageDraftFromSeed,
  getServerEditableInvitationPageConfig,
  getServerInvitationPageDisplayPeriodSummary,
} from '@/server/invitationPageServerService';
import { getServerPageTicketCount } from '@/server/pageTicketServerService';
import { firestoreEventRepository } from '@/server/repositories/eventRepository';
import {
  applyScopedRateLimit,
  buildRateLimitHeaders,
} from '@/server/requestRateLimit';

const MOBILE_CLIENT_EDITOR_DRAFT_RATE_LIMIT = {
  limit: 3,
  windowMs: 10 * 60 * 1000,
} as const;

function isMobileDraftCreationEnabled() {
  return process.env.MOBILE_DRAFT_CREATION_ENABLED === 'true';
}

async function verifyMobileCustomerRequest(request: Request) {
  try {
    return {
      identity: await verifyCustomerRequest(request),
      response: null,
    } as const;
  } catch (error) {
    if (error instanceof CustomerApiAuthError) {
      return {
        identity: null,
        response: NextResponse.json(
          {
            error:
              error.status === 401
                ? 'Customer authentication is required.'
                : GENERIC_SERVER_ERROR_MESSAGE,
          },
          { status: error.status }
        ),
      } as const;
    }

    throw error;
  }
}

export async function POST(request: Request) {
  try {
    if (!isMobileDraftCreationEnabled()) {
      return NextResponse.json(
        { error: 'Mobile invitation draft creation is disabled.' },
        { status: 403 }
      );
    }

    const customerAuth = await verifyMobileCustomerRequest(request);
    if (customerAuth.response) {
      return customerAuth.response;
    }
    const customerIdentity = customerAuth.identity;

    if (!canCreateCustomerOwnedInvitation(customerIdentity)) {
      return NextResponse.json(
        { error: CUSTOMER_EMAIL_VERIFICATION_REQUIRED_MESSAGE },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => null)) as
      | {
          seedSlug?: unknown;
          slugBase?: unknown;
          groomName?: unknown;
          brideName?: unknown;
          productTier?: unknown;
          defaultTheme?: unknown;
        }
      | null;

    const slugBase = typeof body?.slugBase === 'string' ? body.slugBase.trim() : '';
    const groomName = typeof body?.groomName === 'string' ? body.groomName.trim() : '';
    const brideName = typeof body?.brideName === 'string' ? body.brideName.trim() : '';
    const seedSlug =
      typeof body?.seedSlug === 'string' && body.seedSlug.trim()
        ? body.seedSlug.trim()
        : getAllWeddingPageSeeds()[0]?.slug ?? '';

    if (!slugBase) {
      return NextResponse.json({ error: 'Page slug base is required.' }, { status: 400 });
    }

    const slugValidation = validateInvitationPageSlugBase(slugBase);
    if (!slugValidation.isValid) {
      return NextResponse.json(
        { error: getInvitationPageSlugValidationErrorMessage(slugValidation.reason) },
        { status: 400 }
      );
    }

    if (!groomName || !brideName) {
      return NextResponse.json({ error: 'Groom and bride names are required.' }, { status: 400 });
    }

    const rateLimitResult = await applyScopedRateLimit({
      request,
      scope: 'mobile-client-editor-drafts',
      keyParts: [slugValidation.normalizedSlugBase, seedSlug],
      ...MOBILE_CLIENT_EDITOR_DRAFT_RATE_LIMIT,
    });

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: 'Too many draft creation attempts. Please try again later.' },
        {
          status: 429,
          headers: buildRateLimitHeaders(rateLimitResult),
        }
      );
    }

    const defaultTheme = isInvitationThemeKey(body?.defaultTheme)
      ? body.defaultTheme
      : DEFAULT_INVITATION_THEME;
    const productTier = DEFAULT_INVITATION_PRODUCT_TIER;

    const createdDraft = await createServerInvitationPageDraftFromSeed({
      seedSlug,
      slugBase: slugValidation.normalizedSlugBase,
      groomName,
      brideName,
      published: false,
      defaultToPublic: true,
      defaultTheme,
      productTier,
      initialDisplayPeriodMonths: INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS,
    });
    const resolvedCreatedEvent = await firestoreEventRepository.assignOwnerBySlug({
      pageSlug: createdDraft.slug,
      ownerUid: customerIdentity.uid,
      ownerEmail:
        typeof customerIdentity.email === 'string' ? customerIdentity.email : null,
      ownerDisplayName:
        typeof customerIdentity.name === 'string' ? customerIdentity.name : null,
    });
    const [config, displayPeriod, ticketCount] = await Promise.all([
      getServerEditableInvitationPageConfig(createdDraft.slug),
      getServerInvitationPageDisplayPeriodSummary(createdDraft.slug),
      getServerPageTicketCount(createdDraft.slug),
    ]);

    if (!config) {
      throw new Error('Failed to create invitation page draft.');
    }

    const { value, expiresAt, scopes } = await createServerBackedMobileClientEditorSession(
      {
        pageSlug: createdDraft.slug,
        passwordVersion: CLIENT_EDITOR_OWNER_SESSION_VERSION,
        ownerUid: customerIdentity.uid,
        eventId: resolvedCreatedEvent.summary.eventId,
        deviceId: readMobileClientEditorDeviceId(request),
        issuedVia: 'draft-create',
        ttlSeconds: MOBILE_CLIENT_EDITOR_SESSION_TTL_SECONDS,
      },
    );
    const links = buildMobileInvitationLinks(
      new URL(request.url).origin,
      createdDraft.slug,
      config.defaultTheme
    );
    const permissions = resolveMobileClientEditorPermissions({ scopes });

    return NextResponse.json(
      {
        permissions,
        session: {
          token: value,
          expiresAt,
          pageSlug: createdDraft.slug,
        },
        dashboardPage: config,
        page: {
          slug: config.slug,
          displayName: config.config.displayName,
          published: config.published,
          productTier: config.productTier,
          defaultTheme: config.defaultTheme,
          features: config.features,
          ticketCount,
          displayPeriod: {
            enabled: displayPeriod.enabled,
            startDate: displayPeriod.startDate?.toISOString() ?? null,
            endDate: displayPeriod.endDate?.toISOString() ?? null,
          },
        },
        links,
      },
      {
        headers: buildRateLimitHeaders(rateLimitResult),
      }
    );
  } catch (error) {
    console.error('[mobile/client-editor/drafts] failed to create draft', error);
    return NextResponse.json(
      { error: GENERIC_SERVER_ERROR_MESSAGE },
      { status: 500 }
    );
  }
}
