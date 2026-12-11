import type { MobileInvitationCreationInput } from '../types/mobileInvitation';
import type { MobileBillingPurchaseReceiptInput } from './apiTypes';
import { MOBILE_BILLING_PAGE_CREATION_PRODUCTS, type MobileBillingProductId } from './mobileBillingProducts';
import { getStoredString, setStoredString } from './storage';
import {
  finishBillingPurchase,
  getBillingTransactionHistory,
  getRecoverablePremiumCreationPurchase,
  isDefinitelyUnchargedBillingError,
} from './billing';
import { isLegacyProductionApiBaseUrl, PRODUCTION_API_BASE_URL } from './apiCore';

export type PurchaseRequest = {
  appUserId: string;
  productId: MobileBillingProductId;
  apiBaseUrl: string;
  target:
    | { action: 'createInvitationPage'; input: MobileInvitationCreationInput }
    | { action: 'grantTicketPack'; pageSlug: string }
    | { action: 'extendInvitationPeriod'; pageSlug: string };
};
type PurchaseScope = Pick<PurchaseRequest, 'appUserId' | 'apiBaseUrl'>;
type Receipt = MobileBillingPurchaseReceiptInput;
type Fulfill<T> = (request: PurchaseRequest, receipt: Receipt) => Promise<T>;
type PendingPurchase = {
  request: PurchaseRequest;
  receipt: Receipt | null;
  startedAt?: number;
  previousTransactionIds?: string[];
};

const STORAGE_KEY = 'mobile-invitation:pending-billing-purchase';
let pendingInMemory: PendingPurchase | null = null;
let isProcessing = false;

function stableJson(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.stringify(Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, JSON.parse(stableJson(item))])));
  }
  return JSON.stringify(value);
}

async function readPendingPurchase() {
  if (pendingInMemory) return pendingInMemory;
  const saved = await getStoredString(STORAGE_KEY);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved) as PendingPurchase;
    const validReceipt = parsed.receipt?.transactionId &&
      parsed.receipt.appUserId === parsed.request?.appUserId && parsed.receipt.productId === parsed.request?.productId &&
      (parsed.receipt.recoveredFromPlay === undefined ||
        (parsed.receipt.recoveredFromPlay === true &&
          parsed.request.target.action === 'createInvitationPage' &&
          parsed.receipt.productId === MOBILE_BILLING_PAGE_CREATION_PRODUCTS.premium));
    const validIntent = parsed.receipt === null && typeof parsed.startedAt === 'number' &&
      Number.isFinite(parsed.startedAt) && Array.isArray(parsed.previousTransactionIds) &&
      parsed.previousTransactionIds.every(id => typeof id === 'string');
    if (!parsed?.request?.target || !parsed.request.appUserId || (!validReceipt && !validIntent)) {
      throw new Error('Invalid receipt');
    }
    if (isLegacyProductionApiBaseUrl(parsed.request.apiBaseUrl)) {
      parsed.request.apiBaseUrl = PRODUCTION_API_BASE_URL;
    }
    pendingInMemory = parsed;
    return parsed;
  } catch {
    throw new Error('이전 결제 정보를 확인하지 못했습니다. 추가 결제 전에 고객 문의로 확인해 주세요.');
  }
}

export async function getPendingBillingRequest(scope: PurchaseScope) {
  const pending = await readPendingPurchase();
  if (!pending || pending.request.appUserId !== scope.appUserId || pending.request.apiBaseUrl !== scope.apiBaseUrl) return null;
  // Return a copy: editing the preview must never change the paid target.
  return JSON.parse(JSON.stringify(pending.request)) as PurchaseRequest;
}

export async function recoverPendingBillingPurchase<T>(
  scope: PurchaseScope,
  fulfill: Fulfill<T>
): Promise<T> {
  const request = await getPendingBillingRequest(scope);
  if (!request) throw new Error('현재 계정에서 이어서 처리할 결제가 없습니다. 결제한 계정으로 로그인해 주세요.');
  return runPendingBillingPurchase(request, {
    purchase: async () => { throw new Error('복구 중에는 새 결제를 진행하지 않습니다.'); },
    fulfill: (receipt) => fulfill(request, receipt),
  });
}

