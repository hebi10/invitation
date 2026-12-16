import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { buildConnectReturnTo } from '../src/lib/customerAuthReturn';

type Element = { type: string | ((props: Record<string, unknown>) => unknown); props: Record<string, unknown> };
type Slot = { value?: unknown; deps?: unknown[] };
const connectReturn = '/connect/wedding-example#token=recovery-token_123';
const recoveryPath = '/forgot-password#returnTo=%2Fconnect%2Fwedding-example%23token%3Drecovery-token_123';
const loginPath = '/login#returnTo=%2Fconnect%2Fwedding-example%23token%3Drecovery-token_123';

// Execute the real components and effects, replacing only browser/React scheduling
// and authentication boundaries. No account, email, storage, or network is used.
function mount(file: string, props: Record<string, unknown>, path = '/login', loggedIn = false, emailVerified = true) {
  const slots: Slot[] = [];
  let cursor = 0;
  let changed = false;
  let effects: Array<() => void> = [];
  let elements: Element[] = [];
  let text: string[] = [];
  const redirects: string[] = [];
  const location = new URL(path, 'https://invitation.test');
  const user = { uid: 'test-customer', emailVerified };
  const auth = { authUser: loggedIn ? user : null, isLoggedIn: loggedIn, isAdminLoading: false };
  const router = { replace: (target: string) => redirects.push(target) };
  const unexpectedExternalCall = () => { throw new Error('Authentication/email calls are forbidden in navigation tests'); };
  const modules = new Map<string, Record<string, unknown>>();
  const react = {
    Suspense: ({ children }: { children: unknown }) => children,
    useState(initial: unknown) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, (value: unknown) => {
        const next = typeof value === 'function' ? value(slots[index].value) : value;
        if (!Object.is(slots[index].value, next)) changed = true;
        slots[index].value = next;
      }];
    },
    useEffect(effect: () => void, deps: unknown[]) {
      const index = cursor++;
      if (!slots[index]?.deps || deps.some((dep, position) => !Object.is(dep, slots[index].deps?.[position]))) {
        slots[index] = { deps };
        effects.push(effect);
      }
    },
  };

  function load(sourceFile: string) {
    if (modules.has(sourceFile)) return modules.get(sourceFile)!;
    const exports: Record<string, unknown> = {};
    modules.set(sourceFile, exports);
    const code = ts.transpileModule(readFileSync(sourceFile, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    runInNewContext(code, { exports, URL, URLSearchParams, window: { location }, require(id: string) {
      if (id === 'react') return react;
      if (id === 'react/jsx-runtime') return { jsx: (type: Element['type'], props: Element['props']) => ({ type, props }), jsxs: (type: Element['type'], props: Element['props']) => ({ type, props }) };
      if (id === 'next/link') return { __esModule: true, default: ({ children, ...linkProps }: Element['props']) => ({ type: 'a', props: { ...linkProps, children } }) };
      if (id === 'next/navigation') return { useRouter: () => router, useSearchParams: () => location.searchParams };
      if (id === '@/contexts') return { useAdmin: () => ({ ...auth, login: unexpectedExternalCall, register: unexpectedExternalCall, loginWithGoogle: unexpectedExternalCall, refreshSession: unexpectedExternalCall, sendVerificationEmail: unexpectedExternalCall }) };
      if (id === '@/services/adminAuth') return { sendFirebasePasswordReset: unexpectedExternalCall };
      if (id === '@/app/_components/FirebaseAuthLoginCard') return load('src/app/_components/FirebaseAuthLoginCard.tsx');
      if (id === '@/app/_components/MobileAccountReturn') return load('src/app/_components/MobileAccountReturn.tsx');
      if (id.startsWith('@/lib/')) return load(`src/lib/${id.slice('@/lib/'.length)}.ts`);
      if (id.endsWith('.module.css')) return { __esModule: true, default: {} };
      throw new Error(`Unexpected module: ${id}`);
    } });
    return exports;
  }

  const Component = load(file).default as (props: Record<string, unknown>) => unknown;
  function visit(value: unknown): void {
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value === 'string') { text.push(value); return; }
    if (!value || typeof value !== 'object') return;
    const element = value as Element;
    if (typeof element.type === 'function') return visit(element.type(element.props));
    elements.push(element);
    visit(element.props?.children);
  }
  function render() {
    for (let passes = 0; passes < 10; passes++) {
      changed = false;
      cursor = 0;
      effects = [];
      elements = [];
      text = [];
      visit(Component(props));
      effects.forEach((effect) => effect());
      if (!changed) return;
    }
    assert.fail('Component effects did not settle');
  }
  render();
  return {
    redirects,
    text: () => text.join(' '),
    login() { auth.authUser = user; auth.isLoggedIn = true; render(); },
    selectMode(label: '로그인' | '회원가입') {
      const button = elements.find((element) => element.type === 'button' && element.props.children === label && element.props.type === 'button');
      assert.ok(button && typeof button.props.onClick === 'function', `Expected auth mode: ${label}`);
      button.props.onClick();
      render();
    },
    href(label: string) {
      const link = elements.find((element) => element.type === 'a' && element.props.children === label);
      assert.ok(link, `Expected link: ${label}`);
      return link.props.href;
    },
  };
}

