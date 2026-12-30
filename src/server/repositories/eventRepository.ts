import 'server-only';
import type { AdminEventSettings } from '@/lib/adminEventSettings';
import { InvitationVersionConflictError, readInvitationContentVersion, requireInvitationContentVersion } from '@/lib/invitationContentVersion';
import type { Transaction } from 'firebase-admin/firestore';

import { DEFAULT_EVENT_TYPE, normalizeEventTypeKey } from '@/lib/eventTypes';
import { assertInvitationReadyForPublication } from '@/lib/invitationPublication';
import { normalizeInvitationPageSlugInput, stripUndefinedDeep } from '@/lib/invitationPagePersistence';
import { prepareInvitationIntroForSave } from '@/lib/invitationIntroSavePolicy';
import { DEFAULT_INVITATION_THEME, WEDDING_INVITATION_THEME_KEYS, type InvitationThemeKey } from '@/lib/invitationThemes';
import { preserveWeddingDesignAccess, resolveContentDefaultTheme } from '@/lib/weddingThemePolicy';
import { preserveWeddingThemeOverrides } from '@/lib/invitationThemePageData';
import type {
  InvitationPageSeed,
} from '@/types/invitationPage';

import { getServerFirestore } from '../firebaseAdmin';
import { isEventDeletionBlockingAccess } from '../eventDeletionPolicy';
import { CustomerEventClaimError } from '../customerEventClaimPolicy';
import { buildServerTrustedMobileInvitationPageConfigForSave } from '../invitationContentSavePolicy';
import {
  buildInvitationPageConfigRecordFromEventContent,
  buildInvitationPageDisplayPeriodRecordFromEventSummary,
  buildInvitationPageRegistryRecordFromEventSummary,
  getInvitationPublicationReviewState,
  normalizeEventSlugIndexRecord,
  normalizeEventSummaryRecord,
  readEventContentFields,
  type EventSlugIndexRecord,
  type EventSummaryRecord,
} from './eventReadThroughDtos';
import {
  assertEventSlugIndexOwnership,
  isReservedEventSlugIndexStatus,
  type EventSlugIndexStatus,
} from './eventSlugIndex';

export const EVENTS_COLLECTION = 'events';
export const EVENT_CONTENT_COLLECTION = 'content';
export const EVENT_CURRENT_CONTENT_DOC = 'current';
export const EVENT_SLUG_INDEX_COLLECTION = 'eventSlugIndex';

