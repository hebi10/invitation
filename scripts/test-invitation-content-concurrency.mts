import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type { InvitationPageSeed } from '../src/types/invitationPage';

// Run the real repository, mappers, validation and service; replace only Firebase IO.
// Removing the atomic version check must allow two stale snapshots to win this test.
type Data = Record<string, unknown>;
type Snapshot = { id: string; exists: boolean; data(): Data | undefined };
type Reference = { path: string; id: string; collection(name: string): { doc(id: string): Reference; get(): Promise<{ docs: Snapshot[] }> }; get(): Promise<Snapshot>; set(data: Data): Promise<Map<string, Data>>; update(data: Data): Promise<Map<string, Data>> };
type Transaction = { get(reference: Reference): Promise<Snapshot>; set(reference: Reference, data: Data): void; delete(reference: Reference): void };
type ClientTransaction = { get(reference: Reference): Promise<Omit<Snapshot, 'exists'> & { exists(): boolean }>; set: Transaction['set'] };
const records = new Map<string, Data>();
const nativeRequire = createRequire(import.meta.url);
const modules = new Map<string, { exports: unknown }>();
let pending = Promise.resolve();
let afterSummaryRead: (() => void) | null = null;
let beforeTransaction: (() => void) | null = null;
let afterEditableRead: (() => void) | null = null;
let unfilteredEventReads = 0;
let sendRequest: typeof fetch = async () => { throw new Error('Unexpected network request.'); };
function ref(documentPath: string): Reference {
  return {
    path: documentPath,
    id: documentPath.split('/').at(-1)!,
    collection: (name: string) => collection(`${documentPath}/${name}`),
    get: async () => {
      const value = snapshot(documentPath);
      if (documentPath === 'events/evt_concurrency-test' && afterSummaryRead) {
        const interleave = afterSummaryRead;
        afterSummaryRead = null;
        interleave();
      }
      return value;
    },
    set: async (data: Data) => records.set(documentPath, { ...records.get(documentPath), ...structuredClone(data) }),
    update: async (data: Data) => records.set(documentPath, { ...records.get(documentPath), ...structuredClone(data) }),
  };
}
function snapshot(documentPath: string) {
  const value = structuredClone(records.get(documentPath));
  return { id: documentPath.split('/').at(-1)!, exists: Boolean(value), data: () => value };
}
function collection(name: string, condition?: { field: string; value: unknown }, limit?: number) {
  return {
    doc: (id: string) => ref(`${name}/${id}`),
    limit: (count: number) => collection(name, condition, count),
    where: (field: string, operator: string, value: unknown) => {
      assert.equal(operator, '==');
      return collection(name, { field, value });
    },
    get: async () => {
      if (name === 'events' && !condition) unfilteredEventReads += 1;
      return { docs: [...records.keys()]
        .filter((key) => key.startsWith(`${name}/`) && key.split('/').length === name.split('/').length + 1)
        .filter((key) => !condition || records.get(key)?.[condition.field] === condition.value)
        .slice(0, limit).map(snapshot) };
    },
  };
}
const db = {
  collection,
  runTransaction(callback: (transaction: Transaction) => Promise<unknown>) {
    const result = pending.then(async () => {
      const interleave = beforeTransaction;
      beforeTransaction = null;
      interleave?.();
      const writes: Array<[string, Data | null]> = [];
      const result = await callback({
        get: (reference: Reference) => Promise.resolve(snapshot(reference.path)),
        set: (reference: Reference, data: Data) => { writes.push([reference.path, structuredClone(data)]); },
        delete: (reference: Reference) => { writes.push([reference.path, null]); },
      });
      if (!writes.length && afterEditableRead) {
        const interleave = afterEditableRead;
        afterEditableRead = null;
        interleave();
      }
      for (const [documentPath, data] of writes) {
        if (data === null) records.delete(documentPath);
        else records.set(documentPath, { ...records.get(documentPath), ...data });
      }
      return result;
    });
    pending = result.then(() => undefined, () => undefined);
    return result;
  },
};
const clientFirestore = {
  doc: (_db: unknown, ...parts: string[]) => ref(parts.join('/')),
  getDoc: async (reference: Reference) => { const value = await reference.get(); return { ...value, exists: () => value.exists }; },
  setDoc: async (reference: Reference, data: Data) => reference.set(data),
  runTransaction: (_db: unknown, callback: (transaction: ClientTransaction) => Promise<unknown>) => db.runTransaction((transaction) => callback({
    get: async (reference: Reference) => { const value = await transaction.get(reference); return { ...value, exists: () => value.exists }; },
    set: transaction.set,
  })),
};
function load(file: string): unknown {
  let absolute = path.resolve(file);
  if (!existsSync(absolute)) absolute += '.ts';
  if (modules.has(absolute)) return modules.get(absolute)!.exports;
  const loaded = { exports: {} };
  modules.set(absolute, loaded);
  const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, {
    module: loaded, exports: loaded.exports, Date, Error, console,
    process: { ...process, env: { ...process.env, NEXT_PUBLIC_USE_FIREBASE: 'true' } },
    structuredClone, Buffer, URL, fetch: (...args: Parameters<typeof fetch>) => sendRequest(...args),
    require(id: string) {
      if (id === 'server-only') return {};
      if (id.endsWith('/firebaseAdmin')) return { getServerFirestore: () => db, getServerAuth: () => ({ verifyIdToken: async () => ({ uid: 'owner', email_verified: true }) }) };
      if (id === '@/lib/firebase') return { USE_FIREBASE: true, ensureFirebaseInit: async () => ({ db, auth: { currentUser: { uid: 'owner', getIdToken: async () => 'test-token' } } }) };
      if (id === 'firebase/firestore') return clientFirestore;
      if (id === 'react') return { useCallback: (callback: unknown) => callback, useRef: (value: unknown) => ({ current: value }) };
      if (id.startsWith('@/')) return load(path.resolve('src', id.slice(2)));
      if (id.startsWith('.')) return load(path.resolve(path.dirname(absolute), id));
      return nativeRequire(id);
    },
  });
  return loaded.exports;
}

