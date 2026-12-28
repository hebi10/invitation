import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import sharp from 'sharp';
import ts from 'typescript';
import { describeServerInterruption } from '../apps/mobile/src/lib/apiErrors';
import { describeManualUpdate, screenErrorReport } from '../apps/mobile/src/lib/customerSupport';

const read = (path: string) => readFileSync(path, 'utf8');

const guide = read('apps/mobile/src/app/(tabs)/guide.tsx');
const guideContent = read('apps/mobile/src/constants/content.ts');
const bulletList = read('apps/mobile/src/components/BulletList.tsx');
const settings = read('apps/mobile/src/features/screens/settings.tsx');
const disclosure = read('apps/mobile/src/components/Disclosure.tsx');
const error = read('apps/mobile/src/components/AppErrorBoundary.tsx');
const missingPage = read('apps/mobile/src/app/+not-found.tsx');
const statusScreen = read('apps/mobile/src/components/AppStatusScreen.tsx');
const feedback = read('apps/mobile/src/contexts/AppFeedbackContext.tsx');
const preferences = read('apps/mobile/src/contexts/PreferencesContext.tsx');
const config = read('apps/mobile/app.config.ts');
const fixture = read('scripts/fixtures/mobile-system-capture.tsx.fixture');
const capture = read('scripts/capture-mobile-android.py');