export interface InvitationPageDisplayPeriodRecord {
  docId: string;
  pageSlug: string;
  isActive: boolean;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface InvitationPageRegistryRecord {
  docId: string;
  pageSlug: string;
  published: boolean;
  defaultTheme: InvitationThemeKey;
  hasCustomConfig: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface StoredInvitationPageConfigRecord {
  version: number;
  slug: string;
  config: InvitationPageSeed;
  createdAt: Date | null;
  updatedAt: Date | null;
  seedSourceSlug: string | null;
}

export interface ResolvedEventRecord {
  requestedSlug: string;
  slugIndex: EventSlugIndexRecord | null;
  summary: EventSummaryRecord;
}

interface EnsureEventMirrorOptions {
  registry?: InvitationPageRegistryRecord | null;
  content?: StoredInvitationPageConfigRecord | null;
  displayPeriod?: InvitationPageDisplayPeriodRecord | null;
  forceCreate?: boolean;
  now?: Date;
}

interface EventPublicationInput {
  settings?: AdminEventSettings;
  published?: boolean;
  expectedVersion?: number;
  expectedReviewRequestedAt?: string;
  requireReviewMatch?: boolean;
  allowFirstPublication?: boolean;
  defaultTheme?: InvitationThemeKey;
  sample?: InvitationPageSeed | null;
  restoreSample?: boolean;
}

export interface EventRepository {
  isAvailable(): boolean;
  isSlugTaken(pageSlug: string): Promise<boolean>;
  listSummaries(): Promise<EventSummaryRecord[]>;
  findRegistryBySlug(pageSlug: string): Promise<InvitationPageRegistryRecord | null>;
  findContentBySlug(pageSlug: string): Promise<StoredInvitationPageConfigRecord | null>;
  findEditableBySlug(pageSlug: string): Promise<{
    registry: InvitationPageRegistryRecord;
    content: StoredInvitationPageConfigRecord | null;
    defaultToPublic?: boolean;
  } | null>;
  findDisplayPeriodBySlug(
    pageSlug: string
  ): Promise<InvitationPageDisplayPeriodRecord | null>;
  upsertRegistryBySlug(
    pageSlug: string,
    payload: {
      published?: boolean;
      defaultTheme?: InvitationThemeKey;
      hasCustomConfig?: boolean;
    }
  ): Promise<void>;
  upsertDisplayPeriodBySlug(
    pageSlug: string,
    payload: {
      isActive: boolean;
      startDate: Date | null;
      endDate: Date | null;
    }
  ): Promise<void>;
  setPublicationBySlug(pageSlug: string, input: EventPublicationInput): Promise<void>;
  saveContentBySlug(input: {
    expectedVersion: number;
    defaultToPublic?: boolean;
    customerOwnerUid?: string;
    requestPublicationReview?: boolean;
    requireSeparatePublicationReview?: boolean;
    published?: boolean;
    allowFirstPublication?: boolean;
    publicationConfig?: InvitationPageSeed;
    defaultTheme?: InvitationThemeKey;
    slug: string;
    config: InvitationPageSeed;
    seedSourceSlug?: string | null;
    createdAt?: Date | null;
    updatedAt?: Date | null;
  }): Promise<number>;
  assignOwnerBySlug(input: {
    pageSlug: string;
    ownerUid: string;
    ownerEmail?: string | null;
    ownerDisplayName?: string | null;
  }): Promise<ResolvedEventRecord>;
  clearOwnerBySlug(pageSlug: string): Promise<ResolvedEventRecord>;
}

function normalizePageSlug(pageSlug: string) {
  return normalizeInvitationPageSlugInput(pageSlug);
}

function assertPublicationAllowed(
  config: InvitationPageSeed | null,
  eventType: EventSummaryRecord['eventType'] | undefined,
  allowFirstPublication: boolean | undefined
) {
  if (allowFirstPublication === false) {
    throw Object.assign(new Error('Recent authentication is required for this action.'), { status: 403 });
  }
  assertInvitationReadyForPublication(config, eventType);
}

export function buildInitialEventIdFromSlug(pageSlug: string) {
  return `evt_${pageSlug}`;
}

function pickDefaultThemeFromContent(
  content: StoredInvitationPageConfigRecord | null | undefined
): InvitationThemeKey | null {
  const variants = content?.config?.variants;
  if (!variants || typeof variants !== 'object') {
    return null;
  }

  const availableVariant = Object.entries(variants).find(([, value]) => {
    return typeof value === 'object' && value !== null && value.available !== false;
  });

  return (availableVariant?.[0] as InvitationThemeKey | undefined) ?? null;
}

function maxDate(...dates: Array<Date | null | undefined>) {
  const availableDates = dates.filter((entry): entry is Date => entry instanceof Date);
  if (!availableDates.length) {
    return null;
  }

  return new Date(Math.max(...availableDates.map((entry) => entry.getTime())));
}

function buildEventSummaryFromRepositoryState(options: {
  pageSlug: string;
  eventId: string;
  existing?: EventSummaryRecord | null;
  registry?: InvitationPageRegistryRecord | null;
  content?: StoredInvitationPageConfigRecord | null;
  displayPeriod?: InvitationPageDisplayPeriodRecord | null;
  forceCreate?: boolean;
  now?: Date;
}) {
  const now = options.now ?? new Date();
  const pageSlug = options.pageSlug;
  const existing = options.existing ?? null;
  const registry = options.registry ?? null;
  const content = options.content ?? null;
  const displayPeriod = options.displayPeriod ?? null;

  if (existing?.billingAccessHeld && registry?.published === true) {
    throw Object.assign(new Error('환불 검토로 공개 이용이 보류되었습니다. 관리자에게 문의해 주세요.'), { status: 409 });
  }
  if (!existing && !registry && !content && !displayPeriod && !options.forceCreate) {
    return null;
  }

  const eventType = normalizeEventTypeKey(content?.config.eventType, existing?.eventType ?? DEFAULT_EVENT_TYPE);
  const variantKeys = Object.keys(content?.config.variants ?? {}).filter((entry) => entry.trim().length > 0);
  return {
    eventId: options.eventId,
    slug: pageSlug,
    eventType,
    status: existing?.status ?? 'active',
    ownerUid: existing?.ownerUid ?? null,
    ownerEmail: existing?.ownerEmail ?? null,
    ownerDisplayName: existing?.ownerDisplayName ?? null,
    title: content?.config.displayName ?? existing?.title ?? null,
    displayName: content?.config.displayName ?? existing?.displayName ?? null,
    summary: content?.config.description ?? existing?.summary ?? null,
    supportedVariants: eventType === 'wedding'
      ? [...WEDDING_INVITATION_THEME_KEYS]
      : variantKeys.length ? variantKeys : existing?.supportedVariants ?? [],
    published: registry?.published ?? existing?.published ?? true,
    defaultTheme:
      registry?.defaultTheme ??
      existing?.defaultTheme ??
      pickDefaultThemeFromContent(content) ??
      DEFAULT_INVITATION_THEME,
    featureFlags:
      (content?.config.features
        ? (stripUndefinedDeep(content.config.features) as Record<string, unknown>)
        : null) ??
      existing?.featureFlags ??
      {},
    commentCount: existing?.commentCount ?? null,
    ticketCount: existing?.ticketCount ?? null,
    ticketBalance: existing?.ticketBalance ?? existing?.ticketCount ?? null,
    security: existing?.security ?? null,
    visibility: {
      published: registry?.published ?? existing?.visibility?.published ?? existing?.published ?? true,
      displayStartAt:
        displayPeriod?.startDate ??
        existing?.visibility?.displayStartAt ??
        existing?.displayPeriod?.startDate ??
        null,
      displayEndAt:
        displayPeriod?.endDate ??
        existing?.visibility?.displayEndAt ??
        existing?.displayPeriod?.endDate ??
        null,
    },
    displayPeriod:
      displayPeriod || existing?.displayPeriod
        ? {
            isActive: displayPeriod?.isActive ?? existing?.displayPeriod?.isActive ?? false,
            startDate: displayPeriod?.startDate ?? existing?.displayPeriod?.startDate ?? null,
            endDate: displayPeriod?.endDate ?? existing?.displayPeriod?.endDate ?? null,
          }
        : null,
    hasCustomContent:
      registry?.hasCustomConfig ?? existing?.hasCustomContent ?? Boolean(content),
    createdAt:
      existing?.createdAt ??
      registry?.createdAt ??
      content?.createdAt ??
      displayPeriod?.createdAt ??
      now,
    updatedAt:
      maxDate(
        now,
        existing?.updatedAt,
        registry?.updatedAt,
        content?.updatedAt,
        displayPeriod?.updatedAt
      ) ?? now,
    lastSavedAt: content?.updatedAt ?? existing?.lastSavedAt ?? null,
    version: (existing?.version ?? 0) + 1,
    migratedFromPageSlug: existing?.migratedFromPageSlug ?? pageSlug,
  } satisfies EventSummaryRecord;
}

async function findEventSummaryById(
  eventId: string,
  fallbackSlug?: string | null
): Promise<EventSummaryRecord | null> {
  const db = getServerFirestore();
  if (!db) {
    return null;
  }

  const snapshot = await db.collection(EVENTS_COLLECTION).doc(eventId).get();
  if (!snapshot.exists) {
    return null;
  }

  return normalizeEventSummaryRecord(snapshot.id, snapshot.data() ?? {}, fallbackSlug);
}

export async function findStoredEventSummaryById(
  eventId: string,
  fallbackSlug?: string | null
) {
  return findEventSummaryById(eventId, fallbackSlug);
}

async function findEventSummaryBySlugQuery(pageSlug: string) {
  const db = getServerFirestore();
  if (!db) {
    return null;
  }

  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .where('slug', '==', pageSlug)
    .limit(1)
    .get();
  const matched = snapshot.docs[0] ?? null;
  if (!matched) {
    return null;
  }

  return normalizeEventSummaryRecord(matched.id, matched.data() ?? {}, pageSlug);
}

export async function listStoredEventSummaries(ownerUid?: string) {
  const db = getServerFirestore();
  if (!db) {
    return [];
  }

  const collection = db.collection(EVENTS_COLLECTION);
  const snapshot = await (ownerUid === undefined
    ? collection
    : collection.where('ownerUid', '==', ownerUid.trim())).get();
  return snapshot.docs
    .map((docSnapshot) =>
      normalizeEventSummaryRecord(docSnapshot.id, docSnapshot.data() ?? {})
    )
    .filter((record): record is EventSummaryRecord => Boolean(record?.slug))
    .sort((left, right) => {
      const rightTime = right.updatedAt?.getTime() ?? 0;
      const leftTime = left.updatedAt?.getTime() ?? 0;
      return rightTime - leftTime;
    });
}

export async function findEventSlugIndexBySlug(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const db = getServerFirestore();
  if (!db) {
    return null;
  }

  const snapshot = await db
    .collection(EVENT_SLUG_INDEX_COLLECTION)
    .doc(normalizedPageSlug)
    .get();
  if (!snapshot.exists) {
    return null;
  }

  return normalizeEventSlugIndexRecord(snapshot.id, snapshot.data() ?? {});
}

async function findRepairableEventSummaryBySlug(pageSlug: string) {
  const summaryBySlug = await findEventSummaryBySlugQuery(pageSlug);
  if (summaryBySlug) {
    return summaryBySlug;
  }

  const derivedSummary = await findEventSummaryById(
    buildInitialEventIdFromSlug(pageSlug),
    pageSlug
  );
  if (!derivedSummary) {
    return null;
  }

  if (
    derivedSummary.slug === pageSlug ||
    derivedSummary.migratedFromPageSlug === pageSlug
  ) {
    return derivedSummary;
  }

  return null;
}

export async function syncEventSlugIndexRecord(input: {
  slug: string;
  eventId: string;
  eventType?: string | null;
  status?: EventSlugIndexStatus;
  targetSlug?: string | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}) {
  const normalizedPageSlug = normalizePageSlug(input.slug);
  const normalizedEventId = input.eventId.trim();
  if (!normalizedPageSlug || !normalizedEventId) {
    throw new Error('Valid slug and event id are required to sync event slug index.');
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const existingRecord = await findEventSlugIndexBySlug(normalizedPageSlug);
  assertEventSlugIndexOwnership({
    slug: normalizedPageSlug,
    nextEventId: normalizedEventId,
    existingRecord,
  });

  const now = input.updatedAt ?? new Date();
  const nextStatus = input.status ?? existingRecord?.status ?? 'active';
  const normalizedTargetSlug = normalizePageSlug(input.targetSlug ?? '');
  if (nextStatus === 'redirect' && !normalizedTargetSlug && !existingRecord?.targetSlug) {
    throw new Error('Target slug is required for redirect slug index records.');
  }

  const nextRecord = {
    slug: normalizedPageSlug,
    eventId: normalizedEventId,
    eventType: normalizeEventTypeKey(input.eventType, DEFAULT_EVENT_TYPE),
    status: nextStatus,
    targetSlug:
      normalizedTargetSlug ||
      (nextStatus === 'redirect' ? existingRecord?.targetSlug ?? null : null),
    createdAt: existingRecord?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
  } satisfies EventSlugIndexRecord & { eventType: string };

  await db
    .collection(EVENT_SLUG_INDEX_COLLECTION)
    .doc(normalizedPageSlug)
    .set(nextRecord, { merge: true });

  return {
    slug: nextRecord.slug,
    eventId: nextRecord.eventId,
    eventType: nextRecord.eventType,
    status: nextRecord.status,
    targetSlug: nextRecord.targetSlug,
    createdAt: nextRecord.createdAt,
    updatedAt: nextRecord.updatedAt,
  } satisfies EventSlugIndexRecord;
}

async function ensureSlugIndexWriteAllowed(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('Valid page slug is required.');
  }

  const resolvedEvent = await resolveStoredEventBySlug(normalizedPageSlug);
  const nextEventId =
    resolvedEvent?.summary.eventId ?? buildInitialEventIdFromSlug(normalizedPageSlug);
  const existingRecord =
    resolvedEvent?.slugIndex ?? (await findEventSlugIndexBySlug(normalizedPageSlug));

  assertEventSlugIndexOwnership({
    slug: normalizedPageSlug,
    nextEventId,
    existingRecord,
  });

  return {
    normalizedPageSlug,
    eventId: nextEventId,
    resolvedEvent,
  };
}

async function repairEventSlugIndexBySlug(
  pageSlug: string
): Promise<ResolvedEventRecord | null> {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const summary = await findRepairableEventSummaryBySlug(normalizedPageSlug);
  if (!summary) {
    return null;
  }

  const slugIndex = await syncEventSlugIndexRecord({
    slug: normalizedPageSlug,
    eventId: summary.eventId,
    eventType: summary.eventType,
    status: 'active',
    targetSlug: null,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
  });

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex,
    summary,
  };
}

async function resolveStoredEventBySlugInternal(
  pageSlug: string,
  visited: Set<string>
): Promise<ResolvedEventRecord | null> {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug || visited.has(normalizedPageSlug)) {
    return null;
  }

