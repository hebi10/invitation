import { createRequire, register } from 'node:module';
import React from 'react';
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

for (const scenario of [
  { query: {}, expectedServiceLinks: true, label: 'standalone sample' },
  { query: { embed: '1' }, expectedServiceLinks: false, label: 'embedded preview' },
  { query: { embed: '0' }, expectedServiceLinks: true, label: 'non-embedded sample' },
]) {
  const markup = await renderSample(scenario.query);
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

if (findings.length > 0) {
  for (const finding of findings) {
    console.error(finding);
  }
  process.exit(1);
}

console.log('homepage UI contract checks passed');
