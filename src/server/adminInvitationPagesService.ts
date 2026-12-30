import 'server-only';

import { getEventSamplePageBySlug } from '@/config/eventSamplePages';
import {
  createInvitationPageFromSeed,
  getWeddingPageBySlug,
} from '@/config/weddingPages';
import { DEFAULT_EVENT_TYPE, normalizeEventTypeKey } from '@/lib/eventTypes';
import { normalizeInvitationThemeKey, WEDDING_INVITATION_THEME_KEYS } from '@/lib/invitationThemes';
import { resolveLegacyWeddingTheme } from '@/lib/weddingThemePolicy';
import {
  buildInvitationVariants,
  createInvitationVariantAvailability,
  INVITATION_VARIANT_KEYS,
  type InvitationVariantKey,
} from '@/lib/invitationVariants';
import {
  DEFAULT_INVITATION_PRODUCT_TIER,
  normalizeInvitationProductTier,
  resolveInvitationFeatures,
} from '@/lib/invitationProducts';
import type { InvitationPageSummary } from '@/services/invitationPageService';
import type { InvitationPage } from '@/types/invitationPage';

import { listServerAdminUserIds } from './adminUserServerService';
import {
  firestoreEventRepository,
  listStoredEventSummaries,
  type StoredInvitationPageConfigRecord,
} from './repositories/eventRepository';
import { getInvitationPublicationReviewState, type EventSummaryRecord } from './repositories/eventReadThroughDtos';

export type AdminInvitationPageSource = 'stored' | 'sample' | 'none';

function isInvitationVariantKey(value: string): value is InvitationVariantKey {
  return INVITATION_VARIANT_KEYS.includes(value as InvitationVariantKey);
}

function buildFallbackVariants(summary: EventSummaryRecord, displayName: string) {
  const availableVariants = summary.eventType === 'wedding'
    ? WEDDING_INVITATION_THEME_KEYS
    : summary.supportedVariants.filter(isInvitationVariantKey);

  return buildInvitationVariants(summary.slug, displayName, {
    availability: createInvitationVariantAvailability(availableVariants),
  });
}

export function resolveAdminInvitationPage(
  summary: EventSummaryRecord,
  contentRecord: StoredInvitationPageConfigRecord | null
) {
  const published = summary.visibility?.published ?? summary.published;

  if (contentRecord) {
    return {
      page: createInvitationPageFromSeed(contentRecord.config, { published }),
      source: 'stored' as const,
    };
  }

  const eventSample = getEventSamplePageBySlug(summary.slug);
  if (eventSample) {
    return {
      page: { ...eventSample, published },
      source: 'sample' as const,
    };
  }

  const weddingSample = getWeddingPageBySlug(summary.slug);
  if (!weddingSample) {
    return { page: null, source: 'none' as const };
  }

  return {
    page: createInvitationPageFromSeed(weddingSample, { published }),
    source: 'sample' as const,
  };
}

export function buildAdminInvitationPageSummary(
  summary: EventSummaryRecord,
  page: InvitationPage | null,
  adminUserIds: Set<string>,
  source: AdminInvitationPageSource,
  contentVersion?: number
): InvitationPageSummary {
  const displayName =
    (source === 'stored' ? page?.displayName : null) ||
    summary.displayName ||
    summary.title ||
    page?.displayName ||
    summary.slug;
  const productTier = normalizeInvitationProductTier(
    page?.productTier,
    DEFAULT_INVITATION_PRODUCT_TIER
  );
  const ownerUid = summary.ownerUid?.trim() ?? '';
  const ownershipKind = !ownerUid
    ? 'unassigned'
    : adminUserIds.has(ownerUid)
      ? 'admin'
      : 'customer';
  const publicationReview = contentVersion === undefined
    ? undefined
    : getInvitationPublicationReviewState(summary, contentVersion);

  return {
    slug: summary.slug,
    eventType: normalizeEventTypeKey(page?.eventType ?? summary.eventType, DEFAULT_EVENT_TYPE),
    ...(page?.weddingDesignAccess ? { weddingDesignAccess: page.weddingDesignAccess } : {}),
    displayName,
    description: page?.description || summary.summary || '',
    date: page?.date || '',
    venue: page?.venue || '',
    createdAt: summary.createdAt,
    updatedAt: summary.lastSavedAt ?? summary.updatedAt,
    published: summary.visibility?.published ?? summary.published,
    ...(summary.billingAccessHeld ? { billingAccessHeld: true } : {}),
    ...(summary.salesIssued ? { salesIssued: true } : {}),
    defaultTheme: normalizeInvitationThemeKey(summary.defaultTheme),
    ...(resolveLegacyWeddingTheme(page, summary.defaultTheme) ? { hasLegacyWeddingDefault: true } : {}),
    productTier,
    features: resolveInvitationFeatures(productTier, page?.features ?? summary.featureFlags),
    displayPeriodEnabled: summary.displayPeriod?.isActive ?? false,
    displayPeriodStart: summary.displayPeriod?.startDate ?? null,
    displayPeriodEnd: summary.displayPeriod?.endDate ?? null,
    variants: page?.variants ?? buildFallbackVariants(summary, displayName),
    dataSource: 'firestore',
    hasCustomConfig: summary.hasCustomContent,
    ownershipKind,
    ownerUid: summary.ownerUid,
    ownerEmail: summary.ownerEmail,
    ownerDisplayName: summary.ownerDisplayName,
    ...(contentVersion !== undefined ? { contentVersion } : {}),
    ...(publicationReview ? { publicationReview } : {}),
    ...(summary.deletion ? { deletion: summary.deletion } : {}),
  };
}

export async function listAdminInvitationPageSummaries() {
  const [eventSummaries, adminUserIds] = await Promise.all([
    listStoredEventSummaries(),
    listServerAdminUserIds(),
  ]);
  const pages = await Promise.all(
    eventSummaries.map(async (summary) => {
      const contentRecord = await firestoreEventRepository.findContentBySlug(summary.slug);
      const { page, source } = resolveAdminInvitationPage(summary, contentRecord);

      return buildAdminInvitationPageSummary(summary, page, adminUserIds, source, contentRecord?.version);
    })
  );

  return pages.sort((left, right) => {
    const rightTime = right.updatedAt?.getTime() ?? 0;
    const leftTime = left.updatedAt?.getTime() ?? 0;
    if (rightTime !== leftTime) {
      return rightTime - leftTime;
    }

    return left.displayName.localeCompare(right.displayName, 'ko');
  });
}
