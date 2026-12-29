import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInvitationPageFromSeed, getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import type { WeddingPageReadyState } from '../src/app/_components/weddingPageState.tsx';
import { WEDDING_INVITATION_THEME_KEYS, type WeddingThemeKey as InvitationThemeKey } from '../src/lib/invitationThemes.ts';
import { resolveWeddingCoverImage } from '../src/lib/weddingCoverImage.ts';

const savedCover = 'https://firebasestorage.googleapis.com/v0/b/test/o/saved-cover.jpg';
const beforeStorage = resolveWeddingCoverImage({ configuredUrl: savedCover });
const afterStorage = resolveWeddingCoverImage({
  configuredUrl: savedCover,
  fallbackUrl: 'https://example.com/old-main.jpg',
  fallbackThumbnailUrl: 'https://example.com/gallery-first.jpg',
});
assert.deepEqual(afterStorage, beforeStorage, '저장소 로딩 후에도 지정된 표지 사진 유지');
assert.equal(afterStorage.mainImageUrl, savedCover);
assert.deepEqual(resolveWeddingCoverImage({
  configuredUrl: savedCover, matchingThumbnailUrl: 'https://example.com/saved-cover-thumb.jpg',
}), { mainImageUrl: savedCover, heroImageUrl: 'https://example.com/saved-cover-thumb.jpg' });
assert.deepEqual(resolveWeddingCoverImage({
  configuredUrl: '', fallbackUrl: 'https://example.com/main.jpg',
  fallbackThumbnailUrl: 'https://example.com/main-thumb.jpg',
}), { mainImageUrl: 'https://example.com/main.jpg', heroImageUrl: 'https://example.com/main-thumb.jpg' });
assert.deepEqual(resolveWeddingCoverImage({ configuredUrl: '' }), { mainImageUrl: '', heroImageUrl: '' });

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { default: WeddingBase } = await import('../src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const { default: WeddingGallery } = await import('../src/app/_components/public-invitations/wedding/WeddingGallery.tsx');
const { WeddingClosing } = await import('../src/app/_components/WeddingClosing.tsx');

const page = createInvitationPageFromSeed(structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna')));
page.groomName = '저장신랑';
page.brideName = '저장신부';
page.date = '2030년 5월 18일 토요일';
page.venue = '저장예식장';
page.couple.groom = { name: page.groomName, phone: '01011112222', father: { name: '저장아버지', relation: '아버지', phone: '01033334444' } };
page.couple.bride = { name: page.brideName, phone: '01055556666' };
page.features = { showCountdown: true, showGuestbook: true, maxGalleryImages: 18 };
page.pageData = {
  greetingMessage: '공통인사말', greetingAuthor: '저장서명',
  ceremony: { time: '오후 2시 30분' }, ceremonyAddress: '저장주소 123', ceremonyContact: '02-111-2222',
  mapUrl: 'https://map.kakao.com/test-saved', mapDescription: '저장 교통 설명',
  reception: { time: '오후 1시', location: '저장피로연' },
  venueGuide: [{ title: '저장주차', content: '저장주차내용' }],
  wreathGuide: [{ title: '저장화환', content: '저장화환내용' }],
  giftInfo: { message: '저장계좌안내', groomAccounts: [{ bank: '저장은행', accountHolder: '저장예금주', accountNumber: '111-222-333' }] },
  themeOverrides: { simple: { greetingMessage: '기본형전용인사말' } },
};
const state: WeddingPageReadyState = {
  status: 'ready', blockMessage: null, pageConfig: page, isLoading: false, setIsLoading: () => undefined,
  isRefreshingPage: false, refreshPage: async () => undefined, imagesLoading: false,
  mainImageUrl: 'https://example.com/stored-cover.jpg', heroImageUrl: 'https://example.com/stored-cover.jpg',
  galleryImageUrls: ['/stored-gallery.jpg'], galleryPreviewImageUrls: ['/stored-thumb.jpg'],
  preloadImages: [], adminNotice: null, weddingDate: new Date(2030, 4, 18, 14, 30),
  hasGiftAccounts: true, giftInfo: page.pageData.giftInfo,
};
function render(theme: InvitationThemeKey, suppliedState = state, showMap = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    return renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
      React.createElement(React.Fragment, null,
        React.createElement(WeddingBase, { state: suppliedState, theme, options: { slug: page.slug, theme }, demoComments: [], showMap }),
        React.createElement(WeddingClosing, { groomName: page.groomName, brideName: page.brideName, theme }),
      ),
    ));
  } finally { client.clear(); }
}
const before = JSON.stringify(state);
const simple = render('simple');
const nonSimple = render('garden');
assert.equal(JSON.stringify(state), before, 'Rendering must not mutate persisted input');
for (const html of [simple, nonSimple]) {
  for (const value of ['저장신랑', '저장신부', page.date, page.venue, '오후 2시 30분', '저장주소 123', '저장서명', '저장아버지', '저장 교통 설명', '저장피로연', '저장주차내용', '저장화환내용', '저장예금주', '111-222-333']) {
    assert.ok(html.includes(value), `Saved content missing: ${value}`);
  }
  assert.ok(html.includes(state.mainImageUrl), 'Saved cover should pass through');
  assert.ok(html.includes('href="tel:01011112222"'));
  assert.ok(html.includes('href="sms:01055556666"'));
  assert.ok(html.includes('href="tel:021112222"'));
  assert.ok(html.includes('href="https://map.kakao.com/test-saved"'));
  assert.equal((html.match(/data-wedding-closing="true"/g) ?? []).length, 1);
}

