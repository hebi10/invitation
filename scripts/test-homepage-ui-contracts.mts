import { createRequire, register } from 'node:module';
import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { findGuideSamplePageUrl, guideSamplePages } from '../apps/mobile/src/constants/content.ts';
import {
  getHomeLinkRenderProps,
  handleExperienceNoticeKeyDown,
  shouldDismissExperienceNotice,
} from '../src/app/_components/homeInteractionPolicy';

const findings: string[] = [];

function assert(condition: boolean, message: string) {
  if (!condition) {
    findings.push(message);
  }
}

assert(
  JSON.stringify(getHomeLinkRenderProps(false)) === '{}',
  'internal home links must stay in the current tab.'
);
assert(
  JSON.stringify(getHomeLinkRenderProps(true)) ===
    JSON.stringify({ target: '_blank', rel: 'noreferrer' }),
  'external home links must open in a protected new tab.'
);
assert(
  shouldDismissExperienceNotice('Escape', false),
  'Escape must dismiss an idle experience notice.'
);
assert(
  !shouldDismissExperienceNotice('Escape', true) &&
    !shouldDismissExperienceNotice('Enter', false),
  'Loading or unrelated keys must not dismiss the experience notice.'
);

let dismissed = false;
assert(
  handleExperienceNoticeKeyDown('Escape', false, () => {
    dismissed = true;
  }) &&
    dismissed,
  'Escape keyboard handling must run the supplied dismiss action.'
);

// Keep the standalone sample connected to the service, without inserting
// service navigation into the homepage's embedded invitation preview.
Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
const { default: SampleInvitationPage, generateMetadata } = await import('../src/app/sample-invitation/page.tsx');
const { default: SampleInvitation } = await import('../src/app/sample-invitation/SampleInvitation.tsx');
const { default: Home } = await import('../src/app/page.tsx');
const hero = React.Children.toArray(Home().props.children).find(
  node => React.isValidElement(node) && node.type === 'section'
);
const heroMarkup = renderToStaticMarkup(React.createElement(React.Fragment, null, hero));
assert(heroMarkup.includes('src="/sample-invitation/?embed=1"'), 'Home should start on the base sample.');
assert(heroMarkup.includes('href="/sample-invitation/"') && /6가지 디자인/.test(heroMarkup),
  'The full sample should let visitors discover all six designs.');
assert(heroMarkup.includes('href="https://play.google.com/store/apps/details?id=kr.msgnote.mobileinvitation&amp;hl=ko"')
  && heroMarkup.includes('Google Play에서 다운로드'), 'Android users need the production download link.');
assert(heroMarkup.includes('직접 체험하기'), 'Visitors should be able to try the sample before signing in.');
const { default: AppFeatures, APP_FEATURES } = await import('../src/app/_components/AppFeatures.tsx');
const features = renderToStaticMarkup(React.createElement(AppFeatures));
assert(APP_FEATURES.length === 6 && APP_FEATURES.every(({ image, label }) =>
  features.includes(label) && image.startsWith('/images/home-wedding/app/') && existsSync('public' + image)),
  'Each app feature should lead to a bundled store screenshot.');
assert((features.match(/<img /g) ?? []).length === 1 && features.includes('loading="lazy"'),
  'Only load the selected screenshot when the visitor reaches it.');
