import 'server-only';

import { getEventSummaryPublicAccessState } from '@/lib/invitationPublicAccess';
import { getInvitationDisplayPeriodEnd } from '@/lib/invitationProductPolicy';
import type { InvitationPageSeed } from '@/types/invitationPage';
import { getServerFirestore } from '../firebaseAdmin';
import { getInvitationPublicationReviewState, normalizeEventSummaryRecord, type EventSummaryRecord } from './eventReadThroughDtos';
import {
  EVENTS_COLLECTION, EVENT_CONTENT_COLLECTION, EVENT_CURRENT_CONTENT_DOC, stageNewSalesInvitation,
} from './eventRepository';

const ORDERS = 'invitationSales';
const PAGE_SIZE = 30;

function database() {
  const db = getServerFirestore();
  if (!db) throw new Error('Server Firestore is not available.');
  return db;
}

// The order is server-only. Its identifier and the customer's claim secret
// never appear in the invitation, slug index or public link.
export async function createInvitationSale(input: {
  key: string;
  order: { channel: string; orderNumber: string };
  config: InvitationPageSeed;
  createdByUid: string;
  tokenHash: string;
  issuedAt: Date;
  expiresAt: Date;
}) {
  const db = database();
  const order = db.collection(ORDERS).doc(input.key);
  const { issuedAt, createdByUid, config } = input;
  await db.runTransaction(async tx => {
    if ((await tx.get(order)).exists) {
      throw Object.assign(new Error('이미 발급한 주문입니다. 판매 내역을 확인해 주세요.'), { status: 409 });
    }
    const event = await stageNewSalesInvitation(tx, config, issuedAt, getInvitationDisplayPeriodEnd(issuedAt));
    tx.create(event.collection('ownershipInvites').doc('current'), {
      tokenHash: input.tokenHash, status: 'active', expiresAt: input.expiresAt,
      createdAt: issuedAt, createdByUid, consumedAt: null, consumedByUid: null,
    });
    tx.create(order, {
      ...input.order, slug: config.slug, eventId: event.id, issuedAt, createdByUid,
    });
  });
}

export function getSalesStatus(summary: EventSummaryRecord | null, version: number, now: Date) {
  if (!summary || summary.billingAccessHeld || summary.deletion ||
      (summary.displayPeriod?.isActive && summary.displayPeriod.endDate && summary.displayPeriod.endDate < now)) {
    return 'ended';
  }
  const access = getEventSummaryPublicAccessState(summary, now);
  if (access.isPublic) return 'published';
  if (!summary.ownerUid) return 'waiting';
  if (getInvitationPublicationReviewState(summary, version)?.status === 'pending') return 'review';
  return 'editing';
}

export async function listInvitationSales(cursor: string | null) {
  const db = database();
  const collection = db.collection(ORDERS);
  let query = collection.orderBy('issuedAt', 'desc').limit(PAGE_SIZE + 1);
  if (cursor !== null) {
    const anchor = /^[a-f0-9]{64}$/.test(cursor) ? await collection.doc(cursor).get() : null;
    if (!anchor?.exists) throw Object.assign(new Error('판매 내역을 새로고침해 주세요.'), { status: 400 });
    query = query.startAfter(anchor);
  }
  const page = await query.get();
  const entries = page.docs.slice(0, PAGE_SIZE);
  if (!entries.length) return { orders: [], nextCursor: null };

  // Read only this page's sales. Load neither photos nor the stored invitation hashes.
  const events = entries.map(row => db.collection(EVENTS_COLLECTION).doc(row.get('eventId')));
  const [summaries, contents, invites] = await Promise.all([
    db.getAll(...events, { fieldMask: [
      'slug', 'salesIssued', 'ownerUid', 'visibility', 'published', 'displayPeriod',
      'publicationReview', 'billingAccessHold', 'deletion',
    ] }),
    db.getAll(...events.map(ref => ref.collection(EVENT_CONTENT_COLLECTION).doc(EVENT_CURRENT_CONTENT_DOC)),
      { fieldMask: ['version'] }),
    db.getAll(...events.map(ref => ref.collection('ownershipInvites').doc('current')),
      { fieldMask: ['status', 'expiresAt'] }),
  ]);
  const now = new Date();
  const orders = entries.map((row, index) => {
    const event = summaries[index];
    const slug = row.get('slug');
    const summary = event.get('salesIssued') === true && event.get('slug') === slug
      ? normalizeEventSummaryRecord(event.id, event.data() ?? {}) : null;
    const status = getSalesStatus(summary, contents[index].get('version'), now);
    const invite = invites[index];
    return {
      channel: row.get('channel'), orderNumber: row.get('orderNumber'), slug, status,
      issuedAt: row.get('issuedAt').toDate().toISOString(),
      inviteExpired: status === 'waiting' && invite.get('status') === 'active' &&
        invite.get('expiresAt')?.toMillis() <= now.getTime(),
    };
  });
  return { orders, nextCursor: page.size > PAGE_SIZE ? entries[entries.length - 1].id : null };
}