const directions = simple.slice(simple.indexOf('id="wedding-location"'), simple.indexOf('data-wedding-section="transport"'));
assert.match(directions, /data-map-status="loading"/);
for (const label of ['네이버 지도', '카카오맵', '구글 지도', '주소 복사']) {
  assert.ok(directions.includes(label), `${label} is accessible before the map initializes`);
}
const stationLink = 'https://map.naver.com/p/entry/subway-station/216';
const stationPage = structuredClone(page);
stationPage.venue = '잠실';
stationPage.pageData = {
  ...stationPage.pageData, venueName: '잠실', ceremonyAddress: '서울 송파구 올림픽로 지하 265',
  kakaoMap: { latitude: 37.513859279255, longitude: 127.101857941447, level: 3, markerTitle: '잠실' },
  mapUrl: '', naverMapUrl: stationLink, mapProviders: ['naver', 'kakao', 'google'],
};
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const html = render(theme, { ...state, pageConfig: stationPage });
  const links = html.match(/<nav[^>]*aria-label="지도 바로가기"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  assert.equal(links.split(`href="${stationLink}"`).length - 1, 1, theme + ' 네이버 장소 바로가기');
  assert.doesNotMatch(links, /map\.naver\.com\/p\/search/);
  assert.ok(links.includes('https://map.kakao.com/link/to/'), theme + ' 카카오맵 위치 유지');
  assert.ok(links.includes('destination=37.513859279255%2C127.101857941447'), theme + ' 구글 지도 위치 유지');
  const hidden = render(theme, { ...state, pageConfig: {
    ...stationPage, pageData: { ...stationPage.pageData, mapProviders: ['kakao', 'google'] },
  } });
  assert.ok(!hidden.includes(stationLink), theme + ' 선택 해제한 네이버 링크 숨김');
  const withoutLink = render(theme, { ...state, pageConfig: {
    ...stationPage, pageData: { ...stationPage.pageData, naverMapUrl: '' },
  } });
  assert.ok(withoutLink.includes('https://map.naver.com/p/search/' + encodeURIComponent('서울 송파구 올림픽로 지하 265')),
    theme + ' 링크를 비우면 주소 검색 유지');
}
console.log('네이버 장소 링크 및 지도 선택 확인', WEDDING_INVITATION_THEME_KEYS.join(', '));
const legacyNaver = render('simple', { ...state, pageConfig: {
  ...page, pageData: { ...page.pageData, mapUrl: stationLink },
} });
assert.equal(legacyNaver.split(`href="${stationLink}"`).length - 1, 1);
assert.doesNotMatch(legacyNaver, /map\.naver\.com\/p\/search/);
const directionsDisabled = render('simple', {
  ...state, pageConfig: { ...page, pageData: { ...page.pageData, mapProviders: [] } },
});
assert.doesNotMatch(directionsDisabled, /aria-label="지도 바로가기"|https:\/\/map\.kakao\.com\/test-saved/);
assert.match(directionsDisabled, /주소 복사/, 'Map provider settings do not disable copying a displayed address');
const directionsPreview = render('simple', state, false);
assert.doesNotMatch(directionsPreview, /data-map-status|aria-label="지도 바로가기"/);
assert.match(directionsPreview, /주소 복사/, 'The address remains copyable without an embedded map');
for (const [mapUrl, provider] of [['https://maps.app.goo.gl/test-saved', 'google'], ['https://naver.me/test-saved', 'naver']] as const) {
  for (const mapProviders of [['kakao'], [provider]] as const) {
    const html = render('simple', {
      ...state, pageConfig: { ...page, pageData: { ...page.pageData, mapUrl, mapProviders: [...mapProviders] } },
    });
    assert.equal(html.includes(`href="${mapUrl}"`), mapProviders[0] === provider,
      'Saved short map URLs respect their provider settings before initialization');
  }
}
const venueOnly = render('simple', {
  ...state, pageConfig: { ...page, pageData: { ...page.pageData, ceremonyAddress: page.venue } },
});
assert.doesNotMatch(venueOnly, /주소 복사/, 'A venue label alone must not be copied as an address');
assert.ok(simple.includes('기본형전용인사말'));
assert.ok(nonSimple.includes('기본형전용인사말'), 'All new designs render the same saved content');
const order = ['invitation', 'contact', 'gallery', 'ceremony', 'schedule', 'transport', 'gift', 'guestbook'];
let previous = -1;
for (const section of order) {
  const position = simple.indexOf(`data-wedding-section="${section}"`);
  assert.ok(position > previous, `Incorrect simple section order: ${section}`);
  previous = position;
}
assert.ok(simple.includes('캘린더에 저장'));
assert.match(simple, /wedding-base-calendar[^>]+data-public-invitation-feature="calendar-countdown"/);
assert.doesNotMatch(simple, /예식 달력 보기/, 'The base calendar is visible without opening a disclosure');
assert.doesNotMatch(nonSimple, /예식 달력 보기/, 'The new designs show the calendar inline');
assert.match(simple, />Gallery<\/span>갤러리<\/h2>/);
assert.equal((simple.match(/id="wedding-info"/g) ?? []).length, 1);
assert.equal((simple.match(/id="wedding-location"/g) ?? []).length, 1);
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const html = render(theme);
  let lastPosition = -1;
  for (const section of order) {
    const position = html.indexOf(`data-wedding-section="${section}"`);
    assert.ok(position > lastPosition, `${theme} should retain the basic information order: ${section}`);
    lastPosition = position;
  }
  assert.ok(html.includes('캘린더에 저장'));
  const contactMarkup = html.slice(html.indexOf('data-wedding-section="contact"'), html.indexOf('data-wedding-section="gallery"'));
  const calls = [...contactMarkup.matchAll(/href="tel:([0-9]+)"/g)].map(match => match[1]);
  assert.deepEqual(calls.slice(0, 2), theme === 'hanji' ? ['01033334444', '01011112222'] : ['01011112222', '01033334444'],
    theme + ': prioritize the appropriate contact when the family names are expanded');
  assert.ok(html.includes(state.mainImageUrl));
  assert.equal((html.match(/id="wedding-info"/g) ?? []).length, 1);
  assert.equal((html.match(/id="wedding-location"/g) ?? []).length, 1);
}
// Printed directions may be pasted with an empty line after every fragment.
const directionsPage = structuredClone(page);
const parkingText = '차량 안내\r\n만차 시 별관으로\r\n\r\n이동해 주세요.\r\n\r\n<가상 주차장>\r\n\r\n▶ 셔틀 이용\r\n\r\n(5분)\r\n\r\n▶ 도보 이동';
directionsPage.pageData = {
  ...directionsPage.pageData,
  venueGuide: [
    { title: '주차', content: parkingText },
    { title: '승차 위치', content: '1번 출구\n2번 승차장' },
    { title: '교통편', content: '지하철\n\n버스 승강장' },
    { title: '노선', content: '직행\n  \n지선\n\n\n마을버스' },
  ],
  wreathGuide: [{ title: '화환 안내', content: '축하하는 마음만 받겠습니다.' }],
};
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const html = render(theme, { ...state, pageConfig: directionsPage });
  const guide = html.slice(html.indexOf('data-venue-guides'), html.indexOf('data-wedding-section="gift"'));
  assert.ok(guide.includes('차량 안내\n만차 시 별관으로 이동해 주세요.'), theme);
  assert.match(guide, /role="heading" aria-level="4">가상 주차장<\/span>/, 'Display the heading without markup');
  assert.equal((guide.match(/role="listitem"/g) ?? []).length, 2, theme);
  assert.match(guide, /•[\s\S]*?셔틀 이용 \(5분\)[\s\S]*?•[\s\S]*?도보 이동/);
  const wreath = guide.slice(guide.indexOf('data-wreath-guides'));
  assert.equal((wreath.match(/화환 안내/g) ?? []).length, 1, 'Only one matching wreath heading');
  assert.ok(wreath.includes('축하하는 마음만 받겠습니다.'));
  assert.equal(directionsPage.pageData.wreathGuide?.[0].title, '화환 안내');
  assert.ok(guide.includes('1번 출구\n2번 승차장') && guide.includes('직행\n지선\n마을버스'), theme);
  assert.ok(guide.includes('지하철\n\n버스 승강장'), 'Preserve a single paragraph break in the editor');
  assert.ok(!guide.includes('<가상 주차장>'), 'Guide text must be escaped');
  assert.equal(directionsPage.pageData.venueGuide?.[0].content, parkingText);
  if (theme === 'swiss') {
    assert.ok(html.includes('href="#wedding-transport-title"'));
    assert.equal(html.split('셔틀 이용').length, 2, 'Do not repeat long directions in the summary');
  }
}

