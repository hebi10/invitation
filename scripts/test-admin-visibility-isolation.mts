import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

type Data = Record<string, unknown>;
type Ref = { path: string; id: string };
const records = new Map<string, Data>();
const eventPath = 'events/evt_design-test';
let admin = true;
let failWrite = false;
let beforeTransaction: (() => void) | null = null;
const writes: Data[] = [];
const snapshot = (ref: Ref) => {
  const data = structuredClone(records.get(ref.path));
  return { id: ref.id, exists: () => Boolean(data), data: () => data };
};
const firestore = { db: {}, modules: {
  doc: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/'), id: parts.at(-1)! }),
  getDoc: async (ref: Ref) => snapshot(ref),
  setDoc: async (ref: Ref, value: Data) => {
    beforeTransaction?.(); beforeTransaction = null;
    if (failWrite) throw new Error('network unavailable');
    writes.push(structuredClone(value));
    records.set(ref.path, { ...records.get(ref.path), ...structuredClone(value) });
  },
  collection: (_db: unknown, name: string) => name,
  where: () => ({}), query: () => ({}), getDocs: async () => ({ docs: [] }),
  runTransaction: async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) => {
    beforeTransaction?.(); beforeTransaction = null;
    return callback({
      get: async (ref: Ref) => snapshot(ref),
      update: (ref: Ref, patch: Data) => {
        if (failWrite) throw new Error('network unavailable');
        writes.push(structuredClone(patch));
        const next = structuredClone(records.get(ref.path)!);
        for (const [key, value] of Object.entries(patch)) {
          const parts = key.split('.');
          if (parts.length === 2) (next[parts[0]] as Data)[parts[1]] = structuredClone(value);
          else next[key] = structuredClone(value);
        }
        records.set(ref.path, next);
      },
    });
  },
} };
// Run administrator server transactions over the same records, replacing only Firebase IO.
function serverCollection(collectionPath: string) {
  return {
    path: collectionPath,
    doc(id: string) {
      const ref = { id, path: `${collectionPath}/${id}` };
      return {
        ...ref,
        collection: (name: string) => serverCollection(`${ref.path}/${name}`),
        get: async () => serverSnapshot(ref),
      };
    },
  };
}
function serverSnapshot(ref: Ref) {
  const data = structuredClone(records.get(ref.path));
  return { id: ref.id, exists: Boolean(data), data: () => data };
}
const serverDb = {
  collection: serverCollection,
  async runTransaction(callback: (tx: unknown) => Promise<void>) {
    beforeTransaction?.();
    beforeTransaction = null;
    const staged: Array<[Ref, Data]> = [];
    const write = (ref: Ref, patch: Data) => staged.push([ref, structuredClone(patch)]);
    await callback({ get: async (ref: Ref) => serverSnapshot(ref), update: write, set: write });
    if (failWrite) throw new Error('network unavailable');
    for (const [ref, patch] of staged) {
      writes.push(patch);
      const current = records.get(ref.path)!;
      const merged = { ...current, ...patch };
      if (patch.visibility) merged.visibility = { ...(current.visibility as Data), ...(patch.visibility as Data) };
      records.set(ref.path, merged);
    }
  },
};
const nativeRequire = createRequire(import.meta.url);
const modules = new Map<string, { exports: unknown }>();
function load(file: string): unknown {
  let absolute = path.resolve(file);
  if (!existsSync(absolute)) absolute += '.ts';
  if (modules.has(absolute)) return modules.get(absolute)!.exports;
  const loaded = { exports: {} };
  modules.set(absolute, loaded);
  const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, { module: loaded, exports: loaded.exports, Date, Error, console, URL, Buffer, structuredClone,
    process: { env: { NEXT_PUBLIC_USE_FIREBASE: 'true' } },
    require(id: string) {
      if (id === 'server-only' || id === 'firebase-admin/firestore') return {};
      if (id.endsWith('/firebaseAdmin')) return { getServerFirestore: () => serverDb };
      if (id === '@/lib/firebase') return { USE_FIREBASE: true, ensureFirebaseInit: async () => ({ auth: null }) };
      if (id === './adminAuth') return { refreshCurrentFirebaseSession: async () => ({ isAdmin: admin }) };
      if (id === './clientFirestoreRepositoryCore' || id === '../clientFirestoreRepositoryCore') return {
        ensureClientFirestoreState: async () => firestore,
        toClientRepositoryDate: (value: unknown, fallback: Date = new Date()) => value instanceof Date ? value : fallback,
      };
      if (id.startsWith('@/')) return load(path.resolve('src', id.slice(2)));
      if (id.startsWith('.')) return load(path.resolve(path.dirname(absolute), id));
      return nativeRequire(id);
    },
  });
  return loaded.exports;
}
const clientEventRepository = load('src/services/repositories/clientEventRepositoryCore.ts') as typeof import('../src/services/repositories/clientEventRepositoryCore');
function seed() {
  records.clear(); writes.length = 0; admin = true; failWrite = false; beforeTransaction = null;
  records.set('eventSlugIndex/design-test', { slug: 'design-test', eventId: 'evt_design-test', eventType: 'wedding', status: 'active' });
  records.set(eventPath, {
    eventId: 'evt_design-test', slug: 'design-test', eventType: 'wedding', defaultTheme: 'simple',
    published: false, visibility: { published: false, displayStartAt: new Date('2026-10-01'), displayEndAt: new Date('2026-10-30') },
    displayPeriod: { isActive: true, startDate: new Date('2026-10-01'), endDate: new Date('2026-10-30') },
    ownerUid: 'customer-before', ownerEmail: 'before@example.test', stats: { ticketBalance: 2, commentCount: 3 },
    security: { hasPassword: true }, title: '기존 행사', version: 7, updatedAt: new Date('2026-10-01'),
  });
  const config = (load('src/config/weddingPages.ts') as typeof import('../src/config/weddingPages')).getRequiredWeddingPageBySlug('kim-shinlang-na-sinbu');
  records.set(`${eventPath}/content/current`, { version: 11, content: { ...config, slug: 'design-test' } });
}

