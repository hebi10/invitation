import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as customerWorkspace from '../src/lib/customerInvitationWorkspace.ts';
import { buildConnectReturnTo } from '../src/lib/customerAuthReturn.ts';
import * as previewLinks from '../src/lib/eventPreviewLinks.ts';
import * as invitationThemes from '../src/lib/invitationThemes.ts';
import * as invitationShareLinks from '../src/lib/invitationShareLinks.ts';
import { appQueryKeys } from '../src/lib/appQuery.ts';
import { getInvitationPublicAccessState } from '../src/lib/invitationPublicAccess.ts';

// Keep real component effects, dependencies, refs, and event handlers. Only platform I/O is replaced.
function mount(file: string, modules: Record<string, unknown>, globals: Record<string, unknown> = {}, exported = 'default') {
  const slots: unknown[] = [];
  const effects: (() => void)[] = [];
  let cursor = 0;
  const changed = (before: unknown[] | undefined, after: unknown[]) => !before || after.some((value, index) => !Object.is(before[index], value));
  const react = {
    useState(initial: unknown) { const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next: unknown) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; },
    useRef(initial: unknown) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect(fn: () => (() => void) | void, deps: unknown[]) { const index = cursor++;
      const previous = slots[index] as { deps: unknown[]; cleanup?: () => void } | undefined;
      if (changed(previous?.deps, deps)) { const entry = { deps, cleanup: undefined as (() => void) | undefined }; slots[index] = entry;
        effects.push(() => { previous?.cleanup?.(); entry.cleanup = fn() ?? undefined; }); } },
    useMemo(fn: () => unknown, deps: unknown[]) { const index = cursor++;
      const previous = slots[index] as { deps: unknown[]; value: unknown } | undefined;
      if (changed(previous?.deps, deps)) slots[index] = { deps, value: fn() };
      return (slots[index] as { value: unknown }).value; },
    useCallback(fn: unknown, deps: unknown[]) { return react.useMemo(() => fn, deps); },
  };
  const exports: Record<string, unknown> = {};
  const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  runInNewContext(source + (exported === 'default' ? '' : `\nexports.${exported} = ${exported};`), { exports, console, setTimeout, clearTimeout, AbortController, ...globals, require(id: string) {
    if (id === 'react') return react;
    if (id === 'react/jsx-runtime') return { jsx: (type: unknown, props: unknown) => ({ type, props }), jsxs: (type: unknown, props: unknown) => ({ type, props }) };
    return modules[id] ?? {};
  } });
  return {
    render(props = {}) { cursor = 0; const tree = (exports[exported] as (props: object) => unknown)(props); for (const effect of effects.splice(0)) effect(); return tree; },
  };
}
function button(tree: unknown, label: string): { disabled?: boolean; onClick?: () => void; onPress?: () => void } | undefined {
  if (!tree || typeof tree !== 'object') return undefined;
  const node = tree as { props?: { children?: unknown; disabled?: boolean; onClick?: () => void; onPress?: () => void } };
  if (node.props?.children === label) return node.props;
  for (const child of [node.props?.children].flat(Infinity)) { const found = button(child, label); if (found) return found; }
  return undefined;
}
type Element = { type: unknown; props: Record<string, unknown> };
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element;
  return [element, ...elements(element.props.children)];
}
const settle = () => new Promise(resolve => setImmediate(resolve));

