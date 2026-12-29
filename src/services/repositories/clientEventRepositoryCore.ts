import { InvitationVersionConflictError, readInvitationContentVersion, requireInvitationContentVersion } from '@/lib/invitationContentVersion';
import { isEventDeletionBlockingAccess } from '@/server/eventDeletionPolicy';
import { ensureFirebaseInit } from '@/lib/firebase';
import { DEFAULT_EVENT_TYPE, normalizeEventTypeKey, type EventTypeKey } from '@/lib/eventTypes';
import { DEFAULT_INVITATION_THEME, WEDDING_INVITATION_THEME_KEYS, type InvitationThemeKey } from '@/lib/invitationThemes';
import { stripUndefinedDeep } from '@/lib/invitationPagePersistence';
import { preserveWeddingThemeOverrides } from '@/lib/invitationThemePageData';
import { preserveWeddingDesignAccess, resolveContentDefaultTheme } from '@/lib/weddingThemePolicy';
import { prepareInvitationIntroForSave } from '@/lib/invitationIntroSavePolicy';
import { isWeddingPreviewThemeKey } from '@/lib/eventPreviewLinks';
import type { InvitationPageSeed } from '@/types/invitationPage';
import type { DocumentData, UpdateData } from 'firebase/firestore';

import { ensureClientFirestoreState } from './clientFirestoreRepositoryCore';
import {
  buildInvitationPageConfigRecordFromClientEventContent,
  buildInvitationPageDisplayPeriodRecordFromClientEventSummary,
  buildInvitationPageRegistryRecordFromClientEventSummary,
  normalizeClientEventSlugIndexRecord,
  normalizeClientEventSummaryRecord,
  type ClientEventSlugIndexRecord,
  type ClientEventSummaryRecord,
} from './mappers/clientEventRepositoryMapper';
import type { StoredInvitationPageConfigRecord } from './mappers/invitationPageRepositoryMapper';
import { resolveNextClientEventOwner } from './clientEventOwnershipPolicy';

export const CLIENT_EVENTS_COLLECTION = 'events';
export const CLIENT_EVENT_CONTENT_COLLECTION = 'content';
export const CLIENT_EVENT_CURRENT_CONTENT_DOC = 'current';
export const CLIENT_EVENT_SLUG_INDEX_COLLECTION = 'eventSlugIndex';
export const CLIENT_EVENT_SECRETS_COLLECTION = 'eventSecrets';
export const CLIENT_EVENT_COMMENTS_COLLECTION = 'comments';

export interface ResolvedClientEventRecord {
  requestedSlug: string;
  slugIndex: ClientEventSlugIndexRecord | null;
  summary: ClientEventSummaryRecord;
}

export interface ClientEventSummaryWriteInput {
  slug: string;
  displayName?: string | null;
  summary?: string | null;
  published?: boolean;
  defaultTheme?: InvitationThemeKey | null;
  supportedVariants?: string[];
  featureFlags?: Record<string, unknown> | null;
  hasCustomConfig?: boolean;
  displayStartAt?: Date | null;
  displayEndAt?: Date | null;
  ticketBalance?: number | null;
  commentCount?: number | null;
  hasPassword?: boolean | null;
  passwordVersion?: number | null;
  passwordRequiresReset?: boolean | null;
  passwordUpdatedAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
  seedSourceSlug?: string | null;
  eventType?: EventTypeKey | string | null;
  ownerUid?: string | null;
  ownerEmail?: string | null;
  ownerDisplayName?: string | null;
  initializeOwnerFromCurrentAuth?: boolean;
}

function normalizePageSlug(pageSlug: string) {
  return pageSlug.trim();
}

function readSupportedVariants(config: InvitationPageSeed) {
  return Object.keys(config.variants ?? {}).filter((entry) => entry.trim().length > 0);
}

async function getCurrentAuthOwner() {
  const firebase = await ensureFirebaseInit();
  const currentUser = firebase.auth?.currentUser;

  if (!currentUser) {
    return null;
  }

  return {
    uid: currentUser.uid,
    email: currentUser.email ?? null,
    displayName: currentUser.displayName ?? null,
  };
}

export function buildInitialClientEventIdFromSlug(pageSlug: string) {
  return `evt_${pageSlug}`;
}

export function buildClientEventCommentCollectionPath(eventId: string) {
  return `${CLIENT_EVENTS_COLLECTION}/${eventId}/${CLIENT_EVENT_COMMENTS_COLLECTION}`;
}