const periods = load('src/services/displayPeriodService.ts') as typeof import('../src/services/displayPeriodService');
const start = new Date('2026-11-01');
const end = new Date('2026-12-01');
seed();
beforeTransaction = () => Object.assign(records.get(eventPath)!, {
  published: true, visibility: { published: true, displayStartAt: null, displayEndAt: null },
  defaultTheme: 'romantic', ownerUid: 'customer-after', version: 14,
});
await periods.setDisplayPeriod('design-test', start, end, true);
let saved = records.get(eventPath)!;
assert.equal(saved.published, true, '기간 저장은 동시 공개 변경을 덮어쓰지 않아야 합니다.');
assert.equal((saved.visibility as Data).published, true);
assert.equal(saved.defaultTheme, 'romantic');
assert.equal(saved.ownerUid, 'customer-after');
assert.equal(saved.version, 14, '기간 변경은 편집 내용 버전을 변경하지 않아야 합니다.');
assert.equal(((saved.visibility as Data).displayStartAt as Date).getTime(), start.getTime());
assert.equal((saved.displayPeriod as Data).isActive, true);
assert.equal(writes.length, 1, '기간은 한 번의 원자적 쓰기로 저장해야 합니다.');
assert.equal(Object.keys(writes[0]).some((key) => key.includes('published')), false);

seed();
beforeTransaction = () => Object.assign(records.get(eventPath)!, {
  defaultTheme: 'romantic', displayPeriod: { isActive: true, startDate: start, endDate: end },
  visibility: { published: false, displayStartAt: start, displayEndAt: end }, ownerUid: 'customer-after',
});
await clientEventRepository.updateClientEventVisibilityBySlug('design-test', { published: true });
saved = records.get(eventPath)!;
assert.equal(saved.published, true);
assert.equal((saved.visibility as Data).published, true);
assert.equal(saved.defaultTheme, 'romantic');
assert.equal(saved.ownerUid, 'customer-after');
assert.equal(((saved.visibility as Data).displayEndAt as Date).getTime(), end.getTime());
assert.equal(saved.version, 7);
assert.deepEqual(Object.keys(writes[0]).sort(), ['published', 'updatedAt', 'visibility.published']);
assert.equal(writes.length, 1);

