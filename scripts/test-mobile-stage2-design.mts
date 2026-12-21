import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { designThemes, findGuideSamplePageUrl, getDesignPreview, guideSamplePages } from '../apps/mobile/src/constants/content.ts';
import { getInvitationThemeLabel, getInvitationThemePreviewDescription, isWeddingInvitationThemeKey } from '../src/lib/invitationThemes.ts';
import { getPhotoAspectRatio, isPhotoDesign, resolvePhotoCrop } from '../src/contracts/weddingPhoto.ts';

const source = (filename: string) => readFileSync(path.join(process.cwd(), filename), 'utf8');

const home = source('apps/mobile/src/app/(tabs)/index.tsx');
const hero = source('apps/mobile/src/components/WeddingIntroHero.tsx');
const login = source('apps/mobile/src/app/login.tsx');
const account = source('apps/mobile/src/components/AccountInvitationsSection.tsx');
const recent = source('apps/mobile/src/features/login/components/RecentLinkedInvitationsSection.tsx');
const drafts = source('apps/mobile/src/components/DraftInvitationsSection.tsx');
const gallery = source('apps/mobile/src/components/ThemePreviewGallery.tsx');
const summary = source('apps/mobile/src/components/InvitationSummaryCard.tsx');
const create = source('apps/mobile/src/app/(tabs)/create.tsx');
const mypage = source('apps/mobile/src/app/(tabs)/guide.tsx');
const tabs = source('apps/mobile/src/app/(tabs)/_layout.tsx');
const settings = source('apps/mobile/src/features/screens/settings.tsx');
const completed = source('apps/mobile/src/features/create/components/CreationCompletedView.tsx');

assert.match(home,
  /새 청첩장 만들기[\s\S]*?<ThemePreviewGallery\s+variant="compact"\s*\/>[\s\S]*?기존 청첩장 연결[\s\S]*?마이페이지에서 내 청첩장 관리[\s\S]*?<DraftInvitationsSection\s*\/>/,
  '홈은 새 청첩장 만들기, 디자인 미리보기, 기존 청첩장 연결, 내 청첩장 관리, 기존 초안 순서여야 합니다.');
