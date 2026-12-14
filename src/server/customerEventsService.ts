import 'server-only';

import type { EventTypeKey } from '@/lib/eventTypes';
import { getCustomerEventPresentation } from '@/lib/customerEventPresentation';
import {
  buildGuestbookCommentStatusPatch,
  isGuestbookCommentPendingPurge,
  isGuestbookCommentVisibleToManager,
  readGuestbookCommentStatus,
  type GuestbookCommentStatus,
} from '@/lib/guestbookComments';
import { normalizeInvitationPageSlugInput } from '@/lib/invitationPagePersistence';
import {
  getInvitationPublicAccessState,
  type InvitationPublicAccessState,
} from '@/lib/invitationPublicAccess';
import { getAvailableInvitationVariantKeys } from '@/lib/invitationVariants';
import {
  DEFAULT_INVITATION_THEME,
  normalizeInvitationThemeKey,
  WEDDING_INVITATION_THEME_KEYS,
} from '@/lib/invitationThemes';
import {
  DEFAULT_INVITATION_PRODUCT_TIER,
  normalizeInvitationProductTier,
  resolveInvitationFeatures,
} from '@/lib/invitationProducts';
import type { InvitationPageSeed, InvitationThemeKey } from '@/types/invitationPage';
import { getWeddingPageBySlug } from '@/config/weddingPages';
import { sanitizeHeartIconPlaceholdersDeep } from '@/utils/textSanitizers';

import {
  CustomerEventClaimError,
  resolveCustomerEventClaimState,
} from './customerEventClaimPolicy';
import {
  isServerAdminUserEnabled,
  listServerAdminUserIds,
} from './adminUserServerService';
import { getServerAuth } from './firebaseAdmin';
import {
  buildServerTrustedMobileInvitationPageConfigForSave,
  getServerEditableInvitationPageConfig,
  saveServerInvitationPageConfig,
} from './invitationPageServerService';
import { listStoredEventSummaries } from './repositories/eventRepository';
import { resolveStoredEventBySlug } from './repositories/eventRepository';
import { firestoreEventCommentRepository } from './repositories/eventCommentRepository';
import { getInvitationPublicationReviewState, type EventSummaryRecord } from './repositories/eventReadThroughDtos';
import { claimStoredEventOwnership } from './repositories/customerEventClaimRepository';
import { isEventDeletionBlockingAccess } from './eventDeletionPolicy';

export { CustomerEventClaimError } from './customerEventClaimPolicy';

export interface CustomerOwnedEventSummary {
  eventId: string;
  slug: string;
  eventType: EventTypeKey;
  weddingDesignAccess?: InvitationPageSeed['weddingDesignAccess'];
  title: string | null;
  displayName: string | null;
  published: boolean;
  defaultTheme: InvitationThemeKey;
  availableThemes: InvitationThemeKey[];
  updatedAt: Date | null;
  coverImageUrl?: string | null;
  eventDateLabel?: string | null;
  publicAccess?: InvitationPublicAccessState;
}

export interface CustomerEventGuestbookCommentSummary {
  id: string;
  author: string;
  message: string;
  pageSlug: string;
  status: GuestbookCommentStatus;
  createdAt: string | null;
  hiddenAt: string | null;
  deletedAt: string | null;
  scheduledDeleteAt: string | null;
  restoredAt: string | null;
}

export type CustomerEventOwnershipSnapshot =
  | {
      status: 'owner';
      summary: CustomerOwnedEventSummary;
    }
  | {
      status: 'claimable';
      summary: CustomerOwnedEventSummary;
    }
  | {
      status: 'different-owner';
      summary: CustomerOwnedEventSummary;
    }
  | {
      status: 'missing';
      summary: null;
    }
  | {
      status: 'unavailable';
      summary: null;
    };

type CustomerEventAccessDependencies = {
  resolveEventBySlug: typeof resolveStoredEventBySlug;
};