const tripPage = structuredClone(page);
tripPage.pageData = {
  ...tripPage.pageData,
  venueGuide: [
    { title: '주차장 주소', content: '서울 강동구 천호대로 1026-1' },
    { title: '주차권 안내', content: '무료 주차 시간: 1시간 30분\n등록 방법: 로비에서 등록' },
    { title: '공영주차장', content: '주차장명: 연습 공영주차장\n이동 시간: 도보 5분' },
    { title: '주차 안내', content: '만차 시 이용해 주세요.' },
    { title: '버스', content: '5번' },
    { title: '지하철', content: '9번 출구' },
    { title: '기타', content: '문의는 로비에서' },
  ],
  wreathGuide: [{ title: '화환 안내', content: '마음만 받겠습니다.' }],
  reception: undefined,
};
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const html = render(theme, { ...state, pageConfig: tripPage });
  const trip = html.slice(html.indexOf('data-wedding-section="transport"'), html.indexOf('data-wedding-section="gift"'));
  assert.match(trip, /<details[^>]*><summary[^>]*>[\s\S]*?교통·방문 상세 내용 보기[\s\S]*?주차 · 주차권 · 공영주차장 · 버스 · 지하철 · 기타 · 화환 안내[\s\S]*?<\/summary>/, theme);
  assert.equal((trip.match(/aria-label="주차장 주소 복사"/g) ?? []).length, 1);
  assert.match(trip, /만차 시 이용해 주세요\.[\s\S]+연습 공영주차장[\s\S]+도보 5분[\s\S]+로비에서 <b>1시간 30분 무료주차<\/b> 등록[\s\S]+연습 공영주차장 주소[\s\S]+천호대로 1026-1/);
  assert.ok(trip.includes('문의는 로비에서') && !trip.includes('가까운 주차구역'));
}

