import type { MobileInvitationPageData, MobileInvitationSeed } from '../../types/mobileInvitation';

type PageSource = Pick<MobileInvitationSeed, 'eventType' | 'pageData'>;

export function getSimpleWeddingFields(config: PageSource) {
  return (config.eventType ?? 'wedding') === 'wedding' ? config.pageData?.themeOverrides?.simple : undefined;
}

// Older invitations can have an original simple-specific value for any page field.
export function getEditorPageData(config: PageSource): MobileInvitationPageData {
  const base = config.pageData ?? {};
  const simple = getSimpleWeddingFields(config);
  if (!simple) return base;
  const time = simple.ceremony?.time ?? simple.ceremonyTime;
  return {
    ...base,
    ...simple,
    ...(time !== undefined ? { ceremonyTime: time } : {}),
    ceremony: { ...base.ceremony, ...simple.ceremony, ...(time !== undefined ? { time } : {}) },
    reception: { ...base.reception, ...simple.reception },
    giftInfo: { ...base.giftInfo, ...simple.giftInfo },
    kakaoMap: { ...base.kakaoMap, ...simple.kakaoMap },
    galleryImageThumbnailUrls: simple.galleryImageThumbnailUrls ?? simple.galleryImages?.map((image, index) =>
      base.galleryImages?.[index] === image ? base.galleryImageThumbnailUrls?.[index] ?? image : image
    ) ?? base.galleryImageThumbnailUrls,
  };
}

function asFields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

// Compare the two serialized forms, so trimming, formatting and defaults are not user edits.
// Nested fields can differ independently. A gallery or account list is edited as a unit.
function applyEditedFields(stored: unknown, baseline: unknown, edited: unknown, onlyOverrides: boolean) {
  const original = asFields(stored);
  const before = asFields(baseline);
  const result = { ...original };
  for (const [key, value] of Object.entries(asFields(edited))) {
    if (onlyOverrides && !Object.prototype.hasOwnProperty.call(original, key)) continue;
    if (JSON.stringify(before[key]) === JSON.stringify(value)) continue;
    result[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? applyEditedFields(original[key], before[key], value, onlyOverrides)
      : value;
  }
  return result;
}

export function applyWeddingPageEdits(
  stored: MobileInvitationPageData,
  baseline: MobileInvitationPageData,
  edited: MobileInvitationPageData
): MobileInvitationPageData {
  const overrides = stored.themeOverrides;
  return {
    ...applyEditedFields(stored, baseline, edited, false),
    themeOverrides: {
      ...overrides,
      simple: applyEditedFields(overrides?.simple, baseline, edited, true),
    },
  };
}
