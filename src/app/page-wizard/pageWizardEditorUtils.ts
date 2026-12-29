import { normalizeNaverPlaceUrl } from '@/contracts/naverMapLink';
import { normalizeWeddingMapProviders } from '@/lib/weddingMapProviders';
import { formatWeddingTimeLabel } from '@/contracts/weddingDateTime';
import { preserveWeddingThemeOverrides, resolveWeddingPageForRoute } from '@/lib/invitationThemePageData';
import type {
  BankAccount,
  FamilyMember,
  InvitationPageSeed,
  InvitationScheduleDetail,
  PersonInfo,
} from '@/types/invitationPage';
import { normalizeWeddingIntroStyle } from '@/lib/weddingIntro';
import { normalizeWeddingCoverSettings } from '@/lib/weddingCover';
import { isRecord } from '@/lib/invitationPageNormalization';
import {
  clampInvitationMusicVolume,
  DEFAULT_INVITATION_MUSIC_VOLUME,
  normalizeInvitationMusicSelection,
} from '@/lib/musicLibrary';

export type NoticeTone = 'success' | 'error' | 'neutral';
export type GuideKind = 'venueGuide' | 'wreathGuide';
export type AccountKind = 'groomAccounts' | 'brideAccounts';
export type PersonRole = 'groom' | 'bride';
export type ParentRole = 'father' | 'mother';

export function cloneConfig<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

export function getWizardEditorConfig(source: InvitationPageSeed): InvitationPageSeed {
  if ((source.eventType ?? 'wedding') !== 'wedding' || !source.pageData?.themeOverrides?.simple) return source;
  return normalizeFormConfig(resolveWeddingPageForRoute(source));
}

// A saved simple value may hide a different original value. Apply only the fields
// changed in this edit, keeping arrays such as the photo list together.
export function applyFieldChanges<T extends object>(source: T, before: T, after: T): T {
  const result = { ...source };
  for (const key of Object.keys(after) as (keyof T)[]) {
    const stored = source[key];
    const previous = before[key];
    const next = after[key];
    if (JSON.stringify(previous) === JSON.stringify(next)) continue;
    result[key] = isRecord(stored) && isRecord(previous) && isRecord(next)
      ? applyFieldChanges(stored, previous, next)
      : next;
  }
  return result;
}

export function updateWizardEditorConfig(source: InvitationPageSeed, update: (draft: InvitationPageSeed) => void) {
  const before = getWizardEditorConfig(source);
  const draft = cloneConfig(before);
  update(draft);
  if (JSON.stringify(draft) === JSON.stringify(before)) return source;
  const previous = before.pageData;
  if (previous && draft.pageData) {
    if ((source.eventType ?? 'wedding') === 'wedding' &&
        previous.ceremonyAddress?.trim() !== draft.pageData.ceremonyAddress?.trim() &&
        previous.naverMapUrl === draft.pageData.naverMapUrl &&
        (previous.naverMapUrl || normalizeNaverPlaceUrl(previous.mapUrl))) {
      draft.pageData.naverMapUrl = '';
    }
    // The mobile editor stores thumbnails separately. Keep each thumbnail paired
    // with its original when the PC editor replaces, removes or reorders photos.
    if (previous.coverImageThumbnailUrl && before.metadata.images.wedding !== draft.metadata.images.wedding) {
      draft.pageData.coverImageThumbnailUrl = draft.metadata.images.wedding;
    }
    const originals = previous.galleryImages ?? [];
    const thumbnails = previous.galleryImageThumbnailUrls;
    const gallery = draft.pageData.galleryImages ?? [];
    if (thumbnails?.length && JSON.stringify(originals) !== JSON.stringify(gallery)) {
      const byImage = new Map(originals.map((image, index) => [image, thumbnails[index] || image]));
      draft.pageData.galleryImageThumbnailUrls = gallery.map(image => byImage.get(image) || image);
    }
  }
  if (before === source || !source.pageData || !before.pageData || !draft.pageData) return draft;

  const { hour, minute } = draft.weddingDateTime;
  if (hour !== before.weddingDateTime.hour || minute !== before.weddingDateTime.minute) {
    const time = hour < 0 ? '' : formatWeddingTimeLabel(draft.weddingDateTime);
    draft.pageData.ceremonyTime = time;
    draft.pageData.ceremony = { ...draft.pageData.ceremony, time };
  } else {
    draft.weddingDateTime.hour = source.weddingDateTime.hour;
    draft.weddingDateTime.minute = source.weddingDateTime.minute;
  }
  if (draft.venue === before.venue) draft.venue = source.venue;
  const { themeOverrides } = source.pageData;
  const synced = preserveWeddingThemeOverrides(
    { ...draft, pageData: { ...draft.pageData, themeOverrides } },
    { ...before.pageData, themeOverrides }
  );
  draft.pageData = {
    ...applyFieldChanges(source.pageData, before.pageData, draft.pageData),
    themeOverrides: synced.pageData?.themeOverrides,
  };
  return draft;
}

