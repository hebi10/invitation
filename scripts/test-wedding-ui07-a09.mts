import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderWeddingRoute, renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';
import { sampleWeddingPage } from '../src/config/homeWeddingSample.ts';

const read = (path: string) => readFileSync(path, 'utf8');

const base = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const css = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const event = read('src/app/_components/EventInvitationPage.tsx');
const intro = read('src/components/sections/WeddingIntro/WeddingIntroOverlay.tsx');
const cover = read('src/app/_components/public-invitations/wedding/WeddingCover.tsx');
const reveal = read('src/app/_components/public-invitations/wedding/useImmediateWeddingPageReveal.ts');
const calendarDownload = read('src/app/_components/public-invitations/wedding/WeddingCalendarDownload.tsx');
const calendarFeature = read('src/app/_components/public-invitations/shared/PublicInvitationDateFeature.tsx');
const map = read('src/app/_components/public-invitations/wedding/LocationMap.tsx');
const music = read('src/components/media/BackgroundMusic.tsx');
const musicCss = read('src/components/media/BackgroundMusic.module.css');
const gift = read('src/components/sections/GiftInfo/GiftInfoThemed.tsx');
const guestbook = read('src/components/sections/Guestbook/GuestbookThemed.tsx');
const handoff = read('docs/design/ui-07-a09-public-wedding-handoff.md');

function expectAll(source: string, needles: string[], area: string) {
  for (const needle of needles) {
    assert.ok(source.includes(needle), area + ': contract missing ' + needle);
  }
}

expectAll(base, [
  '<WeddingCover', '<nav className={styles.quickLinks}', '#wedding-info',
  '#wedding-location', '#wedding-gallery', '#wedding-accounts',
  'data-wedding-section="invitation"', 'data-wedding-section="contact"',
  'data-wedding-section="gallery"', 'data-wedding-section="ceremony"',
  'data-wedding-section="schedule"', 'data-wedding-section="transport"',
  'data-wedding-section="gift"', 'data-wedding-section="guestbook"',
  'useImmediateWeddingPageReveal(state)', 'useWeddingMotion(pageRef, theme)',
  'contacts.length > 0', 'features.showCountdown', '<WeddingCalendarDownload',
  '<PublicInvitationDateFeature', 'mode="calendar-countdown"',
  'showMap={showMap}', 'mapHref={storedContent.mapHref}', '<LocationMap',
  '<GiftInfoThemed', '<GuestbookThemed', 'href={',
], 'WeddingBase');

const slug = 'kim-shinlang-na-sinbu';
const initialPageConfig = {
  ...sampleWeddingPage, slug: 'fictional-guest-page',
  pageData: {
    ...sampleWeddingPage.pageData, greetingMessage: '원래 공통 인사',
    themeOverrides: {
      simple: { greetingMessage: '현재 기본형 인사', ceremonyTime: '오후 1시 15분' },
      vow: { greetingMessage: '이전 서약장 인사', ceremonyTime: '오후 4시 30분' },
    },
  },
};
const { resolveEventPageRenderer } = await import('../src/app/_components/eventPageRendererRegistry.tsx');
const { renderer } = resolveEventPageRenderer('wedding');
for (const legacyWeddingTheme of ['vow', undefined] as const) {
  const element = renderer.renderPage({
    slug: initialPageConfig.slug, theme: 'simple', legacyWeddingTheme, initialPageConfig,
  });
  const outgoing = (element.props as { initialPageConfig: typeof sampleWeddingPage }).initialPageConfig;
  assert.equal(outgoing.pageData?.themeOverrides, undefined, 'Send only the selected content to the public client');
  assert.equal(outgoing.pageData?.greetingMessage, legacyWeddingTheme ? '이전 서약장 인사' : '현재 기본형 인사');
}
const oldLink = await renderWeddingRoute({
  slug: initialPageConfig.slug, theme: 'simple', initialPageConfig, legacyWeddingTheme: 'vow',
});
assert.ok(oldLink.includes('이전 서약장 인사') && oldLink.includes('오후 4시 30분'));
assert.ok(!oldLink.includes('현재 기본형 인사'));
for (const theme of themes) {
  const blocked = await renderWeddingRoute({ slug, theme, initialBlockMessage: '비공개 페이지입니다.' });
  assert.ok(blocked.includes('비공개 페이지입니다.') && !blocked.includes('data-design='), `${theme} must honor server access decisions`);
  const active = await renderWeddingRoute({ slug: initialPageConfig.slug, theme, initialPageConfig });
  assert.ok(active.includes('현재 기본형 인사') && active.includes('오후 1시 15분'));
  assert.ok(!active.includes('이전 서약장 인사'));
  const html = await renderWeddingSample(theme);
  const cover = html.indexOf('data-wedding-cover-photo');
  const intro = html.indexOf('data-wedding-section="invitation"');
  const navigation = html.indexOf(theme === 'swiss' ? 'aria-label="예식 요약"' : 'aria-label="청첩장 바로가기"');
  assert.ok(cover >= 0 && navigation > cover && navigation < intro, theme);
  const actions = html.slice(navigation, intro);
  const targets = Array.from(actions.matchAll(/href="#wedding-([^"]+)"/g), match => match[1]);
  const expected = theme === 'simple' ? ['info', 'location', 'gallery']
    : theme === 'hanji' ? ['contact', 'location']
    : theme === 'swiss' ? ['location'] : ['contact', 'location', 'guestbook'];
  assert.deepEqual(targets, expected, theme);
  for (const target of targets) assert.ok(html.includes(`id="wedding-${target}"`));
  if (theme === 'swiss') {
    assert.deepEqual(Array.from(actions.matchAll(/<dt>([^<]+)<\/dt>/g), match => match[1]), ['일시', '장소', '주차', '교통']);
  }
}