const { getAllWeddingPageSeeds } = load('src/config/weddingPages.ts') as typeof import('../src/config/weddingPages');
const config = { ...getAllWeddingPageSeeds()[0], slug: 'concurrency-test' };

// The policy must evaluate the editable content itself, including persisted placeholders.
const publicationPolicyPath = 'src/lib/invitationPublication.ts';
assert.ok(existsSync(publicationPolicyPath), 'Publication readiness must reject incomplete invitations before they become public.');
const publicationPolicy = load(publicationPolicyPath) as {
  getInvitationPublicationMissingFields(config: InvitationPageSeed | null | undefined): string[];
  assertInvitationReadyForPublication(config: InvitationPageSeed | null | undefined): void;
};
const { getInvitationPublicationMissingFields, assertInvitationReadyForPublication } = publicationPolicy;
const missingFields = (candidate: InvitationPageSeed | null | undefined) =>
  Array.from(getInvitationPublicationMissingFields(candidate));
const ready: InvitationPageSeed = {
  ...config,
  eventType: 'wedding',
  displayName: '김해나 · 이재호',
  groomName: '김해나',
  brideName: '이재호',
  couple: { groom: { name: '김해나' }, bride: { name: '이재호' } },
  date: '',
  weddingDateTime: { year: 2028, month: 1, day: 29, hour: 14, minute: 30 },
  venue: '한강 행사장',
  pageData: { ceremonyAddress: '서울특별시 마포구 월드컵로 123' },
};
const noPeople = { groom: { name: '' }, bride: { name: '' } };
const nameOnlyEvent = { ...ready, groomName: '', brideName: '', couple: noPeople };
for (const candidate of [
  ready,
  { ...ready, eventType: 'first-birthday', displayName: '김다온' },
  { ...ready, eventType: 'birthday', displayName: '김해나 생일', brideName: '', couple: { ...ready.couple, bride: noPeople.bride } },
  { ...nameOnlyEvent, eventType: 'general-event', displayName: '동네 책 축제' },
  { ...nameOnlyEvent, eventType: 'opening', displayName: '동네책방' },
] satisfies InvitationPageSeed[]) {
  assert.deepEqual(missingFields(candidate), [], `${candidate.eventType}: valid essential details are enough to publish`);
}

for (const candidate of [
  { ...ready, groomName: '신랑 입력 전', couple: { ...ready.couple, groom: { name: '신랑 입력 전' } } },
  { ...ready, brideName: ' 신부 ' },
  { ...ready, eventType: 'first-birthday', displayName: '아기 이름' },
  { ...ready, eventType: 'first-birthday', displayName: '김다온', brideName: '', couple: { ...ready.couple, bride: noPeople.bride } },
  { ...ready, eventType: 'birthday', groomName: '생일 주인공', couple: { ...ready.couple, groom: { name: '생일 주인공' } } },
  { ...nameOnlyEvent, eventType: 'general-event', displayName: '일반 행사' },
  { ...nameOnlyEvent, eventType: 'opening', displayName: '새 매장' },
] satisfies InvitationPageSeed[]) {
  assert.deepEqual(missingFields(candidate), ['name'], `${candidate.eventType}: a persisted placeholder or missing name must prevent publication`);
}

