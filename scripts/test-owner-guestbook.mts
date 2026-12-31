import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

let expireRequest: (() => void) | undefined;
function load<T>(filename: string, dependencies: Record<string, unknown> = {}) {
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  runInNewContext(code, {
    exports, Response, Request, Date, URL, console, AbortController,
    setTimeout: (callback: () => void) => { expireRequest = callback; },
    clearTimeout: () => { expireRequest = undefined; },
    require(id: string) {
      if (id === 'next/server') return { NextResponse: Response };
      return dependencies[id] ?? {};
    },
  });
  return exports as T;
}

const api = load<typeof import('../src/server/clientEditorMobileApi')>('src/server/clientEditorMobileApi.ts', {
  '@/lib/invitationPublicAccess': load('src/lib/invitationPublicAccess.ts', {
    '@/server/eventDeletionPolicy': load('src/server/eventDeletionPolicy.ts'),
  }),
  './repositories/eventReadThroughDtos': load('src/server/repositories/eventReadThroughDtos.ts'),
});
const permissions = api.resolveMobileClientEditorPermissions({ scopes: ['canManageGuestbook', 'canManagePublication'] });
assert.equal(permissions.canManageGuestbook, false, 'An existing device scope must not authorize guestbook operations');
assert.equal(permissions.canManagePublication, true);
assert.equal(permissions.canEditInvitation, true);

const slug = 'owned-wedding';
const request = (query = '') => new Request('https://example.test/dashboard' + query);
const context = { params: Promise.resolve({ slug, commentId: 'sample' }) };
type Handler = (request: Request, routeContext: typeof context) => Promise<Response>;
let commentReads = 0;
let requestedContentVersion = 1;
const deps = {
  '@/server/clientEditorMobileApi': {
    ...api,
    authorizeMobileClientEditorRequest: async () => ({ permissions }),
    getServerGuestbookCommentCountByPageSlug: async () => ++commentReads,
    getServerGuestbookCommentsByPageSlug: async () => { commentReads++; return []; },
    buildMobileInvitationLinks: () => ({}),
  },
  '@/server/repositories/eventRepository': {
    resolveStoredEventBySlug: async (target: string) => {
      assert.equal(target, slug);
      return { summary: {
        ownerUid: 'owner', published: false,
        publicationReview: { requestedAt: new Date(), requestedByUid: 'owner', requestedContentVersion },
      } };
    },
  },
  '@/server/invitationPageServerService': {
    getServerEditableInvitationPageConfig: async () => ({ slug, published: false, version: 2 }),
    getServerInvitationPageDisplayPeriodSummary: async () => ({ enabled: false }),
  },
  '@/server/pageTicketServerService': { getServerPageTicketCount: async () => 0 },
};
const base = 'src/app/api/mobile/client-editor/pages/[slug]/';
const dashboard = load<{ GET: Handler }>(base + 'dashboard/route.ts', deps);
const result = await dashboard.GET(request(), context);
assert.equal(result.status, 200);
const overview = await result.json();
assert.equal(overview.page.slug, slug);
assert.equal(overview.page.reviewStatus, 'stale');
requestedContentVersion = 2;
const resubmitted = await (await dashboard.GET(request(), context)).json();
assert.equal(resubmitted.page.reviewStatus, 'pending');
assert.equal(resubmitted.page.published, false);
assert.equal('publicationReview' in resubmitted.page, false);
assert.equal(overview.commentCount, 0);
assert.deepEqual(overview.comments, []);
assert.equal(overview.commentsIncluded, false);
assert.equal((await dashboard.GET(request('?includeComments=true'), context)).status, 403);
assert.equal(commentReads, 0, 'Editor access must not fetch even counts');

