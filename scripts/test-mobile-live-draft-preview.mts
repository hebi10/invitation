import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as weddingDateTime from '../src/contracts/weddingDateTime';
import { getInvitationVisibility } from '../apps/mobile/src/features/manage/invitationVisibility';
import { previewPageUrl, isPreviewBridgeEvent, isPreviewMessageSource } from '../src/contracts/mobileDraftPreview';
import { prepareLiveDraft, readPreviewPhoto } from '../apps/mobile/src/features/manage/liveDraftPreview';
import { getWeddingDateTimeInputError } from '../apps/mobile/src/features/manage/editorWeddingDateTime';
import { editorSessionExpiryMs } from '../apps/mobile/src/lib/editorSession';
import { buildManageFormFromDashboard } from '../apps/mobile/src/features/manage/shared';
import { getEditorPageData } from '../apps/mobile/src/features/manage/weddingPageData';
import { isLegacyWeddingThemeKey, isWeddingInvitationThemeKey } from '../src/lib/invitationThemes';
import { createWeddingIntroSettings } from '../src/lib/weddingIntroSettings';
import { CENTER_CROP } from '../src/contracts/weddingPhoto';
import { buildMobileDraftState } from '../src/app/mobile-draft-preview/buildMobileDraftState';

const baseUrl = 'https://invite.msgnote.kr';
const url = baseUrl + '/mobile-draft-preview/';
assert.equal(previewPageUrl(baseUrl), url);
assert.equal(previewPageUrl('http://localhost:3000', true), 'http://localhost:3000/mobile-draft-preview/');
for (const bad of ['http://localhost:3000', 'http://invite.msgnote.kr', baseUrl + '.example.com',
  baseUrl + '/different', baseUrl + '?q=1', baseUrl + '#test', 'https://x@invite.msgnote.kr']) {
  assert.equal(previewPageUrl(bad), null);
}
assert.ok(isPreviewBridgeEvent({origin: '', source: null, data: '{}'}));
assert.ok(!isPreviewBridgeEvent({origin: baseUrl, source: null, data: '{}'}));
assert.ok(!isPreviewBridgeEvent({origin: '', source: {}, data: '{}'}));
assert.ok(!isPreviewBridgeEvent({origin: '', source: null, data: {}}));
assert.equal(isPreviewMessageSource(url, baseUrl, true), true);
assert.equal(isPreviewMessageSource(url, url, false), true);
assert.equal(isPreviewMessageSource(url, baseUrl, false), false);
assert.equal(isPreviewMessageSource(url, baseUrl + '/other/', true), false);
assert.equal(isPreviewMessageSource(url, baseUrl + '.example.com', true), false);

const reference = '/api/public/media/example/test.jpg/';
const legacy = 'https://firebasestorage.googleapis.com/v0/b/invitation-35d60.firebasestorage.app/o/wedding-images%2Fexample%2Fimage.jpg?alt=media&token=example';
const intro = createWeddingIntroSettings();
intro.byDesign.garden = 'type';
const seed = {
  slug: 'example', displayName: '편집 중', description: '', groomName: '민재', brideName: '현지',
  date: '2027년 4월 17일', venue: '예식장', couple: { groom: { name: '민재' }, bride: { name: '현지' } },
  weddingDateTime: {year: 2027, month: 3, day: 17, hour: 13, minute: 30},
  metadata: { images: { wedding: reference, social: 'not-for-preview' } }, weddingIntro: intro,
  pageData: {
    mapUrl: 'not-for-preview', galleryImages: [reference, 'original'], galleryImageThumbnailUrls: ['thumb', legacy],
    themeOverrides: {simple: {greetingMessage: '저장 전 문구'}},
    photoLayout: {cover: {common: CENTER_CROP}},
  },
};
const { photos, content } = prepareLiveDraft(seed, true);
assert.deepEqual(photos, [reference, legacy]);
assert.deepEqual(content.gallery, [0, 1]);
assert.equal(content.pageData.greetingMessage, '저장 전 문구');
assert.deepEqual(content.pageData.photoLayout, seed.pageData.photoLayout);
assert.deepEqual(content.weddingIntro, intro);
const legacyIntroSeed = { ...seed, weddingIntro: undefined, introStyle: 'light' as const };
assert.equal(prepareLiveDraft(legacyIntroSeed, true).content.weddingIntro.enabled, true);
assert.equal(prepareLiveDraft(legacyIntroSeed, true, null).content.weddingIntro.enabled, false,
  'A read-only unsupported intro must not re-enable an old intro in the live preview');