function getAvailableThemesForCustomerSummary(
  summary: EventSummaryRecord,
  config: InvitationPageSeed | null = null
) {
  if (summary.eventType === 'wedding') return [...WEDDING_INVITATION_THEME_KEYS];
  const configAvailableThemes = getAvailableInvitationVariantKeys(config?.variants);
  const rawThemeKeys =
    configAvailableThemes.length > 0
      ? configAvailableThemes
      : [summary.defaultTheme, ...summary.supportedVariants];
  const availableThemes = rawThemeKeys.reduce<InvitationThemeKey[]>((themes, theme) => {
    const normalizedTheme = normalizeInvitationThemeKey(theme, DEFAULT_INVITATION_THEME);
    if (!themes.includes(normalizedTheme)) {
      themes.push(normalizedTheme);
    }

    return themes;
  }, []);

  return availableThemes.length > 0 ? availableThemes : [summary.defaultTheme];
}

function toCustomerOwnedEventSummary(
  summary: EventSummaryRecord,
  config: InvitationPageSeed | null = null
) {
  return {
    eventId: summary.eventId,
    slug: summary.slug,
    eventType: summary.eventType,
    ...(config?.weddingDesignAccess ? { weddingDesignAccess: config.weddingDesignAccess } : {}),
    title: summary.title,
    displayName: summary.displayName,
    published: summary.visibility?.published ?? summary.published,
    defaultTheme: normalizeInvitationThemeKey(summary.defaultTheme),
    availableThemes: getAvailableThemesForCustomerSummary(summary, config),
    updatedAt: summary.lastSavedAt ?? summary.updatedAt,
    publicAccess: getInvitationPublicAccessState({
      published: summary.visibility?.published ?? summary.published,
      displayPeriodEnabled: summary.displayPeriod?.isActive ?? false,
      displayPeriodStart: summary.displayPeriod?.startDate ?? null,
      displayPeriodEnd: summary.displayPeriod?.endDate ?? null,
      deletion: summary.deletion,
    }),
    ...getCustomerEventPresentation(config),
  } satisfies CustomerOwnedEventSummary;
}

function buildSampleEditableConfig(summary: CustomerOwnedEventSummary) {
  const sampleConfig = getWeddingPageBySlug(summary.slug);
  if (!sampleConfig) {
    return null;
  }

  const config = sanitizeHeartIconPlaceholdersDeep(sampleConfig) as InvitationPageSeed;
  const productTier = normalizeInvitationProductTier(
    config.productTier,
    DEFAULT_INVITATION_PRODUCT_TIER
  );

  return {
    slug: summary.slug,
    config,
    published: summary.published,
    defaultTheme: summary.defaultTheme,
    productTier,
    features: resolveInvitationFeatures(productTier, config.features),
    hasCustomConfig: false,
    dataSource: 'sample' as const,
    version: 0,
    lastSavedAt: summary.updatedAt,
  };
}

