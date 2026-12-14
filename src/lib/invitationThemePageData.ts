import type {
  InvitationPage,
  InvitationPageData,
  InvitationPageSeed,
  InvitationScheduleDetail,
  InvitationThemeKey,
  InvitationThemePageDataOverride,
} from '@/types/invitationPage';
import {
  BASE_WEDDING_THEME,
  LEGACY_WEDDING_THEME_KEYS,
  isWeddingInvitationThemeKey,
  type LegacyWeddingThemeKey,
} from '@/lib/invitationThemes';
import { resolveLegacyWeddingTheme } from '@/lib/weddingThemePolicy';
import { isRecord } from '@/lib/invitationPageNormalization';
import { parseLegacyWeddingTime } from '@/contracts/weddingDateTime';

type PageDataSource =
  | InvitationPageSeed
  | InvitationPageData
  | null
  | undefined;

function hasText(value?: string) {
  return Boolean(value?.trim());
}

function resolveBasePageData(source: PageDataSource): InvitationPageData | undefined {
  if (!source) {
    return undefined;
  }

  if ('slug' in source) {
    return source.pageData;
  }

  return source;
}

function mergeScheduleDetail(
  base: InvitationScheduleDetail | undefined,
  override: InvitationScheduleDetail | undefined,
  fallback: {
    time?: string;
    location?: string;
  } = {}
): InvitationScheduleDetail | undefined {
  const time = override?.time ?? base?.time ?? fallback.time;
  const location = override?.location ?? base?.location ?? fallback.location;

  if (!hasText(time) && !hasText(location)) {
    return undefined;
  }

  return {
    ...(hasText(time) ? { time } : {}),
    ...(hasText(location) ? { location } : {}),
  };
}

function matchGalleryThumbnails(images: string[], base: InvitationPageData | undefined) {
  return images.map((image, index) =>
    base?.galleryImages?.[index] === image ? base.galleryImageThumbnailUrls?.[index] ?? image : image
  );
}

function mergeThemePageData(
  basePageData: InvitationPageData,
  override: InvitationThemePageDataOverride
): InvitationPageData {
  const mergedGiftInfo =
    basePageData.giftInfo || override.giftInfo
      ? {
          ...(basePageData.giftInfo ?? {}),
          ...(override.giftInfo ?? {}),
          groomAccounts:
            override.giftInfo?.groomAccounts ?? basePageData.giftInfo?.groomAccounts,
          brideAccounts:
            override.giftInfo?.brideAccounts ?? basePageData.giftInfo?.brideAccounts,
        }
      : undefined;

  const mergedKakaoMap =
    basePageData.kakaoMap || override.kakaoMap
      ? {
          ...(basePageData.kakaoMap ?? {}),
          ...(override.kakaoMap ?? {}),
          latitude:
            override.kakaoMap?.latitude ?? basePageData.kakaoMap?.latitude ?? 0,
          longitude:
            override.kakaoMap?.longitude ?? basePageData.kakaoMap?.longitude ?? 0,
        }
      : undefined;

  return {
    ...basePageData,
    ...override,
    galleryImageThumbnailUrls: override.galleryImageThumbnailUrls ?? (override.galleryImages
      ? matchGalleryThumbnails(override.galleryImages, basePageData)
      : basePageData.galleryImageThumbnailUrls),
    ceremonyTime: override.ceremony?.time ?? override.ceremonyTime ?? basePageData.ceremonyTime,
    ceremony: mergeScheduleDetail(basePageData.ceremony, {
      ...override.ceremony,
      time: override.ceremony?.time ?? override.ceremonyTime,
    }, {
      time: basePageData.ceremonyTime,
      location: override.ceremonyAddress ?? basePageData.ceremonyAddress,
    }),
    reception: mergeScheduleDetail(basePageData.reception, override.reception),
    kakaoMap: mergedKakaoMap,
    giftInfo: mergedGiftInfo,
  };
}

export function resolveInvitationPageDataByTheme(
  source: PageDataSource,
  theme: InvitationThemeKey
): InvitationPageData | undefined {
  const basePageData = resolveBasePageData(source);
  if (!basePageData) {
    return undefined;
  }

  const isWedding = !source || !('slug' in source) || (source.eventType ?? 'wedding') === 'wedding';
  const key = isWedding && isWeddingInvitationThemeKey(theme) ? BASE_WEDDING_THEME : theme;
  const themeOverride = basePageData.themeOverrides?.[key];

  if (!themeOverride) {
    return {
      ...basePageData,
      ceremony: mergeScheduleDetail(basePageData.ceremony, undefined, {
        time: basePageData.ceremonyTime,
        location: basePageData.ceremonyAddress,
      }),
      reception: mergeScheduleDetail(basePageData.reception, undefined),
    };
  }

  return mergeThemePageData(basePageData, themeOverride);
}