async function findClientEventSummaryById(
  eventId: string,
  fallbackSlug?: string | null
) {
  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return null;
  }

  let snapshot;
  try {
    snapshot = await firestore.modules.getDoc(
      firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, eventId)
    );
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : null;
    if (code !== 'permission-denied' || !fallbackSlug) throw error;

    // Public clients receive only a server-filtered projection. Owners/admins
    // continue to use their authenticated Firestore view above.
    const response = await fetch(`/api/public/events/${encodeURIComponent(fallbackSlug)}/`, {
      cache: 'no-store',
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('청첩장 정보를 불러오지 못했습니다.');
    const payload = await response.json() as { summary?: Record<string, unknown> | null };
    return payload.summary
      ? normalizeClientEventSummaryRecord(eventId, payload.summary, fallbackSlug)
      : null;
  }
  if (!snapshot.exists()) {
    return null;
  }

  return normalizeClientEventSummaryRecord(
    snapshot.id,
    snapshot.data() as Record<string, unknown>,
    fallbackSlug
  );
}

export async function findClientEventSlugIndexBySlug(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return null;
  }

  const snapshot = await firestore.modules.getDoc(
    firestore.modules.doc(
      firestore.db,
      CLIENT_EVENT_SLUG_INDEX_COLLECTION,
      normalizedPageSlug
    )
  );
  if (!snapshot.exists()) {
    return null;
  }

  return normalizeClientEventSlugIndexRecord(
    snapshot.id,
    snapshot.data() as Record<string, unknown>
  );
}

async function findClientEventSummaryBySlugQuery(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return null;
  }

  const snapshot = await firestore.modules.getDocs(
    firestore.modules.query(
      firestore.modules.collection(firestore.db, CLIENT_EVENTS_COLLECTION),
      firestore.modules.where('slug', '==', normalizedPageSlug)
    )
  );
  const matchedDoc = snapshot.docs[0] ?? null;
  if (!matchedDoc) {
    return null;
  }

  return normalizeClientEventSummaryRecord(
    matchedDoc.id,
    matchedDoc.data() as Record<string, unknown>,
    normalizedPageSlug
  );
}

async function repairClientEventSlugIndexBySlug(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const repairedSummary =
    (await findClientEventSummaryBySlugQuery(normalizedPageSlug)) ??
    (await findClientEventSummaryById(
      buildInitialClientEventIdFromSlug(normalizedPageSlug),
      normalizedPageSlug
    ));

  if (!repairedSummary) {
    return null;
  }

  const slugIndex = await syncClientEventSlugIndexRecord({
    slug: normalizedPageSlug,
    eventId: repairedSummary.eventId,
    eventType: repairedSummary.eventType,
    status: 'active',
    targetSlug: null,
    createdAt: repairedSummary.createdAt,
    updatedAt: repairedSummary.updatedAt,
  });

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex,
    summary: repairedSummary,
  } satisfies ResolvedClientEventRecord;
}

async function resolveClientStoredEventBySlugInternal(
  pageSlug: string,
  visited: Set<string>
): Promise<ResolvedClientEventRecord | null> {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug || visited.has(normalizedPageSlug)) {
    return null;
  }

  visited.add(normalizedPageSlug);

  const slugIndex = await findClientEventSlugIndexBySlug(normalizedPageSlug);
  if (!slugIndex) {
    return repairClientEventSlugIndexBySlug(normalizedPageSlug);
  }

  if (
    slugIndex.status === 'redirect' &&
    slugIndex.targetSlug &&
    slugIndex.targetSlug !== normalizedPageSlug
  ) {
    return resolveClientStoredEventBySlugInternal(slugIndex.targetSlug, visited);
  }

  if (slugIndex.status !== 'active' && slugIndex.status !== 'redirect') {
    return null;
  }

  const summary = await findClientEventSummaryById(slugIndex.eventId, slugIndex.slug);
  if (!summary) {
    return null;
  }

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex,
    summary,
  };
}

export async function resolveClientStoredEventBySlug(pageSlug: string) {
  return resolveClientStoredEventBySlugInternal(pageSlug, new Set<string>());
}