function toIsoString(value: unknown) {
  if (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toDate?: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = value ? new Date(String(value)) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null;
}

function buildCustomerGuestbookCommentSummary(
  commentId: string,
  pageSlug: string,
  data: Record<string, unknown>
): CustomerEventGuestbookCommentSummary | null {
  const message = typeof data.message === 'string' ? data.message.trim() : '';
  if (!message) {
    return null;
  }

  return {
    id: commentId,
    author:
      typeof data.author === 'string' && data.author.trim()
        ? data.author.trim()
        : '익명',
    message,
    pageSlug:
      typeof data.pageSlug === 'string' && data.pageSlug.trim()
        ? data.pageSlug.trim()
        : pageSlug,
    status: readGuestbookCommentStatus(data),
    createdAt: toIsoString(data.createdAt),
    hiddenAt: toIsoString(data.hiddenAt),
    deletedAt: toIsoString(data.deletedAt),
    scheduledDeleteAt: toIsoString(data.scheduledDeleteAt),
    restoredAt: toIsoString(data.restoredAt),
  };
}

async function requireOwnedEventSummary(ownerUid: string, pageSlug: string) {
  await assertCustomerEventAccessAvailable(pageSlug);
  const ownership = await getCustomerEventOwnershipSnapshot(ownerUid, pageSlug);
  if (ownership.status !== 'owner') {
    throw new Error('로그인한 계정에 연결된 청첩장만 관리할 수 있습니다.');
  }

  return ownership.summary;
}

export async function listCustomerOwnedEventSummaries(ownerUid: string) {
  const normalizedOwnerUid = ownerUid.trim();
  if (!normalizedOwnerUid) {
    return [];
  }

  const ownedSummaries = await listStoredEventSummaries(normalizedOwnerUid);
  const customerSummaries = await Promise.all(
    ownedSummaries.map(async (summary) => {
      const editableConfig = await getServerEditableInvitationPageConfig(summary.slug).catch(
        () => null
      );
      return toCustomerOwnedEventSummary(summary, editableConfig?.config ?? null);
    })
  );

  return customerSummaries
    .sort((left, right) => {
      const rightTime = right.updatedAt?.getTime() ?? 0;
      const leftTime = left.updatedAt?.getTime() ?? 0;
      if (rightTime !== leftTime) {
        return rightTime - leftTime;
      }

      return (left.displayName ?? left.title ?? left.slug).localeCompare(
        right.displayName ?? right.title ?? right.slug,
        'ko'
      );
    });
}

export async function getCustomerEventOwnershipSnapshot(
  ownerUid: string,
  pageSlug: string,
  dependencies: CustomerEventAccessDependencies = {
    resolveEventBySlug: resolveStoredEventBySlug,
  }
): Promise<CustomerEventOwnershipSnapshot> {
  const normalizedOwnerUid = ownerUid.trim();
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);

  if (!normalizedOwnerUid || !normalizedPageSlug) {
    return {
      status: 'missing',
      summary: null,
    };
  }

  const resolvedEvent = await dependencies.resolveEventBySlug(normalizedPageSlug);
  if (isEventDeletionBlockingAccess(resolvedEvent?.summary.deletion)) {
    return {
      status: 'unavailable',
      summary: null,
    };
  }

  if (!resolvedEvent) {
    return {
      status: 'missing',
      summary: null,
    };
  }

  const summary = toCustomerOwnedEventSummary(resolvedEvent.summary);
  const eventOwnerUid = resolvedEvent.summary.ownerUid?.trim() ?? '';

  if (eventOwnerUid === normalizedOwnerUid) {
    return {
      status: 'owner',
      summary,
    };
  }

  const claimState = resolveCustomerEventClaimState({
    currentOwnerUid: eventOwnerUid,
    claimantUid: normalizedOwnerUid,
    adminUserIds: await listServerAdminUserIds(),
  });

  if (claimState === 'owner') {
    return {
      status: 'owner',
      summary,
    };
  }

  if (claimState === 'claimable') {
    return {
      status: 'claimable',
      summary,
    };
  }

  return {
    status: 'different-owner',
    summary,
  };
}

type CustomerEventClaimDependencies = {
  isAdminUserEnabled: (uid: string) => Promise<boolean>;
  getCustomerIdentity: (uid: string) => Promise<{
    uid: string;
    email: string | null;
    displayName: string | null;
  }>;
  claimOwnerBySlug: typeof claimStoredEventOwnership;
  getEditableSnapshot: typeof getCustomerEditableInvitationPageSnapshot;
  resolveEventBySlug?: typeof resolveStoredEventBySlug;
};

const CUSTOMER_EVENT_DELETION_CONFLICT_MESSAGE =
  '현재 이용할 수 없는 청첩장입니다. 잠시 후 다시 시도해 주세요.';

async function assertCustomerEventAccessAvailable(
  pageSlug: string,
  resolveEventBySlug: typeof resolveStoredEventBySlug = resolveStoredEventBySlug
) {
  const resolvedEvent = await resolveEventBySlug(pageSlug);
  if (isEventDeletionBlockingAccess(resolvedEvent?.summary.deletion)) {
    throw new CustomerEventClaimError(
      409,
      'unavailable',
      CUSTOMER_EVENT_DELETION_CONFLICT_MESSAGE
    );
  }
  return resolvedEvent;
}