  visited.add(normalizedPageSlug);

  const slugIndex = await findEventSlugIndexBySlug(normalizedPageSlug);
  if (!slugIndex) {
    return repairEventSlugIndexBySlug(normalizedPageSlug);
  }

  if (
    slugIndex.status === 'redirect' &&
    slugIndex.targetSlug &&
    slugIndex.targetSlug !== normalizedPageSlug
  ) {
    return resolveStoredEventBySlugInternal(slugIndex.targetSlug, visited);
  }

  if (!isReservedEventSlugIndexStatus(slugIndex.status)) {
    return null;
  }

  const summary = await findEventSummaryById(slugIndex.eventId, slugIndex.slug);
  if (!summary) {
    return null;
  }

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex,
    summary,
  };
}

export async function resolveStoredEventBySlug(pageSlug: string) {
  return resolveStoredEventBySlugInternal(pageSlug, new Set<string>());
}

export async function resolveEventIdBySlug(pageSlug: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  return resolvedEvent?.summary.eventId ?? null;
}

async function fetchEventContentBySlug(pageSlug: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    return null;
  }

  const db = getServerFirestore();
  if (!db) {
    return null;
  }

  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .doc(resolvedEvent.summary.eventId)
    .collection(EVENT_CONTENT_COLLECTION)
    .doc(EVENT_CURRENT_CONTENT_DOC)
    .get();
  if (!snapshot.exists) {
    return null;
  }

  return buildInvitationPageConfigRecordFromEventContent(
    resolvedEvent.summary,
    snapshot.data() ?? {}
  );
}