export async function fetchClientEventEditableBySlug(pageSlug: string) {
  const resolvedEvent = await resolveClientStoredEventBySlug(pageSlug);
  const firestore = await ensureClientFirestoreState();
  if (!firestore || !resolvedEvent) return null;
  const eventRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, resolvedEvent.summary.eventId);
  const contentRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, resolvedEvent.summary.eventId, CLIENT_EVENT_CONTENT_COLLECTION, CLIENT_EVENT_CURRENT_CONTENT_DOC);
  return firestore.modules.runTransaction(firestore.db, async (transaction) => {
    const [eventSnapshot, contentSnapshot] = await Promise.all([
      transaction.get(eventRef), transaction.get(contentRef),
    ]);
    if (!eventSnapshot.exists()) return null;
    const summary = normalizeClientEventSummaryRecord(eventSnapshot.id, eventSnapshot.data(), pageSlug);
    if (!summary) return null;
    return {
      registry: buildInvitationPageRegistryRecordFromClientEventSummary(summary),
      content: contentSnapshot.exists()
        ? buildInvitationPageConfigRecordFromClientEventContent(summary, contentSnapshot.data())
        : null,
    };
  });
}

export async function fetchClientEventContentBySlug(pageSlug: string) {
  const resolvedEvent = await resolveClientStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    return null;
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return null;
  }

  const snapshot = await firestore.modules.getDoc(
    firestore.modules.doc(
      firestore.db,
      CLIENT_EVENTS_COLLECTION,
      resolvedEvent.summary.eventId,
      CLIENT_EVENT_CONTENT_COLLECTION,
      CLIENT_EVENT_CURRENT_CONTENT_DOC
    )
  );
  if (!snapshot.exists()) {
    return null;
  }

  return buildInvitationPageConfigRecordFromClientEventContent(
    resolvedEvent.summary,
    snapshot.data() as Record<string, unknown>
  );
}

export async function listClientEventSummaries() {
  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return [];
  }

  const snapshot = await firestore.modules.getDocs(
    firestore.modules.collection(firestore.db, CLIENT_EVENTS_COLLECTION)
  );

  return snapshot.docs
    .map((docSnapshot: { id: string; data: () => Record<string, unknown> }) =>
      normalizeClientEventSummaryRecord(docSnapshot.id, docSnapshot.data())
    )
    .filter(
      (record: ClientEventSummaryRecord | null): record is ClientEventSummaryRecord =>
        record !== null && typeof record.slug === 'string' && record.slug.length > 0
    );
}

export async function listOwnedClientEventSummaries(ownerUid: string) {
  const normalizedOwnerUid = ownerUid.trim();
  if (!normalizedOwnerUid) {
    return [];
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    return [];
  }

  const snapshot = await firestore.modules.getDocs(
    firestore.modules.query(
      firestore.modules.collection(firestore.db, CLIENT_EVENTS_COLLECTION),
      firestore.modules.where('ownerUid', '==', normalizedOwnerUid)
    )
  );

  return snapshot.docs
    .map((docSnapshot: { id: string; data: () => Record<string, unknown> }) =>
      normalizeClientEventSummaryRecord(docSnapshot.id, docSnapshot.data())
    )
    .filter(
      (record: ClientEventSummaryRecord | null): record is ClientEventSummaryRecord =>
        record !== null && typeof record.slug === 'string' && record.slug.length > 0
    )
    .sort((left: ClientEventSummaryRecord, right: ClientEventSummaryRecord) => {
      const leftTime = left.updatedAt?.getTime() ?? 0;
      const rightTime = right.updatedAt?.getTime() ?? 0;
      return rightTime - leftTime;
    });
}

