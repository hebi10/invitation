import 'server-only';

import { createHash } from 'node:crypto';

import {
  buildInvitationThemeRoutePath,
  DEFAULT_INVITATION_THEME,
  INVITATION_THEME_KEYS,
  isWeddingInvitationThemeKey,
  normalizeInvitationThemeKey,
  WEDDING_INVITATION_THEME_KEYS,
  type InvitationThemeKey,
} from '@/lib/invitationThemes';
import { getEventSummaryPublicAccessState } from '@/lib/invitationPublicAccess';
import type {
  MobileClientEditorPermissionKey,
  MobileClientEditorPermissions,
  MobileClientEditorScope,
} from '@/types/mobileClientEditor';
import type { ServerEditableInvitationPageConfig } from '@/server/invitationPageServerService';

import {
  createClientEditorSessionId,
  createClientEditorSessionValue,
  hashClientEditorSessionValue,
} from './clientEditorSession';
import { getServerEditableInvitationPageConfig } from './invitationPageServerService';
import { getServerPageTicketCount } from './pageTicketServerService';
import { resolveStoredEventBySlug } from './repositories/eventRepository';
import { getInvitationPublicationReviewState, type EventSummaryRecord } from './repositories/eventReadThroughDtos';
import {
  firestoreMobileClientEditorSessionRepository,
  type MobileClientEditorSessionIssuedVia,
  type StoredMobileClientEditorSessionRecord,
} from './repositories/mobileClientEditorSessionRepository';
import { getAuthorizedClientEditorSession } from './clientEditorSessionAuth';
import { isEventDeletionBlockingAccess } from './eventDeletionPolicy';

export class MobileClientEditorAccessError extends Error {
  status: number;

  constructor() {
    super('Invitation page is currently unavailable.');
    this.name = 'MobileClientEditorAccessError';
    this.status = 409;
  }
}

export const MOBILE_CLIENT_EDITOR_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const MOBILE_INVITATION_PUBLIC_ORIGIN = 'https://msgnote.kr';

type AuthorizedClientEditorSession = NonNullable<
  Awaited<ReturnType<typeof getAuthorizedClientEditorSession>>
>;

export type AuthorizedMobileClientEditorAccess = AuthorizedClientEditorSession & {
  permissions: MobileClientEditorPermissions;
  mobileSession: StoredMobileClientEditorSessionRecord | null;
};

const BASE_MOBILE_CLIENT_EDITOR_PERMISSIONS: Readonly<MobileClientEditorPermissions> = {
  canViewDashboard: true,
  canEditInvitation: true,
  canManageGuestbook: false,
  canUploadImages: true,
  canManagePublication: false,
  canManageDisplayPeriod: false,
  canManageTickets: false,
  canIssueLinkToken: false,
};

const FULL_OWNER_MOBILE_CLIENT_EDITOR_SCOPES: readonly MobileClientEditorScope[] = [
  'canViewDashboard',
  'canEditInvitation',
  'canUploadImages',
  'canManagePublication',
  'canManageDisplayPeriod',
  'canManageTickets',
  'canIssueLinkToken',
] as const;

export function readMobileClientEditorToken(request: Request) {
  const authorization = request.headers.get('authorization')?.trim() ?? '';
  if (!authorization.toLowerCase().startsWith('bearer ')) {
    return null;
  }

  const token = authorization.slice(7).trim();
  return token || null;
}

export function readMobileClientEditorDeviceId(request: Request) {
  return request.headers.get('x-mobile-device-id')?.trim() || null;
}

export function hashMobileClientEditorDeviceId(deviceId: string | null | undefined) {
  const normalizedDeviceId = deviceId?.trim() ?? '';
  if (!normalizedDeviceId) {
    return null;
  }

  return createHash('sha256').update(normalizedDeviceId).digest('base64url');
}

export function resolveMobileClientEditorPermissions(
  input: {
    scopes?: readonly MobileClientEditorScope[] | null;
  } = {}
): MobileClientEditorPermissions {
  const scopes = new Set(input.scopes ?? []);

  return {
    ...BASE_MOBILE_CLIENT_EDITOR_PERMISSIONS,
    canManagePublication: scopes.has('canManagePublication'),
    canManageDisplayPeriod: scopes.has('canManageDisplayPeriod'),
    canManageTickets: scopes.has('canManageTickets'),
    canIssueLinkToken: scopes.has('canIssueLinkToken'),
  };
}