async function fetchEventRegistryBySlug(pageSlug: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  return resolvedEvent
    ? buildInvitationPageRegistryRecordFromEventSummary(resolvedEvent.summary)
    : null;
}

async function fetchEventDisplayPeriodBySlug(pageSlug: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  return resolvedEvent
    ? buildInvitationPageDisplayPeriodRecordFromEventSummary(resolvedEvent.summary)
    : null;
}

async function writeEventSummaryMirror(
  transaction: Transaction,
  summary: EventSummaryRecord,
  now: Date
) {
  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  transaction.set(
      db.collection(EVENTS_COLLECTION).doc(summary.eventId),
      {
        eventId: summary.eventId,
        eventType: summary.eventType,
        slug: summary.slug,
        status: summary.status ?? 'active',
        ownerUid: summary.ownerUid,
        ownerEmail: summary.ownerEmail,
        ownerDisplayName: summary.ownerDisplayName,
        title: summary.title,
        displayName: summary.displayName,
        summary: summary.summary,
        published: summary.published,
        defaultTheme: summary.defaultTheme,
        supportedVariants: summary.supportedVariants,
        featureFlags: summary.featureFlags,
        stats: {
          commentCount: summary.commentCount,
          ticketCount: summary.ticketCount,
          ticketBalance: summary.ticketBalance ?? summary.ticketCount,
        },
        security: summary.security,
        visibility: {
          published: summary.visibility?.published ?? summary.published,
          displayStartAt:
            summary.visibility?.displayStartAt ?? summary.displayPeriod?.startDate ?? null,
          displayEndAt:
            summary.visibility?.displayEndAt ?? summary.displayPeriod?.endDate ?? null,
        },
        displayPeriod: summary.displayPeriod
          ? {
              isActive: summary.displayPeriod.isActive,
              startDate: summary.displayPeriod.startDate,
              endDate: summary.displayPeriod.endDate,
            }
          : null,
        hasCustomConfig: summary.hasCustomContent,
        hasCustomContent: summary.hasCustomContent,
        createdAt: summary.createdAt ?? now,
        updatedAt: summary.updatedAt ?? now,
        lastSavedAt: summary.lastSavedAt,
        version: summary.version ?? 1,
        migratedFromPageSlug: summary.migratedFromPageSlug ?? summary.slug,
      },
      { merge: true }
    );

}

async function writeEventContentMirror(
  transaction: Transaction,
  eventSummary: EventSummaryRecord,
  contentRecord: StoredInvitationPageConfigRecord,
  now: Date
) {
  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  transaction.set(
    db.collection(EVENTS_COLLECTION).doc(eventSummary.eventId)
      .collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC),
      {
        version: contentRecord.version,
        schemaVersion: 1,
        eventType: eventSummary.eventType,
        slug: eventSummary.slug,
        content: stripUndefinedDeep(contentRecord.config),
        themeState: {
          defaultTheme: eventSummary.defaultTheme,
          variants: stripUndefinedDeep(contentRecord.config.variants ?? {}),
        },
        productTier: contentRecord.config.productTier ?? null,
        featureFlags: stripUndefinedDeep(contentRecord.config.features ?? {}),
        seedSourceSlug: contentRecord.seedSourceSlug,
        createdAt: contentRecord.createdAt ?? now,
        updatedAt: contentRecord.updatedAt ?? now,
      },
      { merge: true }
    );
}

// The caller commits the order and the ownership invite in this same transaction.
// Do not use slug repair or upsert here. Even an orphaned document reserves the address.
export async function stageNewSalesInvitation(
  transaction: Transaction, config: InvitationPageSeed, now: Date, endDate: Date
) {
  const db = getServerFirestore();
  if (!db) throw new Error('Server Firestore is not available.');
  const { slug } = config;
  const eventId = buildInitialEventIdFromSlug(slug);
  const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);
  const contentRef = eventRef.collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC);
  const indexRef = db.collection(EVENT_SLUG_INDEX_COLLECTION).doc(slug);
  const snapshots = await transaction.getAll(eventRef, contentRef, indexRef);
  if (snapshots.some(snapshot => snapshot.exists)) {
    throw Object.assign(new Error('발급 주소가 겹쳤습니다. 다시 시도해 주세요.'), { status: 409 });
  }
  const content = { slug, config, version: 1, createdAt: now, updatedAt: now, seedSourceSlug: null };
  const summary = buildEventSummaryFromRepositoryState({
    pageSlug: slug, eventId, now, content,
    registry: {
      docId: slug, pageSlug: slug, published: false, defaultTheme: DEFAULT_INVITATION_THEME,
      hasCustomConfig: true, createdAt: now, updatedAt: now,
    },
    displayPeriod: {
      docId: slug, pageSlug: slug, isActive: true, startDate: now, endDate, createdAt: now, updatedAt: now,
    },
  });
  if (!summary) throw new Error('Failed to prepare private invitation.');
  const title = '새 청첩장 · ' + slug.slice(-6);
  await writeEventSummaryMirror(transaction, { ...summary, title, displayName: title }, now);
  transaction.set(eventRef, { salesIssued: true }, { merge: true });
  await writeEventContentMirror(transaction, summary, content, now);
  transaction.create(indexRef, {
    slug, eventId, eventType: 'wedding', status: 'active', targetSlug: null, createdAt: now, updatedAt: now,
  });
  return eventRef;
}