// Synthetic numbers distinguish every call and text destination without opening a dialer.
const familyPage = structuredClone(page);
familyPage.couple.groom = {
  name: '김도형', order: '장남', phone: '00010000001',
  father: { name: '김아빠', relation: '부', phone: '00010000002' },
  mother: { name: '김엄마', relation: '모', phone: '00010000003' },
};
familyPage.couple.bride = {
  name: '한서진', order: '장녀', phone: '00010000004',
  father: { name: '한아빠', relation: '부', phone: '' },
  mother: { name: '한엄마', relation: '모', phone: '00010000006' },
};
const familyMarkup = (theme: InvitationThemeKey, pageConfig: typeof page) => {
  const html = render(theme, { ...state, pageConfig });
  return html.slice(html.indexOf('data-wedding-section="invitation"'), html.indexOf('data-wedding-section="gallery"'));
};
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  for (const includeFather of [false, true]) {
    const fixture = structuredClone(familyPage);
    if (includeFather) fixture.couple.bride.father!.phone = '00010000005';
    const markup = familyMarkup(theme, fixture);
    const panel = markup.slice(markup.indexOf('id="wedding-contact"'));
    const people = (theme === 'hanji' ? [2, 3, 1, 5, 6, 4] : [1, 2, 3, 4, 5, 6])
      .filter(id => includeFather || id !== 5);
    assert.deepEqual([...panel.matchAll(/href="((?:tel|sms):\d+)"/g)].map(m => m[1]),
      people.flatMap(id => [`tel:0001000000${id}`, `sms:0001000000${id}`]), theme);
    assert.equal((panel.match(/data-contact-group-start="true"/g) ?? []).length, 2);
    assert.equal((markup.match(/한아빠 · 한엄마/g) ?? []).length, 1);
    assert.equal((markup.match(/가족에게 연락하기/g) ?? []).length, 1);
    assert.ok(markup.includes('>의 장남</span>') && markup.includes('>의 장녀</span>'));
    assert.ok(panel.includes('aria-label="신부측 모 한엄마에게 문자 보내기"'));
    assert.ok(panel.includes('aria-label="신랑측 신랑 김도형에게 전화하기"'));
    assert.equal(panel.includes('data-family-summary="true"'), theme !== 'simple');
  }
  const unnamed = structuredClone(familyPage);
  unnamed.couple.bride.father!.name = '  ';
  unnamed.couple.bride.father!.phone = '00010000005';
  const partial = familyMarkup(theme, unnamed);
  assert.ok(partial.includes('aria-label="신부측 부에게 전화하기"'));
  assert.ok(!partial.includes('부 부') && !partial.includes('· 한엄마'));
  const oneSide = structuredClone(unnamed);
  oneSide.couple.bride = { name: '한서진', phone: '' };
  oneSide.couple.groom = { name: '김도형', phone: '00010000001' };
  const single = familyMarkup(theme, oneSide);
  assert.ok(single.includes('신랑측 연락처 확인') && !single.includes('신부측'));
  assert.ok(!single.includes('data-family-summary="true"'));
  for (const person of [unnamed.couple.groom, unnamed.couple.bride]) {
    person.phone = '';
    person.father!.phone = '';
    person.mother!.phone = '';
  }
  const hidden = familyMarkup(theme, unnamed);
  assert.ok(!hidden.includes('wedding-contact') && hidden.includes('김아빠 · 김엄마'));
}