export async function syncClientEventSlugIndexRecord(input: {
  slug: string;
  eventId: string;
  eventType?: EventTypeKey | string | null;
  status?: string;
  targetSlug?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}) {
  const normalizedPageSlug = normalizePageSlug(input.slug);
  const normalizedEventId = input.eventId.trim();
  if (!normalizedPageSlug || !normalizedEventId) {
    throw new Error('Page slug is required.');
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    throw new Error('Firestore is not initialized.');
  }

  const existing = await findClientEventSlugIndexBySlug(normalizedPageSlug);
  if (existing && existing.eventId !== normalizedEventId) {
    throw new Error('This page slug is already linked to another event.');
  }

  const now = input.updatedAt ?? new Date();
  const nextStatus = input.status?.trim() || existing?.status || 'active';
  const normalizedTargetSlug = normalizePageSlug(input.targetSlug ?? '');

  await firestore.modules.setDoc(
    firestore.modules.doc(
      firestore.db,
      CLIENT_EVENT_SLUG_INDEX_COLLECTION,
      normalizedPageSlug
    ),
    {
      slug: normalizedPageSlug,
      eventId: normalizedEventId,
      eventType: normalizeEventTypeKey(
        input.eventType,
        existing?.eventType ?? DEFAULT_EVENT_TYPE
      ),
      status: nextStatus,
      targetSlug:
        nextStatus === 'redirect'
          ? normalizedTargetSlug || existing?.targetSlug || null
          : null,
      createdAt: existing?.createdAt ?? input.createdAt ?? now,
      updatedAt: now,
    },
    { merge: true }
  );

  return {
    slug: normalizedPageSlug,
    eventId: normalizedEventId,
    eventType: normalizeEventTypeKey(
      input.eventType,
      existing?.eventType ?? DEFAULT_EVENT_TYPE
    ),
    status: nextStatus,
    targetSlug:
      nextStatus === 'redirect'
        ? normalizedTargetSlug || existing?.targetSlug || null
        : null,
    createdAt: existing?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
  } satisfies ClientEventSlugIndexRecord;
}

export async function setClientEventDefaultThemeBySlug(pageSlug: string, theme: InvitationThemeKey) {
  if (!isWeddingPreviewThemeKey(theme)) throw new Error('사용할 수 없는 청첩장 디자인입니다.');
  const normalizedSlug = normalizePageSlug(pageSlug);
  const firestore = await ensureClientFirestoreState();
  if (!firestore) throw new Error('데이터 저장소 연결을 확인하지 못했습니다.');
  const resolved = await resolveClientStoredEventBySlug(normalizedSlug);
  if (!resolved) throw new Error('해당 청첩장을 찾을 수 없습니다.');
  const eventRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, resolved.summary.eventId);
  const indexRef = firestore.modules.doc(firestore.db, CLIENT_EVENT_SLUG_INDEX_COLLECTION, normalizedSlug);
  await firestore.modules.runTransaction(firestore.db, async (transaction) => {
    const [eventSnapshot, indexSnapshot] = await Promise.all([
      transaction.get(eventRef), transaction.get(indexRef),
    ]);
    if (!eventSnapshot.exists()) throw new Error('해당 청첩장을 찾을 수 없습니다.');
    const data = eventSnapshot.data();
    const index = indexSnapshot.data();
    if (!index || index.eventId !== resolved.summary.eventId || (index.status !== 'active' && index.status !== 'redirect') || data.slug !== resolved.summary.slug) {
      throw new Error('현재 이용할 수 없는 청첩장 주소입니다.');
    }
    if (isEventDeletionBlockingAccess(data.deletion)) throw new Error('현재 이용할 수 없는 청첩장입니다.');
    if (data.eventType !== 'wedding') throw new Error('청첩장에만 기본 디자인을 설정할 수 있습니다.');
    // Metadata changes do not modify content versions, visibility, owners or content.
    transaction.update(eventRef, { defaultTheme: theme, updatedAt: new Date() });
  });
}

export type ClientEventVisibilityPatch = {
  published?: boolean;
  displayPeriodEnabled?: boolean;
  displayPeriodStart?: Date | null;
  displayPeriodEnd?: Date | null;
};