export function resolveWeddingPageForRoute(page: InvitationPage, legacyTheme?: LegacyWeddingThemeKey): InvitationPage;
export function resolveWeddingPageForRoute(page: InvitationPageSeed, legacyTheme?: LegacyWeddingThemeKey): InvitationPageSeed;
export function resolveWeddingPageForRoute(page: InvitationPageSeed, legacyTheme?: LegacyWeddingThemeKey): InvitationPageSeed {
  if ((page.eventType ?? 'wedding') !== 'wedding' || !page.pageData?.themeOverrides) return page;
  const key = resolveLegacyWeddingTheme(page, legacyTheme) ?? BASE_WEDDING_THEME;
  const data = resolveInvitationPageDataByTheme(page, key);
  if (!data) return page;
  // A legacy route renders with simple. Do not apply simple again on top of it.
  const override = page.pageData.themeOverrides[key];
  const time = parseLegacyWeddingTime(override?.ceremony?.time ?? override?.ceremonyTime ?? '');
  delete data.themeOverrides;
  return {
    ...page,
    pageData: data,
    venue: override?.venueName ?? page.venue,
    weddingDateTime: time ? { ...page.weddingDateTime, ...time } : page.weddingDateTime,
  };
}

// Apply edits to the individual fields shadowed by an old simple override.
// Arrays are edited as whole lists, while nested settings have independent fields.
function syncSimpleFields(stored: object, requested: unknown, before: unknown, after: unknown) {
  const edits = isRecord(requested) ? requested : {};
  const previous = isRecord(before) ? before : {};
  const next = isRecord(after) ? after : {};
  const result: Record<string, unknown> = { ...stored, ...edits };
  for (const [key, value] of Object.entries(stored)) {
    if (isRecord(value)) {
      result[key] = syncSimpleFields(value, edits[key], previous[key], next[key]);
    } else if (next[key] !== undefined && JSON.stringify(next[key]) !== JSON.stringify(previous[key])) {
      result[key] = next[key];
    }
  }
  return result;
}

export function preserveWeddingThemeOverrides(
  config: InvitationPageSeed,
  stored: InvitationPageData | undefined
): InvitationPageSeed {
  const next = config.pageData;
  if ((config.eventType ?? 'wedding') !== 'wedding' || (!stored?.themeOverrides && !next?.themeOverrides)) {
    return config;
  }
  const overrides = { ...next?.themeOverrides };
  for (const key of LEGACY_WEDDING_THEME_KEYS) {
    const original = stored?.themeOverrides?.[key];
    if (original) overrides[key] = original;
    else delete overrides[key];
  }
  const simple = stored?.themeOverrides?.simple;
  if (simple) {
    const synced: InvitationThemePageDataOverride = syncSimpleFields(simple, overrides.simple, stored, next);
    // Older clients may submit only one of the two ceremony time aliases.
    const nestedTime = next?.ceremony?.time;
    const flatTime = next?.ceremonyTime;
    const changedTime = nestedTime !== undefined && nestedTime !== stored?.ceremony?.time
      ? nestedTime
      : flatTime !== stored?.ceremonyTime ? flatTime : undefined;
    if (changedTime !== undefined) {
      if (simple.ceremonyTime !== undefined) synced.ceremonyTime = changedTime;
      if (simple.ceremony?.time !== undefined) synced.ceremony = { ...synced.ceremony, time: changedTime };
    }
    // Some old clients edit just the original list, leaving thumbnails in the old order.
    if (simple.galleryImageThumbnailUrls && next?.galleryImages &&
        JSON.stringify(next.galleryImages) !== JSON.stringify(stored?.galleryImages) &&
        (!next.galleryImageThumbnailUrls ||
         JSON.stringify(next.galleryImageThumbnailUrls) === JSON.stringify(stored?.galleryImageThumbnailUrls))) {
      synced.galleryImageThumbnailUrls = matchGalleryThumbnails(next.galleryImages, stored);
    }
    overrides.simple = synced;
  }
  return { ...config, pageData: { ...next, themeOverrides: overrides } };
}

export function resolveCeremonyScheduleDetail(
  pageData: InvitationPageData | undefined,
  fallbackLocation: string
) {
  return mergeScheduleDetail(pageData?.ceremony, undefined, {
    time: pageData?.ceremonyTime,
    location: pageData?.ceremonyAddress || fallbackLocation,
  });
}

export function resolveReceptionScheduleDetail(pageData: InvitationPageData | undefined) {
  return mergeScheduleDetail(pageData?.reception, undefined);
}