{
  let linkToken = 'new-b';
  const calls: string[] = [];
  const destinations: string[] = [];
  const completions: Record<string, (success: boolean) => void> = {};
  const auth = { isAuthenticated: true, isReady: true, authError: null,
    clearAuthError() {}, loginWithLinkToken: (token: string) => { calls.push(token); return new Promise<boolean>(resolve => { completions[token] = resolve; }); } };
  const router = { replace: (path: string) => destinations.push(path) };
  const screen = mount('apps/mobile/src/app/login.tsx', {
    'expo-router': { Redirect: 'Redirect', useRouter: () => router, useLocalSearchParams: () => ({ linkToken }), useFocusEffect() {} },
    'react-native': { Platform: { OS: 'android' }, StyleSheet: { create: (value: unknown) => value } },
    '../contexts/AuthContext': { useAuth: () => auth },
    '../contexts/PreferencesContext': { usePreferences: () => ({ isReady: true, palette: {} }) },
    '../hooks/useNoticeToast': { useNoticeToast() {} },
    '../lib/appDeepLink': { normalizeLoginRedirectPath: () => '/manage' },
  });
  const pending = screen.render() as { type: string };
  assert.deepEqual(calls, ['new-b'], 'An existing A session must still exchange incoming B link exactly once');
  assert.notEqual(pending.type, 'Redirect', 'An existing session must not redirect while a new link is unresolved');
  linkToken = 'new-c';
  screen.render();
  completions['new-b'](true);
  await settle();
  assert.deepEqual(destinations, [], 'An obsolete B exchange must not navigate after C arrives');
  completions['new-c'](false);
  await settle();
  const failed = screen.render();
  assert.notEqual((failed as { type: string }).type, 'Redirect', 'A failed new link must offer recovery before using the existing session');
  const retry = button(failed, '앱 연동 다시 시도');
  assert.ok(retry?.onPress, 'Failed link must be retryable');
  retry.onPress();
  screen.render();
  assert.deepEqual(calls, ['new-b', 'new-c', 'new-c']);
  completions['new-c'](true);
  await settle();
  assert.deepEqual(destinations, ['/manage']);
}

{
  let inspections = 0;
  const inspect = async (_slug: string, token: string) => { inspections++; assert.equal(token, 'retained-token');
    if (inspections === 1) throw new Error('네트워크 연결을 확인해 주세요.');
    return { status: 'valid', displayName: '청첩장' }; };
  const screen = mount('src/app/connect/[slug]/ConnectOwnershipClient.tsx', {
    'next/navigation': { useRouter: () => ({ replace() {} }) },
    '@/contexts': { useAdmin: () => ({ isLoggedIn: false, isAdminLoading: false }) },
    '@/services/eventOwnershipInviteService': { inspectOwnershipInvite: inspect },
    '@/lib/customerAuthReturn': { buildConnectReturnTo: () => '/connect/sample#token=retained-token' },
    '../connect.module.css': { __esModule: true, default: {} },
  }, { TextEncoder, URLSearchParams, window: { location: { hash: '#token=retained-token' }, crypto: { subtle: { digest: async () => new Uint8Array([1]).buffer } } } });
  screen.render({ slug: 'sample' }); await settle();
  screen.render({ slug: 'sample' }); await settle();
  const retry = button(screen.render({ slug: 'sample' }), '다시 시도');
  assert.ok(retry?.onClick, 'The very first inspect failure must expose retry, before linkValidated is true');
  retry.onClick();
  screen.render({ slug: 'sample' }); await settle();
  screen.render({ slug: 'sample' });
  assert.equal(inspections, 2, 'Retry must inspect the retained token, not just rerun consumption');
}

// A paid link must not bind to a signed-in account until the buyer explicitly confirms it.
{
  const slug = 'wedding-sale-fixture';
  const destinations: string[] = [];
  const connected: string[] = [];
  const session = { isAdminLoading: false, isAdminLoggedIn: false, isLoggedIn: false,
    authUser: null as { uid: string; emailVerified: boolean } | null };
  const screen = mount('src/app/connect/[slug]/ConnectOwnershipClient.tsx', {
    'next/navigation': { useRouter: () => ({ replace: (path: string) => destinations.push(path) }) },
    '@/contexts': { useAdmin: () => session },
    '@/services/eventOwnershipInviteService': {
      inspectOwnershipInvite: async () => ({ status: 'valid', displayName: '새 청첩장', salesIssued: true }),
      consumeCustomerOwnershipInvite: async (key: string, _token: string, uid: string) => connected.push(key + '/' + uid),
    },
    '@/lib/customerAuthReturn': { buildConnectReturnTo },
    '../connect.module.css': { __esModule: true, default: {} },
  }, { TextEncoder, URLSearchParams, window: { location: { hash: '#token=sale-fixture' },
    crypto: { subtle: { digest: async () => new Uint8Array([1]).buffer } } } });
  const view = async () => {
    screen.render({ slug }); await settle();
    return screen.render({ slug });
  };
  await view();
  const login = await view();
  assert.ok(button(login, '모바일 청첩장 만들기'));
  assert.ok(elements(login).some(({ props }) => props.allowSignUp && props.returnTo === buildConnectReturnTo(slug, 'sale-fixture')));
  session.isLoggedIn = true;
  session.authUser = { uid: 'buyer', emailVerified: false };
  const unverified = await view();
  assert.ok(button(unverified, '인증 상태 확인'));
  assert.equal(button(unverified, '이 계정으로 연결'), undefined);
  session.authUser.emailVerified = true;
  const confirm = button(await view(), '이 계정으로 연결');
  assert.ok(confirm?.onClick);
  assert.equal(connected.length, 0);
  confirm.onClick();
  confirm.onClick();
  await settle();
  assert.deepEqual(connected, [slug + '/buyer']);
  assert.deepEqual(destinations, ['/page-wizard/' + slug]);
  console.log('Sales: signup, verification screen, explicit account confirmation and editor navigation passed');
}