export async function updateClientEventVisibilityBySlug(
  pageSlug: string,
  payload: ClientEventVisibilityPatch
) {
  if (payload.displayPeriodEnabled && (
    !(payload.displayPeriodStart instanceof Date) ||
    !(payload.displayPeriodEnd instanceof Date) ||
    !Number.isFinite(payload.displayPeriodStart.getTime()) ||
    !Number.isFinite(payload.displayPeriodEnd.getTime()) ||
    payload.displayPeriodStart > payload.displayPeriodEnd
  )) {
    throw new Error('올바른 전시 기간을 입력해 주세요.');
  }
  if (payload.published === undefined && payload.displayPeriodEnabled === undefined) return;
  const normalizedSlug = normalizePageSlug(pageSlug);
  const firestore = await ensureClientFirestoreState();
  if (!firestore) throw new Error('데이터 저장소 연결을 확인하지 못했습니다.');
  const resolved = await resolveClientStoredEventBySlug(normalizedSlug);
  if (!resolved) throw new Error('해당 이벤트를 찾을 수 없습니다.');
  const eventRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, resolved.summary.eventId);
  const indexRef = firestore.modules.doc(firestore.db, CLIENT_EVENT_SLUG_INDEX_COLLECTION, normalizedSlug);
  await firestore.modules.runTransaction(firestore.db, async (transaction) => {
    const [eventSnapshot, indexSnapshot] = await Promise.all([transaction.get(eventRef), transaction.get(indexRef)]);
    if (!eventSnapshot.exists()) throw new Error('해당 이벤트를 찾을 수 없습니다.');
    const data = eventSnapshot.data();
    const index = indexSnapshot.data();
    if (!index || index.eventId !== resolved.summary.eventId ||
      (index.status !== 'active' && index.status !== 'redirect') || data.slug !== resolved.summary.slug) {
      throw new Error('현재 이용할 수 없는 이벤트 주소입니다.');
    }
    if (isEventDeletionBlockingAccess(data.deletion)) throw new Error('현재 이용할 수 없는 이벤트입니다.');
    const patch: UpdateData<DocumentData> = { updatedAt: new Date() };
    if (payload.published !== undefined) {
      patch.published = payload.published;
      patch['visibility.published'] = payload.published;
      if (data.defaultToPublic === true) patch.defaultToPublic = false;
    }
    if (payload.displayPeriodEnabled !== undefined) {
      const start = payload.displayPeriodEnabled ? payload.displayPeriodStart : null;
      const end = payload.displayPeriodEnabled ? payload.displayPeriodEnd : null;
      patch['visibility.displayStartAt'] = start;
      patch['visibility.displayEndAt'] = end;
      patch.displayPeriod = { isActive: payload.displayPeriodEnabled, startDate: start, endDate: end };
    }
    // Preserve concurrent owner, theme, content version and unrelated visibility changes.
    transaction.update(eventRef, patch);
  });
}