seed();
records.get(eventPath)!.defaultToPublic = true;
const extended = new Date('2027-11-01');
await periods.setDisplayPeriod('design-test', start, extended, true);
assert.equal((records.get(eventPath)!.displayPeriod as Data).endDate?.valueOf(), extended.valueOf());
assert.equal(records.get(eventPath)?.published, false);
assert.equal(records.get(eventPath)?.defaultToPublic, true, '기간 연장은 첫 공개 선택을 바꾸지 않습니다.');
await clientEventRepository.updateClientEventVisibilityBySlug('design-test', { published: false });
assert.equal(records.get(eventPath)?.defaultToPublic, false, '관리자가 지정한 비공개는 그대로 유지합니다.');

seed();
await periods.deleteDisplayPeriod('design-test');
saved = records.get(eventPath)!;
assert.equal(saved.published, false, '기간 해제로 비공개 이벤트가 공개되면 안 됩니다.');
assert.equal((saved.displayPeriod as Data).isActive, false);
assert.equal((saved.visibility as Data).displayStartAt, null);
assert.equal((saved.visibility as Data).displayEndAt, null);
assert.equal(saved.version, 7);

seed();
await assert.rejects(periods.setDisplayPeriod('design-test', end, start, true), /기간/);
await assert.rejects(periods.setDisplayPeriod('design-test', new Date('invalid'), end, true), /기간/);
assert.equal(writes.length, 0);
seed();
beforeTransaction = () => { records.delete(eventPath); };
await assert.rejects(clientEventRepository.updateClientEventVisibilityBySlug('design-test', { published: true }), /찾을 수/);
assert.equal(records.has(eventPath), false, '삭제된 이벤트를 복구하면 안 됩니다.');
seed();
beforeTransaction = () => { records.get('eventSlugIndex/design-test')!.status = 'deleted'; };
await assert.rejects(clientEventRepository.updateClientEventVisibilityBySlug('design-test', { published: true }), /주소/);
assert.equal(writes.length, 0);
seed(); failWrite = true;
await assert.rejects(periods.setDisplayPeriod('design-test', start, end, true), /network unavailable/);
assert.equal(records.get(eventPath)?.published, false);
failWrite = false;
await periods.setDisplayPeriod('design-test', start, end, true);
assert.equal((records.get(eventPath)?.displayPeriod as Data).isActive, true);
assert.equal(records.get(`${eventPath}/content/current`)?.version, 11);
console.log('Admin visibility and period atomic field isolation checks passed');

const { isAdminEventSettings } = load('src/lib/adminEventSettings.ts') as typeof import('../src/lib/adminEventSettings');
const { firestoreEventRepository } = load('src/server/repositories/eventRepository.ts') as typeof import('../src/server/repositories/eventRepository');
const settings = {
  expected: { published: false, enabled: true, startAt: Date.parse('2026-10-01'), endAt: Date.parse('2026-10-30') },
  period: { enabled: true, startAt: start.getTime(), endAt: end.getTime() },
};
assert.ok(isAdminEventSettings(settings));
for (const period of [
  { enabled: true, startAt: 2, endAt: 1 }, { enabled: false, startAt: 1, endAt: 2 },
  { enabled: true, startAt: null, endAt: 2 }, { enabled: true, startAt: 1, endAt: Infinity },
]) assert.equal(isAdminEventSettings({ ...settings, period }), false);