assert.deepEqual(missingFields(null), ['content']);
assert.deepEqual(missingFields({
  ...nameOnlyEvent, displayName: '  ', venue: '  ', pageData: {},
  weddingDateTime: { year: 0, month: 0, day: 0, hour: 0, minute: 0 },
}), ['name', 'dateTime', 'venue', 'address']);
assert.deepEqual(missingFields({ ...ready, weddingDateTime: { ...ready.weddingDateTime, year: 2027 } }), ['dateTime']);
assert.deepEqual(missingFields({ ...ready, weddingDateTime: { ...ready.weddingDateTime, hour: 24 } }), ['dateTime']);
assert.deepEqual(missingFields({ ...ready, venue: '', pageData: { ...ready.pageData, venueName: '한강 행사장' } }), []);
assert.deepEqual(missingFields({ ...ready, pageData: { ceremony: { time: '오후 2:30', location: '3층 그랜드홀' } } }), ['address']);
assert.doesNotThrow(() => assertInvitationReadyForPublication(ready));
assert.throws(() => assertInvitationReadyForPublication({
  ...ready, venue: '', pageData: {}, weddingDateTime: { ...ready.weddingDateTime, day: 30 },
}), (error: Error & { code?: string; status?: number; missingFields?: string[] }) => {
  assert.equal(error.code, 'INVITATION_PUBLICATION_INCOMPLETE');
  assert.equal(error.status, 422);
  assert.deepEqual(Array.from(error.missingFields ?? []), ['dateTime', 'venue', 'address']);
  assert.match(error.message, /(?:일시|날짜).*장소.*주소/);
  return true;
});

const eventPath = 'events/evt_concurrency-test';
const contentPath = `${eventPath}/content/current`;
const now = new Date('2026-10-01T00:00:00Z');
records.set('eventSlugIndex/concurrency-test', { slug: config.slug, eventId: 'evt_concurrency-test', status: 'active' });
records.set(eventPath, {
  eventId: 'evt_concurrency-test', slug: config.slug, eventType: 'wedding', published: false,
  defaultTheme: 'simple', ownerUid: 'owner', stats: { ticketBalance: 5, commentCount: 3 },
  hasCustomContent: true, hasCustomConfig: true, createdAt: now, updatedAt: now, version: 10,
});
records.set(contentPath, { content: config, createdAt: now, updatedAt: now });
const service = load('src/server/invitationPageServerService.ts') as typeof import('../src/server/invitationPageServerService');
const repository = (load('src/server/repositories/eventRepository.ts') as typeof import('../src/server/repositories/eventRepository')).firestoreEventRepository;

// Legacy content begins at 0, independently of summary version/ticket updates.
const initial = await service.getServerEditableInvitationPageConfig(config.slug);
const saves = await Promise.allSettled([
  service.saveServerInvitationPageConfig({ ...initial.config, displayName: 'First edit' }, { expectedVersion: 0, published: true, defaultTheme: 'swiss' }),
  service.saveServerInvitationPageConfig({ ...initial.config, displayName: 'Stale edit' }, { expectedVersion: 0, published: false, defaultTheme: 'simple' }),
]);
assert.equal(saves.filter((entry) => entry.status === 'fulfilled').length, 1, 'Only one save from the same version may commit.');
assert.equal(initial.version, 0, 'Editable reads must return the version of the same content snapshot.');
const conflict = saves.find((entry) => entry.status === 'rejected') as PromiseRejectedResult;
assert.equal(conflict.reason.status, 409);
assert.equal(conflict.reason.code, 'VERSION_CONFLICT');
assert.equal(conflict.reason.currentVersion, 1);
assert.equal(records.get(contentPath)?.version, 1);
assert.equal((records.get(contentPath)?.content as Data)?.displayName, 'First edit');
assert.equal(records.get(eventPath)?.published, true, 'Rejected snapshot must not change publication metadata.');
assert.equal(records.get(eventPath)?.defaultTheme, 'swiss');
assert.equal((records.get(eventPath)?.stats as Data)?.ticketBalance, 5);
assert.equal(records.get(eventPath)?.ownerUid, 'owner');
const saved = await service.getServerEditableInvitationPageConfig(config.slug);
assert.equal(saved.version, 1);
assert.equal(saved.config.displayName, 'First edit');