const { INITIAL_TRIAL, TRIAL_PHOTOS, buildTrialPreview, isHomeTrial } = await import('../src/app/_components/homeTrial.ts');
const { TrialControls } = await import('../src/app/_components/HomeTryout.tsx');
const { sampleWeddingPage, sampleWeddingComments } = await import('../src/config/homeWeddingSample.ts');
const { default: WeddingBase } = await import('../src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const { fullSampleWeddingPage } = await import('../src/config/homeWeddingSample.ts');
const sampleBefore = JSON.stringify([sampleWeddingPage, fullSampleWeddingPage]);
const changed = {
  ...INITIAL_TRIAL, groom: '김라온', bride: '윤가람', photo: 1, venue: '햇살홀',
  date: '2028-02-29', time: '11:45', greeting: '함께 걸어온 날들에 감사해요.',
};
assert(isHomeTrial(changed), 'The sample should accept a valid leap day.');
for (const bad of [{ photo: -1 }, { photo: 99 }, { photo: 'https://example.com' }, { theme: 'fake' },
  { section: 'admin' }, { date: '2027-02-29' }, { time: '24:00' }, { greeting: 'a'.repeat(301) }, { groom: {} }]) {
  assert(!isHomeTrial({ ...changed, ...bad }), 'Only bounded, known trial inputs should reach the renderer.');
}
for (const [section, expected] of [
  ['cover', ['신랑 이름', '신부 이름', '표지 사진', '김라온']],
  ['schedule', ['예식 날짜', '예식 시간', '예식장', '햇살홀']],
  ['greeting', ['초대의 글', changed.greeting]],
  ['final', ['완성', 'Google Play', '공유 카드 예시', '김라온 · 윤가람', '햇살홀']],
] as const) {
  const controls = renderToStaticMarkup(React.createElement(TrialControls, {
    trial: { ...changed, section }, onChange: () => {}, onExit: () => {}, onPreview: () => {},
  }));
  assert(expected.every(label => controls.includes(label)), section + ' should pair inputs with their guest view.');
}
// Exercise the actual handlers without creating a browser or a shared session.
let draft = INITIAL_TRIAL;
let exited = false;
function controls() {
  const form = TrialControls({
    trial: draft, onChange: next => { draft = next; }, onPreview: () => {}, onExit: () => { exited = true; },
  });
  type Props = { children?: React.ReactNode; onClick?: () => void; onChange?: (event: { target: { value: string } }) => void };
  const nodes: React.ReactElement<Props>[] = [];
  function visit(children: React.ReactNode) {
    React.Children.forEach(children, child => {
      if (!React.isValidElement<Props>(child)) return;
      nodes.push(child);
      visit(child.props.children);
    });
  }
  visit(form);
  return nodes;
}
function tap(text: string) {
  const button = controls().find(node => node.type === 'button' && node.props.children === text);
  if (!button?.props.onClick) throw Error('Missing trial action ' + text);
  button.props.onClick();
}
controls().find(node => node.type === 'input')?.props.onChange?.({ target: { value: changed.groom } });
tap('일정·장소');
tap('인사말');
controls().find(node => node.type === 'textarea')?.props.onChange?.({ target: { value: changed.greeting } });
tap('완성본 확인');
assert(draft.section === 'final' && draft.groom === changed.groom && draft.greeting === changed.greeting,
  'The completed sample should retain edits when moving between steps.');
tap('처음 예시로 되돌리기');
assert(JSON.stringify(draft) === JSON.stringify(INITIAL_TRIAL), 'Reset must restore every field.');
tap('체험 종료');
assert(exited, 'Exit must return to the original home preview.');

for (const file of ['HomeTryout.tsx', 'homeTrial.ts']) {
  const source = readFileSync('src/app/_components/' + file, 'utf8');
  assert(!/fetch\s*\(|localStorage|sessionStorage|indexedDB|\/api\/|firebase|sendBeacon/i.test(source),
    'The quick trial must not write data or start a shared session.');
}
const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');

async function renderSample(query: Record<string, string>) {
  const page = await SampleInvitationPage({ searchParams: Promise.resolve(query) });
  const sample = SampleInvitation(page.props);
  // Own the provider here so the guestbook's cache timer is cleared after SSR.
  const client = new QueryClient();
  try {
    return renderToStaticMarkup(
      React.createElement(QueryClientProvider, { client }, sample.props.children)
    );
  } finally {
    client.clear();
  }
}

function checkSampleSections(markup: string, label: string) {
  const book = markup.split('id="wedding-guestbook"')[1]?.split('</section>')[0] ?? '';
  assert(/role="status"[^>]*>예시 청첩장에서는 방명록을 작성할 수 없습니다/.test(book),
    label + ' 예시 방명록의 작성 제한을 알려야 합니다.');
  assert(!/<form\b|<input\b|<textarea\b|type="submit"|남겨 주세요|축하하기|글 남기기/.test(book),
    label + ' 예시 방명록에서 글을 작성하거나 등록할 수 없어야 합니다.');
  assert((book.match(/<article\b/g) ?? []).length === 3, label + ' 예시 글 세 건은 유지해야 합니다.');
  const gift = markup.split('id="wedding-accounts"')[1]?.split('</section>')[0] ?? '';
  assert(markup.includes('href="#wedding-accounts"') && gift.includes('송금할 수 없') &&
    (gift.match(/가상은행/g) ?? []).length === 2 && (gift.match(/000-000-000000/g) ?? []).length === 2,
    label + ' 양측에 가상 계좌와 송금 불가 안내가 필요합니다.');
  assert(['신랑측', '신부측'].every(side => gift.includes(side + ' 마음 전하실 곳')) &&
    (gift.match(/<details\b/g) ?? []).length === 2 && !/<details[^>]*\bopen/.test(gift),
    label + ' 예시 계좌도 신랑측과 신부측을 따로 펼쳐야 합니다.');
}

for (const scenario of [
  { query: {}, expectedServiceLinks: true, label: 'standalone sample' },
  { query: { embed: '1' }, expectedServiceLinks: false, label: 'embedded preview' },
  { query: { embed: '0' }, expectedServiceLinks: true, label: 'non-embedded sample' },
]) {
  const markup = await renderSample(scenario.query);
  checkSampleSections(markup, scenario.label);
  assert(
    markup.includes('aria-label="청첩장 디자인 선택"') === scenario.expectedServiceLinks,
    `${scenario.label}: only standalone samples offer design comparison.`
  );
  assert(
    markup.includes('href="/"') === scenario.expectedServiceLinks,
    `${scenario.label}: home navigation must follow the display context.`
  );
  assert(
    markup.includes('href="https://kmong.com/gig/686626"') === scenario.expectedServiceLinks,
    `${scenario.label}: production inquiry must follow the display context.`
  );
  assert(
    markup.includes('id="wedding-cover-title"') && markup.includes('id="wedding-location"'),
    `${scenario.label}: cover and directions must remain available.`
  );
}

for (const { themeKey } of guideSamplePages) {
  const url = new URL(findGuideSamplePageUrl(themeKey, 'premium')!);
  const query = Object.fromEntries(url.searchParams);
  const markup = await renderSample(query);
  checkSampleSections(markup, themeKey);
  const metadata = await generateMetadata({ searchParams: Promise.resolve(query) });
  assert(String(metadata.title).includes('이서준') && String(metadata.title).includes('김하은'),
    `${themeKey}: the browser title should be the demo couple's invitation.`);
  assert(markup.includes(`data-design="${themeKey}"`), `${themeKey}: open the selected design.`);
  assert(!/href="\/sample-invitation\/|청첩장 디자인 선택|첫 화면 미리보기|AI 생성 사진|청첩장 서비스 안내|실제 청첩장에는|샘플 예식장/.test(markup),
    `${themeKey}: the app preview must not offer design switching or service navigation.`);
  assert(markup.includes('data-wedding-intro-pending="true"') === (themeKey !== 'hanji'),
    `${themeKey}: use the design's default opening.`);
  assert(/<img[^>]*src="\/images\/home-wedding\/archway\.webp"[^>]*data-wedding-cover-photo/.test(markup),
    `${themeKey}: the cover must show the approved fictional couple from behind.`);
  assert(['wedding-info', 'wedding-location', 'wedding-gallery', 'wedding-guestbook'].every(id => markup.includes(`id="${id}"`))
    && markup.includes('data-wedding-closing') && markup.includes('디자인 확인용 가상 지도'),
    `${themeKey}: guest-facing invitation sections should include the example map and closing.`);
}

// Use the same public renderer as the embedded sample, with only fictional data.
for (const { themeKey } of guideSamplePages) {
  const sample = await renderSample({ embed: '1', theme: themeKey });
  assert(['2층 그랜드홀', '가상시 가든구 봄길 17', '이서준 · 김하은 올림', '입장하실 수 있습니다',
    '1층 가든 연회장', '정원역', '셔틀버스', '봄길 공영주차장', '가상시 가든구 봄길 25',
    '3시간', '배송 안내', '축하 화환', '디자인 확인용 가상 지도', '000-0000-0000',
    '엘리베이터', '가든 01번'].every(text => sample.includes(text)),
    themeKey + ' should show the complete fictional invitation.');
  assert(!/href="(?:tel|sms):/.test(sample) && sample.includes('id="wedding-contact"') &&
    (sample.match(/data-example-action="tel"/g) ?? []).length === 6 &&
    (sample.match(/data-example-action="sms"/g) ?? []).length === 6,
    themeKey + ' should show family contacts without initiating calls or messages.');
  const client = new QueryClient();
  try {
    const preview = buildTrialPreview({ ...changed, theme: themeKey });
    assert(preview.weddingDate.toISOString() === '2028-02-29T02:45:00.000Z' &&
      preview.pageConfig.pageData?.ceremonyTime === '오전 11:45', 'The trial must preserve Korean local time.');
    const markup = renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
      React.createElement(WeddingBase, {
        theme: themeKey, demoComments: sampleWeddingComments, readOnlyGuestbook: true,
        showMap: false, sampleMap: true, options: { theme: themeKey, slug: sampleWeddingPage.slug },
        state: {
          ...preview, status: 'ready', blockMessage: null, isLoading: false, setIsLoading: () => {},
          isRefreshingPage: false, refreshPage: async () => {}, imagesLoading: false,
          galleryImageUrls: [], galleryPreviewImageUrls: [], preloadImages: [], adminNotice: null, hasGiftAccounts: false,
        },
      })
    ));
    assert([changed.groom, changed.bride, changed.venue, changed.greeting, TRIAL_PHOTOS[1],
      'data-design="' + themeKey + '"', '예시 청첩장에서는 방명록을 작성할 수 없습니다'].every(value => markup.includes(value)),
      themeKey + ' should show the edited guest view without enabling guestbook writes.');
  } finally {
    client.clear();
  }
}
assert(JSON.stringify([sampleWeddingPage, fullSampleWeddingPage]) === sampleBefore, 'Editing the trial must leave the sample intact.');

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(finding);
  }
  process.exit(1);
}

console.log('homepage UI contract checks passed');