const draftIntro = createWeddingIntroSettings();
draftIntro.byDesign.simple = 'video-hanji';
assert.deepEqual(prepareLiveDraft(legacyIntroSeed, true, draftIntro).content.weddingIntro, draftIntro);
assert.doesNotMatch(JSON.stringify(content), /not-for-preview|example|token=|\/api\/public|https:/);
assert.throws(() => prepareLiveDraft({...seed, weddingDateTime: undefined}, true));
const second = { common: { ...CENTER_CROP, x: 23, y: 40, zoom: 1.5 } };
const partial = buildMobileDraftState({
  ...content, pageData: {
    ...content.pageData, photoLayout: { gallery: [null, second] },
    mapUrl: 'https://example.com', themeOverrides: {simple: {galleryImages: ['https://example.com']}},
  },
}, new Map([[1, 'blob:local-second']]));
assert.deepEqual(partial.galleryImageUrls, ['blob:local-second']);
assert.deepEqual(partial.pageConfig.pageData?.photoLayout?.gallery, [second]);
assert.equal(partial.pageConfig.features?.showGuestbook, false);
assert.equal(partial.pageConfig.features?.shareMode, 'none');
assert.equal(partial.pageConfig.features?.showMusic, false);
assert.equal(partial.pageConfig.published, false);
assert.equal(partial.heroImageUrl, '');
assert.doesNotMatch(JSON.stringify(partial), /https:|token=/);
assert.throws(() => buildMobileDraftState({...content, gallery: Array(19).fill(0)}, new Map()));
const legacySettings = prepareLiveDraft({...seed, pageData: { themeOverrides: {
  simple: {ceremonyTime: '오후 2시 15분', venueName: '변경된 예식장'},
} } }, false);
assert.equal(legacySettings.content.weddingDateTime.hour, 14);
assert.equal(legacySettings.content.weddingDateTime.minute, 15);
assert.equal(legacySettings.content.venue, '변경된 예식장');