// A mapper may normalize pageSlug from slug. Reject conflicting raw identities before that happens.
const eventId = 'sample-event';
const rowsById = [
  { slug, pageSlug: 'other' }, { slug: 'other', pageSlug: slug }, { eventId: 'other', pageSlug: slug },
  { pageSlug: slug }, { message: 'legacy entry' },
].map((value, index) => ({ id: String(index), exists: true, data: () => value }));
const pagination = load<typeof import('../src/lib/guestbookPagination')>('src/lib/guestbookPagination.ts', {
  './guestbookComments': load('src/lib/guestbookComments.ts'),
});
const ordered = Array.from({ length: 26 }, (_, index) => ({
  id: String(index + 1),
  data: () => ({
    slug, pageSlug: index < 25 ? 'other' : slug, status: 'public',
    createdAt: { seconds: 50 - index, nanoseconds: 0 },
  }),
}));
const collection = {
  get: async () => ({ docs: rowsById }),
  doc: (id: string) => ({ get: async () => rowsById[Number(id)] }),
  orderBy: () => collection,
  startAfter: (_time: unknown, id: string) => ({
    limit: (limit: number) => ({ get: async () => ({ docs: ordered.slice(Number(id), Number(id) + limit) }) }),
  }),
};
const comments = load<typeof import('../src/server/repositories/eventCommentRepository')>(
  'src/server/repositories/eventCommentRepository.ts', {
    '@/lib/guestbookPagination': pagination,
    'firebase-admin/firestore': { FieldPath: { documentId: () => 'id' }, Timestamp: class {} },
    '../firebaseAdmin': { getServerFirestore: () => ({ collection: () => ({ doc: () => ({ collection: () => collection }) }) }) },
    './eventRepository': { resolveStoredEventBySlug: async () => ({ summary: { eventId, slug } }) },
    './eventReadThroughDtos': {
      buildEventCommentRecordFromEventDoc: (_target: unknown, id: string, data: object) => ({ id, pageSlug: slug, eventId, data }),
    },
  }).firestoreEventCommentRepository;
assert.deepEqual(Array.from(await comments.listByPageSlug(slug), row => row.id), ['3', '4']);
for (const id of ['0', '1', '2']) assert.equal(await comments.findByPageSlugAndId(slug, id), null);
const nextPage = await comments.listPublicPageBySlug(slug, {
  limit: 1, cursor: pagination.encodeCommentCursor({ mode: 'ordered', id: '0', seconds: 51, nanoseconds: 0 }),
});
assert.deepEqual(Array.from(nextPage.comments, row => row.id), ['26'],
  'A full batch of conflicting identities must preserve the scan cursor to the next valid row');

