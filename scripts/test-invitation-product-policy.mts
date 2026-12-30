import assert from 'node:assert/strict';
import { resolveInvitationFeatures, normalizeInvitationProductTier, buildInvitationTemplateDefinitions } from '../src/lib/invitationProducts.ts';

for (const legacyTier of ['standard', 'deluxe'] as const) {
  assert.equal(normalizeInvitationProductTier(legacyTier), legacyTier, 'stored tier stays compatible with historical records');
  assert.deepEqual(resolveInvitationFeatures(legacyTier, {
    maxGalleryImages: 6, showGuestbook: false, showCountdown: false, showMusic: false, shareMode: 'link',
  }), resolveInvitationFeatures('premium'), 'legacy tier limits must not disable included features');
}
assert.ok(buildInvitationTemplateDefinitions('sample').every((template) => template.productTier === 'premium'));
assert.ok(buildInvitationTemplateDefinitions('sample').every((template) => !/STANDARD|DELUXE|PREMIUM/.test(template.displayName)));

assert.equal(resolveInvitationFeatures('premium', { showGuestbook: false }).showGuestbook, false, 'explicit content controls remain supported');
console.log('Invitation product policy passed.');

// Exercise both creation services with only their persistence boundaries replaced.
const { readFileSync } = await import('node:fs');
const { createRequire } = await import('node:module');
const { runInNewContext } = await import('node:vm');
const { default: ts } = await import('typescript');
const { getAllWeddingPageSeeds } = await import('../src/config/weddingPages.ts');
const { getWeddingPreviewThemeKeys } = await import('../src/lib/eventPreviewLinks.ts');
const { DEFAULT_INVITATION_THEME, getPurchasableInvitationThemeKeys, isWeddingInvitationThemeKey } = await import('../src/lib/invitationThemes.ts');
assert.equal(DEFAULT_INVITATION_THEME, 'simple');
assert.deepEqual(getPurchasableInvitationThemeKeys(), ['simple']);
const designs = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'];
assert.deepEqual(getWeddingPreviewThemeKeys(), designs);
assert.deepEqual(buildInvitationTemplateDefinitions('sample').map(template => template.theme)
  .filter(isWeddingInvitationThemeKey), ['simple']);