export async function createServerBackedMobileClientEditorSession(input: {
  pageSlug: string;
  passwordVersion: number;
  ownerUid?: string | null;
  eventId?: string | null;
  deviceId?: string | null;
  issuedVia: MobileClientEditorSessionIssuedVia;
  scopes?: readonly MobileClientEditorScope[];
  ttlSeconds?: number;
}) {
  const pageSlug = input.pageSlug.trim();
  const sessionId = createClientEditorSessionId();
  const deviceIdHash = hashMobileClientEditorDeviceId(input.deviceId);
  const scopes = [...(input.scopes ?? FULL_OWNER_MOBILE_CLIENT_EDITOR_SCOPES)];
  const { value, expiresAt } = createClientEditorSessionValue(
    {
      pageSlug,
      passwordVersion: input.passwordVersion,
      sessionId,
      eventId: input.eventId?.trim() || null,
      ownerUid: input.ownerUid?.trim() || null,
      deviceIdHash,
      issuedVia: input.issuedVia,
      scopes,
    },
    {
      ttlSeconds: input.ttlSeconds,
    }
  );

  await firestoreMobileClientEditorSessionRepository.create({
    sessionId,
    tokenHash: hashClientEditorSessionValue(value),
    pageSlug,
    eventId: input.eventId,
    ownerUid: input.ownerUid,
    deviceIdHash,
    scopes,
    issuedVia: input.issuedVia,
    expiresAt: new Date(expiresAt * 1000),
  });

  return {
    value,
    expiresAt,
    sessionId,
    deviceIdHash,
    scopes,
  };
}

export function hasMobileClientEditorPermission(
  permissions: MobileClientEditorPermissions,
  requiredPermission:
    | MobileClientEditorPermissionKey
    | readonly MobileClientEditorPermissionKey[]
) {
  const requiredPermissions: readonly MobileClientEditorPermissionKey[] = Array.isArray(
    requiredPermission
  )
    ? requiredPermission
    : [requiredPermission];

  return requiredPermissions.every((permission) => permissions[permission] === true);
}

export function buildMissingMobileClientEditorPermissionError(
  requiredPermission:
    | MobileClientEditorPermissionKey
    | readonly MobileClientEditorPermissionKey[]
) {
  const requiredPermissions: readonly MobileClientEditorPermissionKey[] = Array.isArray(
    requiredPermission
  )
    ? requiredPermission
    : [requiredPermission];

  return `Missing mobile client editor permission: ${requiredPermissions.join(', ')}.`;
}