for (const expectedVersion of [undefined, null, -1, 1.5, '1']) {
  const before = structuredClone([...records]);
  await assert.rejects(repository.saveContentBySlug({ slug: config.slug, config, expectedVersion }), (error: { status?: number }) => error.status === (expectedVersion == null ? 428 : 400));
  assert.deepEqual([...records], before, 'Invalid or unversioned saves cannot write any document.');
}
await repository.saveContentBySlug({ slug: config.slug, config: { ...config, displayName: 'Next edit' }, expectedVersion: 1 });
assert.equal((await repository.findContentBySlug(config.slug)).version, 2);
const clientRepository = load('src/services/repositories/clientEventRepositoryCore.ts') as typeof import('../src/services/repositories/clientEventRepositoryCore');
const adminSaves = await Promise.allSettled([
  clientRepository.saveClientEventContentBySlug({ slug: config.slug, config: { ...config, displayName: 'Admin first' }, expectedVersion: 2, published: false, defaultTheme: 'simple' }),
  clientRepository.saveClientEventContentBySlug({ slug: config.slug, config: { ...config, displayName: 'Admin stale' }, expectedVersion: 2, published: true, defaultTheme: 'classic-r' }),
]);
assert.equal(adminSaves.filter((entry) => entry.status === 'fulfilled').length, 1, 'Admin direct Firestore saves must enforce the same version check.');
assert.equal((records.get(contentPath)?.content as Data)?.displayName, 'Admin first');
assert.equal(records.get(contentPath)?.version, 3);
assert.equal(records.get(eventPath)?.published, false);
assert.equal(records.get(eventPath)?.defaultTheme, 'simple');
assert.equal((records.get(eventPath)?.stats as Data)?.ticketBalance, 5);
assert.equal(records.get(eventPath)?.ownerUid, 'owner');
const route = load('src/app/api/customer/events/[slug]/editable/route.ts') as typeof import('../src/app/api/customer/events/[slug]/editable/route');
const params = { params: Promise.resolve({ slug: config.slug }) };
sendRequest = async (_url, options) => {
  const request = new Request('https://example.test/api/customer/events/concurrency-test/editable', options);
  return options?.method === 'POST' ? route.POST(request, params) : route.GET(request, params);
};
const gateway = (load('src/app/page-wizard/wizardPersistenceGateway.ts') as typeof import('../src/app/page-wizard/wizardPersistenceGateway')).productionWizardPersistenceGateway;
const editable = await gateway.loadEditable(config.slug, false);
assert.equal(editable.version, 3);
assert.equal(editable.config.displayName, 'Admin first');
const customerSave = await gateway.save({ slug: config.slug, config: { ...editable.config, displayName: 'Customer first' }, expectedVersion: editable.version, published: true, defaultTheme: 'classic-r', isAdmin: false });
assert.equal(customerSave.version, 4);
assert.equal(customerSave.config.displayName, 'Customer first');
assert.equal(customerSave.published, false, 'Customer save must retain existing publication authority.');
assert.equal(customerSave.defaultTheme, 'simple');
await assert.rejects(gateway.save({ slug: config.slug, config: editable.config, expectedVersion: editable.version, published: true, defaultTheme: 'simple', isAdmin: false }), (error: { status?: number; code?: string }) => error.status === 409 && error.code === 'VERSION_CONFLICT');
for (const [expectedVersion, expectedStatus] of [[undefined, 428], [null, 428], [-1, 400], ['4', 400]] as const) {
  const response = await route.POST(new Request('https://example.test/', { method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: JSON.stringify({ config, expectedVersion }) }), params);
  assert.equal(response.status, expectedStatus);
  assert.equal(records.get(contentPath)?.version, 4);
}

// The real save hook must keep the local draft/version on conflict and must not call onPersisted.
const hook = load('src/app/page-wizard/hooks/useWizardPersistence.ts') as typeof import('../src/app/page-wizard/hooks/useWizardPersistence');
let replacedDraft = false;
let replacedVersion = false;
let markedSaved = false;
let conflictShown = false;
let released = false;
const persistence = hook.useWizardPersistence({
  formState: editable.config, previewFormState: editable.config, eventType: 'wedding',
  defaultTheme: 'simple', published: false, resolvedPersistedSlug: config.slug, slugInput: config.slug,
  defaultSeedSlug: null, isAdminLoggedIn: false, gateway, persistedVersion: 3,
  setPersistedSlug() {}, setSlugInput() {}, setPublished() {}, setLastSavedAt() {}, setIsSaving() {},
  setFormState() { replacedDraft = true; }, setPersistedVersion() { replacedVersion = true; },
  normalizeFormState: (value) => value, showNotice() {}, showErrorNotice() {},
  onVersionConflict() { conflictShown = true; }, onPersisted() { markedSaved = true; },
  mutationGuard: { tryStart: () => () => { released = true; } },
});
assert.equal(await persistence.persistDraft(), null);
assert.equal(replacedDraft, false);
assert.equal(replacedVersion, false);
assert.equal(markedSaved, false);
assert.equal(conflictShown, true);
assert.equal(released, true);
// A save landing between registry and content reads must not produce old metadata + new version.
const clientService = load('src/services/invitationPageService.ts') as typeof import('../src/services/invitationPageService');
for (const readEditable of [service.getServerEditableInvitationPageConfig, clientService.getEditableInvitationPageConfig]) {
  records.set(eventPath, { ...records.get(eventPath), published: false, visibility: { published: false }, defaultTheme: 'simple', hasCustomConfig: false, hasCustomContent: false });
  afterSummaryRead = () => {
    records.set(eventPath, { ...records.get(eventPath), published: true, visibility: { published: true }, defaultTheme: 'classic-r', hasCustomConfig: true, hasCustomContent: true });
    records.set(contentPath, { ...records.get(contentPath), version: 8, content: { ...config, displayName: 'New coherent snapshot' } });
  };
  const coherent = await readEditable(config.slug);
  assert.ok(coherent);
  assert.equal(coherent.version, 8);
  assert.equal(coherent.published, true, 'Publication state must come from the same snapshot as the content version.');
  assert.equal(coherent.defaultTheme, 'classic-r');
  assert.equal(coherent.hasCustomConfig, true);
  assert.equal(coherent.config.displayName, 'New coherent snapshot');
}