const empty = structuredClone(page);
empty.couple = { groom: { name: page.groomName }, bride: { name: page.brideName } };
empty.pageData = {};
empty.features = { showCountdown: false, showGuestbook: false };
const emptyMarkup = render('simple', { ...state, pageConfig: empty, galleryImageUrls: [], galleryPreviewImageUrls: [], giftInfo: undefined, hasGiftAccounts: false });
for (const section of ['invitation', 'contact', 'gallery', 'transport', 'gift', 'guestbook']) {
  assert.ok(!emptyMarkup.includes(`data-wedding-section="${section}"`), `Empty optional content should be omitted: ${section}`);
}
assert.ok(!emptyMarkup.includes('예식 달력 보기'));
assert.doesNotMatch(emptyMarkup, /data-public-invitation-feature=/, 'The saved calendar visibility setting still applies');
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const noPhoto = render(theme, { ...state, pageConfig: empty, mainImageUrl: '', heroImageUrl: '', galleryImageUrls: [], galleryPreviewImageUrls: [] });
  assert.ok(!noPhoto.includes('data-wedding-cover-photo'), `${theme}: no blank cover image`);
  assert.ok(!noPhoto.includes('href="#wedding-gallery"'), `${theme}: no empty gallery jump`);
  assert.ok(noPhoto.includes('href="#wedding-location"'), `${theme}: directions remain reachable`);
  assert.ok(noPhoto.includes(page.groomName) && noPhoto.includes(page.venue));
  for (const count of [0, 1, 2, 6, 7]) {
    const images = Array.from({ length: count }, (_, index) => `https://example.com/photo-${index}.jpg`);
    const previews = images.map((image) => image.replace('.jpg', '-thumb.jpg'));
    const gallery = WeddingGallery({ theme, images, previewImages: previews, imageAltPrefix: '저장된 사진', styles: { popup: 'shared-dialog' } });
    assert.equal(gallery.props.layout, theme === 'simple' ? 'carousel' : 'grid');
    assert.equal(gallery.props.swiperVariant, theme === 'simple' ? theme : undefined);
    assert.deepEqual(gallery.props.images, images, `${theme}: original order and full gallery retained`);
    assert.deepEqual(gallery.props.previewImages, previews);
    assert.equal(gallery.props.styles.popup, 'shared-dialog', `${theme}: accessible enlargement reused`);
  }
}
console.log('wedding stored content and shared section order across six designs passed');