type Period = { isActive?: boolean; startDate?: Date; endDate?: Date; displayPeriodEnabled?: boolean; displayPeriodStart?: Date; displayPeriodEnd?: Date };
const legacySeed = structuredClone(getAllWeddingPageSeeds()[0]!);
legacySeed.productTier = 'standard';
legacySeed.features = { maxGalleryImages: 6, showGuestbook: false, showCountdown: false, showMusic: false, shareMode: 'link' };
legacySeed.metadata.images.social = '/sample/share.png';
legacySeed.metadata.images.kakaoCard = '/sample/kakao.png';
legacySeed.pageData = {
  ...legacySeed.pageData,
  coverImageThumbnailUrl: '/sample/cover-thumbnail.png',
  galleryImageThumbnailUrls: ['/sample/gallery-thumbnail.png'],
  programItems: [{ time: '12:00', title: '샘플 예식 순서' }],
  ceremonyTimeNote: '예시 입장 안내',
  themeOverrides: { simple: { greetingMessage: '샘플 전용 인사' }, vow: { ceremonyTime: '옛 시간' } },
  weddingCover: { focusX: 30, focusY: 60, textPosition: 'bottom' },
};
function creationFixture(side: 'server' | 'pc', createdAt = new Date('2026-08-31T12:00:00Z')) {
  class CreationDate extends Date {
    constructor(value?: string | number | Date) { super(value === undefined ? createdAt.getTime() : new Date(value).getTime()); }
  }
  const file = side === 'server' ? '../src/server/invitationPageServerService.ts' : '../src/services/invitationPageService.ts';
  const sourceUrl = new URL(file, import.meta.url);
  const nativeRequire = createRequire(sourceUrl);
  const source = ts.transpileModule(readFileSync(sourceUrl, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let period: Period | undefined;
  let saved: { config: typeof legacySeed; published: boolean; defaultTheme: string } | undefined;
  const exports: Record<string, unknown> = {};
  const repository = {
    isAvailable: () => true,
    isSlugTaken: async () => false,
    createUniqueSlug: async (slug: string) => slug,
    saveContentBySlug: async (value: typeof saved) => { saved = value; return 1; },
    saveConfig: async (value: typeof saved) => { saved = value; return 1; },
    upsertDisplayPeriodBySlug: async (_slug: string, value: Period) => { period = value; },
    syncDisplayPeriodBySlug: async (_slug: string, value: Period) => { period = value; },
  };
  runInNewContext(source, {
    exports, Date: CreationDate,
    require(id: string) {
      if (id === 'server-only') return {};
      if (id === '@/config/weddingPages') return { ...nativeRequire(id), getWeddingPageBySlug: () => legacySeed };
      if (id === './repositories/eventRepository') return { firestoreEventRepository: repository };
      if (id === '@/services/repositories/invitationPageRepository') return { clientInvitationPageRepository: repository };
      return nativeRequire(id);
    },
  });
  const create = exports[side === 'server' ? 'createServerInvitationPageDraftFromSeed' : 'createInvitationPageDraftFromSeed'] as (
    input: { seedSlug: string; slugBase: string; groomName?: string; brideName?: string; productTier?: 'standard' | 'deluxe' | 'premium'; defaultTheme?: 'vow' }
  ) => Promise<{ config: typeof legacySeed }>;
  return { create, period: () => period, saved: () => saved };
}

const freshDraft = creationFixture('server');
const { config: customerConfig } = await freshDraft.create({
  seedSlug: legacySeed.slug,
  slugBase: 'fresh-customer-page',
  groomName: '고객신랑',
  brideName: '고객신부',
});
assert.equal(freshDraft.saved()?.config, customerConfig, '편집기와 실제 저장소에 같은 초안을 전달해야 합니다.');
assert.equal(customerConfig.metadata.images.wedding, '', '고객 초안에 샘플 대표 사진을 복사하면 안 됩니다.');
assert.equal(customerConfig.metadata.images.social, '');
assert.equal(customerConfig.metadata.images.kakaoCard, '');
assert.deepEqual(Array.from(customerConfig.metadata.keywords), ['고객신랑', '고객신부', '청첩장']);
assert.equal(customerConfig.pageData?.coverImageThumbnailUrl ?? '', '');
assert.equal(customerConfig.pageData?.galleryImageThumbnailUrls?.length ?? 0, 0);
assert.equal(customerConfig.pageData?.galleryImages?.length, 0);
assert.equal(customerConfig.pageData?.programItems?.length ?? 0, 0);
assert.equal(customerConfig.pageData?.greetingMessage, '');
assert.equal(customerConfig.pageData?.greetingAuthor, '');
assert.equal(customerConfig.description, '');
assert.equal(customerConfig.metadata.description, '고객신랑님과 고객신부님의 모바일 청첩장입니다.');
assert.equal(customerConfig.pageData?.ceremonyAddress, '');
assert.equal(customerConfig.pageData?.giftInfo?.groomAccounts?.length, 0);
assert.equal(customerConfig.pageData?.giftInfo?.brideAccounts?.length, 0);
assert.equal(customerConfig.pageData?.giftInfo?.message, '');
assert.equal(customerConfig.pageData?.weddingCover?.textPosition, 'bottom');
assert.equal(customerConfig.pageData?.weddingCover?.focusY, 60);
assert.equal(freshDraft.saved()?.published, false);

for (const side of ['server', 'pc'] as const) {
  for (const tier of ['standard', 'deluxe', 'premium'] as const) {
    const fixture = creationFixture(side);
    const result = await fixture.create({ seedSlug: legacySeed.slug, slugBase: 'policy-page', productTier: tier, defaultTheme: 'vow' });
    assert.equal(result.config.couple.groom.name, '신랑 입력 전');
    assert.equal(result.config.couple.bride.name, '신부 입력 전');
    assert.equal(result.config.pageData?.ceremonyTimeNote ?? '', '');
    assert.equal(result.config.pageData?.greetingAuthor, '');
    assert.equal(result.config.description, '');
    assert.equal(result.config.productTier, 'premium', `${side}: 신규 생성에는 과거 등급을 저장하면 안 됩니다.`);
    assert.deepEqual(result.config.features, {
      maxGalleryImages: 18, showGuestbook: true, showCountdown: true, showMusic: true, shareMode: 'card',
    }, `${side}: 과거 템플릿에 저장된 기능 제한을 새 상품에 복사하면 안 됩니다.`);
    const period = fixture.period();
    assert.ok(period, `${side}: 신규 생성 기본 이용 기간을 저장해야 합니다.`);
    assert.equal((period.startDate ?? period.displayPeriodStart)?.toISOString(), '2026-08-31T12:00:00.000Z');
    assert.equal((period.endDate ?? period.displayPeriodEnd)?.toISOString(), '2027-02-28T12:00:00.000Z', `${side}: 6개월 뒤에 같은 날짜가 없으면 해당 월 마지막 날로 제한해야 합니다.`);
    assert.equal(fixture.saved()?.published, false, `${side}: 기간 설정만으로 비공개 초안을 공개하면 안 됩니다.`);
    assert.equal(fixture.saved()?.defaultTheme, 'simple', `${side}: 신규 청첩장은 기본형으로 저장해야 합니다.`);
    assert.equal(result.config.weddingDesignAccess, 'six-designs');
    assert.equal(result.config.pageData?.themeOverrides, undefined, '신규 초안에 샘플 전용 내용을 복사하면 안 됩니다.');
    assert.deepEqual(Object.keys(result.config.variants).filter(key => result.config.variants[key]?.available),
      designs, `${side}: 단일 상품에 웨딩 디자인 6종이 모두 포함되어야 합니다.`);
  }
}
console.log('Server and PC premium creation, six-month defaults and legacy feature isolation passed.');

const { mergeInvitationPageSeed } = await import('../src/lib/invitationPagePersistence.ts');
for (const tier of ['standard', 'deluxe'] as const) {
  const restored = mergeInvitationPageSeed(legacySeed, { ...legacySeed, productTier: tier });
  assert.ok(restored);
  assert.equal(restored.productTier, tier, '과거 저장 등급은 호환성을 위해 유지합니다.');
  assert.deepEqual(restored.features, {
    maxGalleryImages: 18, showGuestbook: true, showCountdown: true, showMusic: true, shareMode: 'card',
  }, '저장된 과거 청첩장도 현재 프리미엄 기능을 읽어야 합니다.');
}

for (const side of ['server', 'pc'] as const) {
  for (const [start, end] of [
    ['2023-08-31T09:14:15.678Z', '2024-02-29T09:14:15.678Z'],
    ['2024-02-29T09:14:15.678Z', '2024-08-29T09:14:15.678Z'],
  ]) {
    const fixture = creationFixture(side, new Date(start));
    await fixture.create({ seedSlug: legacySeed.slug, slugBase: 'calendar-page' });
    const period = fixture.period();
    assert.equal((period?.endDate ?? period?.displayPeriodEnd)?.toISOString(), end, `${side}: 윤년과 UTC 시각을 유지한 달력 기준 6개월이어야 합니다.`);
  }
}