// Publication changes do not bump the content version; a customer save must preserve them.
const customerService = load('src/server/customerEventsService.ts') as typeof import('../src/server/customerEventsService');
records.set(eventPath, { ...records.get(eventPath), published: false, visibility: { published: false }, defaultTheme: 'simple', ownerUid: 'owner' });
const customerDraft = await service.getServerEditableInvitationPageConfig(config.slug);
afterEditableRead = () => {
  records.set(eventPath, { ...records.get(eventPath), published: true, visibility: { published: true }, defaultTheme: 'classic-r' });
};
const publicationSave = await customerService.saveCustomerEditableInvitationPageConfig('owner', config.slug, {
  config: { ...customerDraft.config, displayName: 'Customer preserves publication' }, expectedVersion: customerDraft.version,
  published: false, defaultTheme: 'simple',
});
assert.equal(publicationSave.config?.published, true, 'Customer save must preserve the publication state from its write transaction.');
assert.equal(publicationSave.config?.defaultTheme, 'classic-r', 'Customer save must preserve a concurrent default-theme change.');

const ownershipDraft = await service.getServerEditableInvitationPageConfig(config.slug);
afterEditableRead = () => {
  records.set(eventPath, { ...records.get(eventPath), ownerUid: 'new-owner' });
};
await assert.rejects(customerService.saveCustomerEditableInvitationPageConfig('owner', config.slug, {
  config: { ...ownershipDraft.config, displayName: 'Unauthorized stale owner' }, expectedVersion: ownershipDraft.version,
}), (error: { status?: number }) => error.status === 403);
assert.equal(records.get(contentPath)?.version, ownershipDraft.version, 'A stale owner must not commit content.');
assert.equal((records.get(contentPath)?.content as Data)?.displayName, 'Customer preserves publication');
records.set(eventPath, { ...records.get(eventPath), ownerUid: 'owner' });

const entitlementDraft = await service.getServerEditableInvitationPageConfig(config.slug);
afterEditableRead = () => {
  records.set(contentPath, {
    ...records.get(contentPath), productTier: 'premium', featureFlags: { maxGalleryImages: 18, shareMode: 'card', showMusic: true, showCountdown: true, showGuestbook: true },
    themeState: { defaultTheme: 'classic-r', variants: { simple: { available: true }, 'classic-r': { available: true } } },
  });
};
const entitlementSave = await customerService.saveCustomerEditableInvitationPageConfig('owner', config.slug, {
  config: { ...entitlementDraft.config, displayName: 'Customer preserves entitlement' }, expectedVersion: entitlementDraft.version,
});
assert.equal(entitlementSave.config?.productTier, 'premium', 'Customer save must retain the current product rights.');
assert.equal(entitlementSave.config?.features.maxGalleryImages, 18);
const activeDesigns = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'];
assert.deepEqual(Object.keys(entitlementSave.config?.config.variants ?? {}), activeDesigns);
assert.equal(records.get(eventPath)?.defaultTheme, 'classic-r', 'Historical root URLs survive a normal save.');