export function createEmptyGuideItem() {
  return {
    title: '',
    content: '',
  };
}

export function createEmptyAccount(): BankAccount {
  return {
    bank: '',
    accountNumber: '',
    accountHolder: '',
  };
}

export function normalizeFamilyMember(member?: FamilyMember): FamilyMember {
  return {
    relation: member?.relation ?? '',
    name: member?.name ?? '',
    phone: member?.phone ?? '',
  };
}

export function normalizePerson(person?: PersonInfo): PersonInfo {
  return {
    name: person?.name ?? '',
    order: person?.order ?? '',
    phone: person?.phone ?? '',
    father: normalizeFamilyMember(person?.father),
    mother: normalizeFamilyMember(person?.mother),
  };
}

export function normalizeGuideItems(
  items?: Array<{
    title: string;
    content: string;
  }>
) {
  return (items ?? []).map((item) => ({
    title: item.title ?? '',
    content: item.content ?? '',
  }));
}

export function normalizeAccounts(items?: BankAccount[]) {
  return (items ?? []).map((item) => ({
    bank: item.bank ?? '',
    accountNumber: item.accountNumber ?? '',
    accountHolder: item.accountHolder ?? '',
  }));
}

function normalizeScheduleDetail(
  detail?: InvitationScheduleDetail,
  fallback: {
    time?: string;
    location?: string;
  } = {}
) {
  return {
    time: detail?.time ?? fallback.time ?? '',
    location: detail?.location ?? fallback.location ?? '',
  };
}