export async function ensureEventMirrorBySlug(
  pageSlug: string,
  options: EnsureEventMirrorOptions = {}
) {
  const slugGuard = await ensureSlugIndexWriteAllowed(pageSlug);
  const normalizedPageSlug = slugGuard.normalizedPageSlug;
  const existingEvent = slugGuard.resolvedEvent;
  const eventId = slugGuard.eventId;
  const now = options.now ?? new Date();

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }
  // Re-read inside the transaction so content saves cannot restore an earlier
  // owner, ticket balance, or display period after another operation commits.
  const summary = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(db.collection(EVENTS_COLLECTION).doc(eventId));
    if (existingEvent && !snapshot.exists) {
      throw Object.assign(new Error('청첩장을 찾을 수 없습니다.'), { status: 404 });
    }
    const current = snapshot.exists
      ? normalizeEventSummaryRecord(snapshot.id, snapshot.data() ?? {}, normalizedPageSlug)
      : null;
    if (isEventDeletionBlockingAccess(current?.deletion)) {
      throw Object.assign(new Error('현재 이용할 수 없는 청첩장입니다.'), { status: 409 });
    }
    const nextSummary = buildEventSummaryFromRepositoryState({
      pageSlug: normalizedPageSlug,
      eventId,
      existing: current,
      registry: options.registry,
      content: options.content,
      displayPeriod: options.displayPeriod,
      forceCreate: options.forceCreate,
      now,
    });
    if (nextSummary) {
      await writeEventSummaryMirror(transaction, nextSummary, now);
    }
    return nextSummary;
  });
  if (!summary) {
    return existingEvent;
  }

  await syncEventSlugIndexRecord({
    slug: summary.slug,
    eventId: summary.eventId,
    eventType: summary.eventType,
    status: 'active',
    targetSlug: null,
    createdAt: existingEvent?.slugIndex?.createdAt ?? now,
    updatedAt: now,
  });

  return {
    requestedSlug: normalizedPageSlug,
    slugIndex:
      (await findEventSlugIndexBySlug(summary.slug)) ??
      ({
        slug: summary.slug,
        eventId: summary.eventId,
        eventType: summary.eventType,
        status: 'active',
        targetSlug: null,
        createdAt: existingEvent?.slugIndex?.createdAt ?? now,
        updatedAt: now,
      } satisfies EventSlugIndexRecord),
    summary,
  } satisfies ResolvedEventRecord;
}

export class EventOwnerAssignmentError extends Error {
  constructor(public readonly status: 404 | 409, message: string) {
    super(message);
    this.name = 'EventOwnerAssignmentError';
  }
}

export async function assignEventOwnerBySlug(input: {
  pageSlug: string;
  ownerUid: string;
  ownerEmail?: string | null;
  ownerDisplayName?: string | null;
}) {
  const normalizedPageSlug = normalizePageSlug(input.pageSlug);
  const normalizedOwnerUid = input.ownerUid.trim();
  if (!normalizedPageSlug || !normalizedOwnerUid) {
    throw new Error('Valid page slug and owner uid are required.');
  }

  const mirroredEvent = await ensureEventMirrorBySlug(normalizedPageSlug, {
    forceCreate: true,
    now: new Date(),
  });
  if (!mirroredEvent) {
    throw new Error('Failed to resolve the event for owner assignment.');
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const now = new Date();
  const eventRef = db.collection(EVENTS_COLLECTION).doc(mirroredEvent.summary.eventId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(eventRef);
    if (!snapshot.exists) {
      throw new EventOwnerAssignmentError(404, '청첩장을 찾을 수 없습니다.');
    }
    const current = normalizeEventSummaryRecord(
      snapshot.id, snapshot.data() ?? {}, normalizedPageSlug
    );
    if (isEventDeletionBlockingAccess(current?.deletion)) {
      throw new EventOwnerAssignmentError(409, '현재 이용할 수 없는 청첩장입니다.');
    }
    if (current?.ownerUid && current.ownerUid !== normalizedOwnerUid) {
      throw new EventOwnerAssignmentError(
        409,
        '이미 다른 고객 계정에 연결된 청첩장입니다. 먼저 연결을 해제해 주세요.'
      );
    }

    transaction.set(
      eventRef,
      {
        ownerUid: normalizedOwnerUid,
        ownerEmail: input.ownerEmail?.trim() || null,
        ownerDisplayName: input.ownerDisplayName?.trim() || null,
        ...(current?.ownerUid !== normalizedOwnerUid ? { publicationReview: null } : {}),
        updatedAt: now,
      },
      { merge: true }
    );
  });

  const updatedSummary = await findStoredEventSummaryById(
    mirroredEvent.summary.eventId,
    mirroredEvent.summary.slug
  );
  if (!updatedSummary) {
    throw new Error('Failed to reload the event after owner assignment.');
  }

  return {
    requestedSlug: mirroredEvent.requestedSlug,
    slugIndex: mirroredEvent.slugIndex,
    summary: updatedSummary,
  } satisfies ResolvedEventRecord;
}