async function hasScopedPendingCreation(scope: PurchaseScope) {
  const pending = await readPendingPurchase();
  if (!pending) return false;
  const { request } = pending;
  if (request.appUserId !== scope.appUserId || request.apiBaseUrl !== scope.apiBaseUrl) {
    throw new Error('이전에 사용한 고객 계정과 서버로 돌아가 결제를 확인해 주세요.');
  }
  if (request.target.action !== 'createInvitationPage') {
    throw new Error('제작 외 미처리 결제가 있습니다. 해당 청첩장 또는 고객 문의에서 먼저 확인해 주세요.');
  }
  return true;
}

export async function getCreationBillingRecoveryState(scope: PurchaseScope): Promise<'none' | 'local' | 'store'> {
  if (await hasScopedPendingCreation(scope)) return 'local';
  return await getRecoverablePremiumCreationPurchase(scope.appUserId) ? 'store' : 'none';
}

export async function recoverCreationBillingPurchase<T>(
  scope: PurchaseScope,
  buildDraft: () => MobileInvitationCreationInput,
  fulfill: Fulfill<T>,
): Promise<T> {
  if (await hasScopedPendingCreation(scope)) return recoverPendingBillingPurchase(scope, fulfill);

  const request: PurchaseRequest = {
    ...scope,
    productId: MOBILE_BILLING_PAGE_CREATION_PRODUCTS.premium,
    target: { action: 'createInvitationPage', input: buildDraft() },
  };
  return runPendingBillingPurchase(request, {
    recoverFromPlay: async () => {
      const purchase = await getRecoverablePremiumCreationPurchase(scope.appUserId);
      if (!purchase) throw new Error('Google Play에서 이어서 처리할 결제가 없습니다.');
      return {
        appUserId: purchase.appUserId,
        productId: purchase.productIdentifier,
        transactionId: purchase.transactionIdentifier,
        purchaseToken: purchase.purchaseToken,
        recoveredFromPlay: true,
      };
    },
    fulfill: (receipt) => fulfill(request, receipt),
  });
}

type PendingPurchaseOperation = {
  purchase: (beforeLaunch: () => Promise<void>) => Promise<{
    appUserId: string;
    productIdentifier: MobileBillingProductId;
    transactionIdentifier: string;
    purchaseToken?: string;
  }>;
  recoverFromPlay?: never;
} | {
  purchase?: never;
  recoverFromPlay: () => Promise<Receipt>;
};