const defaultCustomerEventClaimDependencies: CustomerEventClaimDependencies = {
  isAdminUserEnabled: isServerAdminUserEnabled,
  async getCustomerIdentity(uid) {
    const auth = getServerAuth();
    if (!auth) {
      throw new CustomerEventClaimError(
        503,
        'unavailable',
        '고객 계정 정보를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.'
      );
    }

    const user = await auth.getUser(uid);
    return {
      uid: user.uid,
      email: user.email ?? null,
      displayName: user.displayName ?? null,
    };
  },
  claimOwnerBySlug: claimStoredEventOwnership,
  getEditableSnapshot: getCustomerEditableInvitationPageSnapshot,
  resolveEventBySlug: resolveStoredEventBySlug,
};

export async function claimCustomerEventOwnership(
  ownerUid: string,
  pageSlug: string,
  dependencies: CustomerEventClaimDependencies = defaultCustomerEventClaimDependencies
) {
  const normalizedOwnerUid = ownerUid.trim();
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedOwnerUid || !normalizedPageSlug) {
    throw new CustomerEventClaimError(
      400,
      'invalid',
      '연결할 청첩장 주소와 고객 계정을 확인해 주세요.'
    );
  }

  await assertCustomerEventAccessAvailable(
    normalizedPageSlug,
    dependencies.resolveEventBySlug ?? resolveStoredEventBySlug
  );

  if (await dependencies.isAdminUserEnabled(normalizedOwnerUid)) {
    throw new CustomerEventClaimError(
      403,
      'admin',
      '관리자 계정은 고객용 편집 시작 기능을 사용할 수 없습니다.'
    );
  }

  const customer = await dependencies.getCustomerIdentity(normalizedOwnerUid);
  await dependencies.claimOwnerBySlug({
    pageSlug: normalizedPageSlug,
    customer,
  });

  return dependencies.getEditableSnapshot(normalizedOwnerUid, normalizedPageSlug);
}

export async function getCustomerEditableInvitationPageSnapshot(
  ownerUid: string,
  pageSlug: string
) {
  const resolvedEvent = await assertCustomerEventAccessAvailable(pageSlug);
  const ownership = await getCustomerEventOwnershipSnapshot(ownerUid, pageSlug, {
    resolveEventBySlug: async () => resolvedEvent,
  });

  if (ownership.status !== 'owner') {
    return ownership.status === 'missing'
      ? {
          status: 'missing' as const,
          summary: null,
          config: null,
        }
      : {
          status: ownership.status,
          summary: ownership.summary,
          config: null,
        };
  }

  const editableConfig = await getServerEditableInvitationPageConfig(ownership.summary.slug);
  const resolvedEditableConfig =
    editableConfig ?? buildSampleEditableConfig(ownership.summary);
  if (!resolvedEditableConfig) {
    return {
      status: 'missing' as const,
      summary: ownership.summary,
      config: null,
    };
  }

  const publicationReview = resolvedEvent
    ? getInvitationPublicationReviewState(resolvedEvent.summary, resolvedEditableConfig.version)
    : undefined;
  return {
    status: 'ready' as const,
    summary: ownership.summary,
    config: {
      ...resolvedEditableConfig,
      ...(publicationReview ? { publicationReview } : {}),
      dataSource:
        resolvedEditableConfig.dataSource === 'firestore' ? 'firestore' : 'seed',
    },
  };
}