const mobile = load<{ POST: Handler; DELETE: Handler }>(base + 'comments/[commentId]/route.ts', deps);
const legacy = load<{ DELETE: Handler }>('src/app/api/client-editor/pages/[slug]/comments/[commentId]/route.ts');
for (const handler of [mobile.POST, mobile.DELETE, legacy.DELETE]) {
  assert.equal((await handler(request(), context)).status, 403, 'An editor session cannot change guestbook entries');
}
const requests: { path: string; method: string; body?: string }[] = [];
let simulatedSlug = slug;
let owner = true;
const errors = load<typeof import('../apps/mobile/src/lib/apiErrors')>('apps/mobile/src/lib/apiErrors.ts');
let requestSignal: AbortSignal | null | undefined;
let responseGate: Promise<void> | null = null;
let requestStarted: (() => void) | null = null;
const apiClient = load<typeof import('../apps/mobile/src/lib/apiComments')>('apps/mobile/src/lib/apiComments.ts', {
  './apiErrors': errors,
  './apiCore': {
    buildApiUrl: (_base: string, path: string) => path,
    createHeaders: () => ({}),
    readJsonResponse: async (response: Response) => response.json(),
    fetchWithRetry: async (path: string, init: RequestInit) => {
      requestSignal = init.signal;
      requests.push({ path, method: init.method ?? 'GET', body: init.body as string });
      requestStarted?.();
      if (responseGate) await responseGate;
      if (path.endsWith('/ownership')) {
        return Response.json({ success: true, status: owner ? 'owner' : 'different-owner', summary: { eventId: 'a', slug } });
      }
      return Response.json({ success: true, comments: [{ id: 'one', pageSlug: simulatedSlug, status: 'hidden',
        author: '하객', message: '축하' }] });
    },
  },
});
assert.equal(typeof apiClient.createOwnerGuestbookSession, 'function');
const getSession = (read: () => Promise<string | null>) => apiClient.createOwnerGuestbookSession('https://example.test', slug, read);
let tokenReads = 0;
const session = getSession(async () => { tokenReads++; return 'synthetic'; });
const first = session.run();
assert.equal(session.isBusy(), true);
assert.equal(await session.run(), null, 'Concurrent taps must not send duplicate requests');
assert.equal((await first)?.[0]?.message, '축하');
assert.equal(session.isBusy(), false);
assert.equal(requests[0].path, '/api/customer/events/owned-wedding/comments');
for (const action of ['hide', 'restore', 'scheduleDelete'] as const) {
  await session.run({ commentId: 'one', action });
  const update = requests.at(-2)!;
  assert.equal(update.path, '/api/customer/events/owned-wedding/comments/one');
  assert.equal(update.method, action === 'scheduleDelete' ? 'DELETE' : 'PATCH');
  if (action !== 'scheduleDelete') assert.equal(JSON.parse(update.body!).action, action);
  assert.equal(requests.at(-1)?.method, 'GET', 'Refresh from server after moderation');
}
assert.equal(tokenReads, requests.length);
assert.equal(await session.stillOwned('a'), true);
assert.equal(await session.stillOwned('b'), false);
owner = false;
assert.equal(await session.stillOwned('a'), false);
simulatedSlug = 'different-wedding';
await assert.rejects(session.run(), 'Never render a response belonging to another invitation');
const count = requests.length;
const stale = getSession(async () => 'synthetic');
const late = stale.run({ commentId: 'one', action: 'restore' });
stale.dispose();
assert.equal(await late, null);
assert.equal(requests.length, count, 'Sign out while resolving credentials invalidates queued writes');
await assert.rejects(getSession(async () => null).run(), (failure: unknown) =>
  failure instanceof errors.MobileApiError && failure.status === 401);
assert.equal(requests.length, count);
simulatedSlug = slug;
let release!: () => void;
responseGate = new Promise<void>(resolve => { release = resolve; });
const started = new Promise<void>(resolve => { requestStarted = resolve; });
const prior = getSession(async () => 'synthetic');
const pending = prior.run();
await started;
prior.dispose();
assert.equal(requestSignal?.aborted, true, 'Closing the modal must abort outstanding requests');
release();
assert.equal(await pending, null, 'A response already in transit cannot repopulate a closed session');

let resolveToken!: (token: string) => void;
const slowToken = new Promise<string>(resolve => { resolveToken = resolve; });
const timed = getSession(() => slowToken);
const beforeStall = requests.length;
const blocked = timed.run({ commentId: 'one', action: 'hide' });
assert.ok(expireRequest);
expireRequest();
await assert.rejects(blocked);
assert.equal(timed.isBusy(), false, 'A stalled request must not keep the modal locked');
resolveToken('synthetic');
await Promise.resolve();
await Promise.resolve();
assert.equal(requests.length, beforeStall, 'Late authentication cannot dispatch a timed-out write');
assert.equal((await timed.run())?.[0]?.message, '축하');
const fields = { all: 9, public: 7, hidden: 1, pending_delete: 1 };
const rows = Array.from({ length: 9 }, (_, index) => ({
  id: String(index), author: `하객${index}`, message: index === 8 ? '축하합니다'.repeat(50) : '안녕하세요',
  pageSlug: slug, status: index === 0 ? 'hidden' : index === 1 ? 'pending_delete' : 'public',
  createdAt: null, hiddenAt: null, deletedAt: null, restoredAt: null, scheduledDeleteAt: null,
} as const));
let cursor = 0;
const state: unknown[] = [];
const hook = load<typeof import('../apps/mobile/src/features/manage/hooks/useGuestbook')>(
  'apps/mobile/src/features/manage/hooks/useGuestbook.ts', {
    '../shared': { GUESTBOOK_PAGE_SIZE: 8 },
    react: {
      useLayoutEffect: () => {},
      useMemo: (value: () => unknown) => value(),
      useState: (initial: unknown) => {
        const slot = cursor++;
        return [state[slot] ?? initial, (next: unknown) => { state[slot] = next; }];
      },
    },
  });