// The printed Korean date must preserve the stored month, day, weekday and ceremony time.
for (const dateCase of [
  { year: 2030, month: 0, day: 1, label: '2030년 1월 1일 화요일', expected: '2030년1월1일화요일오후2시30분' },
  { year: 2028, month: 1, day: 29, label: '2028년 2월 29일 화요일', expected: '2028년2월29일화요일오후2시30분' },
  { year: 2030, month: 11, day: 31, label: '2030년 12월 31일 화요일', expected: '2030년12월31일화요일오후2시30분' },
]) {
  const suppliedPage = structuredClone(page);
  suppliedPage.date = dateCase.label;
  suppliedPage.weddingDateTime = { ...page.weddingDateTime, year: dateCase.year, month: dateCase.month, day: dateCase.day };
  const beforeDateRender = JSON.stringify(suppliedPage);
  const html = render('hanji', { ...state, pageConfig: suppliedPage });
  const ceremony = html.slice(0, html.indexOf('id="wedding-info"'));
  const ceremonyText = ceremony.replace(/^[^>]*>/, '').replace(/<[^>]+>/g, '').replace(/\s/g, '');
  assert.ok(ceremonyText.includes(dateCase.expected), `Hanji ceremony must show the saved Korean date and time: ${dateCase.label}`);
  assert.equal(JSON.stringify(suppliedPage), beforeDateRender, 'Date presentation must not mutate saved data');
}
console.log('Hanji Korean ceremony date, leap day and month boundaries passed');

// The compact cover leads with the photo while preserving saved event facts and date boundaries.
for (const dateCase of [
  { year: 2030, month: 0, day: 1, expected: '2030.01.01' },
  { year: 2028, month: 1, day: 29, expected: '2028.02.29' },
  { year: 2030, month: 11, day: 31, expected: '2030.12.31' },
]) {
  const suppliedPage = structuredClone(page);
  suppliedPage.weddingDateTime = { ...page.weddingDateTime, year: dateCase.year, month: dateCase.month, day: dateCase.day };
  const beforeDateRender = JSON.stringify(suppliedPage);
  const html = render('simple', { ...state, pageConfig: suppliedPage });
  const coverStart = html.indexOf('aria-labelledby="wedding-cover-title"');
  const cover = html.slice(coverStart, html.indexOf('</section>', coverStart));
  const coverText = cover.replace(/<[^>]+>/g, '').replace(/\s/g, '');
  assert.ok(coverText.includes(`${dateCase.expected}화요일`), 'Simple cover must preserve the saved numeric date and weekday');
  assert.ok(coverText.includes('오후2시30분'), 'Simple cover must retain the stored ceremony time');
  let previousPosition = -1;
  for (const value of ['data-wedding-cover-photo', '<h1', dateCase.expected, page.venue]) {
    const position = cover.indexOf(value);
    assert.ok(position > previousPosition, `Simple cover reading order must lead with the photo: ${value}`);
    previousPosition = position;
  }
  assert.equal(JSON.stringify(suppliedPage), beforeDateRender, 'Simple cover must not mutate saved event facts');
}
console.log('Simple cover event order, numeric date and month boundaries passed');