export async function clearEventOwnerBySlug(pageSlug: string) {
  const normalizedPageSlug = normalizePageSlug(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('Valid page slug is required.');
  }

  const mirroredEvent = await ensureEventMirrorBySlug(normalizedPageSlug, {
    forceCreate: true,
    now: new Date(),
  });
  if (!mirroredEvent) {
    throw new Error('Failed to resolve the event for owner removal.');
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const now = new Date();
  await db
    .collection(EVENTS_COLLECTION)
    .doc(mirroredEvent.summary.eventId)
    .set(
      {
        ownerUid: null,
        ownerEmail: null,
        ownerDisplayName: null,
        publicationReview: null,
        defaultToPublic: false,
        updatedAt: now,
      },
      { merge: true }
    );

  const updatedSummary = await findStoredEventSummaryById(
    mirroredEvent.summary.eventId,
    mirroredEvent.summary.slug
  );
  if (!updatedSummary) {
    throw new Error('Failed to reload the event after owner removal.');
  }

  return {
    requestedSlug: mirroredEvent.requestedSlug,
    slugIndex: mirroredEvent.slugIndex,
    summary: updatedSummary,
  } satisfies ResolvedEventRecord;
}

export const firestoreEventRepository: EventRepository = {
  isAvailable() {
    return Boolean(getServerFirestore());
  },

  async isSlugTaken(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) {
      return false;
    }

    return Boolean(await resolveStoredEventBySlug(normalizedPageSlug));
  },

  async listSummaries() {
    return listStoredEventSummaries();
  },

  async findRegistryBySlug(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) {
      return null;
    }

    return fetchEventRegistryBySlug(normalizedPageSlug);
  },

  async findContentBySlug(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) {
      return null;
    }

    return fetchEventContentBySlug(normalizedPageSlug);
  },

  async findEditableBySlug(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) return null;
    const resolvedEvent = await resolveStoredEventBySlug(normalizedPageSlug);
    const db = getServerFirestore();
    if (!db || !resolvedEvent) return null;
    const eventRef = db.collection(EVENTS_COLLECTION).doc(resolvedEvent.summary.eventId);
    const contentRef = eventRef.collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC);
    return db.runTransaction(async (transaction) => {
      const [eventSnapshot, contentSnapshot] = await Promise.all([
        transaction.get(eventRef), transaction.get(contentRef),
      ]);
      if (!eventSnapshot.exists) return null;
      const summary = normalizeEventSummaryRecord(
        eventSnapshot.id, eventSnapshot.data() ?? {}, normalizedPageSlug
      );
      if (!summary) return null;
      return {
        registry: buildInvitationPageRegistryRecordFromEventSummary(summary),
        defaultToPublic: !summary.published && !summary.billingAccessHeld && !summary.publicationReview &&
          summary.eventType === 'wedding' && eventSnapshot.data()?.defaultToPublic === true,
        content: contentSnapshot.exists
          ? buildInvitationPageConfigRecordFromEventContent(summary, contentSnapshot.data() ?? {})
          : null,
      };
    });
  },

  async findDisplayPeriodBySlug(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) {
      return null;
    }

    return fetchEventDisplayPeriodBySlug(normalizedPageSlug);
  },

  async upsertRegistryBySlug(pageSlug, payload) {
    const slugGuard = await ensureSlugIndexWriteAllowed(pageSlug);
    const normalizedPageSlug = slugGuard.normalizedPageSlug;
    if (!getServerFirestore()) {
      throw new Error('데이터 저장소 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }

    const existing = await fetchEventRegistryBySlug(normalizedPageSlug);
    const now = new Date();
    const nextRegistry: InvitationPageRegistryRecord = {
      docId: normalizedPageSlug,
      pageSlug: normalizedPageSlug,
      published: payload.published ?? existing?.published ?? true,
      defaultTheme: payload.defaultTheme ?? existing?.defaultTheme ?? DEFAULT_INVITATION_THEME,
      hasCustomConfig: payload.hasCustomConfig ?? existing?.hasCustomConfig ?? false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await ensureEventMirrorBySlug(normalizedPageSlug, {
      registry: nextRegistry,
      forceCreate: true,
      now,
    });
  },

  async upsertDisplayPeriodBySlug(pageSlug, payload) {
    const slugGuard = await ensureSlugIndexWriteAllowed(pageSlug);
    const normalizedPageSlug = slugGuard.normalizedPageSlug;
    if (payload.isActive && (!payload.startDate || !payload.endDate)) {
      throw new Error('Display period dates are required.');
    }

    if (!getServerFirestore()) {
      throw new Error('데이터 저장소 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }

    const existing = await fetchEventDisplayPeriodBySlug(normalizedPageSlug);
    const now = new Date();
    const nextDisplayPeriod: InvitationPageDisplayPeriodRecord = {
      docId: normalizedPageSlug,
      pageSlug: normalizedPageSlug,
      isActive: payload.isActive,
      startDate: payload.isActive ? payload.startDate : null,
      endDate: payload.isActive ? payload.endDate : null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await ensureEventMirrorBySlug(normalizedPageSlug, {
      displayPeriod: nextDisplayPeriod,
      forceCreate: true,
      now,
    });
  },

  async setPublicationBySlug(pageSlug, input) {
    const { normalizedPageSlug, eventId, resolvedEvent } = await ensureSlugIndexWriteAllowed(pageSlug);
    const db = getServerFirestore();
    if (!db) throw new Error('Server Firestore is not available.');
    const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);
    const contentRef = eventRef.collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC);
    const indexRef = db.collection(EVENT_SLUG_INDEX_COLLECTION).doc(normalizedPageSlug);
    await db.runTransaction(async (transaction) => {
      const [eventSnapshot, contentSnapshot, indexSnapshot] = await Promise.all([
        transaction.get(eventRef), transaction.get(contentRef), transaction.get(indexRef),
      ]);
      const current = eventSnapshot.exists
        ? normalizeEventSummaryRecord(eventSnapshot.id, eventSnapshot.data() ?? {}, normalizedPageSlug)
        : null;
      if (!current && (resolvedEvent || !input.sample)) {
        throw Object.assign(new Error('청첩장을 찾을 수 없습니다.'), { status: 404 });
      }
      if (isEventDeletionBlockingAccess(current?.deletion)) {
        throw Object.assign(new Error('현재 이용할 수 없는 청첩장입니다.'), { status: 409 });
      }
      const index = indexSnapshot.exists
        ? normalizeEventSlugIndexRecord(indexSnapshot.id, indexSnapshot.data() ?? {}) : null;
      assertEventSlugIndexOwnership({ slug: normalizedPageSlug, nextEventId: eventId, existingRecord: index });
      const stored = contentSnapshot.data() ?? {};
      const version = readInvitationContentVersion(stored.version);
      if (input.expectedVersion !== undefined && input.expectedVersion !== version) {
        throw new InvitationVersionConflictError(version);
      }
      const settings = input.settings;
      if (settings) {
        const { expected } = settings;
        if (!current || current.slug !== normalizedPageSlug || current.eventId !== eventId ||
            !index || index.eventId !== eventId || index.slug !== normalizedPageSlug ||
            (indexSnapshot.data()?.status ?? 'active') !== 'active' ||
            current.published !== expected.published ||
            (current.displayPeriod?.isActive ?? false) !== expected.enabled ||
            (current.displayPeriod?.startDate?.getTime() ?? null) !== expected.startAt ||
            (current.displayPeriod?.endDate?.getTime() ?? null) !== expected.endAt) {
          throw Object.assign(new Error('공개 설정이나 노출 기간이 변경되었습니다. 최신 설정을 다시 확인해 주세요.'), { status: 409 });
        }
        if (current.billingAccessHeld) {
          throw Object.assign(new Error('환불 검토로 이용이 보류되었습니다. 운영 홈에서 확인해 주세요.'), { status: 409 });
        }
      }
      const review = current && getInvitationPublicationReviewState(current, version);
      if (current?.salesIssued && !current.published && input.published === true &&
          (!input.requireReviewMatch || review?.status !== 'pending' || input.expectedVersion !== version ||
            input.expectedReviewRequestedAt !== review.requestedAt || input.restoreSample)) {
        throw Object.assign(new Error('고객이 최신 내용으로 검토 요청을 보낸 뒤 관리자 화면에서 승인해 주세요.'), { status: 409 });
      }
      if (input.expectedReviewRequestedAt !== undefined ||
          (input.published === true && input.requireReviewMatch && review)) {
        if (!review || review.requestedAt !== input.expectedReviewRequestedAt) {
          throw Object.assign(new Error('검토 요청이 변경되었습니다. 최신 내용을 다시 확인해 주세요.'), { status: 409 });
        }
      }

      if (current?.billingAccessHeld && input.published === true) {
        throw Object.assign(new Error('환불 검토로 공개 이용이 보류되었습니다. 관리자에게 문의해 주세요.'), { status: 409 });
      }
      const published = input.published ?? current?.published ?? Boolean(input.sample);
      const hasCustomContent = !input.restoreSample && (current?.hasCustomContent ?? contentSnapshot.exists);
      if (published && current?.published !== true) {
        const storedConfig = contentSnapshot.exists
          ? readEventContentFields(stored) as unknown as InvitationPageSeed
          : null;
        const config = hasCustomContent || !input.sample ? storedConfig : input.sample;
        assertPublicationAllowed(config ?? null, current?.eventType, input.allowFirstPublication);
      }

      const now = new Date();
      if (settings) {
        // One merge after all checks. A period-only change must not consume a first-publication choice,
        // clear a review request or rewrite the editor's content version, theme or ownership.
        const period = settings.period;
        const publicationChanged = published !== settings.expected.published;
        if (!publicationChanged && !period) return;
        const startDate = period && period.startAt !== null ? new Date(period.startAt) : null;
        const endDate = period && period.endAt !== null ? new Date(period.endAt) : null;
        transaction.set(eventRef, {
          updatedAt: now,
          ...(publicationChanged ? { published } : {}),
          ...(publicationChanged && eventSnapshot.data()?.defaultToPublic === true ? { defaultToPublic: false } : {}),
          ...(publicationChanged && published ? { publicationReview: null } : {}),
          ...(period ? { displayPeriod: { isActive: period.enabled, startDate, endDate } } : {}),
          visibility: {
            ...(publicationChanged ? { published } : {}),
            ...(period ? { displayStartAt: startDate, displayEndAt: endDate } : {}),
          },
        }, { merge: true });
        return;
      }
      const summary = buildEventSummaryFromRepositoryState({
        pageSlug: normalizedPageSlug, eventId, existing: current, forceCreate: true, now,
        registry: {
          docId: normalizedPageSlug, pageSlug: normalizedPageSlug, published,
          defaultTheme: input.defaultTheme ?? current?.defaultTheme ?? DEFAULT_INVITATION_THEME,
          hasCustomConfig: hasCustomContent,
          createdAt: current?.createdAt ?? now, updatedAt: now,
        },
      });
      if (!summary) throw new Error('Failed to build event publication summary.');
      await writeEventSummaryMirror(transaction, summary, now);
      if ((published && current?.published !== true) || input.restoreSample) {
        transaction.set(eventRef, { publicationReview: null }, { merge: true });
      }
      if (eventSnapshot.data()?.defaultToPublic === true && (input.published !== undefined || input.restoreSample)) {
        transaction.set(eventRef, { defaultToPublic: false }, { merge: true });
      }
      if (!index) {
        transaction.set(indexRef, {
          slug: normalizedPageSlug, eventId, eventType: summary.eventType,
          status: 'active', targetSlug: null, createdAt: now, updatedAt: now,
        }, { merge: true });
      }
    });
  },

  async saveContentBySlug(input) {
    const expectedVersion = requireInvitationContentVersion(input.expectedVersion);
    const slugGuard = await ensureSlugIndexWriteAllowed(input.slug);
    const normalizedPageSlug = slugGuard.normalizedPageSlug;
    const db = getServerFirestore();
    if (!db) {
      throw new Error('데이터 저장소 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    const now = input.updatedAt ?? new Date();
    const eventRef = db.collection(EVENTS_COLLECTION).doc(slugGuard.eventId);
    const contentRef = eventRef.collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC);
    const indexRef = db.collection(EVENT_SLUG_INDEX_COLLECTION).doc(normalizedPageSlug);
    return db.runTransaction(async (transaction) => {
      const [eventSnapshot, contentSnapshot, indexSnapshot] = await Promise.all([
        transaction.get(eventRef), transaction.get(contentRef), transaction.get(indexRef),
      ]);
      if (slugGuard.resolvedEvent && !eventSnapshot.exists) {
        throw Object.assign(new Error('청첩장을 찾을 수 없습니다.'), { status: 404 });
      }
      const current = eventSnapshot.exists
        ? normalizeEventSummaryRecord(eventSnapshot.id, eventSnapshot.data() ?? {}, normalizedPageSlug)
        : null;
      if (isEventDeletionBlockingAccess(current?.deletion)) {
        throw Object.assign(new Error('현재 이용할 수 없는 청첩장입니다.'), { status: 409 });
      }
      const isCustomerSave = input.customerOwnerUid !== undefined;
      if (isCustomerSave && (!input.customerOwnerUid?.trim() || current?.ownerUid?.trim() !== input.customerOwnerUid.trim())) {
        throw new CustomerEventClaimError(403, 'different-owner', '로그인한 계정에 연결된 청첩장만 저장할 수 있습니다.');
      }
      const index = indexSnapshot.exists
        ? normalizeEventSlugIndexRecord(indexSnapshot.id, indexSnapshot.data() ?? {}) : null;
      assertEventSlugIndexOwnership({ slug: normalizedPageSlug, nextEventId: slugGuard.eventId, existingRecord: index });
      const stored = contentSnapshot.data() ?? {};
      const currentVersion = readInvitationContentVersion(stored.version);
      if (currentVersion !== expectedVersion) throw new InvitationVersionConflictError(currentVersion);
      const currentContent = isCustomerSave && current
        ? buildInvitationPageConfigRecordFromEventContent(current, stored) : null;
      if (isCustomerSave && !currentContent) {
        throw new CustomerEventClaimError(404, 'missing', '저장된 청첩장 데이터를 찾을 수 없습니다.');
      }
      const trustedConfig = currentContent
        ? buildServerTrustedMobileInvitationPageConfigForSave(input.config, currentContent.config)
        : input.config;
      const storedFields = readEventContentFields(stored);
      const eventType = current?.eventType ?? normalizeEventTypeKey(
        storedFields.eventType ?? stored.eventType, trustedConfig.eventType
      );
      const eventConfig = prepareInvitationIntroForSave(
        { ...trustedConfig, eventType },
        input.publicationConfig ?? input.config,
        current || contentSnapshot.exists ? storedFields : null
      );
      const contentConfig = preserveWeddingDesignAccess(
        preserveWeddingThemeOverrides(eventConfig, storedFields.pageData as InvitationPageSeed['pageData']),
        contentSnapshot.exists ? storedFields.weddingDesignAccess : 'six-designs'
      );
      const nextContent: StoredInvitationPageConfigRecord = {
        slug: normalizedPageSlug,
        config: contentConfig,
        version: currentVersion + 1,
        createdAt: stored.createdAt ?? input.createdAt ?? now, updatedAt: now,
        seedSourceSlug: input.seedSourceSlug?.trim() || stored.seedSourceSlug || null,
      };
      if (current?.billingAccessHeld && (input.published === true || input.requestPublicationReview === true)) {
        throw Object.assign(new Error('환불 검토로 공개 이용이 보류되었습니다. 관리자에게 문의해 주세요.'), { status: 409 });
      }
      const published = (isCustomerSave ? current?.published : input.published) ?? current?.published ?? true;
      const firstPublication = published && current?.published !== true;
      if (firstPublication) {
        if (current?.salesIssued) {
          throw Object.assign(new Error('판매용 청첩장은 고객의 검토 요청 후 관리자 상세에서 공개해 주세요.'), { status: 409 });
        }
        if (input.requireSeparatePublicationReview && current &&
            getInvitationPublicationReviewState(current, currentVersion)) {
          throw Object.assign(
            new Error('고객의 검토 요청이 있습니다. 관리자 상세에서 최신 내용을 미리 본 뒤 공개해 주세요.'),
            { status: 409 }
          );
        }
        assertPublicationAllowed(input.publicationConfig ?? input.config, current?.eventType, input.allowFirstPublication);
      }
      const requestReview = isCustomerSave && input.requestPublicationReview === true && !published;
      if (requestReview) {
        assertInvitationReadyForPublication(input.publicationConfig ?? nextContent.config, current?.eventType);
      }
      const summary = buildEventSummaryFromRepositoryState({
        pageSlug: normalizedPageSlug, eventId: slugGuard.eventId, existing: current,
        content: nextContent, forceCreate: true, now,
        registry: {
          docId: normalizedPageSlug, pageSlug: normalizedPageSlug,
          published,
          defaultTheme: resolveContentDefaultTheme(
            contentConfig, isCustomerSave ? undefined : input.defaultTheme, current?.defaultTheme
          ),
          hasCustomConfig: true, createdAt: current?.createdAt ?? now, updatedAt: now,
        },
      });
      if (!summary) throw new Error('Failed to build event content summary.');
      await writeEventSummaryMirror(transaction, summary, now);
      // Only creation can set this editor preference. A content-only save leaves it
      // alone, and an explicit choice (including staying private) consumes it.
      if (!eventSnapshot.exists && !contentSnapshot.exists && !published && eventType === 'wedding' && input.defaultToPublic) {
        transaction.set(eventRef, { defaultToPublic: true }, { merge: true });
      } else if (eventSnapshot.data()?.defaultToPublic === true && (input.published !== undefined || requestReview)) {
        transaction.set(eventRef, { defaultToPublic: false }, { merge: true });
      }
      if (requestReview) {
        transaction.set(eventRef, {
          publicationReview: {
            requestedByUid: input.customerOwnerUid!.trim(),
            requestedContentVersion: nextContent.version,
            requestedAt: now,
          },
        }, { merge: true });
      } else if (firstPublication) {
        transaction.set(eventRef, { publicationReview: null }, { merge: true });
      }
      await writeEventContentMirror(transaction, summary, nextContent, now);
      transaction.set(indexRef, {
        slug: normalizedPageSlug, eventId: summary.eventId, eventType: summary.eventType,
        status: 'active', targetSlug: null, createdAt: index?.createdAt ?? now, updatedAt: now,
      }, { merge: true });
      return nextContent.version;
    });
  },

  async assignOwnerBySlug(input) {
    return assignEventOwnerBySlug(input);
  },

  async clearOwnerBySlug(pageSlug) {
    return clearEventOwnerBySlug(pageSlug);
  },
};