export async function saveCustomerEditableInvitationPageConfig(
  ownerUid: string,
  pageSlug: string,
  input: {
    config: InvitationPageSeed;
    expectedVersion: number;
    requestPublicationReview?: boolean;
    published?: boolean;
    defaultTheme?: InvitationThemeKey;
  },
  dependencies: CustomerEventAccessDependencies = {
    resolveEventBySlug: resolveStoredEventBySlug,
  }
) {
  await assertCustomerEventAccessAvailable(pageSlug, dependencies.resolveEventBySlug);
  const ownership = await getCustomerEventOwnershipSnapshot(ownerUid, pageSlug, dependencies);
  if (ownership.status !== 'owner') {
    throw new Error('로그인한 계정에 연결된 청첩장만 저장할 수 있습니다.');
  }

  const normalizedPageSlug = normalizeInvitationPageSlugInput(ownership.summary.slug);
  const requestedSlug = normalizeInvitationPageSlugInput(input.config.slug);
  if (!normalizedPageSlug || requestedSlug !== normalizedPageSlug) {
    throw new Error('요청한 청첩장 주소가 현재 계정의 청첩장과 일치하지 않습니다.');
  }

  const currentEditableConfig =
    await getServerEditableInvitationPageConfig(normalizedPageSlug);
  if (!currentEditableConfig) {
    throw new Error('저장된 청첩장 데이터를 찾을 수 없습니다.');
  }

  const entitlementTrustedConfig =
    buildServerTrustedMobileInvitationPageConfigForSave(input.config, {
      ...currentEditableConfig.config,
      productTier: currentEditableConfig.productTier,
      features: currentEditableConfig.features,
    });

  await saveServerInvitationPageConfig(entitlementTrustedConfig, {
    expectedVersion: input.expectedVersion,
    customerOwnerUid: ownerUid.trim(),
    requestPublicationReview: input.requestPublicationReview,
  });

  return getCustomerEditableInvitationPageSnapshot(ownerUid, normalizedPageSlug);
}

export async function listCustomerEventGuestbookComments(
  ownerUid: string,
  pageSlug: string
) {
  const summary = await requireOwnedEventSummary(ownerUid, pageSlug);
  const now = new Date();
  const comments = await firestoreEventCommentRepository.listByPageSlug(summary.slug);

  return comments
    .filter((comment) => isGuestbookCommentVisibleToManager(comment.data, now))
    .map((comment) =>
      buildCustomerGuestbookCommentSummary(comment.id, summary.slug, comment.data)
    )
    .filter(
      (comment): comment is CustomerEventGuestbookCommentSummary => comment !== null
    )
    .sort((left, right) => {
      const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
      const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
      return rightTime - leftTime;
    });
}

export async function updateCustomerEventGuestbookCommentStatus(
  ownerUid: string,
  pageSlug: string,
  commentId: string,
  action: 'hide' | 'restore'
) {
  const summary = await requireOwnedEventSummary(ownerUid, pageSlug);
  const normalizedCommentId = commentId.trim();
  if (!normalizedCommentId || (action !== 'hide' && action !== 'restore')) {
    throw new Error('변경할 방명록과 상태를 확인해 주세요.');
  }

  const comment = await firestoreEventCommentRepository.findByPageSlugAndId(
    summary.slug,
    normalizedCommentId
  );
  const now = new Date();
  if (!comment || isGuestbookCommentPendingPurge(comment.data, now)) {
    throw new Error('변경할 방명록을 찾을 수 없습니다.');
  }

  await firestoreEventCommentRepository.updateByPageSlugAndId(
    summary.slug,
    normalizedCommentId,
    { ...buildGuestbookCommentStatusPatch(action, now) }
  );
}

export async function scheduleDeleteCustomerEventGuestbookComment(
  ownerUid: string,
  pageSlug: string,
  commentId: string
) {
  const summary = await requireOwnedEventSummary(ownerUid, pageSlug);
  const normalizedCommentId = commentId.trim();
  if (!normalizedCommentId) {
    throw new Error('삭제할 방명록을 선택해 주세요.');
  }

  const comment = await firestoreEventCommentRepository.findByPageSlugAndId(
    summary.slug,
    normalizedCommentId
  );
  if (!comment || isGuestbookCommentPendingPurge(comment.data, new Date())) {
    throw new Error('삭제할 방명록을 찾을 수 없습니다.');
  }

  await firestoreEventCommentRepository.updateByPageSlugAndId(
    summary.slug,
    normalizedCommentId,
    { ...buildGuestbookCommentStatusPatch('scheduleDelete', new Date()) }
  );
}