export async function upsertClientEventSummary(
  input: ClientEventSummaryWriteInput
) {
  const normalizedPageSlug = normalizePageSlug(input.slug);
  if (!normalizedPageSlug) {
    throw new Error('Page slug is required.');
  }

  const firestore = await ensureClientFirestoreState();
  if (!firestore) {
    throw new Error('Firestore is not initialized.');
  }

  const resolvedEvent = await resolveClientStoredEventBySlug(normalizedPageSlug);
  const eventId =
    resolvedEvent?.summary.eventId ?? buildInitialClientEventIdFromSlug(normalizedPageSlug);
  const existingSummary =
    resolvedEvent?.summary ??
    (await findClientEventSummaryById(eventId, normalizedPageSlug));
  const currentAuthOwner = await getCurrentAuthOwner();
  const now = input.updatedAt ?? new Date();
  const nextCreatedAt = existingSummary?.createdAt ?? input.createdAt ?? now;
  const nextDisplayStartAt =
    input.displayStartAt !== undefined
      ? input.displayStartAt
      : existingSummary?.visibility?.displayStartAt ??
        existingSummary?.displayPeriod?.startDate ??
        null;
  const nextDisplayEndAt =
    input.displayEndAt !== undefined
      ? input.displayEndAt
      : existingSummary?.visibility?.displayEndAt ??
        existingSummary?.displayPeriod?.endDate ??
        null;
  const nextPublished =
    input.published ??
    existingSummary?.visibility?.published ??
    existingSummary?.published ??
    true;
  const nextSupportedVariants = normalizeEventTypeKey(input.eventType, existingSummary?.eventType) === 'wedding'
    ? [...WEDDING_INVITATION_THEME_KEYS]
    : input.supportedVariants && input.supportedVariants.length > 0
      ? input.supportedVariants
      : existingSummary?.supportedVariants ?? [];
  const nextTicketBalance =
    input.ticketBalance !== undefined
      ? input.ticketBalance
      : existingSummary?.ticketBalance ?? existingSummary?.ticketCount ?? 0;
  const nextCommentCount =
    input.commentCount !== undefined
      ? input.commentCount
      : existingSummary?.commentCount ?? 0;
  const nextDefaultTheme =
    input.defaultTheme ??
    existingSummary?.defaultTheme ??
    DEFAULT_INVITATION_THEME;
  const nextHasCustomConfig =
    input.hasCustomConfig ?? existingSummary?.hasCustomContent ?? false;
  const nextOwner = resolveNextClientEventOwner({
    existingEventFound: Boolean(existingSummary),
    existing: existingSummary
      ? {
          ownerUid: existingSummary.ownerUid,
          ownerEmail: existingSummary.ownerEmail,
          ownerDisplayName: existingSummary.ownerDisplayName,
        }
      : null,
    requested: {
      ownerUid: input.ownerUid ?? null,
      ownerEmail: input.ownerEmail ?? null,
      ownerDisplayName: input.ownerDisplayName ?? null,
    },
    currentAuthOwner: currentAuthOwner
      ? {
          ownerUid: currentAuthOwner.uid,
          ownerEmail: currentAuthOwner.email,
          ownerDisplayName: currentAuthOwner.displayName,
        }
      : null,
    initializeOwnerFromCurrentAuth: input.initializeOwnerFromCurrentAuth !== false,
  });
  const nextOwnerUid = nextOwner.ownerUid;
  const nextOwnerEmail = nextOwner.ownerEmail;
  const nextOwnerDisplayName = nextOwner.ownerDisplayName;
  const nextHasPassword =
    input.hasPassword !== undefined
      ? input.hasPassword === true
      : existingSummary?.security?.hasPassword ?? false;
  const nextPasswordVersion =
    input.passwordVersion !== undefined
      ? input.passwordVersion
      : existingSummary?.security?.passwordVersion ?? null;
  const nextPasswordRequiresReset =
    input.passwordRequiresReset !== undefined
      ? input.passwordRequiresReset === true
      : existingSummary?.security?.requiresReset ?? false;
  const nextPasswordUpdatedAt =
    input.passwordUpdatedAt !== undefined
      ? input.passwordUpdatedAt
      : existingSummary?.security?.passwordUpdatedAt ?? null;
  const nextSecurity =
    nextHasPassword ||
    nextPasswordVersion !== null ||
    nextPasswordRequiresReset ||
    nextPasswordUpdatedAt
      ? {
          hasPassword: nextHasPassword,
          passwordVersion: nextPasswordVersion,
          requiresReset: nextPasswordRequiresReset,
          passwordUpdatedAt: nextPasswordUpdatedAt,
        }
      : null;

  await firestore.modules.setDoc(
    firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, eventId),
    {
      eventId,
      eventType: normalizeEventTypeKey(
        input.eventType,
        existingSummary?.eventType ?? DEFAULT_EVENT_TYPE
      ),
      slug: normalizedPageSlug,
      status: existingSummary?.status ?? 'active',
      ownerUid: nextOwnerUid,
      ownerEmail: nextOwnerEmail,
      ownerDisplayName: nextOwnerDisplayName,
      title: input.displayName ?? existingSummary?.title ?? null,
      displayName: input.displayName ?? existingSummary?.displayName ?? null,
      summary: input.summary ?? existingSummary?.summary ?? null,
      supportedVariants: nextSupportedVariants,
      published: nextPublished,
      defaultTheme: nextDefaultTheme,
      featureFlags: input.featureFlags ?? existingSummary?.featureFlags ?? {},
      stats: {
        commentCount: nextCommentCount,
        ticketCount: nextTicketBalance,
        ticketBalance: nextTicketBalance,
      },
      security: nextSecurity,
      visibility: {
        published: nextPublished,
        displayStartAt: nextDisplayStartAt,
        displayEndAt: nextDisplayEndAt,
      },
      displayPeriod:
        nextDisplayStartAt || nextDisplayEndAt
          ? {
              isActive: Boolean(nextDisplayStartAt && nextDisplayEndAt),
              startDate: nextDisplayStartAt,
              endDate: nextDisplayEndAt,
            }
          : {
              isActive: false,
              startDate: null,
              endDate: null,
            },
      hasCustomConfig: nextHasCustomConfig,
      hasCustomContent: nextHasCustomConfig,
      createdAt: nextCreatedAt,
      updatedAt: now,
      lastSavedAt: existingSummary?.lastSavedAt ?? now,
      version: (existingSummary?.version ?? 0) + 1,
      migratedFromPageSlug: existingSummary?.migratedFromPageSlug ?? input.seedSourceSlug ?? normalizedPageSlug,
    },
    { merge: true }
  );

  const slugIndex = await syncClientEventSlugIndexRecord({
    slug: normalizedPageSlug,
    eventId,
    eventType: normalizeEventTypeKey(
      input.eventType,
      existingSummary?.eventType ?? DEFAULT_EVENT_TYPE
    ),
    status: 'active',
    targetSlug: null,
    createdAt: resolvedEvent?.slugIndex?.createdAt ?? nextCreatedAt,
    updatedAt: now,
  });

  const nextSummary =
    (await findClientEventSummaryById(eventId, normalizedPageSlug)) ??
    ({
      eventId,
      slug: normalizedPageSlug,
      eventType: normalizeEventTypeKey(input.eventType, DEFAULT_EVENT_TYPE),
      status: 'active',
      ownerUid: nextOwnerUid,
      ownerEmail: nextOwnerEmail,
      ownerDisplayName: nextOwnerDisplayName,
      title: input.displayName ?? null,
      displayName: input.displayName ?? null,
      summary: input.summary ?? null,
      supportedVariants: nextSupportedVariants,
      published: nextPublished,
      defaultTheme: nextDefaultTheme,
      featureFlags: input.featureFlags ?? {},
      commentCount: nextCommentCount,
      ticketCount: nextTicketBalance,
      ticketBalance: nextTicketBalance,
      security: nextSecurity,
      visibility: {
        published: nextPublished,
        displayStartAt: nextDisplayStartAt,
        displayEndAt: nextDisplayEndAt,
      },
      displayPeriod:
        nextDisplayStartAt || nextDisplayEndAt
          ? {
              isActive: Boolean(nextDisplayStartAt && nextDisplayEndAt),
              startDate: nextDisplayStartAt,
              endDate: nextDisplayEndAt,
            }
          : null,
      hasCustomContent: nextHasCustomConfig,
      createdAt: nextCreatedAt,
      updatedAt: now,
      lastSavedAt: now,
      version: (existingSummary?.version ?? 0) + 1,
      migratedFromPageSlug: input.seedSourceSlug ?? normalizedPageSlug,
    } satisfies ClientEventSummaryRecord);

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex,
    summary: nextSummary,
  } satisfies ResolvedClientEventRecord;
}

