import assert from 'node:assert/strict';
import { createInvitationPageFromSeed, getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { getEventPreviewThemeKeys, getWeddingPreviewThemeKeys, isWeddingPreviewThemeKey } from '../src/lib/eventPreviewLinks.ts';
import { getInvitationThemeLabel, isInvitationThemeKey } from '../src/lib/invitationThemes.ts';
import * as pageData from '../src/lib/invitationThemePageData.ts';
import { buildServerTrustedMobileInvitationPageConfigForSave } from '../src/server/invitationContentSavePolicy.ts';
import { buildInvitationPageConfigRecordFromEventContent, normalizeEventSummaryRecord } from '../src/server/repositories/eventReadThroughDtos.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import { getInvitationPublicAccessState } from '../src/lib/invitationPublicAccess.ts';
import { buildInvitationSharePaths } from '../src/lib/invitationShareLinks.ts';
import { preserveWeddingDesignAccess, resolveWeddingRouteTheme } from '../src/lib/weddingThemePolicy.ts';
import { buildDraftConfigFromSeed } from '../src/services/invitationPageSeedDrafts.ts';
import { createDemoExperienceSeedEvents } from '../src/config/demoExperienceSeeds.ts';
import { buildWeddingCalendar, toKoreanWeddingInstant } from '../src/lib/weddingCalendar.ts';
import { buildAdminInvitationPageSummary } from '../src/server/adminInvitationPagesService.ts';

const seed = structuredClone(getRequiredWeddingPageBySlug('kim-shinlang-na-sinbu'));
seed.variants = { simple: { available: false, path: '/old/simple', displayName: '기존 이름' } };
const themes = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'] as const;
const legacyThemes = ['classic-r', 'romantic', 'gyeol', 'emotional', 'vow'] as const;
assert.deepEqual(getWeddingPreviewThemeKeys(), themes);
assert.deepEqual(getWeddingPreviewThemeKeys('base-only'), themes);
assert.deepEqual(getWeddingPreviewThemeKeys('six-designs'), themes);
const demoEvents = createDemoExperienceSeedEvents('2026-12-14');
assert.deepEqual(demoEvents.slice(0, 6).map(event => event.defaultTheme), themes);
assert.equal(demoEvents[6].defaultTheme, 'simple');
for (const demo of demoEvents) {
  for (const theme of themes) assert.equal(demo.config.variants?.[theme]?.available, true);
}
assert.deepEqual(themes.map(getInvitationThemeLabel), ['기본형', '전통 한지', '스위스 포멀', '다크 매거진', '가든 보태니컬', '빈티지 엽서']);
const page = createInvitationPageFromSeed(seed, { fallbackTheme: 'simple', published: false });
for (const theme of themes) {
  assert.equal(page.variants[theme]?.available, true, `${theme}: legacy flags must not restrict wedding designs`);
  assert.equal(page.variants[theme]?.path, `/${seed.slug}/${theme}`);
}
assert.equal(page.variants.simple?.displayName, '기존 이름');
assert.equal(getInvitationPublicAccessState(page).isPublic, false);
const expired = createInvitationPageFromSeed(seed, {
  published: true, displayPeriodEnabled: true,
  displayPeriodStart: new Date('2020-01-01'), displayPeriodEnd: new Date('2020-02-01'),
});
assert.equal(getInvitationPublicAccessState(expired, new Date('2026-09-21')).reason, 'expired');
for (const theme of themes) assert.equal(resolveWeddingRouteTheme(seed, theme), theme);
assert.equal(resolveWeddingRouteTheme(seed, 'birthday-minimal'), null);
assert.equal(resolveWeddingRouteTheme(seed, 'unknown'), null);
assert.equal(resolveWeddingRouteTheme(null, 'simple'), null);
assert.equal(resolveWeddingRouteTheme(seed, null, 'romantic'), 'simple');
assert.equal(resolveWeddingRouteTheme(seed, null, 'swiss'), 'swiss');
const normalized = mergeInvitationPageSeed(undefined, seed as unknown as Record<string, unknown>, seed.slug, {
  fallbackTheme: 'simple', collapseLegacyAllTrue: true,
});
assert.ok(normalized);
for (const theme of themes) assert.equal(normalized.variants[theme]?.available, true);
assert.deepEqual(getEventPreviewThemeKeys({ eventType: 'wedding', availableThemes: ['simple'] }), themes);
const birthday = mergeInvitationPageSeed(undefined, { ...seed, eventType: 'birthday' }, seed.slug);
assert.ok(birthday);
assert.notEqual(birthday.variants.hanji?.available, true, 'other event policies must remain unchanged');
assert.equal(resolveWeddingRouteTheme(birthday, 'simple'), null);
assert.equal(resolveWeddingRouteTheme(birthday, 'vow'), null);
const draft = buildDraftConfigFromSeed(seed, {
  slug: 'new-wedding', eventType: 'wedding', groomName: '신랑', brideName: '신부',
  productTier: 'premium', theme: 'vow',
});
assert.equal(draft.weddingDesignAccess, 'six-designs');
assert.equal(resolveWeddingRouteTheme(draft), 'simple');
assert.equal(resolveWeddingRouteTheme(draft, null, 'vow'), 'simple');
for (const key of legacyThemes) {
  assert.equal(isWeddingPreviewThemeKey(key), false);
  assert.equal(isInvitationThemeKey(key), false);
  assert.equal(buildInvitationSharePaths(seed.slug, key), null);
}
for (const source of [draft, { ...seed, weddingDesignAccess: 'base-only' as const }, seed]) {
  const access = source.weddingDesignAccess;
  const summary = normalizeEventSummaryRecord('event', {
    slug: source.slug, eventType: 'wedding', defaultTheme: 'vow', supportedVariants: ['vow'],
  });
  assert.ok(summary);
  assert.equal(summary.defaultTheme, 'vow', '과거 대표 주소에 저장된 디자인을 구별해야 합니다.');
  const admin = buildAdminInvitationPageSummary(
    summary, createInvitationPageFromSeed(source), new Set(), 'stored'
  );
  assert.equal(admin.defaultTheme, 'simple');
  assert.equal(Boolean(admin.hasLegacyWeddingDefault), access === undefined);
  assert.equal(Object.keys(admin.variants).length, 6);
  const stored = buildInvitationPageConfigRecordFromEventContent(summary, {
    content: { ...source, variants: { vow: { available: true } } },
  })?.config;
  assert.ok(stored);
  assert.equal(stored.weddingDesignAccess, access);
  for (const requestedAccess of [undefined, 'base-only', 'six-designs'] as const) {
    const saved = preserveWeddingDesignAccess({ ...stored, weddingDesignAccess: requestedAccess }, access);
    const reloaded = mergeInvitationPageSeed(undefined, { ...saved });
    assert.ok(reloaded);
    assert.equal(reloaded.weddingDesignAccess, access);
    assert.deepEqual(getEventPreviewThemeKeys(reloaded), themes);
    assert.deepEqual(Object.keys(reloaded.variants).filter(key => reloaded.variants[key]?.available), themes);
    for (const key of themes) {
      assert.equal(resolveWeddingRouteTheme(reloaded, key), key);
      assert.equal(buildInvitationSharePaths(reloaded.slug, key)?.publicPath, `/${reloaded.slug}/${key}`);
    }
    for (const key of legacyThemes) {
      assert.equal(resolveWeddingRouteTheme(reloaded, key), access === undefined ? 'simple' : null);
    }
  }
}

const oldData = {
  ceremonyTime: '오전 11:00', ceremonyAddress: '원래 주소', ceremony: { time: '오전 11:00', location: '본관' },
  greetingMessage: '기존 인사말', galleryImages: ['/original.jpg'], galleryImageThumbnailUrls: ['/original-thumb.jpg'],
  themeOverrides: {
    simple: { ceremonyTime: '오후 1:00', ceremonyAddress: '기본 주소', greetingMessage: '기본 인사말', galleryImages: ['/simple.jpg'],
      giftInfo: { message: '계좌 안내', groomAccounts: [{ bank: '가상', accountNumber: 'sample', accountHolder: '신랑' }] } },
    vow: { ceremony: { time: '오후 4:00', location: '별관' }, ceremonyAddress: '서약장 주소', venueName: '서약장 예식장' },
    hanji: { ceremonyTime: '무시할 테마별 시간' },
  },
  giftInfo: { message: '공통 안내', groomAccounts: [{ bank: '예시', accountNumber: 'sample', accountHolder: '신랑' }] },
};
const oldPage = {
  ...page,
  weddingDateTime: { year: 2030, month: 4, day: 18, hour: 11, minute: 0 },
  pageData: oldData,
};
for (const source of [undefined, 'vow'] as const) {
  const resolved = pageData.resolveWeddingPageForRoute(oldPage, source);
  const calendar = buildWeddingCalendar({
    eventDate: toKoreanWeddingInstant(resolved.weddingDateTime),
    title: '예식', location: resolved.venue,
  });
  const time = source === 'vow' ? '오후 4:00' : '오후 1:00';
  assert.equal(resolved.pageData?.ceremony?.time, time);
  assert.ok(calendar?.includes(source === 'vow' ? 'DTSTART:20300518T070000Z' : 'DTSTART:20300518T040000Z'),
    `Calendar export should match ${time}: ${calendar?.match(/DTSTART:.+/)?.[0]}`);
  assert.equal(resolved.pageData?.ceremonyTime, time);
}
assert.equal(oldPage.weddingDateTime.hour, 11);
for (const key of themes) {
  const data = pageData.resolveInvitationPageDataByTheme(oldPage, key);
  assert.equal(data?.ceremony?.time, '오후 1:00');
  assert.equal(data?.ceremonyAddress, '기본 주소');
  assert.equal(data?.greetingMessage, '기본 인사말');
  assert.deepEqual(data?.galleryImages, ['/simple.jpg']);
  assert.deepEqual(data?.galleryImageThumbnailUrls, ['/simple.jpg'], 'A different original must not supply the preview');
}
const mixedImages = pageData.resolveInvitationPageDataByTheme({
  ...oldData, themeOverrides: { simple: { galleryImages: ['/original.jpg', '/other.jpg'] } },
}, 'garden');
assert.deepEqual(mixedImages?.galleryImageThumbnailUrls, ['/original-thumb.jpg', '/other.jpg']);
const withThumbnails = {
  ...oldPage, pageData: { ...oldData, themeOverrides: {
    ...oldData.themeOverrides, simple: { ...oldData.themeOverrides.simple, galleryImageThumbnailUrls: ['/simple-thumb.jpg'] },
  } },
};
assert.deepEqual(pageData.resolveWeddingPageForRoute(withThumbnails).pageData?.galleryImageThumbnailUrls, ['/simple-thumb.jpg']);
const changedImages = buildServerTrustedMobileInvitationPageConfigForSave({
  ...oldPage, pageData: { ...oldData, themeOverrides: {}, galleryImages: ['/changed.jpg'] },
}, withThumbnails);
assert.deepEqual(pageData.resolveInvitationPageDataByTheme(changedImages, 'garden')?.galleryImageThumbnailUrls, ['/changed.jpg']);
const priorPage = pageData.resolveWeddingPageForRoute(oldPage, 'vow');
assert.equal(priorPage.venue, '서약장 예식장');
for (const [label, hour, minute] of [['오전 12시 30분', 0, 30], ['오후 12:00', 12, 0], ['14:15', 14, 15], ['25:90', 11, 0]] as const) {
  const resolved = pageData.resolveWeddingPageForRoute({
    ...oldPage, pageData: { ...oldData, themeOverrides: { simple: { ceremonyTime: label } } },
  });
  assert.deepEqual(resolved.weddingDateTime, { ...oldPage.weddingDateTime, hour, minute });
}
const priorData = pageData.resolveInvitationPageDataByTheme(priorPage, 'simple');
assert.equal(priorData?.ceremony?.time, '오후 4:00');
assert.equal(priorData?.ceremony?.location, '별관');
assert.equal(priorData?.ceremonyAddress, '서약장 주소');
assert.equal(priorData?.greetingMessage, '기존 인사말');
assert.equal(pageData.resolveWeddingPageForRoute(oldPage, 'gyeol').pageData?.ceremonyAddress, '원래 주소');
assert.equal(oldPage.pageData.ceremonyAddress, '원래 주소');
assert.equal(pageData.resolveWeddingPageForRoute({ ...oldPage, weddingDesignAccess: 'base-only' }, 'vow').pageData?.ceremonyAddress, '기본 주소');
const unchanged = buildServerTrustedMobileInvitationPageConfigForSave({
  ...oldPage, pageData: { ...oldData, themeOverrides: {} },
}, oldPage);
assert.deepEqual(unchanged.pageData?.themeOverrides?.vow, oldData.themeOverrides.vow);
assert.deepEqual(unchanged.pageData?.themeOverrides?.simple, oldData.themeOverrides.simple);
for (const time of ['오후 2:00', '']) {
  const changed = buildServerTrustedMobileInvitationPageConfigForSave({
    ...oldPage, weddingDesignAccess: 'six-designs',
    pageData: {
      ...oldData, ceremonyTime: time, ceremonyAddress: '', galleryImages: [],
      giftInfo: { message: '공통 안내', groomAccounts: [] },
      ceremony: { time, location: '' },
      themeOverrides: { vow: { ceremony: { time: '변조된 시간' } } },
    },
  }, oldPage);
  const saved = mergeInvitationPageSeed(undefined, { ...changed });
  assert.ok(saved);
  assert.equal(saved.weddingDesignAccess, undefined);
  assert.deepEqual(saved.pageData?.themeOverrides?.vow, oldData.themeOverrides.vow);
  for (const key of themes) {
    const data = pageData.resolveInvitationPageDataByTheme(saved.pageData, key);
    assert.equal(data?.ceremony?.time ?? '', time);
    assert.equal(data?.ceremonyAddress, '');
    assert.equal(data?.greetingMessage, '기본 인사말');
    assert.deepEqual(data?.galleryImages, []);
    assert.deepEqual(data?.galleryImageThumbnailUrls, []);
    assert.deepEqual(data?.giftInfo?.groomAccounts, []);
    assert.equal(data?.giftInfo?.message, '계좌 안내');
  }
}
const nested = { ...oldPage, pageData: { ...oldData, themeOverrides: { simple: {
  ceremony: { time: '오후 1:00', location: '별관' },
} } } };
const flatEdit = buildServerTrustedMobileInvitationPageConfigForSave({
  ...nested, pageData: { ...nested.pageData, ceremonyTime: '오후 2:00' },
}, nested);
for (const key of themes) {
  const data = pageData.resolveInvitationPageDataByTheme(flatEdit.pageData, key);
  assert.equal(data?.ceremony?.time, '오후 2:00');
  assert.equal(data?.ceremony?.location, '별관');
}
const updatedSimple = buildServerTrustedMobileInvitationPageConfigForSave({
  ...nested, pageData: { ...nested.pageData, themeOverrides: { simple: { ceremony: { location: '' } } } },
}, nested);
assert.equal(updatedSimple.pageData?.themeOverrides?.simple?.ceremony?.time, '오후 1:00');
assert.equal(updatedSimple.pageData?.themeOverrides?.simple?.ceremony?.location, '');
console.log('Wedding URL theme policy passed.');
