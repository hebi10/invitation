import 'server-only';

import { getInvitationDisplayPeriodEnd, INVITATION_EXTENSION_DISPLAY_PERIOD_MONTHS } from '@/lib/invitationProductPolicy';

import { getServerFirestore } from '../firebaseAdmin';
import { isEventDeletionBlockingAccess } from '../eventDeletionPolicy';
import { EVENTS_COLLECTION } from './eventRepository';
import { normalizeEventSummaryRecord } from './eventReadThroughDtos';

const BILLING_FULFILLMENTS_COLLECTION = 'billingFulfillments';

export type BillingFulfillmentKind = 'pageCreation' | 'ticketPack' | 'periodExtension';
export type BillingFulfillmentStatus = 'processing' | 'fulfilled' | 'failed';

export type BillingFulfillmentPurchaseInput = {
  appUserId: string;
  productId: string;
  transactionId: string;
};

export interface BillingFulfillmentRecord {
  transactionId: string;
  appUserId: string;
  productId: string;
  kind: BillingFulfillmentKind;
  status: BillingFulfillmentStatus;
  createdAt: string;
  updatedAt: string;
  fulfilledAt: string | null;
  purchaseDate: string | null;
  createdPageSlug: string | null;
  targetPageSlug: string | null;
  grantedTicketCount: number | null;
  lastError: string | null;
  eventId?: string | null;
  provider?: string | null;
}

export type BillingFulfillmentLockResult = {
  record: BillingFulfillmentRecord;
  acquired: boolean;
};

export type BillingTicketPackFulfillmentInput = {
  purchase: BillingFulfillmentPurchaseInput;
  eventId: string;
  targetPageSlug: string;
  ownerUid: string | null;
  ticketCount: number;
  purchaseDate: string | null;
};

export type BillingPeriodExtensionFulfillmentInput = {
  purchase: BillingFulfillmentPurchaseInput;
  eventId: string;
  targetPageSlug: string;
  ownerUid: string;
  purchaseDate: string | null;
};

export interface BillingFulfillmentRepository {
  isAvailable(): boolean;
  findByTransactionId(transactionId: string): Promise<BillingFulfillmentRecord | null>;
  acquireLock(
    purchase: BillingFulfillmentPurchaseInput,
    kind: BillingFulfillmentKind
  ): Promise<BillingFulfillmentLockResult>;
  fulfillPeriodExtension(input: BillingPeriodExtensionFulfillmentInput): Promise<{ enabled: boolean; startDate: Date; endDate: Date; applied: boolean }>;
  fulfillTicketPack(input: BillingTicketPackFulfillmentInput): Promise<{
    ticketCount: number;
    applied: boolean;
  }>;
  update(
    transactionId: string,
    patch: Partial<BillingFulfillmentRecord>
  ): Promise<void>;
  markFailed(transactionId: string, error: string): Promise<void>;
}

function buildDefaultBillingFulfillmentRecord(
  purchase: BillingFulfillmentPurchaseInput,
  kind: BillingFulfillmentKind
) {
  const now = new Date().toISOString();
  return {
    transactionId: purchase.transactionId,
    appUserId: purchase.appUserId,
    productId: purchase.productId,
    kind,
    status: 'processing',
    createdAt: now,
    updatedAt: now,
    fulfilledAt: null,
    purchaseDate: null,
    createdPageSlug: null,
    targetPageSlug: null,
    grantedTicketCount: null,
    lastError: null,
    eventId: null,
    provider: 'googleplay',
  } satisfies BillingFulfillmentRecord;
}