export async function authorizeMobileClientEditorToken(
  pageSlug: string,
  sessionValue: string | undefined | null,
  options: {
    deviceId?: string | null;
    deletionBehavior?: 'deny' | 'conflict';
    resolveEventBySlug?: typeof resolveStoredEventBySlug;
  } = {}
) {
  const authorizedSession = await getAuthorizedClientEditorSession(pageSlug, sessionValue);
  if (!authorizedSession) {
    return null;
  }

  const resolvedEvent = await (options.resolveEventBySlug ?? resolveStoredEventBySlug)(
    pageSlug
  );

  let mobileSession: StoredMobileClientEditorSessionRecord | null = null;
  const sessionId = authorizedSession.session.sessionId?.trim() ?? '';
  if (sessionId) {
    mobileSession =
      await firestoreMobileClientEditorSessionRepository.findBySessionId(sessionId);
    if (!mobileSession) {
      return null;
    }

    if (mobileSession.revokedAt) {
      return null;
    }

    if (mobileSession.expiresAt && mobileSession.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    if (mobileSession.pageSlug !== pageSlug) {
      return null;
    }

    if (hashClientEditorSessionValue(sessionValue ?? '') !== mobileSession.tokenHash) {
      return null;
    }

    const requestDeviceIdHash = hashMobileClientEditorDeviceId(options.deviceId);
    if (mobileSession.deviceIdHash && mobileSession.deviceIdHash !== requestDeviceIdHash) {
      return null;
    }

    if (mobileSession.eventId && resolvedEvent?.summary.eventId !== mobileSession.eventId) {
      return null;
    }

    if (mobileSession.ownerUid && resolvedEvent?.summary.ownerUid !== mobileSession.ownerUid) {
      return null;
    }

    await firestoreMobileClientEditorSessionRepository.touch(sessionId).catch(() => null);
  }

  if (isEventDeletionBlockingAccess(resolvedEvent?.summary.deletion)) {
    if (options.deletionBehavior === 'conflict') {
      throw new MobileClientEditorAccessError();
    }

    return null;
  }

  const scopes = mobileSession?.scopes ?? authorizedSession.session.scopes ?? [];

  return {
    ...authorizedSession,
    mobileSession,
    permissions: resolveMobileClientEditorPermissions({ scopes }),
  } satisfies AuthorizedMobileClientEditorAccess;
}

export async function authorizeMobileClientEditorRequest(
  request: Request,
  pageSlug: string,
  options: { deletionBehavior?: 'deny' | 'conflict' } = {}
) {
  return authorizeMobileClientEditorToken(pageSlug, readMobileClientEditorToken(request), {
    deviceId: readMobileClientEditorDeviceId(request),
    deletionBehavior: options.deletionBehavior,
  });
}

function resolveMobileInvitationPublicOrigin(origin: string) {
  try {
    const normalized = new URL(origin).origin.trim();
    if (!normalized) {
      return MOBILE_INVITATION_PUBLIC_ORIGIN;
    }

    return normalized.replace(/\/+$/g, '');
  } catch {
    return MOBILE_INVITATION_PUBLIC_ORIGIN;
  }
}

export function buildMobileInvitationLinks(
  origin: string,
  pageSlug: string,
  defaultTheme: InvitationThemeKey = DEFAULT_INVITATION_THEME
) {
  const baseOrigin = resolveMobileInvitationPublicOrigin(origin);
  const normalizedPageSlug = pageSlug.trim().replace(/^\/+|\/+$/g, '');
  const activeDefault = normalizeInvitationThemeKey(defaultTheme);
  const keys = isWeddingInvitationThemeKey(activeDefault) ? WEDDING_INVITATION_THEME_KEYS : INVITATION_THEME_KEYS;
  const themeUrls = keys.reduce<Partial<Record<InvitationThemeKey, string>>>(
    (accumulator, theme) => {
      accumulator[theme] = `${baseOrigin}${buildInvitationThemeRoutePath(
        normalizedPageSlug,
        theme
      )}`;
      return accumulator;
    },
    {}
  );

  return {
    publicUrl: `${baseOrigin}/${normalizedPageSlug}`,
    previewUrls: {
      default: themeUrls[activeDefault]!,
      ...themeUrls,
    },
  };
}

type MobileAccessSummary = Parameters<typeof getEventSummaryPublicAccessState>[0] &
  Partial<Pick<EventSummaryRecord, 'billingAccessHeld' | 'ownerUid' | 'publicationReview'>>;

export function getMobileInvitationPublicAccess(
  summary: MobileAccessSummary | null,
  now = new Date(),
  contentVersion?: number
): { isPublic: boolean; adminLabel: string; reviewStatus?: 'pending' | 'stale' } {
  if (!summary || summary.billingAccessHeld) {
    return { isPublic: false, adminLabel: '공개 이용 보류' };
  }
  const access = getEventSummaryPublicAccessState(summary, now);
  const review = access.reason === 'private' && summary.ownerUid && contentVersion !== undefined
    ? getInvitationPublicationReviewState({ ...summary, ownerUid: summary.ownerUid }, contentVersion)
    : undefined;
  return {
    isPublic: access.isPublic,
    adminLabel: review?.status === 'stale' ? '공개 검토 재요청 필요' : review ? '공개 검토 중' : access.adminLabel,
    ...(review ? { reviewStatus: review.status } : {}),
  };
}

function buildMobileClientEditorPageSummary(
  config: ServerEditableInvitationPageConfig | null,
  ticketCount: number,
  summary: MobileAccessSummary | null
) {
  if (!config) {
    return null;
  }

  return {
    slug: config.slug,
    displayName: config.config.displayName,
    published: config.published,
    productTier: config.productTier,
    defaultTheme: normalizeInvitationThemeKey(config.defaultTheme),
    publicAccess: getMobileInvitationPublicAccess(summary, new Date(), config.version),
    features: config.features,
    ticketCount,
    displayPeriod: {
      enabled: summary?.displayPeriod?.isActive === true,
      startDate: summary?.displayPeriod?.startDate?.toISOString() ?? null,
      endDate: summary?.displayPeriod?.endDate?.toISOString() ?? null,
    },
  };
}

export async function loadMobileClientEditorPageSnapshot(origin: string, pageSlug: string) {
  const [config, event, ticketCount] = await Promise.all([
    getServerEditableInvitationPageConfig(pageSlug),
    resolveStoredEventBySlug(pageSlug),
    getServerPageTicketCount(pageSlug),
  ]);
  const links = buildMobileInvitationLinks(
    origin,
    pageSlug,
    config?.defaultTheme ?? DEFAULT_INVITATION_THEME
  );

  const page = buildMobileClientEditorPageSummary(config, ticketCount, event?.summary ?? null);
  const reviewStatus = page?.publicAccess.reviewStatus;
  return {
    permissions: resolveMobileClientEditorPermissions({
      scopes: FULL_OWNER_MOBILE_CLIENT_EDITOR_SCOPES,
    }),
    dashboardPage: config && reviewStatus ? { ...config, reviewStatus } : config,
    page,
    links,
  };
}
