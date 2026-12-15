import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewPageUrl, isPreviewBridgeEvent, isPreviewMessageSource } from '../src/contracts/mobileDraftPreview';
import { prepareLiveDraft, readPreviewPhoto } from '../apps/mobile/src/features/manage/liveDraftPreview';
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
const native = readFileSync('apps/mobile/src/features/manage/components/LiveDraftPreview.tsx','utf8');
const web = readFileSync('src/app/mobile-draft-preview/MobileDraftPreviewClient.tsx','utf8');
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