function normalizeBillingFulfillmentRecord(
  transactionId: string,
  data: Record<string, unknown>
): BillingFulfillmentRecord | null {
  const productId = typeof data.productId === 'string' ? data.productId.trim() : '';

  if (
    !productId ||
    typeof data.appUserId !== 'string' ||
    !data.appUserId.trim() ||
    (data.kind !== 'pageCreation' && data.kind !== 'ticketPack' && data.kind !== 'periodExtension') ||
    (data.status !== 'processing' &&
      data.status !== 'fulfilled' &&
      data.status !== 'failed')
  ) {
    return null;
  }

  return {
    transactionId,
    appUserId: data.appUserId.trim(),
    productId,
    kind: data.kind,
    status: data.status,
    createdAt:
      typeof data.createdAt === 'string' && data.createdAt.trim()
        ? data.createdAt.trim()
        : new Date().toISOString(),
    updatedAt:
      typeof data.updatedAt === 'string' && data.updatedAt.trim()
        ? data.updatedAt.trim()
        : new Date().toISOString(),
    fulfilledAt:
      typeof data.fulfilledAt === 'string' && data.fulfilledAt.trim()
        ? data.fulfilledAt.trim()
        : null,
    purchaseDate:
      typeof data.purchaseDate === 'string' && data.purchaseDate.trim()
        ? data.purchaseDate.trim()
        : null,
    createdPageSlug:
      typeof data.createdPageSlug === 'string' && data.createdPageSlug.trim()
        ? data.createdPageSlug.trim()
        : null,
    targetPageSlug:
      typeof data.targetPageSlug === 'string' && data.targetPageSlug.trim()
        ? data.targetPageSlug.trim()
        : null,
    grantedTicketCount:
      typeof data.grantedTicketCount === 'number' && Number.isFinite(data.grantedTicketCount)
        ? Math.max(0, Math.trunc(data.grantedTicketCount))
        : null,
    lastError:
      typeof data.lastError === 'string' && data.lastError.trim()
        ? data.lastError.trim()
        : null,
    eventId:
      typeof data.eventId === 'string' && data.eventId.trim() ? data.eventId.trim() : null,
    provider:
      typeof data.provider === 'string' && data.provider.trim()
        ? data.provider.trim()
        : 'revenuecat',
  };
}

async function findBillingFulfillmentByCollection(
  collectionName: string,
  transactionId: string
) {
  const normalizedTransactionId = transactionId.trim();
  if (!normalizedTransactionId) {
    return null;
  }

  const db = getServerFirestore();
  if (!db) {
    throw new Error('Server Firestore is not available.');
  }

  const snapshot = await db
    .collection(collectionName)
    .doc(normalizedTransactionId)
    .get();

  if (!snapshot.exists) {
    return null;
  }

  return normalizeBillingFulfillmentRecord(normalizedTransactionId, snapshot.data() ?? {});
}

