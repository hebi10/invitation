import 'server-only';
import { FieldPath, Timestamp, type DocumentSnapshot } from 'firebase-admin/firestore';
import { decodeCommentCursor, encodeCommentCursor, paginateLegacyComments, readPublicCommentPage, type CommentPage, type CommentPageRequest } from '@/lib/guestbookPagination';

import { getServerFirestore } from '../firebaseAdmin';
import { buildEventCommentRecordFromEventDoc, normalizeEventSummaryRecord } from './eventReadThroughDtos';
import { isEventDeletionBlockingAccess } from '../eventDeletionPolicy';
import { CustomerEventClaimError } from '../customerEventClaimPolicy';
import {
  buildGuestbookCommentStatusPatch,
  isGuestbookCommentPendingPurge,
  readGuestbookCommentScheduledDeleteAt,
  readGuestbookCommentStatus,
  type GuestbookCommentAction,
} from '@/lib/guestbookComments';
import {
  EVENTS_COLLECTION,
  EVENT_SLUG_INDEX_COLLECTION,
  resolveStoredEventBySlug,
} from './eventRepository';

const COMMENTS_COLLECTION = 'comments';
type CommentTarget = { eventId: string; slug: string };

// Older entries can omit these fields. Check every supplied value before the DTO merges slug and pageSlug.
function belongsToEvent(target: CommentTarget, data: Record<string, unknown>) {
  return (data.eventId == null || data.eventId === target.eventId) &&
    (data.slug == null || data.slug === target.slug) &&
    (data.pageSlug == null || data.pageSlug === target.slug);
}

function assertCommentOwner(ownerUid: string, target: CommentTarget, snapshot: DocumentSnapshot) {
  const summary = snapshot.exists && normalizeEventSummaryRecord(snapshot.id, snapshot.data() ?? {});
  if (!summary || !ownerUid || summary.ownerUid !== ownerUid || summary.eventId !== target.eventId ||
      summary.slug !== target.slug || isEventDeletionBlockingAccess(summary.deletion)) {
    throw new CustomerEventClaimError(403, 'different-owner', '로그인한 계정에 연결된 청첩장만 관리할 수 있습니다.');
  }
}

export async function purgeExpiredOwnedEventComments(
  ownerUid: string,
  target: CommentTarget,
  candidates: StoredEventCommentRecord[]
) {
  if (!candidates.length) return;
  const db = getServerFirestore();
  if (!db) throw new Error('Server Firestore is not available.');
  const event = db.collection(EVENTS_COLLECTION).doc(target.eventId);
  const collection = event.collection(COMMENTS_COLLECTION);
  const batchSize = 100;
  for (let start = 0; start < candidates.length; start += batchSize) {
    const batch = candidates.slice(start, start + batchSize);
    await db.runTransaction(async transaction => {
      assertCommentOwner(ownerUid, target, await transaction.get(event));
      const refs = batch.map(row => collection.doc(row.id));
      const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
      const now = new Date();
      snapshots.forEach((snapshot, index) => {
        const data = snapshot.data();
        // Inconsistent legacy flags can hide a row, but never authorize permanent removal.
        if (!data || data.status !== 'pending_delete' || !belongsToEvent(target, data) ||
            !isGuestbookCommentPendingPurge(data, now)) return;
        const observed = readGuestbookCommentScheduledDeleteAt(batch[index].data);
        if (observed && observed.getTime() === readGuestbookCommentScheduledDeleteAt(data)?.getTime()) {
          transaction.delete(refs[index]);
        }
      });
    });
  }
}

// Check current ownership and the recovery deadline in the same transaction as the write.
export async function moderateOwnedEventComment(
  ownerUid: string,
  target: CommentTarget,
  commentId: string,
  action: GuestbookCommentAction
) {
  const db = getServerFirestore();
  if (!db) throw new Error('Server Firestore is not available.');
  const id = commentId.trim();
  if (!id || id.includes('/')) throw new Error('변경할 방명록을 찾을 수 없습니다.');
  const event = db.collection(EVENTS_COLLECTION).doc(target.eventId);
  const comment = event.collection(COMMENTS_COLLECTION).doc(id);
  await db.runTransaction(async (transaction) => {
    assertCommentOwner(ownerUid, target, await transaction.get(event));
    const data = (await transaction.get(comment)).data();
    const now = new Date();
    if (!data || !belongsToEvent(target, data) || isGuestbookCommentPendingPurge(data, now)) {
      throw new Error('변경할 방명록을 찾을 수 없습니다.');
    }
    const status = readGuestbookCommentStatus(data);
    if (status === 'pending_delete' && action === 'hide') {
      throw new CustomerEventClaimError(409, 'unavailable', '이미 삭제 예정인 방명록입니다. 목록을 다시 확인해 주세요.');
    }
    const patch = buildGuestbookCommentStatusPatch(action, now);
    if (patch.status !== status) transaction.set(comment, { ...patch }, { merge: true });
  });
}