for (const surface of ['list', 'result']) {
  let copyMode: 'success' | 'failed' | 'throw' = 'failed';
  const schedule = { published: true, displayPeriodEnabled: true,
    displayPeriodStart: new Date('2027-05-06T00:00:00Z'), displayPeriodEnd: new Date('2027-05-07T00:00:00Z') };
  const event = { eventId: 'event-1', slug: 'our event', eventType: 'wedding', published: true,
    defaultTheme: 'garden', weddingDesignAccess: 'base-only', availableThemes: ['simple', 'romantic'],
    publicAccess: getInvitationPublicAccessState(schedule, new Date('2027-05-05T00:00:00Z')) };
  const copiedAddresses: string[] = [];
  const modules = {
    '@/contexts': { useAdmin: () => ({ authUser: { uid: 'owner', emailVerified: true }, isLoggedIn: true, isAdminLoading: false }) },
    '@/lib/invitationMetadata': { PUBLIC_SITE_ORIGIN: 'https://invite.example' },
    '@/utils/copyTextToClipboard': { copyTextToClipboard: async (value: string) => { copiedAddresses.push(value); if (copyMode === 'throw') throw new Error('Denied'); return copyMode === 'success'; } },
    '@/lib/customerInvitationWorkspace': customerWorkspace,
    '@/lib/demoExperienceRoutes': { buildAppRoutes: () => ({ customerDashboard: () => '/my-invitations', wizardEdit: () => '/page-wizard/our%20event' }) },
    '@/lib/eventTypes': { getEventTypeDisplayLabel: () => '결혼식' },
    '@/hooks/useDialogLayer': { useDialogLayer() {} },
    '@/lib/appQuery': { appQueryKeys },
    '@/lib/eventPreviewLinks': previewLinks,
    '@/lib/invitationThemes': invitationThemes,
    '@/lib/invitationShareLinks': invitationShareLinks,
    '@/config/homeWeddingSample': { SAMPLE_INVITATION_PATH: '/sample-invitation/' },
    '@/app/page-wizard/pageWizardEditorUtils': { normalizeFormConfig: (value: unknown) => value },
    '@/lib/invitationProducts': { resolveInvitationFeatures: () => ({}) },
    './pageWizardData': { getWizardSteps: () => [], applyDerivedWizardDefaults: (value: unknown) => value, buildReviewSummary: () => [] },
    './pageWizardShared': { formatSavedAt: () => '방금', getNoticeClassName: () => 'notice' },
    './page.module.css': { __esModule: true, default: {} },
    './PageWizardResultClient.module.css': { __esModule: true, default: {} },
    '@tanstack/react-query': { useQueryClient: () => ({}), useMutation: () => ({}), useQuery: () => surface === 'list' ? {} : ({
      data: { status: 'ready', configState: { published: event.published, defaultTheme: 'simple', config: { eventType: 'wedding', displayName: '우리 행사', couple: { groom: { name: '' }, bride: { name: '' } } } },
        publicAccess: event.publicAccess },
    }) },
  };
  const screen = mount(surface === 'list' ? 'src/app/my-invitations/MyInvitationsClient.tsx' : 'src/app/page-wizard/PageWizardResultClient.tsx', modules, {}, surface === 'list' ? 'OwnedEventCard' : 'default');
  const gateway = {
    getOwnership: async () => ({ status: 'owner', summary: event }),
  };
  const baseActionLabel = surface === 'list' ? '기본 주소 복사' : '하객용 링크 복사';
  const props = surface === 'list' ? { authUid: 'owner', gateway, routes: { wizardEdit: () => '/page-wizard/our%20event' }, experience: false,
    event } : { slug: 'our event' };
  for (const access of [
    event.publicAccess,
    getInvitationPublicAccessState(schedule, new Date('2027-05-08T00:00:00Z')),
    getInvitationPublicAccessState({ ...schedule, published: false }),
  ]) {
    event.published = access.reason !== 'private';
    event.publicAccess = access;
    const tree = screen.render(props);
    const action = button(tree, baseActionLabel);
    assert.equal(action?.disabled, true, `${surface}: ${access.reason} links are not ready to share`);
    action?.onClick?.(); await settle();
    assert.deepEqual(copiedAddresses, []);
    assert.match(JSON.stringify(tree), /하객이 링크를 열 수 없습니다/);
    if (access.reason === 'scheduled') assert.ok(JSON.stringify(tree).includes(access.adminDescription!));
  }
  event.published = true;
  event.publicAccess = getInvitationPublicAccessState(schedule, new Date('2027-05-06T12:00:00Z'));
  for (const mode of ['failed', 'throw', 'success'] as const) {
    copyMode = mode;
    const action = button(screen.render(props), baseActionLabel);
    assert.ok(action?.onClick, `${surface}: a guest copy action is available`);
    assert.equal(action.disabled, false);
    action.onClick(); await settle();
    const tree = JSON.stringify(screen.render(props));
    assert.match(tree, mode === 'success' ? /하객용 링크를 복사했습니다/ : /링크를 복사하지 못했습니다/);
    assert.match(tree, /로그인한 소유자만/);
    assert.match(tree, /하객이 지금 링크를 열 수 있습니다/);
  }
  assert.deepEqual(copiedAddresses, Array(3).fill('https://invite.example/our%20event'), `${surface}: guest sharing never copies an authenticated preview route`);
  if (surface !== 'list') continue;
  event.slug = 'our-event';
  copiedAddresses.length = 0;
  const render = () => screen.render(props);
  const openDesigns = () => {
    const open = button(render(), '디자인 미리보기');
    assert.ok(open?.onClick);
    open.onClick();
  };
  const options = () => elements(render()).filter(node => node.props.type === 'radio');
  const select = (theme: string) => {
    const choice = options().find(node => node.props.value === theme);
    assert.ok(choice);
    (choice.props.onChange as () => void)();
  };
  const share = async (label = '이 디자인 링크 복사') => {
    const copy = button(render(), label);
    assert.ok(copy?.onClick);
    copy.onClick();
    await settle();
  };
  openDesigns();
  assert.deepEqual(options().map(node => node.props.value), ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']);
  assert.equal(options().find(node => node.props.checked)?.props.value, 'simple', '기본 주소와 무관하게 기본형부터 미리봅니다.');
  await share();
  select('hanji');
  assert.ok(elements(render()).some(node => node.props.href === '/my-invitations/preview/our-event/hanji'));
  await share();
  assert.deepEqual(copiedAddresses, ['https://invite.example/our-event/simple', 'https://invite.example/our-event/hanji']);
  button(render(), '닫기')!.onClick!();
  openDesigns();
  assert.equal(options().find(node => node.props.checked)?.props.value, 'hanji');
  select('postcard');
  copyMode = 'failed';
  await share();
  assert.ok(elements(render()).some(node => node.props.href === 'https://invite.example/our-event/postcard'),
    '클립보드 거부 시 선택된 디자인의 공개 주소를 직접 복사할 수 있어야 합니다.');
  copyMode = 'success';
  copiedAddresses.length = 0;
  const expired = getInvitationPublicAccessState(schedule, new Date('2027-05-08T00:00:00Z'));
  for (const getOwnership of [
    async () => ({ status: 'owner', summary: { ...event, publicAccess: expired } }),
    async () => ({ status: 'owner', summary: { ...event, published: false } }),
    async () => ({ status: 'different-owner', summary: event }),
    async () => ({ status: 'owner', summary: { ...event, eventId: 'other' } }),
    async () => { throw new Error('offline'); },
  ]) {
    gateway.getOwnership = getOwnership;
    await share();
    assert.deepEqual(copiedAddresses, [], '캐시가 공개여도 최신 소유권과 공개 상태를 확인해야 합니다.');
    assert.ok(!elements(render()).some(node => String(node.props.href).startsWith('https://invite.example/')),
      '확인 실패 시 이전 주소를 재노출하지 않아야 합니다.');
  }
  button(render(), '닫기')!.onClick!();
  await share(baseActionLabel);
  assert.deepEqual(copiedAddresses, [], '기본 주소도 재확인에 실패하면 복사하지 않습니다.');
  let finish!: () => void;
  gateway.getOwnership = () => new Promise(resolve => { finish = () => resolve({ status: 'owner', summary: event }); });
  openDesigns();
  const copy = button(render(), '이 디자인 링크 복사')!.onClick!;
  copy();
  button(render(), '닫기')!.onClick!();
  finish();
  await settle();
  assert.deepEqual(copiedAddresses, [], '선택창을 닫은 뒤 끝난 상태 확인은 클립보드를 덮어쓰지 않습니다.');
  assert.equal(event.defaultTheme, 'garden', '디자인 미리보기와 복사는 기본 주소 설정을 변경하지 않습니다.');
}

{
  const slug = 'mobile-preview-test';
  const page = { slug, eventType: 'wedding', weddingDesignAccess: 'base-only' };
  let cleanedPath = '';
  let request: { path: string; options: RequestInit } | undefined;
  const location = { hash: '#token=test-preview', pathname: `/mobile-preview/${slug}/hanji` };
  const preview = mount('src/app/mobile-preview/[slug]/[theme]/MobileInvitationPreviewClient.tsx', {
    '@/contexts': { AnonymousAdminProvider: 'anonymous' },
    '@/hooks/useProtectedInvitationPreviewMedia': {
      useProtectedInvitationPreviewMedia: (source: unknown) => ({ page: source, protectedMedia: true, error: '' }),
    },
    '@/lib/invitationThemes': invitationThemes,
    '@/lib/eventPreviewLinks': previewLinks,
  }, {
    URLSearchParams,
    window: { location, history: { replaceState(_data: unknown, _unused: string, path: string) { cleanedPath = path; } } },
    fetch: async (path: string, options: RequestInit) => {
      request = { path, options };
      return { ok: true, json: async () => ({ page }) };
    },
  });
  const view = (theme: string) => elements(preview.render({ slug, theme })).find(node => node.props.initialPageConfig);
  assert.equal(view('hanji'), undefined);
  assert.equal(cleanedPath, location.pathname);
  assert.equal(view('hanji'), undefined);
  await settle();
  assert.equal(request?.path, `/api/mobile/client-editor/pages/${slug}/preview`);
  assert.equal(request?.options.cache, 'no-store');
  assert.equal(request?.options.referrerPolicy, 'no-referrer');
  const anonymous = elements(preview.render({ slug, theme: 'hanji' })).find(node => node.type === 'anonymous');
  assert.ok(anonymous && elements(anonymous).some(node => node.props.initialPageConfig === page),
    '앱 미리보기는 브라우저에 로그인한 계정과 분리된 익명 화면에서만 저장본을 표시해야 합니다.');
  for (const theme of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']) {
    const shown = view(theme);
    assert.equal(shown?.props.theme, theme, '앱에서 요청한 디자인으로 저장본을 보여 줍니다.');
    assert.equal(shown?.props.initialPageConfig, page);
    assert.equal(shown?.props.externalShareEnabled, false);
    assert.equal(shown?.props.showGuestbook, false);
    assert.equal(shown?.props.allowStorageImages, false);
  }
  assert.equal(view('birthday-minimal'), undefined);
  assert.equal(view('vow'), undefined);
}
console.log('Customer and mobile link recovery checks passed');