export function normalizeFormConfig(config: InvitationPageSeed): InvitationPageSeed {
  const nextConfig = cloneConfig(config);
  const venueName = nextConfig.pageData?.venueName ?? nextConfig.venue;
  const greetingAuthor =
    nextConfig.pageData?.greetingAuthor ??
    `${nextConfig.couple.groom.name} · ${nextConfig.couple.bride.name}`;
  const normalizedMusicSelection = normalizeInvitationMusicSelection({
    categoryId: nextConfig.musicCategoryId,
    trackId: nextConfig.musicTrackId,
    storagePath: nextConfig.musicStoragePath,
  });
  const ceremony = normalizeScheduleDetail(nextConfig.pageData?.ceremony, {
    time: nextConfig.pageData?.ceremonyTime,
    location: '',
  });
  const reception = normalizeScheduleDetail(nextConfig.pageData?.reception);

  return {
    ...nextConfig,
    introStyle: normalizeWeddingIntroStyle(nextConfig.introStyle),
    groomName: nextConfig.couple.groom.name,
    brideName: nextConfig.couple.bride.name,
    musicEnabled:
      typeof nextConfig.musicEnabled === 'boolean' ? nextConfig.musicEnabled : false,
    musicVolume: clampInvitationMusicVolume(
      nextConfig.musicVolume,
      DEFAULT_INVITATION_MUSIC_VOLUME
    ),
    musicCategoryId: normalizedMusicSelection.musicCategoryId,
    musicTrackId: normalizedMusicSelection.musicTrackId,
    musicStoragePath: normalizedMusicSelection.musicStoragePath,
    musicUrl: (nextConfig.musicUrl ?? '').trim(),
    metadata: {
      ...nextConfig.metadata,
      keywords: [...(nextConfig.metadata.keywords ?? [])],
      images: {
        wedding: nextConfig.metadata.images.wedding ?? '',
        favicon: nextConfig.metadata.images.favicon ?? '',
        social: nextConfig.metadata.images.social ?? '',
        kakaoCard: nextConfig.metadata.images.kakaoCard ?? '',
      },
      openGraph: {
        title: nextConfig.metadata.openGraph.title ?? '',
        description: nextConfig.metadata.openGraph.description ?? '',
      },
      twitter: {
        title: nextConfig.metadata.twitter.title ?? '',
        description: nextConfig.metadata.twitter.description ?? '',
      },
    },
    couple: {
      groom: normalizePerson(nextConfig.couple.groom),
      bride: normalizePerson(nextConfig.couple.bride),
    },
    pageData: {
      ...nextConfig.pageData,
      ...(!nextConfig.eventType || nextConfig.eventType === 'wedding' || nextConfig.pageData?.weddingCover !== undefined
        ? { weddingCover: normalizeWeddingCoverSettings(nextConfig.pageData?.weddingCover) }
        : {}),
      ...(isRecord(nextConfig.pageData?.themeOverrides) ? {
        themeOverrides: Object.fromEntries(Object.entries(nextConfig.pageData.themeOverrides).map(([theme, value]) => {
          const { weddingCover, ...override } = isRecord(value) ? value : {};
          return [theme, {
            ...override,
            ...(weddingCover !== undefined
              ? { weddingCover: normalizeWeddingCoverSettings(weddingCover) }
              : {}),
          }];
        })),
      } : {}),
      subtitle: nextConfig.pageData?.subtitle ?? '',
      ceremonyTime: ceremony.time,
      ceremonyAddress: nextConfig.pageData?.ceremonyAddress ?? '',
      ceremonyContact: nextConfig.pageData?.ceremonyContact ?? '',
      ceremony,
      ...(reception ? { reception } : {}),
      galleryImages: [...(nextConfig.pageData?.galleryImages ?? [])],
      greetingMessage: nextConfig.pageData?.greetingMessage ?? '',
      greetingAuthor,
      mapUrl: nextConfig.pageData?.mapUrl ?? '',
      ...(nextConfig.pageData?.mapProviders !== undefined
        ? { mapProviders: normalizeWeddingMapProviders(nextConfig.pageData.mapProviders) }
        : {}),
      mapDescription: nextConfig.pageData?.mapDescription ?? '',
      venueName,
      groom: normalizePerson(nextConfig.couple.groom),
      bride: normalizePerson(nextConfig.couple.bride),
      kakaoMap: {
        latitude: nextConfig.pageData?.kakaoMap?.latitude ?? 0,
        longitude: nextConfig.pageData?.kakaoMap?.longitude ?? 0,
        level: nextConfig.pageData?.kakaoMap?.level,
        markerTitle: nextConfig.pageData?.kakaoMap?.markerTitle ?? venueName,
      },
      venueGuide: normalizeGuideItems(nextConfig.pageData?.venueGuide),
      wreathGuide: normalizeGuideItems(nextConfig.pageData?.wreathGuide),
      giftInfo: {
        groomAccounts: normalizeAccounts(
          nextConfig.pageData?.giftInfo?.groomAccounts
        ),
        brideAccounts: normalizeAccounts(
          nextConfig.pageData?.giftInfo?.brideAccounts
        ),
        message: nextConfig.pageData?.giftInfo?.message ?? '',
      },
    },
  };
}

