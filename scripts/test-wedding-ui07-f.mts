import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WEDDING_INVITATION_THEME_KEYS } from '../src/lib/invitationThemes.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const route = read('src/app/sample-invitation/page.tsx');
const sample = read('src/app/sample-invitation/SampleInvitation.tsx');
const base = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const music = read('src/components/media/BackgroundMusic.tsx');
const map = read('src/app/_components/public-invitations/wedding/LocationMap.tsx');
const intro = read('src/components/sections/WeddingIntro/WeddingIntroOverlay.tsx');
const scene = read('src/components/sections/WeddingIntro/WeddingOpeningScene.tsx');
const gallery = read('src/components/sections/Gallery/GalleryGridShared.tsx');
const guestbook = read('src/components/sections/Guestbook/GuestbookThemed.tsx');
const browser = read('scripts/qa-invitation-ui07-f-browser.py');
const android = read('scripts/qa-invitation-ui07-f-android.py');
const workflow = read('.github/workflows/invitation-ui07-f-qa.yml');

const includesAll = (source: string, names: string[], context: string) => {
  for (const name of names) {
    assert.ok(source.includes(name), context + ': missing ' + name);
  }
};

includesAll(route, [
  "process.env.NODE_ENV !== 'production' && query.qaUI07 === '1'",
  'isWeddingIntroChoice(query.intro)', 'isWeddingInvitationThemeKey(selection)',
  'intro={intro}', 'theme={theme}',
], 'validated sample opening and development-only QA route');
includesAll(sample, [
  'resolveWeddingOpening(theme, choice)', '<WeddingIntroOverlay', 'preview',
  'page={mapState.pageConfig}', 'imageUrl={mapState.mainImageUrl}', 'theme={theme}', 'choice={choice}',
  '다시 보기',
  "showMap={qaUI07 && qaUI07Map !== 'off'}",
  '<BackgroundMusic alignToInvitation autoPlay={false}',
], 'fictional sample and integration fixture');
assert.doesNotMatch(sample, /(?:setDoc|updateDoc|deleteDoc|addDoc)\s*\(/);
includesAll(base, [
  'data-wedding-section="contact"', 'data-wedding-section="gallery"',
  'data-wedding-section="ceremony"', 'data-wedding-section="schedule"',
  'data-wedding-section="gift"', 'data-wedding-section="guestbook"',
  'id="wedding-info"', 'id="wedding-location"', 'id="wedding-accounts"',
  '<WeddingCalendarDownload', '<LocationMap', '<WeddingGallery',
  '<GiftInfoThemed', '<GuestbookThemed',
], 'public invitation');
includesAll(music, ['data-wedding-music-state', 'aria-pressed={isPlaying}',
  '<WeddingMusicGlyph', 'onRetryLoad?.()', 'controlRef.current?.focus()'], 'music');
includesAll(map, ['data-map-status={showViewport ? status : undefined}', 'aria-pressed={controlsEnabled}',
  "event.key === 'Escape'", 'WEDDING_MAP_PROVIDER_LABELS', '지도에서 위치 보기'], 'map');
includesAll(intro, ['data-intro-design={theme}', 'data-opening={scene?.kind}', 'useDialogLayer(',
  'data-wedding-cover-photo', 'sessionStorage', '건너뛰기'], 'intro');
includesAll(scene, ['useCoverTransition', 'data-opening-frame', 'resolvePhotoCrop', 'photoStyle', 'onClick={onOpen}'], 'intro and cover alignment');
includesAll(gallery, ['role="dialog"', 'aria-modal="true"',
  '갤러리 크게 보기 닫기', 'triggerRef.current.focus()'], 'gallery');
includesAll(guestbook, ['isDemo = demoComments !== undefined',
  'onSubmit={handleSubmit}', '<details className={styles.formDisclosure}>'], 'guestbook');
includesAll(browser, [
  ...WEDDING_INVITATION_THEME_KEYS.map(theme => '"' + theme + '"'),
  'FAKE_KAKAO_SDK', 'FAKE_AUDIO',
  'BEGIN:VCALENDAR', 'guestbook_submissions',
  'intro_case(', '건너뛰기',
  'name="다시 보기", exact=True', 'replay.click()', 'data-opened="true"',
  'envelope_replay_verified',
  'UI07F_BROWSER_SUMMARY',
], 'browser QA');
includesAll(android, [
  'Android API35 x86_64 Pixel 7 Pro emulator',
  'actual_physical_device_tested',
  'uiautomator', '1.6', '1.0',
  'UI07F_ANDROID_SUMMARY',
], 'Android emulator QA');
assert.equal(android.match(/tap\(invite_button\)/g)?.length, 1, 'only one tap per replay');
includesAll(android, [
  'executor.submit(screen,', 'changed = max(frame_deltas)',
  'opened = changed >= 25 and restored <= 6 and accessible_cover',
  'def replay_button(tree)', '봉투를 눌러 열어 주세요', '건너뛰기', 'translate page?',
  'previous_bounds == bounds', 'replay_button(tree) is not None',
  'envelope_frame_start_seconds',
], 'sample one replay independently of PNG transfer time and verify cover restoration');
includesAll(android, [
  'com.android.chrome:id/url_bar', 'android.webkit.WebView',
  'not restarted and chrome_content_detached(tree, url)',
  'am start -W -S -p com.android.chrome',
  'all(label in labels for label in ("이서준", "김하은"))',
  'invite_button = replay_button(tree)',
], 'recover only a detached Chrome sample and still require native names and replay');
includesAll(workflow, [
  'theme-chromium',
  'android-api35-chrome',
  'ReactiveCircus/android-emulator-runner@',
  'api-level: 35',
  'python scripts/qa-invitation-ui07-f-browser.py',
  'python3 scripts/qa-invitation-ui07-f-android.py',
  'upload-artifact@v4',
], 'GitHub Actions UI-07-F');
assert.doesNotMatch(workflow, /firebase deploy|npm run deploy|eas submit|play console|gh pr merge/i);
console.log('UI-07-F: integrated fake-data browser, native emulator and no-deploy contracts verified');
