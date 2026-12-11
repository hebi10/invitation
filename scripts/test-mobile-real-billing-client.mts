import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as billingProducts from '../src/lib/mobileBillingProducts.ts';
import * as productPolicy from '../src/lib/invitationProductPolicy.ts';

const source = ts.transpileModule(readFileSync('apps/mobile/src/lib/billing.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const sku = 'page_creation_premium';
type Purchase = {
  id: string;
  productId: string;
  purchaseToken: string;
  purchaseState: string;
  store: string;
  transactionDate: number;
  obfuscatedAccountIdAndroid?: string;
};
function fixture(overrides: {
  os?: string;
  price?: number;
  currency?: string;
  missing?: boolean;
  failProductLookup?: boolean;
  cancelled?: boolean;
  cancelOnDispatch?: boolean;
  networkOnDispatch?: boolean;
  alreadyOwnedOnDispatch?: boolean;
  pending?: boolean;
  owned?: Purchase[];
} = {}) {
  const calls: string[] = [];
  let onPurchase: ((value: Purchase) => void) | undefined;
  let onError: ((value: { code: string }) => void) | undefined;
  const paid: Purchase = {
    id: 'GPA.test.123',
    productId: sku,
    purchaseToken: 'valid-store-token',
    purchaseState: 'purchased',
    store: 'google',
    transactionDate: Date.parse('2026-11-08T00:00:00Z'),
    obfuscatedAccountIdAndroid: createHash('sha256').update('customer-1').digest('hex'),
  };
  let owned = overrides.owned ?? [];
  const sdk = {
    initConnection: async () => { calls.push('connect'); return true; },
    purchaseUpdatedListener: (callback: (purchase: Purchase) => void) => { onPurchase = callback; return { remove() {} }; },
    purchaseErrorListener: (callback: (error: { code: string }) => void) => { onError = callback; return { remove() {} }; },
    fetchProducts: async () => {
      calls.push('products');
      if (overrides.failProductLookup) throw new Error('Play product lookup failed');
      return overrides.missing ? [] : [{ id: sku, store: 'google', price: overrides.price ?? 5000, currency: overrides.currency ?? 'KRW' }];
    },
    getAvailablePurchases: async () => { calls.push('history'); return owned; },
    requestPurchase: async ({ request }: { request: { google: { obfuscatedAccountId: string } } }) => {
      calls.push('purchase');
      if (overrides.cancelOnDispatch) throw { code: 'user-cancelled' };
      if (overrides.networkOnDispatch) throw { code: 'network-error' };
      if (overrides.alreadyOwnedOnDispatch) throw { code: 'already-owned' };
      assert.equal(request.google.obfuscatedAccountId,
        createHash('sha256').update('customer-1').digest('hex'), 'Do not send plain user IDs to Google Play');
      queueMicrotask(() => {
        if (overrides.cancelled) onError?.({ code: 'user-cancelled' });
        else {
          const purchase = { ...paid, purchaseState: overrides.pending ? 'pending' : 'purchased' };
          owned = [purchase];
          onPurchase?.(purchase);
        }
      });
    },
    finishTransaction: async ({ isConsumable, purchase }: { isConsumable: boolean; purchase: Purchase }) => {
      calls.push('finish');
      assert.equal(isConsumable, true);
      assert.equal(purchase.purchaseToken, paid.purchaseToken);
      owned = [];
    },
  };
  const exports: Record<string, unknown> = {};
  runInNewContext(source, {
    exports,
    process: { env: {} },
    Error,
    Date,
    Promise,
    queueMicrotask,
    require(id: string) {
      if (id === './mobileBillingProducts') return billingProducts;
      if (id === './invitationProductPolicy') return productPolicy;
      if (id === 'react-native') return { Platform: { OS: overrides.os ?? 'android' } };
      if (id === 'expo-crypto') return {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        digestStringAsync: async (_algorithm: string, raw: string) => {
          calls.push('hash');
          return createHash('sha256').update(raw).digest('hex');
        },
      };
      if (id === 'expo-iap') return sdk;
      if (id === './storage') return { getStoredString: async () => 'customer-1', setStoredString: async () => {} };
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  return {
    calls,
    paid,
    recoverable: exports.getRecoverablePremiumCreationPurchase as (appUserId: string) => Promise<{ purchaseToken: string } | null>,
    purchase: exports.purchaseBillingProduct as (id: string, options: {
      appUserId: string;
      beforeLaunch?: () => Promise<void>;
    }) => Promise<{ purchaseToken: string; transactionIdentifier: string }>,
    history: exports.getBillingTransactionHistory as (options: { appUserId: string }) => Promise<{ transactions: Array<{ purchaseToken: string }> }>,
    finish: exports.finishBillingPurchase as (token: string) => Promise<void>,
    uncharged: exports.isDefinitelyUnchargedBillingError as (value: unknown) => boolean,
  };
}

const good = fixture();
const receipt = await good.purchase(sku, {
  appUserId: 'customer-1',
  beforeLaunch: async () => {
    await Promise.resolve();
    good.calls.push('persisted');
  },
});
assert.equal(receipt.purchaseToken, 'valid-store-token', 'Use Play purchase token for backend verification');
assert.equal(receipt.transactionIdentifier, receipt.purchaseToken,
  'The client sends the purchase token; only Google can certify an order ID.');
assert.deepEqual(good.calls, ['connect', 'products', 'history', 'hash', 'persisted', 'purchase'],
  'Prepare the product and account before persisting, and wait for durable storage before opening Play');
await good.finish(receipt.purchaseToken);
assert.equal(good.calls.filter(x => x === 'finish').length, 1, 'Finish the consumable after server fulfillment');
assert.equal((await good.history({ appUserId: 'customer-1' })).transactions.length, 0);

const failedLookup = fixture({ failProductLookup: true });
await assert.rejects(failedLookup.purchase(sku, {
  appUserId: 'customer-1',
  beforeLaunch: async () => { failedLookup.calls.push('persisted'); },
}), /Play product lookup failed/);
assert.deepEqual(failedLookup.calls, ['connect', 'products'],
  'Product lookup errors must occur before saving a request or opening Play');

const failedPersistence = fixture();
await assert.rejects(failedPersistence.purchase(sku, {
  appUserId: 'customer-1',
  beforeLaunch: async () => {
    await Promise.resolve();
    throw new Error('Purchase intent storage failed');
  },
}), /Purchase intent storage failed/);
assert(!failedPersistence.calls.includes('purchase'), 'Play must not open when storing a request fails');

const cancelled = fixture({ cancelled: true });
await assert.rejects(cancelled.purchase(sku, { appUserId: 'customer-1' }), /취소/);
assert(cancelled.uncharged(await cancelled.purchase('ticket_pack_1', { appUserId: 'customer-1' }).catch(e => e)));
const cancelledAtDispatch = fixture({ cancelOnDispatch: true });
const cancelledDispatchError = await cancelledAtDispatch.purchase(sku, { appUserId: 'customer-1' }).catch(e => e);
assert(cancelledAtDispatch.uncharged(cancelledDispatchError),
  'A native requestPurchase cancellation must clear the pending intent without a charge');
assert.match(cancelledDispatchError.message, /취소/);
const networkAtDispatch = fixture({ networkOnDispatch: true });
const uncertainDispatchError = await networkAtDispatch.purchase(sku, { appUserId: 'customer-1' }).catch(e => e);
assert(!networkAtDispatch.uncharged(uncertainDispatchError),
  'A network error may have charged the customer; the purchase must remain recoverable');
const alreadyOwnedAtDispatch = fixture({ alreadyOwnedOnDispatch: true });
const alreadyOwnedError = await alreadyOwnedAtDispatch.purchase(sku, { appUserId: 'customer-1' }).catch(e => e);
assert(alreadyOwnedAtDispatch.uncharged(alreadyOwnedError),
  'An ITEM_ALREADY_OWNED response cannot have charged for a fresh purchase');
assert.match(alreadyOwnedError.message, /복구/);
const pending = fixture({ pending: true });
await assert.rejects(pending.purchase(sku, { appUserId: 'customer-1' }), /대기/);
assert(!pending.calls.includes('finish'), 'Pending payment must not be consumed');

for (const input of [{ price: 9000 }, { currency: 'USD' }, { missing: true }, { os: 'web' }]) {
  const runtime = fixture(input);
  await assert.rejects(runtime.purchase(sku, { appUserId: 'customer-1' }));
  assert(!runtime.calls.includes('purchase'), 'Incorrect products and platforms cannot charge');
}
const ownedPurchase = fixture().paid;
const owned = fixture({ owned: [ownedPurchase] });
await assert.rejects(owned.purchase(sku, { appUserId: 'customer-1' }), /복구/);
assert(!owned.calls.includes('purchase'), 'An owned premium purchase must stop another checkout');
assert.equal((await owned.recoverable('customer-1'))?.purchaseToken, 'valid-store-token');
assert(!owned.calls.includes('finish'), 'Looking up a purchase must not consume it');
assert.equal(await fixture().recoverable('customer-1'), null);
for (const [purchases, message] of [
  [[{ ...ownedPurchase, purchaseState: 'pending' }], /대기/],
  [[{ ...ownedPurchase, purchaseToken: '' }], /거래/],
  [[{ ...ownedPurchase, obfuscatedAccountIdAndroid: undefined }], /계정/],
  [[{ ...ownedPurchase, obfuscatedAccountIdAndroid: 'different-customer-hash' }], /계정/],
  [[ownedPurchase, { ...ownedPurchase, purchaseToken: 'other-store-token' }], /거래/],
] as const) {
  const runtime = fixture({ owned: [...purchases] });
  await assert.rejects(runtime.recoverable('customer-1'), message);
  assert(!runtime.calls.includes('finish'));
}

const history = fixture({ owned: [ownedPurchase] });
assert.equal((await history.history({ appUserId: 'customer-1' })).transactions[0].purchaseToken, 'valid-store-token');
console.log('Direct Google Play Billing client checks passed (no real charge)');