const cardFile = 'src/app/_components/FirebaseAuthLoginCard.tsx';
const forgotFile = 'src/app/forgot-password/page.tsx';
const loginFile = 'src/app/my-invitations/CustomerAuthPageClient.tsx';
const cardProps = { title: '로그인', description: '계정 확인', returnTo: connectReturn };
const loginProps = { title: '로그인', description: '계정 확인', authTitle: '로그인', authDescription: '계정 확인' };

const connectedCard = mount(cardFile, cardProps);
assert.equal(connectedCard.href('비밀번호를 잊으셨나요?'), recoveryPath,
  'Password recovery must carry the connect destination in its fragment');
const recovery = mount(forgotFile, {}, recoveryPath);
assert.equal(recovery.href('로그인으로 돌아가기'), loginPath,
  'The recovery screen must preserve the connect destination when returning to login');
assert.match(recovery.text(), /로그인하면.*청첩장.*연결/, 'Connect customers must be told how to resume linking after password recovery');
assert.match(mount(forgotFile, {}, '/forgot-password?from=mobile').text(), /앱으로 돌아가/, 'Existing mobile password recovery guidance must stay available');
const customer = mount(loginFile, loginProps, loginPath);
assert.deepEqual(customer.redirects, [], 'Logged-out customers must stay on login');
assert.equal(customer.href('비밀번호를 잊으셨나요?'), recoveryPath, 'A repeated reset must preserve the original destination');
customer.login();
assert.equal(customer.redirects.at(-1), connectReturn, 'Successful login must return to the original invitation');
const alreadyAuthenticated = mount(loginFile, loginProps, loginPath, true);
assert.deepEqual(alreadyAuthenticated.redirects, [connectReturn],
  'Already authenticated customers must wait for fragment recovery before redirecting');

for (const path of [recoveryPath, loginPath, ...customer.redirects]) {
  const url = new URL(path, 'https://invitation.test');
  assert.equal(url.origin, 'https://invitation.test');
  assert.equal(url.search, '', 'The token must never enter a query string');
  assert.ok(!url.pathname.includes('recovery-token'), 'The token must never enter a request path');
}

assert.equal(mount(cardFile, { ...cardProps, returnTo: undefined }).href('비밀번호를 잊으셨나요?'), '/forgot-password');
assert.equal(mount(forgotFile, {}).href('로그인으로 돌아가기'), '/login');
assert.doesNotMatch(mount(forgotFile, {}).text(), /앱으로 돌아가/,
  'Ordinary web password recovery must guide customers back to web login');
assert.deepEqual(mount(loginFile, loginProps, '/login', true).redirects, ['/my-invitations']);
assert.deepEqual(mount(loginFile, { ...loginProps, mobileReturn: true }, loginPath, true).redirects, [],
  'Mobile account return must retain its existing app return flow');
assert.deepEqual(mount(loginFile, { ...loginProps, initialMode: 'register' }, '/signup', true, false).redirects, [],
  'Unverified registration must keep waiting for email verification');
assert.deepEqual(mount(loginFile, { ...loginProps, initialMode: 'register' }, '/signup', true).redirects, ['/my-invitations'],
  'Verified registration must retain its dashboard fallback');
const switchedLogin = mount(loginFile, { ...loginProps, initialMode: 'register' }, '/signup', false, false);
switchedLogin.selectMode('로그인');
switchedLogin.login();
assert.deepEqual(switchedLogin.redirects, ['/my-invitations'], 'The login tab must reach the dashboard verification gate even from signup');
const switchedSignup = mount(loginFile, loginProps, '/login', false, false);
switchedSignup.selectMode('회원가입');
switchedSignup.login();
assert.deepEqual(switchedSignup.redirects, [], 'New registrations from the login page must wait for verification');
assert.match(switchedSignup.text(), /인증 메일 다시 보내기/);

const mobileLogin = mount(loginFile, { ...loginProps, initialMode: 'register', mobileReturn: true }, '/signup?from=mobile', false, false);
mobileLogin.selectMode('로그인');
assert.doesNotMatch(mobileLogin.text(), /Google로 로그인/);
const mobileRecovery = mobileLogin.href('비밀번호를 잊으셨나요?');
assert.equal(mobileRecovery, '/forgot-password?from=mobile');
assert.equal(mount(forgotFile, {}, mobileRecovery).href('앱으로 돌아가 로그인'), 'mobileinvitation://create');
mobileLogin.login();
assert.deepEqual(mobileLogin.redirects, []);
assert.match(mobileLogin.text(), /인증 메일 다시 보내기/, 'Unverified mobile customers need a way to continue on the same page');
assert.doesNotMatch(
  mount(loginFile, { ...loginProps, initialMode: 'register', mobileReturn: true }, '/signup?from=mobile').text(),
  /Google로 로그인/,
  'Mobile signup must offer a credential that the Android app supports'
);
const verifiedMobileSignup = mount(loginFile, { ...loginProps, initialMode: 'register', mobileReturn: true }, '/signup?from=mobile', true);
assert.match(verifiedMobileSignup.text(), /이미 이메일과 비밀번호로 가입하고 인증했다면 앱에서 같은 정보로 로그인/,
  'Returning mobile signup customers must see the next step after verification');
