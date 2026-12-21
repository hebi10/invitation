import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

import { createOwnedInvitationListRequestGate } from '../apps/mobile/src/lib/ownedInvitationListRequestGate';
import { getInvitationVisibility } from '../apps/mobile/src/features/manage/invitationVisibility';

const read = (filename: string) => readFileSync(filename, 'utf8');

const gate = createOwnedInvitationListRequestGate();
const first = gate.begin('owner-a');
assert.equal(gate.isCurrent(first, 'owner-a'), true);
assert.equal(gate.isCurrent(first, 'owner-b'), false);
const second = gate.begin('owner-a');
assert.equal(gate.isCurrent(first, 'owner-a'), false, 'An earlier refresh must be obsolete');
assert.equal(gate.isCurrent(second, 'owner-a'), true);
gate.invalidate();
assert.equal(gate.isCurrent(second, 'owner-a'), false, 'Blur or logout must invalidate in-flight reads');
const switched = gate.begin('owner-b');
assert.equal(gate.isCurrent(switched, 'owner-a'), false);
assert.equal(gate.isCurrent(switched, 'owner-b'), true);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const firstLoad = deferred<string>();
const secondLoad = deferred<string>();
const asyncGate = createOwnedInvitationListRequestGate();
const firstTicket = asyncGate.begin('owner-a');
const oldResult = firstLoad.promise.then(value => asyncGate.isCurrent(firstTicket, 'owner-b') ? value : null);
const secondTicket = asyncGate.begin('owner-b');
const freshResult = secondLoad.promise.then(value => asyncGate.isCurrent(secondTicket, 'owner-b') ? value : null);
secondLoad.resolve('newer');
assert.equal(await freshResult, 'newer');
firstLoad.resolve('older');
assert.equal(await oldResult, null, 'Late owner A data cannot overwrite owner B');
asyncGate.invalidate();
assert.equal(asyncGate.isCurrent(secondTicket, 'owner-b'), false);

const period = { enabled: true, startDate: '2024-01-01T00:00:00+09:00', endDate: '2024-12-31T23:59:59+09:00' };
const now = Date.parse('2026-11-05T20:00:00+09:00');
assert.equal(getInvitationVisibility(true, period, now).label, '노출 종료');
assert.equal(getInvitationVisibility(false, period, now).label, '비공개');
assert.equal(getInvitationVisibility(true, { ...period, startDate: '2027-01-01T00:00:00+09:00', endDate: '2027-12-31T23:59:59+09:00' }, now).label, '노출 시작 전');

const account = read('apps/mobile/src/components/AccountInvitationsSection.tsx');
const manage = read('apps/mobile/src/features/screens/manage.tsx');
const invitationForm = read('apps/mobile/src/features/manage/hooks/useInvitationForm.ts');
const recent = read('apps/mobile/src/features/login/components/RecentLinkedInvitationsSection.tsx');
const login = read('apps/mobile/src/app/login.tsx');
const capture = read('scripts/capture-mobile-android.py');
const fixtureA = read('scripts/fixtures/mobile-account-login-capture.tsx.fixture');
const fixtureB = read('scripts/fixtures/mobile-recent-status-capture.tsx.fixture');