export function prepareConfigForSave(
  config: InvitationPageSeed,
  slug: string
): InvitationPageSeed {
  const nextConfig = normalizeFormConfig(config);
  const normalizedMusicSelection = normalizeInvitationMusicSelection({
    categoryId: nextConfig.musicCategoryId,
    trackId: nextConfig.musicTrackId,
    storagePath: nextConfig.musicStoragePath,
  });
  const venueGuide =
    nextConfig.pageData?.venueGuide?.filter(
      (item) => item.title.trim() || item.content.trim()
    ) ?? [];
  const wreathGuide =
    nextConfig.pageData?.wreathGuide?.filter(
      (item) => item.title.trim() || item.content.trim()
    ) ?? [];
  const groomAccounts =
    nextConfig.pageData?.giftInfo?.groomAccounts?.filter(
      (item) =>
        item.bank.trim() || item.accountNumber.trim() || item.accountHolder.trim()
    ) ?? [];
  const brideAccounts =
    nextConfig.pageData?.giftInfo?.brideAccounts?.filter(
      (item) =>
        item.bank.trim() || item.accountNumber.trim() || item.accountHolder.trim()
    ) ?? [];
  const galleryImages =
    nextConfig.pageData?.galleryImages
      ?.map((imageUrl) => imageUrl.trim())
      .filter(Boolean) ?? [];
  const ceremonyTime =
    nextConfig.pageData?.ceremony?.time?.trim() ||
    nextConfig.pageData?.ceremonyTime?.trim() ||
    '';
  const ceremonyLocation = nextConfig.pageData?.ceremony?.location?.trim() || '';
  const receptionTime = nextConfig.pageData?.reception?.time?.trim() || '';
  const receptionLocation = nextConfig.pageData?.reception?.location?.trim() || '';
  const reception =
    receptionTime || receptionLocation
      ? {
          ...(receptionTime ? { time: receptionTime } : {}),
          ...(receptionLocation ? { location: receptionLocation } : {}),
        }
      : undefined;

  return {
    ...nextConfig,
    slug,
    groomName: nextConfig.couple.groom.name.trim(),
    brideName: nextConfig.couple.bride.name.trim(),
    musicEnabled: Boolean(nextConfig.musicEnabled),
    musicVolume: clampInvitationMusicVolume(
      nextConfig.musicVolume,
      DEFAULT_INVITATION_MUSIC_VOLUME
    ),
    musicCategoryId: normalizedMusicSelection.musicCategoryId,
    musicTrackId: normalizedMusicSelection.musicTrackId,
    musicStoragePath: normalizedMusicSelection.musicStoragePath,
    musicUrl: (nextConfig.musicUrl ?? '').trim(),
    metadata: {
      ...nextConfig.metadata,
      keywords: nextConfig.metadata.keywords
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    },
    pageData: {
      ...nextConfig.pageData,
      venueName: nextConfig.pageData?.venueName?.trim() || nextConfig.venue,
      ceremonyTime,
      ceremonyAddress: nextConfig.pageData?.ceremonyAddress?.trim() || '',
      ...(nextConfig.pageData?.naverMapUrl !== undefined
        ? { naverMapUrl: normalizeNaverPlaceUrl(nextConfig.pageData.naverMapUrl) }
        : {}),
      ...(nextConfig.pageData?.mapProviders !== undefined
        ? { mapProviders: normalizeWeddingMapProviders(nextConfig.pageData.mapProviders) }
        : {}),
      galleryImages,
      greetingAuthor:
        nextConfig.pageData?.greetingAuthor?.trim() ||
        `${nextConfig.couple.groom.name.trim()} · ${nextConfig.couple.bride.name.trim()}`,
      ceremony: {
        ...(ceremonyTime ? { time: ceremonyTime } : {}),
        ...(ceremonyLocation ? { location: ceremonyLocation } : {}),
      },
      ...(reception ? { reception } : {}),
      groom: cloneConfig(nextConfig.couple.groom),
      bride: cloneConfig(nextConfig.couple.bride),
      venueGuide,
      wreathGuide,
      giftInfo: {
        ...nextConfig.pageData?.giftInfo,
        groomAccounts,
        brideAccounts,
        message: nextConfig.pageData?.giftInfo?.message ?? '',
      },
    },
  };
}

export function keywordsToText(keywords: string[]) {
  return keywords.join(', ');
}

export function textToKeywords(value: string) {
  return value
    .split(',')
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}