assert.match(guide, /title="마이페이지"/);
assert.match(guide, /<AccountInvitationsSection/);
assert.match(guide, /<ManageScreenContent/);
assert.match(guide, /router\.push\('\/create'\)/);
assert.match(settings, /guideSections\.map/);
assert.match(settings, /INVITATION_PREMIUM_PRICE_LABEL/);
assert.match(settings, /INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS/);
assert.match(settings, /styles\.settingSurface/);
assert.match(settings, /styles\.productSummary/);
assert.ok(settings.indexOf('title="이용 안내"') < settings.indexOf('title="앱 정보"'));
assert.match(guideContent, /만들기 탭에서 고객 계정으로 로그인합니다/);
assert.match(guideContent, /Google Play 결제가 확인되면 청첩장 주소와 비공개 초안이 생성됩니다/);
assert.doesNotMatch(guideContent, /만들기에서 로그인하고 두 사람의 이름과 청첩장 주소를 입력합니다/);
assert.match(bulletList, /getScaledTypography\('body', fontScale\)/);
assert.match(settings, /<Disclosure/);
assert.match(settings, /\/privacy\/mobile-invitation\//);
assert.match(settings, /\/privacy\/mobile-invitation\/delete-request\//);
assert.match(settings, /mailto:sevim0104@naver\.com/);
assert.doesNotMatch(guide, /borderTopWidth|borderBottomWidth|elevation|boxShadow/);

assert.match(disclosure, /accessibilityState=\{\{ expanded \}\}/);
assert.match(disclosure, /expanded \|\| pressed/);
assert.match(disclosure, /borderWidth:\s*1/);
assert.match(disclosure, /minHeight:\s*56/);
assert.match(disclosure, /accessibilityHint=/);

assert.match(settings, /setThemePreference\('system'\)/);
assert.match(settings, /setThemePreference\('light'\)/);
assert.match(settings, /setThemePreference\('dark'\)/);
assert.match(settings, /setFontScalePreference\('normal'\)/);
assert.match(settings, /setFontScalePreference\('large'\)/);
assert.match(settings, /다크 모드 사용 중/);
assert.match(settings, /큰 글자 크기 사용 중/);
// The installed build and Expo's project config can differ. Check the actual
// values rendered beside each label, including when Expo Go hosts the app.
const settingsCode = ts.transpileModule(settings, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function readAppInfo(nativeBuildVersion: string | null, expoGo = false) {
  const rows = new Map<string, string>();
  function element(_type: unknown, { children }: { children?: unknown }) {
    if (Array.isArray(children) && children.length === 2 && typeof children[0] === 'string') {
      rows.set(children[0], children[1]);
    }
    return children;
  }
  const screen = {} as { default: () => unknown };
  runInNewContext(settingsCode, {
    exports: screen,
    require(id: string) {
      if (id === '../../lib/textTransfer') return {};
      if (id === 'expo') return { isRunningInExpoGo: () => expoGo };
      if (id === 'expo-application') return { nativeApplicationVersion: '1.0.5', nativeBuildVersion };
      if (id === 'expo-constants') return { default: { expoConfig: { version: '1.0.4', android: { versionCode: 11 } } } };
      if (id === 'react/jsx-runtime') return { jsx: element, jsxs: element };
      if (id === 'react-native') return { StyleSheet: { create: (styles: unknown) => styles } };
      if (id === '../../contexts/AppFeedbackContext') return { useAppFeedback: () => ({}) };
      if (id === '../../contexts/PreferencesContext') return { usePreferences: () => ({ palette: {} }) };
      if (id === '../../constants/content') return { guideSections: [] };
      if (id === '../../constants/uiTokens') return { APP_SPACING: {} };
      if (id.startsWith('../../components/') || id === '../../lib/invitationProductPolicy') return {};
      throw new Error('Unexpected settings dependency: ' + id);
    },
  });
  screen.default();
  return [rows.get('현재 버전'), rows.get('빌드 번호')];
}
assert.deepEqual(readAppInfo('36611'), ['1.0.5', '36611']);
assert.deepEqual(readAppInfo('36811'), ['1.0.5', '36811']);
assert.deepEqual(readAppInfo(null), ['1.0.5', '확인 불가']);
assert.deepEqual(readAppInfo('99999', true), ['1.0.4', 'Expo Go']);
assert.match(settings, /UPDATE_GUIDE_ITEMS/);
assert.match(settings, /<ManualPlayUpdate/);
assert.match(settings, /문의 주소 복사/);
assert.match(error, /screenErrorReport\(/);
assert.doesNotMatch(error, /console\.error\([^\n]+error, errorInfo/);
assert.equal(describeManualUpdate('none').available, false);
assert.match(describeManualUpdate('none').label, /최신/);
assert.equal(describeManualUpdate('available').available, true);
assert.equal(describeManualUpdate('store').available, true);
assert.match(describeManualUpdate('ready').label, /설치/);
assert.match(describeManualUpdate('downloading').label, /다운로드/);
assert.match(describeManualUpdate('unknown').label, /확인하지 못/);
assert.match(describeServerInterruption(503, 'MAINTENANCE')!, /점검/);
assert.match(describeServerInterruption(503)!, /잠시/);
assert.equal(describeServerInterruption(400), undefined);
const syntheticError = Object.assign(new Error('sensitive-input'), { name: 'sensitive-input' });
assert.deepEqual(screenErrorReport(syntheticError, '1.0.5', '12'), { kind: 'Error', version: '1.0.5', build: '12' });
assert.equal(screenErrorReport(new TypeError('private'), null, null).kind, 'TypeError');
assert.doesNotMatch(settings, /borderTopWidth|borderBottomWidth/);
assert.match(preferences, /PREFERENCES_STORAGE_KEY/);
assert.match(preferences, /setStoredJson\(PREFERENCES_STORAGE_KEY, next\)/);

assert.match(error, /static getDerivedStateFromError/);
assert.match(error, /this\.setState\(\{ hasError: false \}/);
assert.match(error, /router\.replace\('\/'\)/);
assert.match(error, /<AppStatusScreen/);
assert.match(missingPage, /<AppStatusScreen/);
assert.match(missingPage, /router\.replace\('\/'\)/);
assert.match(statusScreen, /getScaledTypography\('title', fontScale\)/);
assert.match(statusScreen, /getScaledTypography\('body', fontScale\)/);
assert.match(statusScreen, /getScaledTypography\('button', fontScale\)/);
assert.match(statusScreen, /accessibilityRole="button"/);
assert.match(statusScreen, /APP_CONTROL_MIN_HEIGHT/);
assert.match(statusScreen, /<ScrollView/);
assert.match(statusScreen, /flexGrow: 1/);
assert.match(statusScreen, /paddingBottom: insets\.bottom \+ APP_SPACING\.xl/);
assert.match(error, /\{ label: '다시 시도', onPress: onRetry, variant: 'primary' \}/);
assert.doesNotMatch(statusScreen, /borderTopWidth|borderBottomWidth|boxShadow|elevation/);

assert.match(feedback, /AppToastTone = 'success' \| 'error' \| 'notice' \| 'neutral'/);
assert.match(feedback, /AccessibilityInfo\.announceForAccessibility/);
assert.match(feedback, /toast\.tone === 'success'/);
assert.match(feedback, /toast\.tone === 'error'/);
assert.match(feedback, /toast\.tone === 'notice'/);
assert.match(feedback, /backgroundColor: palette\.noticeSoft/);
assert.match(feedback, /color=\{palette\.notice\}/);
assert.match(feedback, /maxWidth: 640/);
assert.match(feedback, /toastToneLabel/);
assert.match(feedback, /accessibilityLabel=\{\x60\$\{toastToneLabel\}/);
assert.match(feedback, /tone === 'error' \? 5000 : DEFAULT_TOAST_DURATION_MS/);
assert.doesNotMatch(feedback, /borderTopWidth|borderBottomWidth/);

// Exercise the provider with a connected phone and an unavailable music API.
const feedbackCode = ts.transpileModule(feedback, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
type Connection = { type?: string; isConnected?: boolean; isInternetReachable?: boolean };
const wifi = { type: 'WIFI', isConnected: true, isInternetReachable: true };
const disconnected = { type: 'NONE', isConnected: false, isInternetReachable: false };
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function mountFeedback(initial: Connection = wifi, os = 'android', version = 35) {
  let readState = async () => initial;
  let onNetwork: ((state: Connection) => void) | undefined;
  let onAppState: ((state: string) => void) | undefined;
  const timers = new Map<() => void, number>();
  const cleanup: (() => void)[] = [];
  const slots: unknown[] = [];
  let cursor = 0;
  let mounted = false;
  let requests = 0;
  const exports = {} as { AppFeedbackProvider: (props: object) => { value: {
    isOffline: boolean; refreshConnectivity: () => Promise<void>;
  } } };
  const element = (_type: unknown, props: object) => props;
  runInNewContext(feedbackCode, {
    exports, AbortController,
    fetch: async () => { requests++; return { ok: false, status: 503 }; },
    setTimeout(fn: () => void, delay: number) { timers.set(fn, delay); return fn; },
    clearTimeout(fn: () => void) { timers.delete(fn); },
    require(id: string) {
      if (id === 'react') return {
        createContext: () => ({ Provider: 'provider' }),
        useState(initial: unknown) {
          const i = cursor++;
          if (!mounted) slots[i] = initial;
          return [slots[i], (value: unknown) => { slots[i] = value; }];
        },
        useRef(initial: unknown) { return slots[cursor++] ??= { current: initial }; },
        useCallback: (fn: unknown) => fn, useMemo: (fn: () => unknown) => fn(),
        useEffect(run: () => (() => void) | void) {
          if (mounted) return;
          const dispose = run();
          if (dispose) cleanup.push(dispose);
        },
      };
      if (id === 'react/jsx-runtime') return { jsx: element, jsxs: element };
      if (id === 'react-native') return {
        Platform: { OS: os, Version: version }, StyleSheet: { create: (styles: object) => styles },
        AppState: {
          currentState: 'active',
          addEventListener(_name: string, fn: typeof onAppState) {
            onAppState = fn;
            return { remove() { onAppState = undefined; } };
          },
        },
      };
      if (id === 'expo-network') return {
        NetworkStateType: { NONE: 'NONE', UNKNOWN: 'UNKNOWN' },
        getNetworkStateAsync: () => readState(),
        addNetworkStateListener(fn: typeof onNetwork) {
          onNetwork = fn;
          return { remove() { onNetwork = undefined; } };
        },
      };
      if (id === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0 }) };
      if (id === './PreferencesContext') return { usePreferences: () => ({ palette: {} }) };
      if (id === '../lib/api') return { normalizeApiBaseUrl: () => 'https://example.test' };
      if (id === '../constants/uiTokens') return { APP_SPACING: {} };
      if (id === '../components/AppText') return {};
      throw new Error('Unexpected feedback dependency: ' + id);
    },
  });
  function render() {
    cursor = 0;
    const { value } = exports.AppFeedbackProvider({});
    mounted = true;
    return value;
  }
  const { refreshConnectivity } = render();
  return {
    offline: () => render().isOffline, refreshConnectivity,
    requests: () => requests,
    readWith(fn: typeof readState) { readState = fn; },
    change(state: Connection) { readState = async () => state; onNetwork!(state); },
    appState(state: string) { onAppState!(state); },
    async tick(elapsedMs = 2000) {
      await settle();
      for (const [fn, delay] of [...timers]) {
        if (delay > elapsedMs) {
          timers.set(fn, delay - elapsedMs);
        } else {
          timers.delete(fn);
          fn();
        }
      }
      await settle();
    },
    unmount() {
      cleanup.forEach(dispose => dispose());
      assert.equal(timers.size, 0);
      assert.equal(onNetwork, undefined);
      assert.equal(onAppState, undefined);
    },
  };
}

{
  const phone = mountFeedback();
  await settle();
  assert.equal(phone.offline(), false, 'An HTTP 503 must not mark a connected phone offline');
  assert.equal(phone.requests(), 0, 'Reading device connectivity must not probe the server');
  phone.change(disconnected);
  await phone.tick(1000);
  assert.equal(phone.offline(), false, 'Wait for a network handoff before announcing a disconnect');
  phone.change({ ...wifi, type: 'CELLULAR' });
  await phone.tick();
  assert.equal(phone.offline(), false);
  phone.change(disconnected);
  phone.readWith(async () => wifi);
  await phone.tick();
  assert.equal(phone.offline(), false, 'Recheck the device even if the recovery event was missed');
  phone.change(disconnected);
  await phone.tick();
  assert.equal(phone.offline(), true, 'A sustained disconnect must show the banner');
  phone.change(wifi);
  assert.equal(phone.offline(), false, 'Recovery should clear the banner immediately');
  phone.change({ ...disconnected, type: 'UNKNOWN' });
  await phone.tick();
  assert.equal(phone.offline(), false, 'An unknown network type is inconclusive');
  phone.change({ ...wifi, isInternetReachable: false });
  await phone.tick();
  assert.equal(phone.offline(), false, 'Reachability alone does not mean the device disconnected');
  phone.readWith(async () => { throw new Error('Network state unavailable'); });
  await phone.refreshConnectivity();
  await phone.tick();
  assert.equal(phone.offline(), false);
  phone.change(disconnected);
  let finishCheck!: (state: Connection) => void;
  phone.readWith(() => new Promise(resolve => { finishCheck = resolve; }));
  await phone.tick();
  phone.change(wifi);
  finishCheck(disconnected);
  await settle();
  assert.equal(phone.offline(), false, 'A late check must not undo a newer recovery');
  phone.change(disconnected);
  phone.unmount();
}

{
  const phone = mountFeedback(disconnected);
  await phone.tick();
  assert.equal(phone.offline(), true, 'Starting without a network must show the banner');
  phone.appState('background');
  phone.readWith(async () => wifi);
  phone.appState('active');
  await settle();
  assert.equal(phone.offline(), false, 'Resume must pick up a missed network change');
  phone.change(disconnected);
  phone.appState('background');
  await phone.tick();
  assert.equal(phone.offline(), false, 'A pending check must stop in the background');
  phone.unmount();
}

{
  const legacy = mountFeedback({ ...disconnected, type: 'UNKNOWN' }, 'android', 28);
  await legacy.tick();
  assert.equal(legacy.offline(), true, 'Android 9 reports no active network as UNKNOWN');
  legacy.change({ ...disconnected, type: 'UNKNOWN', isInternetReachable: true });
  assert.equal(legacy.offline(), false);
  legacy.unmount();
  const web = mountFeedback({ ...wifi, type: 'UNKNOWN' }, 'web');
  await settle();
  assert.equal(web.offline(), false);
  web.change(disconnected);
  assert.equal(web.offline(), true, 'Web offline events still take effect immediately');
  web.change({ ...wifi, type: 'UNKNOWN' });
  assert.equal(web.offline(), false);
  web.unmount();
}

assert.match(config, /icon: '\.\/assets\/icon-v3\.png'/);
assert.match(config, /favicon: '\.\/assets\/icon-v3\.png'/);
assert.match(config, /image: '\.\/assets\/splash\.jpg'/);
for (const filename of ['apps/mobile/assets/icon-v3.png', 'apps/mobile/assets/splash.jpg']) {
  assert.ok(existsSync(filename) && statSync(filename).size > 0, filename);
}

// The approved Play A2 original supplies every pixel of the Android artwork.
// 1254 / 1980 puts the cover in the central 68.4 dp of the 108 dp adaptive layer.
const launcher = readFileSync('apps/mobile/assets/android-launcher-a2.png');
assert.equal(createHash('sha256').update(launcher).digest('hex'),
  '0064c583b8c99b2c5a03d1f0e84d0dd0644c59a9625d37d67d038e31bf867d35');
const foreground = sharp('apps/mobile/assets/android-launcher-a2-foreground.png');
const metadata = await foreground.metadata();
assert.deepEqual([metadata.width, metadata.height, metadata.hasAlpha], [1980, 1980, true]);
const expectedForeground = await sharp(launcher).ensureAlpha()
  .extend({ top: 363, bottom: 363, left: 363, right: 363, background: '#00000000' })
  .raw().toBuffer();
assert.ok((await foreground.raw().toBuffer()).equals(expectedForeground),
  'Adaptive foreground must preserve the complete A2 cover with transparent safe insets');

for (const kind of ['dark', 'large', 'error', 'not-found', 'toast-error', 'toast-success', 'toast-notice', 'toast-neutral', 'loading'] as const) {
  assert.ok(fixture.includes(`kind === '${kind}'`), `system fixture missing ${kind}`);
  const name = {
    dark: 'settings-dark',
    large: 'settings-large',
    error: 'system-error',
    'not-found': 'system-not-found',
    'toast-error': 'system-toast-error',
    'toast-success': 'system-toast-success',
    'toast-notice': 'system-toast-notice',
    'toast-neutral': 'system-toast-neutral',
    loading: 'system-loading',
  }[kind];
  assert.ok(capture.includes(`'${name}'`), `Android capture missing ${name}`);
}
assert.match(capture, /shutil\.copyfile\(SYSTEM_FIXTURE, SYSTEM_ROUTE\)/);
assert.match(capture, /SYSTEM_ROUTE\.unlink\(missing_ok=True\)/);
console.log('Mobile stage 6 My Page, settings, privacy and system state checks passed');