// Mount the real form callbacks with controlled login and account API responses.
function mountScreen(source: string, signedIn = false) {
  const slots: unknown[] = [];
  let index = 0;
  let focus: (() => () => void) | undefined;
  let blur: (() => void) | undefined;
  const login = deferred<boolean>();
  const auth = {
    customerSession: signedIn ? { uid: 'owner-a' } : null, clearAuthError() {},
    loginCustomer: () => login.promise,
    getCustomerIdToken: async ({ forceRefresh = false } = {}) => forceRefresh ? 'verified' : 'unverified',
  };
  let title = 'First title';
  let verified = false;
  let reads = 0;
  type Field = { value: string; onChangeText: (value: string) => void; onSubmitEditing?: () => void };
  type Element = Field & { label?: string; children?: string; onPress?: () => void; items?: { displayName: string }[] };
  const nodes: Element[] = [];
  const jsx = (_type: unknown, props: Element) => nodes.push(props);
  const exports: Record<string, (props: object) => void> = {};
  runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { exports, require(id: string) {
    if (id === 'react') return {
      useState(initial: unknown) {
        const slot = index++;
        if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial;
        return [slots[slot], (next: unknown) => { slots[slot] = typeof next === 'function' ? next(slots[slot]) : next; }];
      },
      useRef(initial: unknown) { const slot = index++; return slots[slot] ??= { current: initial }; },
      useCallback(fn: unknown, deps: unknown[]) {
        const slot = index++;
        const old = slots[slot] as { fn: unknown; deps: unknown[] } | undefined;
        if (old && deps.every((dep, i) => Object.is(dep, old.deps[i]))) return old.fn;
        slots[slot] = { fn, deps };
        return fn;
      },
    };
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (id === 'react-native') return { StyleSheet: { create: (styles: object) => styles }, Platform: { OS: 'android' } };
    if (id === 'expo-router') return { useRouter: () => ({}), useFocusEffect(fn: typeof focus) {
      if (signedIn && fn !== focus) { blur?.(); focus = fn; blur = fn?.(); }
    } };
    if (id.endsWith('/AuthContext')) return { useAuth: () => auth };
    if (id.endsWith('/PreferencesContext')) return { usePreferences: () => ({ palette: {}, apiBaseUrl: 'https://example.test' }) };
    if (id.endsWith('/ownedInvitationListRequestGate')) return { createOwnedInvitationListRequestGate };
    if (id.endsWith('/apiAccount')) return { listMobileCustomerInvitations: async (_base: string, token: string) => {
      reads++;
      verified ||= token === 'verified';
      if (!verified) throw new Error('Verification required');
      return [{ slug: 'page', displayName: title }];
    } };
    if (id.endsWith('/invitationProductPolicy')) return { getInvitationDisplayPeriodEnd: (date: Date) => date };
    if (id.endsWith('/linkedInvitationDisplay')) return { formatPeriodEnd: () => '' };
    return {};
  } });
  return {
    login,
    render(refreshKey?: string | null) {
      index = 0;
      nodes.length = 0;
      (exports.AccountInvitationsSection ?? exports.default)({ refreshKey });
    },
    field: (label: string) => nodes.find(node => node.label?.endsWith(label))!,
    retry: () => nodes.find(node => node.children === '목록 다시 불러오기')!.onPress!(),
    displayedTitle: () => nodes.find(node => node.items)?.items?.[0]?.displayName,
    saveTitle: (value: string) => { title = value; },
    reads: () => reads,
  };
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));
{
  const returnUrl = 'mobileinvitation://create';
  const navigation: Array<[string, string]> = [];
  let receiveUrl: ((event: { url: string }) => void) | undefined;
  const exports: { useAppDeepLinkHandler?: () => void } = {};
  const { outputText } = ts.transpileModule(read('apps/mobile/src/hooks/useAppDeepLinkHandler.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  runInNewContext(outputText, {
    exports,
    require(id: string) {
      if (id === 'expo-router') return { useRouter: () => ({
        replace: (href: string) => navigation.push(['replace', href]),
        push: (href: string) => navigation.push(['push', href]),
        navigate: (href: string) => navigation.push(['navigate', href]),
      }) };
      if (id === 'react') return {
        useCallback: (fn: unknown) => fn,
        useEffect: (fn: () => void) => fn(),
        useRef: () => ({ current: null }),
        useState: () => [false, () => {}],
      };
      if (id === 'react-native') return {
        Platform: { OS: 'android' },
        Linking: {
          getInitialURL: async () => returnUrl,
          addEventListener: (_event: string, listener: typeof receiveUrl) => { receiveUrl = listener; },
        },
      };
      if (id.endsWith('/AppFeedbackContext')) return { useAppFeedback: () => ({ showToast() {} }) };
      if (id.endsWith('/mobileAccountReturn')) return { MOBILE_ACCOUNT_RETURN_URL: returnUrl };
      if (id.endsWith('/appDeepLink')) return { resolveAppDeepLink: () => ({ type: 'route', href: '/create' }) };
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  exports.useAppDeepLinkHandler!();
  await settle();
  receiveUrl!({ url: returnUrl });
  receiveUrl!({ url: returnUrl });
  assert.deepEqual(navigation, [['replace', '/create'], ['navigate', '/create'], ['navigate', '/create']],
    'The same signup or password-recovery link must focus the login screen on every return');
}

for (const source of [account, read('apps/mobile/src/app/(tabs)/create.tsx')]) {
  const screen = mountScreen(source);
  screen.render();
  screen.field('이메일').onChangeText('test@example.test');
  screen.field('비밀번호').onChangeText('first');
  screen.render();
  screen.field('비밀번호').onSubmitEditing!();
  screen.field('비밀번호').onChangeText('corrected');
  screen.login.resolve(false);
  await settle();
  screen.render();
  assert.equal(screen.field('비밀번호').value === 'corrected', true,
    'A failed login must not discard edits made while waiting');
}
{
  const list = mountScreen(account, true);
  list.render('page:1');
  await settle();
  list.render('page:1');
  list.retry();
  await settle();
  list.render('page:1');
  assert.equal(list.displayedTitle(), 'First title', 'Manual retry must pick up a verified email');
  list.render(null);
  list.saveTitle('Updated title');
  list.render(null);
  await settle();
  assert.equal(list.reads(), 2, 'Do not reload the list through intermediate editor saves');
  list.render('page:2');
  await settle();
  list.render('page:2');
  assert.equal(list.displayedTitle(), 'Updated title', 'The saved account card must refresh without leaving the tab');
}

assert.match(account, /createOwnedInvitationListRequestGate/);
assert.match(account, /loadGateRef\.current\.begin\(ownerUid\)/);
assert.match(account, /loadGateRef\.current\.isCurrent\(request, activeCustomerUidRef\.current\)/);
assert.match(account, /return \(\) => \{ loadGateRef\.current\.invalidate\(\); \}/);
assert.match(account, /const signOut = async \(\) => \{/);
assert.match(account, /await logoutCustomer\(\)/);
assert.match(account, /listMobileCustomerInvitations\(apiBaseUrl, token\)/);
assert.match(account, /<AccountHelpLinks \/>/);
assert.match(account, /catch \{\s*setError\('청첩장을 열지 못했습니다/);
assert.match(account, /designSlug: slug[\s\S]*?editSlug: slug/);
assert.match(account, /if \(opened\) router\.replace\(\{ pathname: '\/guide', params \}\)/);
assert.match(manage, /session\.pageSlug !== editSlug[\s\S]*?dashboard\?\.page\.slug !== editSlug[\s\S]*?void openEditorModal\(\)/);
assert.match(manage, /session\.pageSlug !== designSlug[\s\S]*?dashboard\?\.page\.slug !== designSlug[\s\S]*?openPreviewLinkModal\(designSlug\)/);
assert.match(invitationForm, /if \(!target\.dashboard\?\.permissions\.canEditInvitation\) \{[\s\S]*?return;[\s\S]*?setEditorModalVisible\(true\)/);
assert.match(manage, /운영 정보 다시 불러오기/);
assert.doesNotMatch(account, /refreshAccountList\(\(\) => false\)/, 'Uncancellable manual refresh is forbidden');
assert.doesNotMatch(account, /slice\(0, 8\)|MAX_LINKED_INVITATION_CARD_COUNT/);

assert.match(recent, /getInvitationVisibility\(card\.published, card\.displayPeriod\)/);
assert.match(recent, /공개 상태: \{visibility\.label\}/);
assert.match(recent, /Boolean\(activatingSlug\) \|\| !hasPublicUrl/);
assert.match(login, /await getVerifiedMobileShareTarget\([\s\S]*?validateMobileClientEditorSession[\s\S]*?if \(!address\)[\s\S]*?return;[\s\S]*?copyTextWithFallback\(address\)/);
assert.match(manage, /await getVerifiedMobileShareTarget\([\s\S]*?validateMobileClientEditorSession/);
assert.doesNotMatch(account, /Share\.share\(/, '계정 목록에서 검증 없이 직접 공유하면 안 됩니다.');
assert.doesNotMatch(manage, /card\.publicUrl\?\.trim\(\) \|\| card\.slug/);
assert.doesNotMatch(login, /card\.publicUrl\?\.trim\(\) \|\| card\.slug/);
assert.match(login, /recentCardsLoadFailed/);
assert.match(login, /연동 기록 다시 불러오기/);
assert.match(fixtureA, /<AccountInvitationsSection \/>/);
assert.match(fixtureB, /<RecentLinkedInvitationsSection/);
for (const name of ['account-sign-in', 'recent-linked-status']) {
  assert.ok(capture.includes(`'${name}'`), `Android capture missing ${name}`);
}
console.log('Mobile stage 9 account requests, recent visibility and recovery UI checks passed');