export async function runPendingBillingPurchase<T>(
  request: PurchaseRequest,
  options: PendingPurchaseOperation & {
    fulfill: (receipt: Receipt) => Promise<T>;
    onResume?: () => void;
  }
): Promise<T> {
  if (isProcessing) throw new Error('이미 결제 처리가 진행 중입니다. 잠시 기다려 주세요.');
  isProcessing = true;
  try {
    let pending = await readPendingPurchase();
    if (pending && stableJson(pending.request) !== stableJson(request)) {
      throw new Error('미처리 결제가 있습니다. 이전 계정과 동일한 상품·입력 정보·청첩장으로 다시 시도하거나 고객 문의로 확인해 주세요.');
    }
    if (pending) {
      options.onResume?.();
      if (pending.receipt && !pending.receipt.purchaseToken) {
        throw new Error('기존 RevenueCat 결제 기록은 자동 복구할 수 없습니다. 추가 결제하지 말고 고객 문의로 이전 거래를 확인해 주세요.');
      }
      if (!pending.receipt) {
        const history = await getBillingTransactionHistory({ appUserId: request.appUserId });
        const candidates = history.transactions.filter(transaction =>
          transaction.productIdentifier === request.productId &&
          !pending!.previousTransactionIds!.includes(transaction.transactionIdentifier) &&
          Date.parse(transaction.purchaseDate) >= pending!.startedAt!
        );
        if (candidates.length !== 1) {
          throw new Error('이전 결제의 거래를 아직 확정할 수 없습니다. 잠시 후 다시 확인하거나 고객 문의로 확인해 주세요. 추가 결제는 진행하지 않습니다.');
        }
        pending.receipt = { appUserId: request.appUserId, productId: request.productId,
          transactionId: candidates[0].transactionIdentifier, purchaseToken: candidates[0].purchaseToken };
      }
    } else if (options.recoverFromPlay) {
      pending = { request, receipt: await options.recoverFromPlay() };
      pendingInMemory = pending;
    } else {
      const checkout: { intent?: PendingPurchase } = {};
      try {
        const purchase = await options.purchase(async () => {
          // Product preparation is complete. Persist the target before opening Play.
          const history = await getBillingTransactionHistory({ appUserId: request.appUserId });
          if (request.target.action === 'createInvitationPage' &&
              request.productId === MOBILE_BILLING_PAGE_CREATION_PRODUCTS.premium &&
              history.transactions.some(transaction => transaction.productIdentifier === request.productId)) {
            throw new Error('처리할 이전 결제가 있습니다. 결제 복구에서 이어서 진행해 주세요.');
          }
          const intent: PendingPurchase = {
            request: JSON.parse(JSON.stringify(request)) as PurchaseRequest,
            receipt: null,
            startedAt: Math.floor(Date.parse(history.requestDate) / 1000) * 1000,
            previousTransactionIds: history.transactions.map(transaction => transaction.transactionIdentifier),
          };
          await setStoredString(STORAGE_KEY, JSON.stringify(intent));
          checkout.intent = intent;
          pendingInMemory = intent;
        });
        if (!checkout.intent) throw new Error('결제 요청을 확인하지 못했습니다.');
        pending = checkout.intent;
        if (purchase.appUserId !== request.appUserId || purchase.productIdentifier !== request.productId ||
            !purchase.transactionIdentifier.trim() || !purchase.purchaseToken?.trim()) throw new Error('결제 거래 정보를 확인하지 못했습니다.');
        pending.receipt = {
          appUserId: purchase.appUserId,
          productId: purchase.productIdentifier,
          transactionId: purchase.transactionIdentifier,
          purchaseToken: purchase.purchaseToken,
        };
      } catch (error) {
        if (checkout.intent && isDefinitelyUnchargedBillingError(error)) {
          await setStoredString(STORAGE_KEY, null);
          pendingInMemory = null;
        }
        throw error;
      }
    }
    try {
      await setStoredString(STORAGE_KEY, JSON.stringify(pending));
    } catch {
      throw new Error('결제 정보를 기기에 저장하지 못했습니다. 앱을 닫지 말고 같은 정보로 다시 시도하거나 고객 문의로 확인해 주세요. 추가 결제는 진행하지 않습니다.');
    }
    let result: T;
    try {
      result = await options.fulfill(pending.receipt!);
      if (result === false) throw new Error('Fulfillment incomplete');
    } catch (error) {
      if (
        typeof error === 'object' && error !== null && 'code' in error &&
        error.code === 'BILLING_REVIEW_REQUIRED'
      ) {
        throw error;
      }
      throw new Error('결제는 완료되었지만 반영을 확인하지 못했습니다. 같은 정보로 다시 시도하면 추가 결제 없이 이어서 처리합니다.');
    }
    // Consume only after a verified, idempotent server grant. A failure retains this receipt.
    if (!pending.receipt?.purchaseToken) {
      throw new Error('이전 결제 토큰이 없어 자동 완료할 수 없습니다. 추가 결제하지 말고 고객 문의로 확인해 주세요.');
    }
    // After a process crash following successful consumption, Play no longer lists the purchase.
    // Only the verified backend's existing fulfilled record may skip the second consume call.
    const alreadyConsumed = typeof result === 'object' && result !== null &&
      'billingPurchaseConsumed' in result && result.billingPurchaseConsumed === true;
    if (!alreadyConsumed) {
      await finishBillingPurchase(pending.receipt.purchaseToken);
    }
    // Keep the in-memory receipt if deleting the saved receipt fails, too.
    await setStoredString(STORAGE_KEY, null);
    pendingInMemory = null;
    return result;
  } finally {
    isProcessing = false;
  }
}