unfilteredEventReads = 0;
const owned = await customerService.getCustomerEventOwnershipSnapshot('owner', config.slug);
assert.equal(owned.status, 'owner');
assert.equal(unfilteredEventReads, 0, 'Single ownership lookup must not scan every event.');
records.set('events/evt_other', { ...records.get(eventPath), eventId: 'evt_other', slug: 'other', ownerUid: 'other-owner' });
const ownedList = await customerService.listCustomerOwnedEventSummaries('owner');
assert.equal(ownedList.length, 1);
assert.deepEqual(Array.from(ownedList[0].availableThemes), activeDesigns);
assert.equal(ownedList[0].defaultTheme, 'simple');
assert.equal(unfilteredEventReads, 0, 'Customer event listing must query only its owner.');
for (const [metadata, reason, isPublic] of [
  [{ published: false }, 'private', false],
  [{ published: true, displayPeriod: { isActive: false } }, 'public', true],
  [{ published: true, displayPeriod: { isActive: true, startDate: null, endDate: null } }, 'period-incomplete', false],
  [{ published: true, displayPeriod: { isActive: true, startDate: new Date('2099-01-01'), endDate: new Date('2099-02-01') } }, 'scheduled', false],
  [{ published: true, displayPeriod: { isActive: true, startDate: new Date('2020-01-01'), endDate: new Date('2020-02-01') } }, 'expired', false],
  [{ published: true, deletion: { jobId: 'deletion-job', status: 'running', currentStep: 'block-access', requestedAt: now.toISOString() } }, 'deleting', false],
] as const) {
  records.set(eventPath, { ...records.get(eventPath), visibility: { published: metadata.published }, displayPeriod: null, deletion: null, ...metadata });
  const summaries = await customerService.listCustomerOwnedEventSummaries('owner');
  assert.equal(summaries[0].publicAccess?.reason, reason);
  assert.equal(summaries[0].publicAccess?.isPublic, isPublic);
  if (reason !== 'deleting') {
    const editableSnapshot = await customerService.getCustomerEditableInvitationPageSnapshot('owner', config.slug);
    assert.equal(editableSnapshot.summary?.publicAccess?.reason, reason, 'Editable summary must expose the same public access state as the customer list.');
  }
}
records.set(eventPath, { ...records.get(eventPath), deletion: null, displayPeriod: null });
const commentPath = `${eventPath}/comments`;
for (const [id, status, scheduledDeleteAt] of [
  ['public-comment', 'public', null],
  ['hidden-comment', 'hidden', null],
  ['recoverable-comment', 'pending_delete', new Date('2099-01-01')],
  ['expired-comment', 'pending_delete', new Date('2020-01-01')],
] as const) {
  records.set(`${commentPath}/${id}`, { author: '고객', message: id, pageSlug: config.slug, status, scheduledDeleteAt, createdAt: now });
}
const expiredPath = `${commentPath}/expired-comment`;
const expired = records.get(expiredPath)!;
await assert.rejects(customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'expired-comment', 'restore'));
await assert.rejects(customerService.listCustomerEventGuestbookComments('other-owner', config.slug));
assert.equal(records.get(expiredPath), expired, 'A mutation or non-owner read must never trigger cleanup');
const managedComments = await customerService.listCustomerEventGuestbookComments('owner', config.slug);
assert.equal(records.has(expiredPath), false, 'A verified owner list must clean up expired pending comments');
assert.equal(managedComments.length, 3, 'Customer manager must list recoverable deleted comments and omit expired comments.');
assert.equal(managedComments.some((comment) => comment.id === 'recoverable-comment'), true);
await customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'public-comment', 'hide');
assert.equal(records.get(`${commentPath}/public-comment`)?.status, 'hidden');
await customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'recoverable-comment', 'restore');
assert.equal(records.get(`${commentPath}/recoverable-comment`)?.status, 'public');
assert.equal(records.get(`${commentPath}/recoverable-comment`)?.scheduledDeleteAt, null);
await assert.rejects(customerService.updateCustomerEventGuestbookCommentStatus('other-owner', config.slug, 'hidden-comment', 'restore'));
records.set(`${commentPath}/other-page`, { message: 'other', slug: config.slug, pageSlug: 'different-wedding', status: 'hidden' });
assert.equal((await customerService.listCustomerEventGuestbookComments('owner', config.slug)).length, 3);
await assert.rejects(customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'other-page', 'restore'));
await assert.rejects(customerService.scheduleDeleteCustomerEventGuestbookComment('owner', config.slug, 'other-page'));
assert.equal(records.get(`${commentPath}/other-page`)?.status, 'hidden');
await customerService.scheduleDeleteCustomerEventGuestbookComment('owner', config.slug, 'hidden-comment');
const pendingComment = records.get(`${commentPath}/hidden-comment`)!;
assert.equal(pendingComment.status, 'pending_delete');
assert.equal(Number(pendingComment.scheduledDeleteAt) - Number(pendingComment.deletedAt), 30 * 86400000);
await customerService.scheduleDeleteCustomerEventGuestbookComment('owner', config.slug, 'hidden-comment');
assert.equal(records.get(`${commentPath}/hidden-comment`), pendingComment, 'Retries must not move the recovery deadline');
await assert.rejects(customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'hidden-comment', 'hide'));
assert.equal(records.get(`${commentPath}/hidden-comment`)?.status, 'pending_delete');
await customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'hidden-comment', 'restore');
assert.equal(records.get(`${commentPath}/hidden-comment`)?.status, 'public');
afterSummaryRead = () => { afterSummaryRead = () => {
  records.set(eventPath, { ...records.get(eventPath), ownerUid: 'new-owner' });
}; };
await assert.rejects(customerService.updateCustomerEventGuestbookCommentStatus('owner', config.slug, 'hidden-comment', 'hide'));
assert.equal(records.get(`${commentPath}/hidden-comment`)?.status, 'public', 'Re-check ownership at commit');
records.set(eventPath, { ...records.get(eventPath), ownerUid: 'owner' });
const ownerList = () => customerService.listCustomerEventGuestbookComments('owner', config.slug);
const otherExpired = { ...expired, slug: config.slug, pageSlug: 'different-wedding' };
records.set(`${commentPath}/other-expired`, otherExpired);
for (const changed of [
  { ...expired, status: 'public', scheduledDeleteAt: null },
  { ...expired, status: 'public', deleted: true },
  { ...expired, status: 'hidden' },
  { ...expired, scheduledDeleteAt: new Date('2099-01-01') },
  { ...expired, scheduledDeleteAt: new Date('2021-01-01') },
  { ...expired, eventId: 'different-event' },
  otherExpired,
]) {
  records.set(expiredPath, expired);
  beforeTransaction = () => { records.set(expiredPath, changed); };
  await ownerList();
  assert.equal(records.get(expiredPath), changed, 'A restored, rescheduled or mismatched record must not be removed');
}
assert.equal(records.get(`${commentPath}/other-expired`), otherExpired);
for (const reassigned of [{ ownerUid: 'new-owner' }, { slug: 'different-wedding' }, {
  deletion: { status: 'pending', jobId: 'sample', requestedAt: now.toISOString(), currentStep: 'block-access' },
}]) {
  const original = records.get(eventPath)!;
  records.set(expiredPath, expired);
  beforeTransaction = () => { records.set(eventPath, { ...original, ...reassigned }); };
  await assert.rejects(ownerList());
  assert.equal(records.get(expiredPath), expired, 'Ownership, page and deletion state must be checked at cleanup');
  records.set(eventPath, original);
}
await ownerList();
assert.equal(records.has(expiredPath), false);
// Both save transactions must use the stored URL eligibility, even when old editors omit it.
for (const save of [repository.saveContentBySlug, clientRepository.saveClientEventContentBySlug]) {
  for (const access of ['base-only', 'six-designs', undefined] as const) {
    const initialTheme = access ? 'garden' : 'romantic';
    records.set(eventPath, { ...records.get(eventPath), defaultTheme: initialTheme, supportedVariants: ['romantic'] });
    const original = { ...config, weddingDesignAccess: access, pageData: {
      ceremonyTime: '오전 10:00', ceremonyAddress: '공통 주소',
      themeOverrides: {
        simple: { ceremonyTime: '오후 1:00', ceremonyAddress: '기본 주소' },
        romantic: { ceremonyTime: '오후 3:00', ceremonyAddress: '예전 주소' },
      },
    } };
    records.set(contentPath, { version: 11, content: original });
    await save({ slug: config.slug, expectedVersion: 11, config: {
      ...config, eventType: 'wedding', pageData: { ceremonyTime: '오후 2:00', ceremonyAddress: '' },
    } });
    const saved = (await repository.findContentBySlug(config.slug))!.config;
    assert.equal(saved.weddingDesignAccess, access);
    assert.equal(saved.pageData?.themeOverrides?.romantic?.ceremonyTime, '오후 3:00');
    assert.equal(saved.pageData?.themeOverrides?.simple?.ceremonyTime, '오후 2:00');
    assert.equal(saved.pageData?.themeOverrides?.simple?.ceremonyAddress, '');
    assert.equal(records.get(eventPath)?.defaultTheme, initialTheme);
    assert.deepEqual(records.get(eventPath)?.supportedVariants, activeDesigns);
    assert.equal(records.get(eventPath)?.ownerUid, 'owner');
    await save({ slug: config.slug, expectedVersion: 12, defaultTheme: 'gyeol', config: {
      ...saved, weddingDesignAccess: access ? undefined : 'six-designs',
    } });
    assert.equal(records.get(eventPath)?.defaultTheme, initialTheme, 'A retired design cannot become a new default.');
    assert.equal((await repository.findContentBySlug(config.slug))?.config.weddingDesignAccess, access);
  }
}
// Both editors must decide against the saved event and the original fields, not normalized defaults.
const { createWeddingIntroSettings } = load('src/lib/weddingIntroSettings.ts') as typeof import('../src/lib/weddingIntroSettings');
const opening = createWeddingIntroSettings();
opening.byDesign.garden = 'envelope-tap';
const savedFields = () => records.get(contentPath)!.content as InvitationPageSeed;
const omitted = { ...config, eventType: 'wedding' as const, introStyle: undefined, introPresetId: undefined, weddingIntro: undefined };
const legacy = { ...omitted, introPresetId: 'intro-12' as const, introStyle: 'cinema' as const };
const unsupportedIntro = (error: { status?: number; code?: string }) =>
  error.status === 400 && error.code === 'INTRO_PRESET_EVENT_NOT_ALLOWED';