assert.doesNotMatch(home, /<WeddingIntroHero\b/);
assert.deepEqual(designThemes.map(theme => theme.key), ['simple']);
const weddingKeys = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'] as const;
assert.deepEqual(guideSamplePages.map(page => page.themeKey), weddingKeys);
assert.equal(findGuideSamplePageUrl('romantic', 'premium'), null);
assert.match(create, /웨딩 디자인 미리보기/);
for (const screen of [create, settings, completed]) {
  assert.match(screen, /기본형 청첩장/);
}
assert.match(create, /showDesignPreview\s*\?\s*\([\s\S]*?<WeddingIntroHero\s*\/>[\s\S]*?<ThemePreviewGallery\s*\/>/,
  '만들기 화면의 상세 디자인 샘플은 사용자가 미리보기를 열었을 때 보여야 합니다.');
assert.doesNotMatch(summary, /themePreviewImages/);
assert.match(summary, /사진 없음/);
assert.match(hero, /source=\{themePreviewImages\.simple\}/);
assert.doesNotMatch(hero, /themePreviewImages\.romantic|5가지 디자인/);

const previewImages = source('apps/mobile/src/constants/themePreviewImages.ts');
assert.match(previewImages, /theme-previews\/simple\.jpg/);
const androidCapture = source('scripts/capture-mobile-android.py');
assert.match(androidCapture, /'my-invitations', '', \['홈', \*HOME_EXPECTED\]/);
assert.match(androidCapture, /HOME_EXPECTED = \['맞춤모청', '모바일 청첩장 · 초대장 만들기', '새 청첩장 만들기'\]/);
assert.doesNotMatch(androidCapture, /MODERN WEDDING EDITORIAL/);
assert.match(home, /\{INVITATION_PREMIUM_PRICE_LABEL\}/);
assert.match(home, /생성일부터\s*\{INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS\}개월/);
const { default: appConfig } = createRequire(import.meta.url)('../apps/mobile/app.config.ts');
assert.equal(appConfig.name, '맞춤모청 - 모바일 청첩장 · 초대장 만들기');
assert.equal(source('apps/mobile/store/ko-KR/title.txt').trim(), appConfig.name,
  '앱 설치 이름과 한국어 Play 제목은 일치해야 합니다.');
assert.match(home, /title="맞춤모청"/);
assert.match(home, /subtitle="모바일 청첩장 · 초대장 만들기"/);
assert.match(gallery, /themePreviewImages\[theme\.key\]/);
assert.match(gallery, /findGuideSamplePageUrl/);
assert.match(gallery, /guideSamplePages\.map\([\s\S]*?<Pressable\b/);
const sampleCard = gallery.match(/<Pressable\b[\s\S]*?<\/Pressable>/)?.[0] ?? '';
assert.match(sampleCard, /accessibilityRole="button"/);
assert.match(sampleCard, /accessibilityLabel=\{[^\n]*theme\.label/);
assert.match(sampleCard, /onPress=\{[^\n]*openPreview\(/,
  '홈 디자인 카드 자체를 누르면 해당 공개 샘플이 열려야 합니다.');
assert.match(gallery, /WebBrowser\.openBrowserAsync\(url,/);
const sampleCapture = source('scripts/capture-clean-wedding-previews.mjs');
assert.match(sampleCapture, /\/sample-invitation\/\?/);
assert.match(sampleCapture, /\/images\/home-wedding\/archway\.webp/);
assert.doesNotMatch(sampleCapture, /firebasestorage\.googleapis\.com/);

assert.match(login, /RecentLinkedInvitationsSection/);
assert.match(login, /최근 연동한 청첩장을 확인하고 있습니다/);
assert.match(login, /handleContinueLinkedInvitation/);
assert.match(recent, /canActivateLinkedInvitationCard/);
assert.match(recent, /onCopyLink\(card\)/);
assert.match(account, /loginCustomer\(email\.trim\(\), password\)/);
assert.match(account, /accessibilityRole="alert"/);

assert.match(create, /고객 계정 로그인 → Google Play 결제 → 청첩장 정보 입력/);
assert.match(create, /runPendingBillingPurchase\(request/);
assert.match(create, /recoverCreationBillingPurchase/);
assert.match(create, /buildPrivateInvitationDraft/);
assert.match(create, /purchaseBillingProduct\(productId/);
assert.match(create, /router\.replace\('\/guide'\)/);
assert.match(create, /title="청첩장 만들기"/);
assert.match(create, /creationCompleted/);
assert.match(create, /CreationCompletedView/);
assert.match(create, /앱에서 이메일로 로그인/);
assert.match(create, /이전 결제 이어서 처리/);
assert.match(create, /INVITATION_PREMIUM_PRICE_KRW/);
assert.match(create, /getCreationBillingRecoveryState/);
assert.match(create, /listMobileCustomerInvitations\(apiBaseUrl, idToken\)/);
assert.match(drafts, /기존 초안의 입력값은 자동 이전되지 않습니다/);
assert.match(drafts, /새 방식으로 제작/);
assert.doesNotMatch(create, /ticketPurchase|티켓 구매/);
assert.match(mypage, /<AccountInvitationsSection/);
assert.match(mypage, /<ManageScreenContent/);
assert.match(account, /onOpen\(item\.slug, 'design'\)/);
assert.match(tabs, /title: '마이페이지'/);
const samples = new Set<string>();
for (const theme of weddingKeys) {
  const url = new URL(findGuideSamplePageUrl(theme, 'premium')!);
  assert.equal(url.pathname.replace(/\/$/, ''), '/sample-invitation');
  assert.deepEqual(url.searchParams.getAll('theme'), [theme]);
  assert.equal(url.searchParams.get('view'), 'guest', '앱에서는 선택한 디자인의 하객용 예시만 열어야 합니다.');
  assert.equal(guideSamplePages.find(page => page.themeKey === theme)?.items[0].url, url.href);
  assert.ok(previewImages.includes('theme-previews/' + theme + '.jpg'));
  const image = readFileSync('apps/mobile/assets/theme-previews/' + theme + '.jpg');
  assert.equal(image.readUInt16BE(0), 0xffd8);
  samples.add(createHash('sha256').update(image).digest('hex'));
}
assert.equal(samples.size, weddingKeys.length, '각 디자인 카드에는 서로 다른 샘플을 사용해야 합니다.');
console.log('mobile stage 2 design contract tests passed');

const themeActions = source('apps/mobile/src/features/manage/components/InvitationThemeActionList.tsx');
assert.doesNotMatch(themeActions, /\?\? themePreviewImages\.romantic/);

// Android can reuse numeric drawable IDs after an update. Check the props sent to expo-image.
const themePreviewImages = { simple: 1, hanji: 2, swiss: 3, magazine: 4, garden: 5, postcard: 6 };
for (const [name, component, props, keys] of [
  ['ThemePreviewGallery', gallery, { variant: 'compact' }, weddingKeys],
  ['ThemePreviewGallery', gallery, { variant: 'detailed' }, weddingKeys],
  ['WeddingIntroHero', hero, {}, ['simple']],
  ['InvitationThemeActionList', themeActions, { themes: weddingKeys, currentTheme: 'simple', selectOnly: true }, weddingKeys],
] as const) {
  const Image = Symbol('expo-image');
  type ImageProps = { source: number; cachePolicy?: string };
  const images: ImageProps[] = [];
  const frames: { design: string; uri: string; crop: { x: number } }[] = [];
  const covers: string[] = [];
  let offset = -1;
  const controls = new Map<string, { onPress: () => void; disabled: boolean }>();
  const jsx = (type: unknown, props: ImageProps & { testID?: string; accessibilityLabel?: string; onPress: () => void; disabled: boolean }) => {
    if (props.testID?.startsWith('design-cover-')) covers.push(props.testID);
    if (type === Image) images.push(props);
    if (props.accessibilityLabel) controls.set(props.accessibilityLabel, props);
    if (typeof type === 'function') type(props);
  };
  const components: Record<string, (props: object) => void> = {};
  const compiled = ts.transpileModule(component, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  runInNewContext(compiled.outputText, {
    exports: components,
    require: function require(id: string) {
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react') return {
        useRef: () => ({ current: { scrollTo: (target: { x: number }) => { offset = target.x; } } }),
        useState: () => [300, () => {}], useEffect: (run: () => void) => run(),
      };
      if (id === 'expo-image') return { Image };
      if (id === 'react-native') return {
        StyleSheet: { create: (styles: unknown) => styles }, useWindowDimensions: () => ({ width: 390 }),
      };
      if (id.endsWith('/themePreviewImages')) return { themePreviewImages };
      if (id.endsWith('/invitationThemes')) return { getInvitationThemeLabel, getInvitationThemePreviewDescription, isWeddingInvitationThemeKey };
      if (id.endsWith('/weddingPhoto')) return { getPhotoAspectRatio, isPhotoDesign, resolvePhotoCrop };
      if (id.endsWith('.webp')) return { default: 101 };
      if (id === './InvitationCoverCard') {
        const card = ts.transpileModule(source('apps/mobile/src/features/manage/components/InvitationCoverCard.tsx'), {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
        });
        const exports = {};
        runInNewContext(card.outputText, { exports, require });
        return exports;
      }
      if (id.endsWith('/PhotoFrame')) return { PhotoFrame: (frame: typeof frames[number]) => frames.push(frame) };
      if (id.endsWith('/content')) return { findGuideSamplePageUrl, getDesignPreview, guideSamplePages };
      if (id.endsWith('/uiTokens')) return { APP_SPACING: {} };
      if (id.endsWith('/PreferencesContext')) return { useVisualPreferences: () => ({ palette: {}, fontScale: 1 }) };
      if (id.endsWith('/AppFeedbackContext')) return { useAppFeedback: () => ({}) };
      if (id === 'expo-web-browser' || id === '@expo/vector-icons' || id === './AppText' || id.startsWith('../../../components/')) return {};
      throw new Error('Unexpected preview dependency: ' + id);
    },
  });
  components[name](props);
  assert.deepEqual(images.map(image => image.source), keys.map(key => themePreviewImages[key]), name);
  for (const image of images) {
    assert.equal(image.cachePolicy, 'none', `${name}: 업데이트 전의 예시 이미지 캐시를 재사용하지 않아야 합니다.`);
  }
  if (name === 'InvitationThemeActionList') {
    images.length = 0;
    components[name]({ themes: weddingKeys, currentTheme: 'simple', cover: null });
    assert.equal(images.length, 0, '사진이 없는 내 청첩장에 샘플을 대신 표시하면 안 됩니다.');
    const surfaces = ['simple', ...weddingKeys].map(key => 'design-cover-' + key);
    assert.deepEqual(covers, surfaces, '사진을 등록하지 않아도 모든 디자인의 표지와 선택한 표지를 구분해야 합니다.');
    const events: string[] = [];
    const cover = {
      uri: 'saved-photo',
      form: { photoLayout: { cover: { byDesign: { hanji: { x: 24, y: 46, zoom: 2, fit: 'cover' } } } } },
      fallback: { x: 60, y: 50, zoom: 1, fit: 'cover' },
    };
    const render = (currentTheme: string, pending: string | null = null, canShare = true) => {
      controls.clear();
      frames.length = 0;
      covers.length = 0;
      components.InvitationDesignModal({
        themes: weddingKeys, currentTheme, cover, pending,
        visibility: { isPublic: canShare, label: canShare ? '공개 중' : '비공개' },
        onSelect: (key: string) => events.push('select-' + key),
        onPreview: () => events.push('preview-' + currentTheme),
        onShare: (kind: string) => events.push(kind + '-' + currentTheme),
      });
    };
    render('simple');
    assert.deepEqual(covers, surfaces, '같은 사진으로 여섯 디자인을 각각 그려야 합니다.');
    assert.deepEqual(frames.map(frame => frame.design), ['simple', ...weddingKeys]);
    assert.ok(frames.every(frame => frame.uri === cover.uri));
    assert.deepEqual(frames.slice(1, 3).map(frame => frame.crop.x), [60, 24]);
    assert.equal(images.length, 0);
    controls.get('기본형 선택')!.onPress();
    controls.get('전통 한지 선택')!.onPress();
    assert.deepEqual(events, ['select-simple', 'select-hanji']);
    render('hanji');
    assert.equal(frames[0].design, 'hanji');
    assert.equal(frames[0].crop.x, 24);
    controls.get('미리보기')!.onPress();
    controls.get('이 디자인 링크 복사')!.onPress();
    controls.get('카카오톡 카드 공유')!.onPress();
    assert.deepEqual(events.slice(2), ['preview-hanji', 'copy-hanji', 'kakao-hanji']);
    for (const pending of ['preview', 'copy', 'kakao']) {
      render('hanji', pending);
      assert.equal(controls.get('미리보기')!.disabled, true);
      assert.equal(controls.get('기본형 선택')!.disabled, true);
    }
    render('hanji', null, false);
    assert.equal(controls.has('카카오톡 카드 공유'), false);
    assert.equal(controls.has('이 디자인 링크 복사'), false);
    assert.equal(controls.get('미리보기')!.disabled, false);
    render('postcard');
    assert.ok(offset > 200, '엽서로 열면 가로 목록도 그 디자인까지 이동해야 합니다.');
    render('unknown');
    assert.equal(controls.get('미리보기')!.disabled, true);
    assert.equal(controls.has('카카오톡 카드 공유'), false);
  }
}
console.log('웨딩 디자인 여섯 종의 표지 및 샘플 경로 확인 통과');