// The caller authenticates the administrator. Never use a client-supplied collection as a write path.
export async function moderateAdminEventComment(
  pageSlug: string,
  expectedCollection: string,
  id: string,
  action: GuestbookCommentAction
) {
  const db = getServerFirestore();
  if (!db) throw new Error('Server Firestore is not available.');
  const target = (await resolveStoredEventBySlug(pageSlug))?.summary;
  const conflict = () => Object.assign(new Error('방명록 상태가 변경되었습니다. 목록을 다시 확인해 주세요.'), { status: 409 });
  if (!target || target.slug !== pageSlug || !id || id.includes('/')) throw conflict();
  const event = db.collection(EVENTS_COLLECTION).doc(target.eventId);
  const collection = event.collection(COMMENTS_COLLECTION);
  if (collection.path !== expectedCollection) throw conflict();
  const comment = collection.doc(id);
  const index = db.collection(EVENT_SLUG_INDEX_COLLECTION).doc(pageSlug);
  await db.runTransaction(async (transaction) => {
    const [eventSnapshot, commentSnapshot, indexSnapshot] = await Promise.all([
      transaction.get(event), transaction.get(comment), transaction.get(index),
    ]);
    const current = eventSnapshot.exists && normalizeEventSummaryRecord(eventSnapshot.id, eventSnapshot.data() ?? {});
    const data = commentSnapshot.data();
    const slugIndex = indexSnapshot.data();
    if (!current || current.eventId !== target.eventId || current.slug !== pageSlug ||
        !slugIndex || slugIndex.slug !== pageSlug || slugIndex.eventId !== target.eventId || (slugIndex.status ?? 'active') !== 'active' ||
        isEventDeletionBlockingAccess(current.deletion) || !data || !belongsToEvent(target, data)) throw conflict();

    const status = readGuestbookCommentStatus(data);
    // A concurrent deletion must never be restored or have its recovery window extended.
    if (status === 'pending_delete' || (action === 'hide' && status !== 'public') ||
        (action === 'restore' && status !== 'hidden')) throw conflict();
    transaction.update(comment, { ...buildGuestbookCommentStatusPatch(action) });
  });
}

export interface StoredEventCommentRecord {
  id: string;
  pageSlug: string;
  eventId?: string | null;
  data: Record<string, unknown>;
}

export interface EventCommentRepository {
  isAvailable(): boolean;
  createByPageSlug(
    pageSlug: string,
    input: {
      author: string;
      message: string;
      status?: 'public';
    }
  ): Promise<{ id: string }>;
  listByPageSlug(pageSlug: string): Promise<StoredEventCommentRecord[]>;
  listPublicPageBySlug(pageSlug: string, request: CommentPageRequest): Promise<CommentPage<StoredEventCommentRecord>>;
  findByPageSlugAndId(
    pageSlug: string,
    commentId: string
  ): Promise<StoredEventCommentRecord | null>;
  updateByPageSlugAndId(
    pageSlug: string,
    commentId: string,
    patch: Record<string, unknown>
  ): Promise<void>;
  deleteByPageSlugAndId(pageSlug: string, commentId: string): Promise<void>;
}

function normalizePageSlug(pageSlug: string) {
  return pageSlug.trim();
}

async function fetchEventCommentsByPageSlug(pageSlug: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    return [] as StoredEventCommentRecord[];
  }

  const db = getServerFirestore();
  if (!db) {
    return [] as StoredEventCommentRecord[];
  }

  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .doc(resolvedEvent.summary.eventId)
    .collection(COMMENTS_COLLECTION)
    .get();

  return snapshot.docs.flatMap(doc => {
    const data = doc.data();
    return belongsToEvent(resolvedEvent.summary, data)
      ? [buildEventCommentRecordFromEventDoc(resolvedEvent.summary, doc.id, data)]
      : [];
  });
}

async function fetchEventCommentById(pageSlug: string, commentId: string) {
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
    .collection(COMMENTS_COLLECTION)
    .doc(commentId)
    .get();

  const data = snapshot.data();
  return data && belongsToEvent(resolvedEvent.summary, data)
    ? buildEventCommentRecordFromEventDoc(resolvedEvent.summary, snapshot.id, data)
    : null;
}

async function createEventCommentOnly(
  pageSlug: string,
  input: {
    author: string;
    message: string;
    status?: 'public';
  }
) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    throw new Error('Invitation event could not be resolved.');
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const docRef = db
    .collection(EVENTS_COLLECTION)
    .doc(resolvedEvent.summary.eventId)
    .collection(COMMENTS_COLLECTION)
    .doc();
  const now = new Date();

  await docRef.set({
    author: input.author,
    message: input.message,
    pageSlug: resolvedEvent.summary.slug,
    createdAt: now,
    status: input.status ?? 'public',
    deleted: false,
    scheduledDeleteAt: null,
  });

  return { id: docRef.id };
}