expectAll(css, [
  '--ui07-section-gap', '--ui07-summary-min-height: 48px',
  '--ui07-details-content-gap: 16px', '--ui07-action-gap',
  '--ui07-panel-padding-inline: 20px', '--ui07-panel-border',
  "[data-wedding-section='transport']", "[data-wedding-section='gift']",
  "[data-wedding-section='guestbook']", ':focus-visible',
  ...themes.map(theme => `data-design='${theme}'`),
], 'UI-07-A section layout');
assert.match(css, /:global\(html\):has\(\.page\)\s*\{[^}]*--wedding-invitation-width: 430px;/);

const contentIndex = event.indexOf('<ThemeRenderer');
const introIndex = event.indexOf('<WeddingIntroOverlay');
const musicIndex = event.indexOf('<BackgroundMusic');
assert.ok(contentIndex >= 0 && contentIndex < introIndex && introIndex < musicIndex,
  'The wedding opening and music must remain external to the public section renderer');
assert.doesNotMatch(event, /<PublicInvitationGifIntro|<WeddingIntro\s|resolvePublicInvitationIntro/);
expectAll(event, ['page={readyState.pageConfig}', 'imageUrl={readyState.mainImageUrl}',
  'isWeddingIntroDesign(weddingTheme)', 'shouldRenderMusic',
  'alignToInvitation', 'autoPlay'], 'EventInvitationPage');
expectAll(intro, ["role={active ? 'dialog' : undefined}", 'aria-modal={active || undefined}', 'useDialogLayer(',
  'onClose: close', 'data-dialog-initial-focus', '[data-wedding-cover-photo]', 'sessionStorage',
  'prefers-reduced-motion: reduce', '<WeddingOpeningScene'], 'WeddingIntroOverlay');
expectAll(cover, ['data-wedding-cover-photo', 'data-wedding-cover-frame'], 'WeddingCover');
expectAll(reveal, ['[role="dialog"][aria-modal="true"]', 'overflow'], 'Scroll lock');

expectAll(base, ['className={styles.contactSection}',
  '<summary className={styles.disclosureSummary}>', 'contactSummary',
  'showCalendar ? calendar', '교통·방문 상세 내용 보기'], 'Contact and calendar');
expectAll(calendarDownload, ['buildWeddingCalendar(', "'wedding.ics'",
  '캘린더에 저장'], 'Calendar .ics download');
expectAll(calendarFeature, ["model.mode === 'calendar-countdown'",
  'aria-current'], 'Inline wedding calendar');

expectAll(map, ['loadKakaoMapsSdk', 'mapHref', 'providerLinks',
  'aria-pressed={controlsEnabled}', '지도에서 위치 보기'], 'Public LocationMap');
expectAll(music, ['aria-pressed={isPlaying}', '음악 끄기', '음악 켜기',
  'onRetryLoad', 'onError', 'hasAutoPlayedRef.current = true'], 'Music control');
expectAll(musicCss, ['position: fixed;', 'safe-area-inset-top',
  'z-index: 30', 'var(--wedding-invitation-width, 480px) / 2 + 12px'], 'Music alignment');

expectAll(gift, ['<details className={styles.accountSection}>',
  '<summary className={styles.accountSummary}>', 'copyTextToClipboard'], 'Gift disclosure');
expectAll(guestbook, ['<details className={styles.formDisclosure}>',
  '<summary className={styles.formSummary}>', 'onSubmit={handleSubmit}'], 'Guestbook');

expectAll(handoff, ['UI-07-B', 'UI-07-C', 'UI-07-D', 'UI-07-E',
  'UI-07-F', 'TalkBack', 'VoiceOver', 'Firebase',
  '14ce0jgzUMbtWonlcRjqFclhdmDVZO3p2'], 'Handoff document');
console.log('UI-07-A-09: public wedding B–F interfaces and regression boundaries verified');