export async function saveClientEventContentBySlug(input: {
  requestedConfig?: InvitationPageSeed;
  slug: string;
  config: InvitationPageSeed;
  expectedVersion: number;
  published?: boolean;
  defaultTheme?: InvitationThemeKey;
  seedSourceSlug?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
  initializeOwnerFromCurrentAuth?: boolean;
}) {
  const expectedVersion = requireInvitationContentVersion(input.expectedVersion);
  const normalizedPageSlug = normalizePageSlug(input.slug);
  if (!normalizedPageSlug) throw new Error('Page slug is required.');
  const firestore = await ensureClientFirestoreState();
  if (!firestore) throw new Error('Firestore is not initialized.');
  const resolvedEvent = await resolveClientStoredEventBySlug(normalizedPageSlug);
  const eventId = resolvedEvent?.summary.eventId ?? buildInitialClientEventIdFromSlug(normalizedPageSlug);
  const eventRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, eventId);
  const contentRef = firestore.modules.doc(firestore.db, CLIENT_EVENTS_COLLECTION, eventId, CLIENT_EVENT_CONTENT_COLLECTION, CLIENT_EVENT_CURRENT_CONTENT_DOC);
  const indexRef = firestore.modules.doc(firestore.db, CLIENT_EVENT_SLUG_INDEX_COLLECTION, normalizedPageSlug);
  const authOwner = input.initializeOwnerFromCurrentAuth !== false ? await getCurrentAuthOwner() : null;
  const now = input.updatedAt ?? new Date();
  return firestore.modules.runTransaction(firestore.db, async (transaction) => {
    const [eventSnapshot, contentSnapshot, indexSnapshot] = await Promise.all([
      transaction.get(eventRef), transaction.get(contentRef), transaction.get(indexRef),
    ]);
    if (resolvedEvent && !eventSnapshot.exists()) throw new Error('청첩장을 찾을 수 없습니다.');
    const eventData = eventSnapshot.data() ?? {};
    if (isEventDeletionBlockingAccess(eventData.deletion)) throw new Error('현재 이용할 수 없는 청첩장입니다.');
    const index = indexSnapshot.data();
    if (index && (index.eventId !== eventId || (index.status !== 'active' && index.status !== 'redirect'))) {
      throw new Error('이미 사용 중이거나 이용할 수 없는 청첩장 주소입니다.');
    }
    const contentData = contentSnapshot.data() ?? {};
    const version = readInvitationContentVersion(contentData.version);
    if (version !== expectedVersion) throw new InvitationVersionConflictError(version);
    const currentPublished = typeof eventData.visibility?.published === 'boolean'
      ? eventData.visibility.published
      : eventData.published !== false;
    const published = input.published ?? currentPublished;
    const stored = contentData.content ?? contentData;
    const eventType = normalizeEventTypeKey(
      eventData.eventType ?? stored.eventType ?? contentData.eventType, input.config.eventType ?? DEFAULT_EVENT_TYPE
    );
    const eventConfig = prepareInvitationIntroForSave(
      { ...input.config, eventType },
      input.requestedConfig ?? input.config,
      eventSnapshot.exists() || contentSnapshot.exists() ? stored : null
    );
    const preservedConfig = preserveWeddingDesignAccess(
      preserveWeddingThemeOverrides(eventConfig, stored.pageData),
      contentSnapshot.exists() ? stored.weddingDesignAccess : 'six-designs'
    );
    // Normalization can leave unset options as undefined, which the Firestore web SDK rejects.
    const config = stripUndefinedDeep(preservedConfig);
    const defaultTheme = resolveContentDefaultTheme(config, input.defaultTheme, eventData.defaultTheme);
    // Only content-related fields are written; owner, tickets and display periods stay untouched.
    transaction.set(eventRef, {
      ...(!eventSnapshot.exists() ? {
        status: 'active', ownerUid: authOwner?.uid ?? null, ownerEmail: authOwner?.email ?? null,
        ownerDisplayName: authOwner?.displayName ?? null, createdAt: input.createdAt ?? now,
        migratedFromPageSlug: input.seedSourceSlug ?? normalizedPageSlug,
      } : {}),
      eventId, slug: normalizedPageSlug, eventType, title: input.config.displayName,
      displayName: input.config.displayName, summary: input.config.description,
      supportedVariants: readSupportedVariants(config),
      featureFlags: config.features ?? {},
      published, defaultTheme, visibility: { ...eventData.visibility, published },
      ...(eventData.defaultToPublic === true && input.published !== undefined && { defaultToPublic: false }),
      hasCustomConfig: true, hasCustomContent: true, lastSavedAt: now, updatedAt: now,
      version: (typeof eventData.version === 'number' ? eventData.version : 0) + 1,
    }, { merge: true });
    transaction.set(contentRef, {
      version: version + 1, schemaVersion: 1, eventType, slug: normalizedPageSlug,
      content: config, themeState: { defaultTheme, variants: config.variants ?? {} },
      productTier: config.productTier ?? null, featureFlags: config.features ?? {},
      seedSourceSlug: input.seedSourceSlug ?? contentData.seedSourceSlug ?? null,
      createdAt: contentData.createdAt ?? input.createdAt ?? now, updatedAt: now,
    }, { merge: true });
    transaction.set(indexRef, {
      slug: normalizedPageSlug, eventId, eventType, status: 'active', targetSlug: null,
      createdAt: index?.createdAt ?? now, updatedAt: now,
    }, { merge: true });
    return version + 1;
  });
}