assert.match(verifiedMobileSignup.text(), /이메일 비밀번호 회원가입/,
  'A verified web session must still be able to register an app credential');
assert.match(mount(loginFile, { ...loginProps, initialMode: 'register' }, '/signup').text(), /Google로 로그인/,
  'Ordinary web signup must preserve Google login');
assert.match(mount(loginFile, { ...loginProps, mobileReturn: true }, '/login?from=mobile').text(), /Google로 로그인/,
  'The special signup flow must not change other web login entry points');
assert.deepEqual(mount(loginFile, loginProps, loginPath, true, false).redirects, [connectReturn],
  'The connect screen must retain responsibility for verification when returning from login');
assert.equal(buildConnectReturnTo('wedding-example', 'recovery-token_123'), connectReturn);
assert.equal(buildConnectReturnTo('../admin', 'token'), null);
assert.equal(buildConnectReturnTo('sample', 'token&next=evil'), null);

for (const returnTo of ['/page-wizard/our-event', '/my-invitations/preview/our-event/simple']) {
  const fragment = `#returnTo=${encodeURIComponent(returnTo)}`;
  assert.equal(mount(cardFile, { ...cardProps, returnTo }).href('비밀번호를 잊으셨나요?'), `/forgot-password${fragment}`,
    'Editor and owner-preview password recovery must retain their local destination');
  assert.equal(mount(forgotFile, {}, `/forgot-password${fragment}`).href('로그인으로 돌아가기'), `/login${fragment}`);
  assert.deepEqual(mount(loginFile, loginProps, `/login${fragment}`, true).redirects, [returnTo]);
  assert.doesNotMatch(mount(forgotFile, {}, `/forgot-password${fragment}`).text(), /청첩장 연결|앱으로 돌아가/,
    'An editor or preview return must not be described as ownership connection or app login');
}

const rejectedReturns = [
  'https://evil.example/connect/sample#token=token',
  '//evil.example/connect/sample#token=token',
  'javascript:alert(1)',
  '/\\evil.example/connect/sample#token=token',
  '/connect/../admin#token=token',
  '/connect/%2e%2e#token=token',
  '/connect/%252e%252e#token=token',
  '/connect/sample/extra#token=token',
  '/connect/sample%2fextra#token=token',
  '/connect/sample%5cextra#token=token',
  '/connect/sample?token=token',
  '/connect/sample?next=https://evil.example#token=token',
  '/connect/sample#token=token&returnTo=https://evil.example',
  '/connect/sample#token=token&token=another',
  '/connect/sample#token=',
  '/connect/sample#other=token',
  '/connect/sample#token=token\n',
  ' /connect/sample#token=token',
  '/page-wizard/../admin',
  '/page-wizard/%2e%2e',
  '/page-wizard/sample%2fextra',
  '/page-wizard/sample?returnTo=https://evil.example',
  '/page-wizard/sample#token=unexpected',
  '/my-invitations/preview/sample/simple/extra',
  '/my-invitations/preview/sample/../admin',
  '/my-invitations/preview/sample/simple?next=https://evil.example',
  '/my-invitations/preview/sample/simple\n',
];
for (const returnTo of rejectedReturns) {
  const fragment = `#returnTo=${encodeURIComponent(returnTo)}`;
  assert.equal(mount(cardFile, { ...cardProps, returnTo }).href('비밀번호를 잊으셨나요?'), '/forgot-password', 'Invalid destinations must not leave the login card');
  assert.equal(mount(forgotFile, {}, `/forgot-password${fragment}`).href('로그인으로 돌아가기'), '/login', 'Invalid destinations must be dropped by password recovery');
  assert.deepEqual(mount(loginFile, loginProps, `/login${fragment}`, true).redirects, ['/my-invitations'], 'Invalid destinations must use the dashboard fallback');
}
for (const fragment of ['#returnTo=%ZZ', '#returnTo=%2Fconnect%2Fsample%23token%3Dok&returnTo=https%3A%2F%2Fevil.example']) {
  assert.deepEqual(mount(loginFile, loginProps, `/login${fragment}`, true).redirects, ['/my-invitations']);
}
assert.deepEqual(mount(loginFile, loginProps, '/login?returnTo=%2Fconnect%2Fsample%23token%3Dquery-token', true).redirects, ['/my-invitations'],
  'Query parameters must not be accepted as token-bearing return destinations');
console.log('Customer password recovery return checks passed (no external calls)');