async function updateEventCommentOnly(
  pageSlug: string,
  commentId: string,
  patch: Record<string, unknown>
) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    return false;
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const docRef = db
    .collection(EVENTS_COLLECTION)
    .doc(resolvedEvent.summary.eventId)
    .collection(COMMENTS_COLLECTION)
    .doc(commentId);
  const snapshot = await docRef.get();
  if (!snapshot.exists) {
    return false;
  }

  await docRef.update(patch);
  return true;
}

async function deleteEventCommentOnly(pageSlug: string, commentId: string) {
  const resolvedEvent = await resolveStoredEventBySlug(pageSlug);
  if (!resolvedEvent) {
    return false;
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const docRef = db
    .collection(EVENTS_COLLECTION)
    .doc(resolvedEvent.summary.eventId)
    .collection(COMMENTS_COLLECTION)
    .doc(commentId);
  const snapshot = await docRef.get();
  if (!snapshot.exists) {
    return false;
  }

  await docRef.delete();
  return true;
}

export const firestoreEventCommentRepository: EventCommentRepository = {
  isAvailable() {
    return Boolean(getServerFirestore());
  },

  async createByPageSlug(pageSlug, input) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    const author = input.author.trim();
    const message = input.message.trim();

    if (!normalizedPageSlug || !author || !message) {
      throw new Error('Required comment fields are missing.');
    }

    return createEventCommentOnly(normalizedPageSlug, {
      author,
      message,
      status: input.status,
    });
  },

  async listPublicPageBySlug(pageSlug, request) {
    const resolvedEvent = await resolveStoredEventBySlug(normalizePageSlug(pageSlug));
    const db = getServerFirestore();
    if (!resolvedEvent || !db) return { comments: [], nextCursor: null, hasMore: false };
    const collection = db.collection(EVENTS_COLLECTION).doc(resolvedEvent.summary.eventId).collection(COMMENTS_COLLECTION);
    const ordered = collection.orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc');
    const initialCursor = request.cursor ? decodeCommentCursor(request.cursor) : null;
    let legacy = initialCursor?.mode === 'legacy';
    if (!initialCursor) {
      // Missing/null/string legacy dates cannot use a Timestamp cursor without loss.
      const timestampDates = collection.where('createdAt', '>=', new Timestamp(-62135596800, 0))
        .where('createdAt', '<=', new Timestamp(253402300799, 999999999));
      const [all, dated] = await Promise.all([collection.count().get(), timestampDates.count().get()]);
      legacy = all.data().count !== dated.data().count;
    }
    if (legacy) return paginateLegacyComments(await fetchEventCommentsByPageSlug(pageSlug), request);
    return readPublicCommentPage(request, async (cursorValue, limit) => {
      const cursor = cursorValue ? decodeCommentCursor(cursorValue) : null;
      const query = cursor ? ordered.startAfter(new Timestamp(cursor.seconds, cursor.nanoseconds), cursor.id) : ordered;
      const snapshot = await query.limit(limit).get();
      return snapshot.docs.map(doc => {
        const data = doc.data();
        const date = data.createdAt as Timestamp;
        const cursor = encodeCommentCursor({ mode: 'ordered', id: doc.id, seconds: date.seconds, nanoseconds: date.nanoseconds });
        // Preserve the scan cursor across rejected records without returning their contents.
        if (!belongsToEvent(resolvedEvent.summary, data)) {
          return { id: doc.id, pageSlug, cursor, data: { status: 'hidden' } };
        }
        return { ...buildEventCommentRecordFromEventDoc(resolvedEvent.summary, doc.id, data), cursor };
      });
    });
  },

  async listByPageSlug(pageSlug) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    if (!normalizedPageSlug) {
      return [];
    }

    return fetchEventCommentsByPageSlug(normalizedPageSlug);
  },

  async findByPageSlugAndId(pageSlug, commentId) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    const normalizedCommentId = commentId.trim();
    if (!normalizedPageSlug || !normalizedCommentId) {
      return null;
    }

    return fetchEventCommentById(normalizedPageSlug, normalizedCommentId);
  },

  async updateByPageSlugAndId(pageSlug, commentId, patch) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    const normalizedCommentId = commentId.trim();
    if (!normalizedPageSlug || !normalizedCommentId) {
      throw new Error('Comment target was not specified.');
    }

    const updatedEventComment = await updateEventCommentOnly(
      normalizedPageSlug,
      normalizedCommentId,
      patch
    );
    if (!updatedEventComment) {
      throw new Error('Comment target was not specified.');
    }
  },

  async deleteByPageSlugAndId(pageSlug, commentId) {
    const normalizedPageSlug = normalizePageSlug(pageSlug);
    const normalizedCommentId = commentId.trim();
    if (!normalizedPageSlug || !normalizedCommentId) {
      throw new Error('Comment target was not specified.');
    }

    const deletedEventComment = await deleteEventCommentOnly(
      normalizedPageSlug,
      normalizedCommentId
    );
    if (!deletedEventComment) {
      throw new Error('Comment target was not specified.');
    }
  },
};