export const firestoreBillingFulfillmentRepository: BillingFulfillmentRepository = {
  isAvailable() {
    return Boolean(getServerFirestore());
  },

  async findByTransactionId(transactionId) {
    const normalizedTransactionId = transactionId.trim();
    if (!normalizedTransactionId) {
      return null;
    }

    return findBillingFulfillmentByCollection(
      BILLING_FULFILLMENTS_COLLECTION,
      normalizedTransactionId
    );
  },

  async acquireLock(purchase, kind) {
    const db = getServerFirestore();
    if (!db) {
      throw new Error('Server Firestore is not available.');
    }

    const normalizedTransactionId = purchase.transactionId.trim();
    const docRef = db.collection(BILLING_FULFILLMENTS_COLLECTION).doc(normalizedTransactionId);

    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(docRef);

      const existing = snapshot.exists
        ? normalizeBillingFulfillmentRecord(
            normalizedTransactionId,
            snapshot.data() ?? {}
          )
        : null;
      const currentRecord =
        existing ?? buildDefaultBillingFulfillmentRecord(purchase, kind);

      if (!existing) {
        transaction.set(docRef, currentRecord, { merge: true });
      }

      if (
        currentRecord.productId !== purchase.productId ||
        currentRecord.appUserId !== purchase.appUserId ||
        currentRecord.kind !== kind
      ) {
        throw new Error('This purchase record is already linked to another request.');
      }

      if (!existing) {
        return {
          record: currentRecord,
          acquired: true,
        };
      }

      if (currentRecord.status === 'failed') {
        // Page creation writes several records; a failed response may follow a successful draft write.
        // Require manual reconciliation rather than creating another paid invitation.
        if (kind === 'pageCreation') {
          return { record: currentRecord, acquired: false };
        }
        const nextRecord = {
          ...currentRecord,
          status: 'processing' as const,
          updatedAt: new Date().toISOString(),
          lastError: null,
        };
        transaction.set(docRef, nextRecord, { merge: true });
        return {
          record: nextRecord,
          acquired: true,
        };
      }

      return {
        record: currentRecord,
        acquired: false,
      };
    });
  },

  async fulfillPeriodExtension(input) {
    const { purchase } = input;
    const transactionId = purchase.transactionId.trim();
    const eventId = input.eventId.trim();
    const targetPageSlug = input.targetPageSlug.trim();
    if (!transactionId || !eventId || !targetPageSlug || !input.ownerUid.trim() ||
        purchase.appUserId !== input.ownerUid) {
      throw new Error('A verified customer purchase and owned invitation are required.');
    }

    const db = getServerFirestore();
    if (!db) throw new Error('Server Firestore is not available.');
    const fulfillmentRef = db.collection(BILLING_FULFILLMENTS_COLLECTION).doc(transactionId);
    const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);

    return db.runTransaction(async (transaction) => {
      const [fulfillmentSnapshot, eventSnapshot] = await Promise.all([
        transaction.get(fulfillmentRef),
        transaction.get(eventRef),
      ]);
      const summary = eventSnapshot.exists
        ? normalizeEventSummaryRecord(eventSnapshot.id, eventSnapshot.data() ?? {})
        : null;
      if (!summary || isEventDeletionBlockingAccess(summary.deletion) ||
          summary.slug !== targetPageSlug || summary.eventType !== 'wedding' ||
          summary.ownerUid !== input.ownerUid) {
        throw new Error('The customer no longer owns this invitation.');
      }

      if (fulfillmentSnapshot.exists) {
        const existing = normalizeBillingFulfillmentRecord(transactionId, fulfillmentSnapshot.data() ?? {});
        if (!existing || existing.appUserId !== purchase.appUserId ||
            existing.productId !== purchase.productId || existing.kind !== 'periodExtension' ||
            existing.targetPageSlug !== targetPageSlug || existing.eventId !== eventId) {
          throw new Error('This purchase was already used for a different purpose or invitation.');
        }
        if (existing.status !== 'fulfilled') {
          throw Object.assign(new Error('This purchase requires manual fulfillment review.'), {
            code: 'billing-fulfillment-requires-review',
          });
        }
        const period = summary.displayPeriod;
        if (!period?.startDate || !period.endDate) {
          throw new Error('The stored extension period could not be confirmed.');
        }
        return { enabled: period.isActive, startDate: period.startDate, endDate: period.endDate, applied: false };
      }

      const now = new Date();
      // An active page keeps its unused paid time. An expired page restarts today.
      const baseDate = summary.displayPeriod?.endDate && summary.displayPeriod.endDate > now
        ? summary.displayPeriod.endDate
        : now;
      // Only pre-transition receipts reach extension settlement. Retain their original calendar.
      const nextEndDate = getInvitationDisplayPeriodEnd(baseDate, INVITATION_EXTENSION_DISPLAY_PERIOD_MONTHS, 'legacy-utc');
      const startDate = summary.displayPeriod?.startDate ?? now;
      transaction.set(eventRef, {
        displayPeriod: { isActive: true, startDate, endDate: nextEndDate },
        visibility: { displayStartAt: startDate, displayEndAt: nextEndDate },
        updatedAt: now,
        version: (summary.version ?? 0) + 1,
      }, { merge: true });
      transaction.set(fulfillmentRef, {
        ...buildDefaultBillingFulfillmentRecord(purchase, 'periodExtension'),
        status: 'fulfilled',
        updatedAt: now.toISOString(),
        fulfilledAt: now.toISOString(),
        purchaseDate: input.purchaseDate,
        targetPageSlug,
        eventId,
      } satisfies BillingFulfillmentRecord);
      return { enabled: true, startDate, endDate: nextEndDate, applied: true };
    });
  },

  async fulfillTicketPack(input) {
    const { purchase } = input;
    const transactionId = purchase.transactionId.trim();
    const eventId = input.eventId.trim();
    const targetPageSlug = input.targetPageSlug.trim();
    if (
      !transactionId || !eventId || !targetPageSlug ||
      !Number.isSafeInteger(input.ticketCount) || input.ticketCount <= 0
    ) {
      throw new Error('A verified purchase, target event and ticket count are required.');
    }

    const db = getServerFirestore();
    if (!db) throw new Error('Server Firestore is not available.');
    const fulfillmentRef = db.collection(BILLING_FULFILLMENTS_COLLECTION).doc(transactionId);
    const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);

    return db.runTransaction(async (transaction) => {
      const [fulfillmentSnapshot, eventSnapshot] = await Promise.all([
        transaction.get(fulfillmentRef),
        transaction.get(eventRef),
      ]);
      const summary = eventSnapshot.exists
        ? normalizeEventSummaryRecord(eventSnapshot.id, eventSnapshot.data() ?? {})
        : null;
      if (!summary || isEventDeletionBlockingAccess(summary.deletion)) {
        throw new Error('Target invitation page is not available.');
      }
      if (summary.slug !== targetPageSlug || summary.ownerUid !== input.ownerUid) {
        throw new Error('Target invitation page authorization changed.');
      }

      const currentCount = Math.max(0, Math.trunc(summary.ticketBalance ?? summary.ticketCount ?? 0));
      if (fulfillmentSnapshot.exists) {
        const existing = normalizeBillingFulfillmentRecord(transactionId, fulfillmentSnapshot.data() ?? {});
        if (
          existing && (
            existing.appUserId !== purchase.appUserId ||
            existing.productId !== purchase.productId ||
            existing.kind !== 'ticketPack' ||
            (existing.targetPageSlug && existing.targetPageSlug !== targetPageSlug) ||
            (existing.eventId && existing.eventId !== eventId)
          )
        ) {
          throw new Error('This purchase record is already linked to another request or target.');
        }
        if (existing?.status === 'fulfilled' && existing.targetPageSlug === targetPageSlug) {
          return { ticketCount: currentCount, applied: false };
        }

        // Older processing/failed records may already have granted tickets in a
        // separate commit. Never guess whether replaying them would pay twice.
        throw Object.assign(new Error('This purchase requires manual fulfillment review.'), {
          code: 'billing-fulfillment-requires-review',
        });
      }

      const ticketCount = currentCount + input.ticketCount;
      const now = new Date();
      transaction.set(eventRef, {
        stats: { ticketCount, ticketBalance: ticketCount },
        updatedAt: now,
        version: (summary.version ?? 0) + 1,
      }, { merge: true });
      transaction.set(fulfillmentRef, {
        ...buildDefaultBillingFulfillmentRecord(purchase, 'ticketPack'),
        transactionId,
        status: 'fulfilled',
        updatedAt: now.toISOString(),
        fulfilledAt: now.toISOString(),
        purchaseDate: input.purchaseDate,
        targetPageSlug,
        grantedTicketCount: input.ticketCount,
        eventId,
      } satisfies BillingFulfillmentRecord);
      return { ticketCount, applied: true };
    });
  },

  async update(transactionId, patch) {
    const normalizedTransactionId = transactionId.trim();
    if (!normalizedTransactionId) {
      throw new Error('Transaction id is required.');
    }

    const db = getServerFirestore();
    if (!db) {
      throw new Error('Server Firestore is not available.');
    }

    await db
      .collection(BILLING_FULFILLMENTS_COLLECTION)
      .doc(normalizedTransactionId)
      .set(
        {
          ...patch,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
  },

  async markFailed(transactionId, error) {
    await firestoreBillingFulfillmentRepository.update(transactionId, {
      status: 'failed',
      lastError: error,
    });
  },
};