for (const save of [service.saveServerInvitationPageConfig, clientService.saveInvitationPageConfig]) {
  records.set(eventPath, { ...records.get(eventPath), eventType: 'wedding', ownerUid: 'owner' });
  records.set(contentPath, { version: 17, content: legacy });
  await save(omitted, { expectedVersion: 17 });
  assert.equal(savedFields().weddingIntro, undefined);
  assert.equal(savedFields().introStyle, 'cinema');
  assert.equal(savedFields().introPresetId, 'intro-12');
  await assert.rejects(save({ ...omitted, introPresetId: 'intro-02' }, { expectedVersion: 17 }),
    (error: { status?: number }) => error.status === 409);
  await assert.rejects(save({ ...omitted, eventType: 'birthday', introPresetId: 'intro-02' }, { expectedVersion: 18 }),
    unsupportedIntro);
  await save({ ...legacy, weddingIntro: opening }, { expectedVersion: 18 });
  await assert.rejects(save({ ...omitted, introPresetId: 'none' }, { expectedVersion: 19 }), unsupportedIntro);
  await assert.rejects(save({ ...omitted, weddingIntro: { ...opening, version: 2 } }, { expectedVersion: 19 }), unsupportedIntro);
  await save(omitted, { expectedVersion: 19 });
  assert.equal(savedFields().weddingIntro?.byDesign.garden, 'envelope-tap');
  await save({ ...omitted, weddingIntro: createWeddingIntroSettings() }, { expectedVersion: 20 });
  assert.equal(savedFields().weddingIntro?.byDesign.garden, 'auto');

  const futureOpening = { version: 3, enabled: true, animation: 'future' };
  records.set(contentPath, { version: 21, content: { ...legacy, weddingIntro: futureOpening } });
  const futureView = await service.getServerEditableInvitationPageConfig(config.slug);
  assert.equal(futureView.config.weddingIntro, null);
  await save(futureView.config, { expectedVersion: 21 });
  assert.deepEqual(savedFields().weddingIntro, futureOpening);
  await assert.rejects(save({ ...omitted, weddingIntro: opening }, { expectedVersion: 22 }), unsupportedIntro);

  records.set(eventPath, { ...records.get(eventPath), eventType: 'birthday' });
  records.set(contentPath, { version: 23, content: { ...omitted, eventType: 'birthday' } });
  await assert.rejects(save({ ...omitted, weddingIntro: opening }, { expectedVersion: 23 }), unsupportedIntro);
  await assert.rejects(save({ ...omitted, introPresetId: 'intro-10' }, { expectedVersion: 23 }), unsupportedIntro);
  await save({ ...omitted, eventType: 'birthday', introPresetId: 'intro-06' }, { expectedVersion: 23 });
  assert.equal(savedFields().introPresetId, 'intro-06');
  assert.equal(savedFields().weddingIntro, undefined);
}
await assert.rejects(service.saveServerInvitationPageConfig({ ...omitted, weddingIntro: opening },
  { expectedVersion: 24, customerOwnerUid: 'other-owner' }), (error: { status?: number }) => error.status === 403);