const saveSettings = (published = false) => firestoreEventRepository.setPublicationBySlug('design-test', {
  settings, published, expectedVersion: 11, requireReviewMatch: true,
});
seed();
records.get(eventPath)!.defaultToPublic = true;
await saveSettings();
assert.equal(writes.length, 1);
assert.equal(records.get(eventPath)?.defaultToPublic, true);
assert.equal(records.get(eventPath)?.published, false);
assert.equal((records.get(eventPath)?.displayPeriod as Data).endDate?.valueOf(), end.getTime());
await assert.rejects(saveSettings(), { status: 409 }, 'A stale period cannot be saved again.');
assert.equal(writes.length, 1);

seed();
records.get(`${eventPath}/content/current`)!.content = {
  slug: 'design-test', eventType: 'wedding', displayName: '김해나 · 이재호', groomName: '김해나', brideName: '이재호',
  couple: { groom: { name: '김해나' }, bride: { name: '이재호' } },
  weddingDateTime: { year: 2028, month: 1, day: 29, hour: 14, minute: 30 },
  venue: '한강 행사장', pageData: { ceremonyAddress: '서울특별시 마포구 월드컵로 123' },
};
failWrite = true;
await assert.rejects(saveSettings(true), /network unavailable/);
assert.equal(writes.length, 0);
assert.equal(records.get(eventPath)?.published, false);
assert.equal((records.get(eventPath)?.displayPeriod as Data).startDate?.valueOf(), settings.expected.startAt);
failWrite = false;
await saveSettings(true);
assert.equal(writes.length, 1);
assert.equal(records.get(eventPath)?.published, true);
assert.equal((records.get(eventPath)?.visibility as Data).published, true);
assert.equal((records.get(eventPath)?.visibility as Data).displayEndAt?.valueOf(), end.getTime());
assert.equal((records.get(eventPath)?.displayPeriod as Data).endDate?.valueOf(), end.getTime());
assert.equal(records.get(`${eventPath}/content/current`)?.version, 11);
assert.equal(records.get(eventPath)?.ownerUid, 'customer-before');
assert.equal(records.get(eventPath)?.defaultTheme, 'simple');

for (const change of [
  () => { records.get(eventPath)!.billingAccessHold = { reason: 'review' }; },
  () => { (records.get(eventPath)!.visibility as Data).published = true; },
  () => { records.get(`${eventPath}/content/current`)!.version = 12; },
  () => { records.get('eventSlugIndex/design-test')!.status = 'revoked'; },
]) {
  seed();
  beforeTransaction = change;
  await assert.rejects(saveSettings(), { status: 409 });
  assert.equal(writes.length, 0);
}
seed();
records.get(eventPath)!.publicationReview = {
  requestedByUid: 'customer-before', requestedAt: start, requestedContentVersion: 11,
};
await assert.rejects(saveSettings(true), { status: 409 });
assert.equal(writes.length, 0);

const { moderateAdminEventComment } = load('src/server/repositories/eventCommentRepository.ts') as typeof import('../src/server/repositories/eventCommentRepository');
const commentsPath = `${eventPath}/comments`;
const commentPath = `${commentsPath}/c1`;
seed();
records.set(commentPath, { pageSlug: 'design-test', status: 'public', deleted: false });
const moderate = (action: 'hide' | 'restore' | 'scheduleDelete') =>
  moderateAdminEventComment('design-test', commentsPath, 'c1', action);
await moderate('hide');
assert.equal(records.get(commentPath)?.status, 'hidden');
await moderate('restore');
assert.equal(records.get(commentPath)?.status, 'public');
await assert.rejects(moderateAdminEventComment('design-test', 'events/other/comments', 'c1', 'hide'), { status: 409 });
await moderate('scheduleDelete');
assert.equal(records.get(commentPath)?.status, 'pending_delete');
const scheduled = records.get(commentPath)?.scheduledDeleteAt;
for (const action of ['hide', 'restore', 'scheduleDelete'] as const) await assert.rejects(moderate(action), { status: 409 });
assert.equal(records.get(commentPath)?.scheduledDeleteAt, scheduled);
assert.equal(writes.length, 3);
console.log('Admin combined settings and guestbook transaction checks passed');