export async function listClientEventRegistryMap() {
  const summaryMap = new Map<string, ReturnType<typeof buildInvitationPageRegistryRecordFromClientEventSummary>>();
  const eventSummaries = await listClientEventSummaries();
  eventSummaries.forEach((summary: ClientEventSummaryRecord) => {
    summaryMap.set(summary.slug, buildInvitationPageRegistryRecordFromClientEventSummary(summary));
  });
  return summaryMap;
}

export async function listClientEventDisplayPeriodMap() {
  const periodMap = new Map<string, ReturnType<typeof buildInvitationPageDisplayPeriodRecordFromClientEventSummary>>();
  const eventSummaries = await listClientEventSummaries();
  eventSummaries.forEach((summary: ClientEventSummaryRecord) => {
    const period = buildInvitationPageDisplayPeriodRecordFromClientEventSummary(summary);
    if (period) {
      periodMap.set(summary.slug, period);
    }
  });
  return periodMap;
}

export async function listClientEventContentMap() {
  const configMap = new Map<string, StoredInvitationPageConfigRecord>();
  const eventSummaries = await listClientEventSummaries();

  await Promise.all(
    eventSummaries.map(async (summary: ClientEventSummaryRecord) => {
      const content = await fetchClientEventContentBySlug(summary.slug);
      if (content) {
        configMap.set(summary.slug, content);
      }
    })
  );

  return configMap;
}