assert.equal(records.get(contentPath)?.version, 24);

// A new mobile invitation has a default editor choice, never a public placeholder.
assert.notEqual(initial.defaultToPublic, true, 'Existing private invitations keep their visibility.');
for (const choice of ['private', 'public', 'toggle'] as const) {
  const draft = await service.createServerInvitationPageDraftFromSeed({
    seedSlug: getAllWeddingPageSeeds()[0].slug, slugBase: 'mobile-initial-' + choice,
    groomName: '신랑 입력 전', brideName: '신부 입력 전', defaultToPublic: true,
  });
  const read = () => service.getServerEditableInvitationPageConfig(draft.slug);
  const guestPage = () => service.getServerInvitationPageBySlug(draft.slug);
  const created = await read();
  assert.equal(created?.published, false);
  assert.equal(await guestPage(), null);
  assert.equal(created?.defaultToPublic, true);
  await assert.rejects(service.saveServerInvitationPageConfig(draft.config, {
    published: true, allowFirstPublication: true, expectedVersion: draft.version,
  }), (error: { status?: number }) => error.status === 422);
  const complete = { ...ready, slug: draft.slug };
  const partial = await service.saveServerInvitationPageConfig(complete, { expectedVersion: draft.version });
  assert.equal((await read())?.published, false, 'A complete intermediate save is still private.');
  assert.equal(await guestPage(), null);
  assert.equal((await read())?.defaultToPublic, true, 'Reopening a draft keeps the first choice.');
  await assert.rejects(service.saveServerInvitationPageConfig(complete, {
    published: true, allowFirstPublication: false, expectedVersion: partial.version,
  }), (error: { status?: number }) => error.status === 403);
  assert.equal((await read())?.published, false);
  if (choice === 'toggle') {
    await service.setServerInvitationPagePublished(draft.slug, true, { allowFirstPublication: true });
  } else {
    await service.saveServerInvitationPageConfig(complete, {
      published: choice === 'public', allowFirstPublication: choice === 'public', expectedVersion: partial.version,
    });
  }
  assert.equal((await read())?.published, choice !== 'private');
  assert.notEqual((await read())?.defaultToPublic, true);
  assert.equal((await guestPage())?.slug, choice === 'private' ? undefined : draft.slug);
  await service.setServerInvitationPagePublished(draft.slug, false);
  assert.equal(await guestPage(), null);
  assert.notEqual((await read())?.defaultToPublic, true, 'Explicit privacy must survive a later edit.');
}
console.log('invitation content concurrency checks passed');