const input = {slug: 'example', baseUrl, signal: new AbortController().signal, token: 'fake', deviceId: 'test'};
let calls = 0;
const fetchPhoto = async (target: string, init: RequestInit) => {
  calls++;
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.credentials, 'omit');
  if (target === legacy || target === baseUrl + '/images/home-wedding/portrait.webp') assert.equal(init.headers, undefined);
  else {
    assert.equal(target, baseUrl + '/api/mobile/client-editor/pages/example/media/test.jpg/');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer fake');
  }
  return new Response(new Uint8Array([255,216,255]), {headers: {'Content-Type':'image/jpeg','Content-Length':'3'}});
};
for (const value of [reference, legacy, '/images/home-wedding/portrait.webp']) {
  assert.equal(await readPreviewPhoto({...input, reference: value}, fetchPhoto), 'data:image/jpeg;base64,/9j/');
}
for (const bad of ['file:///tmp/a', 'https://example.com/a.jpg', reference.replace('example','other'),
  legacy.replace('example','other'), legacy.replace('invitation-35d60','other'), legacy.replace('image.', '%2Fimage.'),
  legacy + '&u=123', legacy.replace('image.', '%252Fimage.'), '/images/home-wedding/../portrait.webp']) {
  await assert.rejects(() => readPreviewPhoto({...input, reference: bad}, fetchPhoto));
}
assert.equal(calls, 3);
// The send sheet reads a saved cover once for all designs. Simulate a switch while a request is in flight.
const coverHook = ts.transpileModule(readFileSync(
  'apps/mobile/src/features/manage/hooks/useInvitationSendCover.ts', 'utf8',
), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const saved = {
  permissions: { canViewDashboard: true },
  displayPeriod: { enabled: false },
  page: { slug: 'example', published: true, config: seed, features: { maxGalleryImages: 18 }, defaultTheme: 'simple' },
};
const card = { slug: 'example', defaultTheme: 'garden', session: {
  pageSlug: 'example', token: 'fake', expiresAt: Math.floor(Date.now() / 1000) + 1200,
} };
let state: unknown = null;
let effect: () => () => void;
let dashboardReads = 0;
const hooks: Record<string, (base: string, target: object | null, dashboard: object) => {
  visibility: { label: string; isPublic: boolean };
  cover: { uri: string; form: { groom: { name: string } } } | null;
}> = {};
runInNewContext(coverHook, {
  exports: hooks, __DEV__: false, AbortController, setTimeout, clearTimeout,
  require(id: string) {
    if (id === 'react') return {
      useState: () => [state, (value: unknown) => { state = value; }],
      useEffect: (callback: typeof effect) => { effect = callback; },
    };
    if (id.endsWith('/weddingDateTime')) return weddingDateTime;
    if (id.endsWith('/invitationVisibility')) return { getInvitationVisibility };
    if (id.endsWith('/api')) return { fetchMobileInvitationDashboard: async (...args: string[]) => {
      dashboardReads++;
      assert.deepEqual(args, [baseUrl, 'example', 'fake']);
      return saved;
    } };
    if (id.endsWith('/storage')) return { getOrCreateMobileDeviceId: async () => 'device' };
    if (id === 'expo/fetch') return { fetch: fetchPhoto };
    if (id.endsWith('/liveDraftPreview')) return { readPreviewPhoto };
    if (id.endsWith('/editorSession')) return { editorSessionExpiryMs };
    if (id.endsWith('/invitationThemes')) return { isLegacyWeddingThemeKey, isWeddingInvitationThemeKey };
    if (id.endsWith('/shared')) return { buildManageFormFromDashboard };
    if (id.endsWith('/weddingPageData')) return { getEditorPageData };
    throw new Error(id);
  },
});
const renderCover = (target: object | null, dashboard: object) => hooks.useInvitationSendCover(baseUrl, target, dashboard).cover;
async function loadCover(target: object, dashboard: object) {
  renderCover(target, dashboard);
  const dispose = effect();
  await new Promise(resolve => setImmediate(resolve));
  const cover = renderCover(target, dashboard);
  dispose();
  return cover;
}
assert.equal((await loadCover(card, saved))?.uri, 'data:image/jpeg;base64,/9j/');
assert.equal(hooks.useInvitationSendCover(baseUrl, card, saved).visibility.isPublic, true);
assert.equal(hooks.useInvitationSendCover(baseUrl, null, saved).visibility.isPublic, false);
assert.equal(dashboardReads, 0);
assert.equal(calls, 4);
assert.equal(renderCover(null, saved), null);
assert.equal(renderCover({ ...card, session: { ...card.session, token: 'changed' } }, saved), null);
const unrelated = { ...saved, page: { ...saved.page, slug: 'other' } };
assert.equal((await loadCover(card, unrelated))?.form.groom.name, '민재');
assert.equal(dashboardReads, 1);
assert.equal(calls, 5);
for (const dashboard of [
  { ...saved, permissions: { canViewDashboard: false } },
  { ...saved, page: { ...saved.page, config: { ...seed, slug: 'other' } } },
  { ...saved, page: { ...saved.page, config: { ...seed, metadata: {} } } },
]) assert.equal(await loadCover(card, dashboard), null);
assert.equal(await loadCover({ ...card, session: { ...card.session, expiresAt: 1 } }, saved), null);
assert.equal(calls, 5);
renderCover(card, unrelated);
effect()();
await new Promise(resolve => setImmediate(resolve));
assert.equal(state, null, '닫힌 모달의 늦은 응답을 재사용할 수 없습니다.');
for (const [page, displayPeriod] of [
  [{ ...saved.page, published: false }, saved.displayPeriod],
  [{ ...saved.page, features: { ...saved.page.features, shareMode: 'none' } }, saved.displayPeriod],
  [saved.page, { enabled: true, startDate: '2020-01-01', endDate: '2020-12-31' }],
]) {
  const blocked = { ...saved, page, displayPeriod };
  await loadCover(card, blocked);
  assert.equal(hooks.useInvitationSendCover(baseUrl, card, blocked).visibility.isPublic, false);
}

const native = readFileSync('apps/mobile/src/features/manage/components/LiveDraftPreview.tsx','utf8');
const web = readFileSync('src/app/mobile-draft-preview/MobileDraftPreviewClient.tsx','utf8');

// Render through DraftReader and capture the props at the native WebView boundary.
const modalSource = ts.transpileModule(native, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
function mountPreview(expiresAt: unknown, platform: 'android' | 'ios' = 'android') {
  let now = 1_800_000_000_000;
  const owner = { pageSlug: 'example', token: 'editor', expiresAt };
  const auth = { session: owner as typeof owner | null };
  const dashboard = { permissions: { canViewDashboard: true }, page: { slug: 'example', config: seed } };
  const state: unknown[] = [];
  let cursor = 0;
  let needsRender = false;
  const WebView = Symbol('WebView');
  type ViewProps = { session?: unknown; source?: { uri: string }; dataDetectorTypes?: unknown };
  let webViewProps: ViewProps | undefined;
  let timer: { run: () => void; delay: number } | undefined;
  const exports: Record<string, unknown> = {};
  const jsx = (type: unknown, props: ViewProps) => {
    if (type === WebView) webViewProps = props;
    if (props.session && typeof type === 'function') type(props);
  };
  runInNewContext(modalSource, {
    exports, __DEV__: false, Date: { now: () => now },
    setTimeout(run: () => void, delay: number) { timer = { run, delay }; },
    require(id: string) {
      if (id === 'react') return {
        useMemo: (create: () => unknown) => create(),
        useRef: (current: unknown) => ({ current }),
        useState(initial: unknown) {
          const index = cursor++;
          if (!(index in state)) state[index] = initial;
          return [state[index], (next: unknown) => { state[index] = next; needsRender = true; }];
        },
        useEffect(effect: () => void) { if (!timer) effect(); },
      };
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react-native') return { Platform: { OS: platform }, StyleSheet: { create: (styles: unknown) => styles } };
      if (id === 'react-native-webview') return { WebView };
      if (id.endsWith('/invitationThemes')) return { getInvitationThemeLabel: (design: string) => design };
      if (id.endsWith('/uiTokens')) return { APP_SPACING: {} };
      if (id.endsWith('/AuthContext')) return { useAuth: () => auth };
      if (id.endsWith('/PreferencesContext')) return {
        usePreferences: () => ({ apiBaseUrl: baseUrl }), useVisualPreferences: () => ({ palette: {} }),
      };
      if (id.endsWith('/mobileDraftPreview')) return { previewPageUrl };
      if (id.endsWith('/editorSession')) return { editorSessionExpiryMs };
      if (id === '../editorWeddingDateTime') return { getWeddingDateTimeInputError };
      return {};
    },
  });
  function getWebViewProps() { return webViewProps; }
  function render() {
    cursor = 0;
    needsRender = false;
    webViewProps = undefined;
    (exports.LiveDraftPreview as (props: object) => unknown)({
      dashboard, design: 'simple', availableDesigns: ['simple'],
      form: { weddingDateInput: '20270417', weddingTimeInput: '1330' },
    });
    return getWebViewProps()?.source?.uri;
  }
  function advanceToTimer() {
    assert.ok(timer, 'An open preview must close on expiry');
    now += timer.delay;
    timer.run();
    if (needsRender) render();
    return { now, readerUrl: getWebViewProps()?.source?.uri };
  }
  return { render, auth, dashboard, owner, advanceToTimer, getWebViewProps };
}
for (const platform of ['android', 'ios'] as const) {
  const mounted = mountPreview(1_800_000_060, platform);
  assert.equal(mounted.render(), url);
  const props = mounted.getWebViewProps();
  assert.ok(props);
  assert.equal(props.dataDetectorTypes, platform === 'ios' ? 'none' : undefined,
    'Only iOS can receive a string for dataDetectorTypes');
}
for (const expiry of [1_800_000_001, 1_800_000_001_000]) {
  const preview = mountPreview(expiry);
  assert.equal(preview.render(), url, 'A valid editor session must open the draft reader');
  assert.deepEqual(preview.advanceToTimer(), { now: 1_800_000_001_000, readerUrl: undefined },
    'The reader closes at expiry even without a user interaction');
}
const longSession = mountPreview(1_800_000_000 + 86_401);
assert.equal(longSession.render(), url);
assert.deepEqual(longSession.advanceToTimer(), { now: 1_800_086_400_000, readerUrl: url });
assert.deepEqual(longSession.advanceToTimer(), { now: 1_800_086_401_000, readerUrl: undefined });
for (const expiry of [
  1_800_000_000, 1_799_999_999_999, 0, NaN, Infinity, '1800000001000', null, undefined,
  1_800_000_001_000.5, 1_800_000_001_000_000,
]) {
  assert.equal(mountPreview(expiry).render(), undefined, 'Malformed and expired sessions must stay blocked');
}
const preview = mountPreview(1_800_000_060);
assert.equal(preview.render(), url);
preview.dashboard.permissions.canViewDashboard = false;
assert.equal(preview.render(), undefined);
preview.dashboard.permissions.canViewDashboard = true;
preview.dashboard.page.slug = 'other';
assert.equal(preview.render(), undefined);
preview.dashboard.page.slug = 'example';
preview.dashboard.page.config = { ...seed, slug: 'other' };
assert.equal(preview.render(), undefined);
preview.dashboard.page.config = seed;
preview.auth.session = { ...preview.owner };
assert.equal(preview.render(), undefined, 'A replacement session cannot reuse an open draft');
preview.auth.session = null;
assert.equal(preview.render(), undefined);

assert.match(native, /onShouldStartLoadWithRequest/);
assert.match(native, /loaded\.current && bridgeReady\.current/);
assert.match(native, /onOpenWindow/);
assert.doesNotMatch(native + web, /console\.|localStorage|sessionStorage|injectJavaScript|JSON\.stringify\((form|dashboard|session|config)\)/);
assert.match(web, /WeddingIntroOverlay/);
assert.match(web, /WeddingBase/);
assert.match(web, /showMap=\{false\}/);
assert.match(web, /connect-src 'none'/);
assert.match(web, /URL\.revokeObjectURL/);
console.log('mobile live draft preview checks passed');