const expected = {
  simple: '예식 안내', hanji: '혼주에게 전화하기', swiss: '예식 요약',
  magazine: 'THE WEDDING', garden: '그리고', postcard: 'Always Together',
};
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const html = render(theme);
  const cover = html.slice(html.indexOf('aria-labelledby="wedding-cover-title"'), html.indexOf('</section>'));
  assert.ok(html.includes(expected[theme]), theme);
  assert.equal((cover.match(/data-wedding-cover-photo/g) ?? []).length, 1, theme);
  assert.equal(cover.indexOf('<h1') < cover.indexOf('data-wedding-cover-photo'), theme === 'swiss', theme);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /data-public-invitation-feature="calendar-countdown"/);
  assert.ok(!html.includes('예식 달력 보기'));
  for (const id of html.matchAll(/href="#(wedding-[\w-]+)"/g)) {
    assert.ok(html.includes('id="' + id[1] + '"'), theme + ': missing ' + id[1]);
  }
}

const { buildPreview, WeddingPreviewContent } = await import('../src/app/wizard-preview/WizardPreviewClient.tsx');
const { getWeddingThemeRenderer } = await import('../src/app/_components/themeRenderers/registry.ts');
const previewSeed = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
previewSeed.metadata.images.wedding = '/preview-cover.jpg';
previewSeed.features = { showGuestbook: false, showCountdown: true, maxGalleryImages: 18 };
previewSeed.weddingDateTime = { year: 2030, month: 4, day: 18, hour: 14, minute: 30 };
previewSeed.pageData = {
  greetingMessage: '미리보기 공통 인사말',
  galleryImages: ['/preview-a.jpg', '/preview-b.jpg', '/preview-c.jpg'],
  themeOverrides: { romantic: { greetingMessage: '사진형 전용 인사말' } },
};
const beforePreview = JSON.stringify(previewSeed);
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const previewState = buildPreview(previewSeed, theme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    const previewHtml = renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
      React.createElement(WeddingPreviewContent, { state: previewState, theme }),
    ));
    const publicHtml = renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
      React.createElement(getWeddingThemeRenderer(theme), {
        state: previewState, options: { slug: previewState.pageConfig.slug, theme },
      }),
    ));
    assert.ok(previewHtml.includes(`data-design="${theme}"`), `${theme}: the selected design reaches the preview renderer`);
    assert.equal(previewHtml.match(/<footer\b[\s\S]*?<\/footer>/)?.[0], publicHtml.match(/<footer\b[\s\S]*?<\/footer>/)?.[0],
      `${theme}: preview closing must preserve the public design, date and allocated photograph`);
    // The editor deliberately omits the interactive map; compare the shared cover,
    // greeting, gallery and ceremony sections before that separate integration.
    assert.equal(previewHtml.match(/<main\b[\s\S]*?(?=<section id="wedding-location")/)?.[0], publicHtml.match(/<main\b[\s\S]*?(?=<section id="wedding-location")/)?.[0],
      `${theme}: preview body must preserve the public design and selected theme content`);
  } finally { client.clear(); }
}
assert.equal(JSON.stringify(previewSeed), beforePreview, 'Design previews must not mutate the input draft');
console.log('Six wedding designs preserve public body and closing content in the editor preview');

previewSeed.pageData.galleryImages = ['/preview-cover.jpg', '/preview-a.jpg', '/preview-a.jpg', '/preview-b.jpg'];
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  assert.deepEqual(buildPreview(previewSeed, theme).galleryImageUrls, previewSeed.pageData.galleryImages,
    `${theme}: the preview must retain all saved gallery images and order, including a selected cover image`);
}
console.log('Editor previews retain the configured gallery across six wedding designs');