const render = (length = 9) => {
  cursor = 0;
  return hook.useGuestbook({ scope: slug, comments: rows.slice(0, length) });
};
assert.equal(render(0).filteredCount, 0);
assert.equal(render(1).guestbookPageComments.length, 1);
assert.deepEqual({ ...render().counts }, fields);
assert.equal(render().guestbookPageComments.length, 8);
render().setGuestbookPage(2);
assert.equal(render().guestbookPageComments[0]?.id, '8');
render().setGuestbookSearchQuery('  축하  ');
assert.equal(render().filteredCount, 1);
render().setFilter('hidden');
assert.equal(render().filteredCount, 0);
render().setGuestbookSearchQuery('하객0');
assert.equal(render().guestbookPageComments[0]?.id, '0');

// Exercise the actual native modal's callbacks with synthetic elements, without loading an Expo runtime.
type Element = { type: string; props: Record<string, unknown> };
let confirm: unknown = null;
const jsx = (type: string, props: Element['props']) => ({ type, props });
const modal = load<{ GuestbookModal(props: object): Element }>('apps/mobile/src/features/manage/components/GuestbookModal.tsx', {
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
  'react': { useState: () => [confirm, (next: unknown) => { confirm = next; }], useRef: () => ({ current: null }) },
  'react-native': {
    Modal: 'modal', KeyboardAvoidingView: 'body', View: 'view', Pressable: 'press', ScrollView: 'scroll',
    TextInput: 'input', Platform: { OS: 'android' }, StyleSheet: { create: (styles: object) => styles },
  },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  '@expo/vector-icons': { Ionicons: 'icon' },
  '../../../components/AppText': { AppText: 'text' },
  '../../../components/ActionButton': { ActionButton: 'button' },
  '../../../constants/uiTokens': { APP_CONTROL_MIN_HEIGHT: 48, getScaledTypography: () => ({}) },
  '../../../contexts/PreferencesContext': { useVisualPreferences: () => ({ palette: {}, fontScale: 1 }) },
});
function flatten(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...flatten(element.props.children)];
}
const restored: string[] = [];
function button(label: string, saving = false) {
  const elements = flatten(modal.GuestbookModal({
    visible: true, invitationName: '가상 청첩장', comments: rows.slice(0, 2), totalCount: 2, filteredCount: 2,
    searchQuery: '', page: 1, totalPages: 1, saving, onRestoreComment: (id: string) => restored.push(id),
  }));
  const target = elements.find(item => item.props.accessibilityLabel === label || item.props.children === label);
  assert.ok(target, label);
  return target.props as { disabled?: boolean; onPress(): void };
}
button('하객1 방명록 복구 후 공개').onPress();
assert.equal(restored.length, 0, 'Opening a confirmation must not make an entry public');
button('취소').onPress();
assert.equal(restored.length, 0);
button('하객1 방명록 복구 후 공개').onPress();
assert.equal(button('하객1 방명록 복구 후 공개 확인', true).disabled, true);
button('하객1 방명록 복구 후 공개 확인').onPress();
assert.deepEqual(restored, ['1']);
console.log('Owner-only guestbook boundaries passed');
