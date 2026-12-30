import type {
  MobileInvitationDashboard,
  MobileInvitationGiftInfo,
  MobileInvitationKakaoMapData,
  MobileInvitationMetadata,
  MobileInvitationMetadataImages,
  MobileInvitationMetadataText,
  MobileInvitationPageData,
  MobileInvitationSeed,
} from '../../types/mobileInvitation';
import { resolveWeddingGreeting, weddingCopyChanges, weddingCopyForNames } from '../../../../../src/contracts/weddingCopy';
import { isSameWeddingIntro, readWeddingIntroDraft } from '../../lib/weddingIntro';
import { editorWeddingCopy, suggestWeddingCopy, weddingDisplayCopy } from './editorReadiness';
import { resolveWeddingDateTimeForSave } from './editorWeddingDateTime';
import { applyWeddingPageEdits, getEditorPageData, getSimpleWeddingFields } from './weddingPageData';

import {
  DEFAULT_MUSIC_VOLUME,
  buildKakaoMapPinUrl,
  buildKakaoMapSearchUrl,
  buildManageFormFromDashboard,
  clampNumber,
  hasValidCoordinates,
  isTemporaryImagePreviewUrl,
  normalizeMobileMapProviders,
  readAccountItems,
  parseOptionalNumber,
  readGuideItems,
  readRecord,
  type ManageFormState,
} from './shared';

type BuildConfigFromFormInput = {
  dashboard: MobileInvitationDashboard;
  form: ManageFormState;
};

export function buildConfigFromForm({
  dashboard,
  form,
}: BuildConfigFromFormInput): MobileInvitationSeed {
  const next = serializeForm({ dashboard, form });
  const stored = dashboard.page.config.pageData;
  if (stored && next.pageData && getSimpleWeddingFields(dashboard.page.config)) {
    const baseline = serializeForm({ dashboard, form: buildManageFormFromDashboard(dashboard) });
    next.pageData = applyWeddingPageEdits(stored, baseline.pageData ?? {}, next.pageData);
  }
  if (next.pageData && (dashboard.page.config.eventType ?? 'wedding') === 'wedding') {
    // 기본 문구를 직접 작성한 변경으로 오인하지 않도록 테마별 값을 병합한 뒤 적용합니다.
    const simple = next.pageData.themeOverrides?.simple;
    if (simple?.greetingMessage !== undefined) {
      simple.greetingMessage = resolveWeddingGreeting(simple.greetingMessage);
    } else {
      next.pageData.greetingMessage = resolveWeddingGreeting(next.pageData.greetingMessage);
    }
    // Photo settings are one value. Merging nested fields would resurrect cleared overrides.
    if (form.photoLayout) next.pageData.photoLayout = form.photoLayout;
  }
  return next;
}

function serializeForm({ dashboard, form }: BuildConfigFromFormInput): MobileInvitationSeed {
  const groomName = form.groom.name.trim();
  const brideName = form.bride.name.trim();
  const maxGalleryImages = dashboard.page.features.maxGalleryImages;
  const nextGalleryImages = form.galleryImages.slice(0, maxGalleryImages);
  const nextGalleryThumbnailUrls = nextGalleryImages.map(
    (imageUrl, index) => {
      const thumbnailUrl = form.galleryImageThumbnailUrls[index]?.trim() || imageUrl;
      return isTemporaryImagePreviewUrl(thumbnailUrl) ? imageUrl : thumbnailUrl;
    }
  );

  const existingPageData = getEditorPageData(dashboard.page.config);
  const existingCeremony = readRecord<NonNullable<MobileInvitationPageData['ceremony']>>(
    existingPageData.ceremony
  );
  const existingReception = readRecord<NonNullable<MobileInvitationPageData['reception']>>(
    existingPageData.reception
  );
  const existingKakaoMap = readRecord<MobileInvitationKakaoMapData>(
    existingPageData.kakaoMap
  );
  const existingGiftInfo = readRecord<MobileInvitationGiftInfo>(existingPageData.giftInfo);
  const existingPageDataGroom = readRecord<NonNullable<MobileInvitationPageData['groom']>>(
    existingPageData.groom
  );
  const existingPageDataBride = readRecord<NonNullable<MobileInvitationPageData['bride']>>(
    existingPageData.bride
  );
  const existingMetadata = readRecord<MobileInvitationMetadata>(
    dashboard.page.config.metadata
  );
  const existingMetadataImages = readRecord<MobileInvitationMetadataImages>(
    existingMetadata.images
  );
  const existingOpenGraph = readRecord<NonNullable<MobileInvitationMetadata['openGraph']>>(
    existingMetadata.openGraph
  );
  const existingTwitter = readRecord<NonNullable<MobileInvitationMetadata['twitter']>>(
    existingMetadata.twitter
  );

  const nextLatitude = parseOptionalNumber(form.kakaoLatitude) ?? 0;
  const nextLongitude = parseOptionalNumber(form.kakaoLongitude) ?? 0;
  const nextKakaoLevel = Math.max(
    1,
    Math.min(
      14,
      Math.round(
        parseOptionalNumber(form.kakaoLevel) ??
          (typeof existingKakaoMap.level === 'number' &&
          Number.isFinite(existingKakaoMap.level)
            ? existingKakaoMap.level
            : 3)
      )
    )
  );

  const existingMusicVolume =
    typeof dashboard.page.config.musicVolume === 'number' &&
    Number.isFinite(dashboard.page.config.musicVolume)
      ? dashboard.page.config.musicVolume
      : DEFAULT_MUSIC_VOLUME;

  const normalizedMusicVolume = clampNumber(
    parseOptionalNumber(form.musicVolume),
    0,
    1,
    existingMusicVolume
  );

  const schedule = resolveWeddingDateTimeForSave(dashboard.page.config, form);
  const resolvedMarkerTitle =
    form.kakaoMarkerTitle.trim() || form.venue.trim() || form.ceremonyAddress.trim();
  const resolvedMapUrl = hasValidCoordinates(nextLatitude, nextLongitude)
    ? buildKakaoMapPinUrl(
        resolvedMarkerTitle || '선택한 위치',
        nextLatitude,
        nextLongitude
      )
    : form.ceremonyAddress.trim()
      ? buildKakaoMapSearchUrl(form.ceremonyAddress.trim())
      : form.mapUrl.trim();

  const { weddingIntro, ...original } = dashboard.page.config;
  const isWedding = (original.eventType ?? 'wedding') === 'wedding';
  const copy = isWedding ? weddingDisplayCopy(form) : form;
  const musicPath = dashboard.page.features.showMusic ? form.musicStoragePath.trim() : '';
  const musicTrack = dashboard.page.features.showMusic ? form.musicTrackId.trim() : '';
  const nextConfig: MobileInvitationSeed = {
    ...original,
    displayName: copy.displayName.trim(),
    description: form.description.trim(),
    ...(schedule ? { date: schedule.date, weddingDateTime: schedule.weddingDateTime } : {}),
    venue: form.venue.trim(),
    groomName,
    brideName,
    musicEnabled: dashboard.page.features.showMusic ? form.musicEnabled : false,
    musicCategoryId: dashboard.page.features.showMusic ? form.musicCategoryId.trim() : '',
    musicTrackId: musicTrack,
    musicStoragePath: musicPath,
    // A resolved URL takes precedence over the selected track on the guest page.
    ...((original.musicStoragePath ?? '') !== musicPath || (original.musicTrackId ?? '') !== musicTrack
      ? { musicUrl: '' } : {}),
    musicVolume: dashboard.page.features.showMusic
      ? normalizedMusicVolume
      : existingMusicVolume,
    couple: {
      ...dashboard.page.config.couple,
      groom: {
        ...dashboard.page.config.couple.groom,
        name: groomName,
        order: form.groom.order.trim(),
        phone: form.groom.phone.trim(),
        father: {
          ...(dashboard.page.config.couple.groom.father ?? {}),
          relation: form.groom.father.relation.trim(),
          name: form.groom.father.name.trim(),
          phone: form.groom.father.phone.trim(),
        },
        mother: {
          ...(dashboard.page.config.couple.groom.mother ?? {}),
          relation: form.groom.mother.relation.trim(),
          name: form.groom.mother.name.trim(),
          phone: form.groom.mother.phone.trim(),
        },
      },
      bride: {
        ...dashboard.page.config.couple.bride,
        name: brideName,
        order: form.bride.order.trim(),
        phone: form.bride.phone.trim(),
        father: {
          ...(dashboard.page.config.couple.bride.father ?? {}),
          relation: form.bride.father.relation.trim(),
          name: form.bride.father.name.trim(),
          phone: form.bride.father.phone.trim(),
        },
        mother: {
          ...(dashboard.page.config.couple.bride.mother ?? {}),
          relation: form.bride.mother.relation.trim(),
          name: form.bride.mother.name.trim(),
          phone: form.bride.mother.phone.trim(),
        },
      },
    },
    pageData: {
      ...existingPageData,
      subtitle: form.subtitle.trim(),
      venueName: form.venue.trim(),
      ceremonyAddress: form.ceremonyAddress.trim(),
      ceremonyContact: form.ceremonyContact.trim(),
      ceremonyTimeNote: form.ceremonyTimeNote.trim(),
      ...(schedule ? { ceremonyTime: schedule.time } : {}),
      ceremony: {
        ...existingCeremony,
        ...(schedule ? { time: schedule.time } : {}),
        location: form.ceremonyLocation.trim(),
      },
      reception: {
        ...existingReception,
        time: form.receptionTime.trim(),
        location: form.receptionLocation.trim(),
      },
      mapDescription: form.mapDescription.trim(),
      mapUrl: resolvedMapUrl,
      mapProviders: normalizeMobileMapProviders(form.mapProviders),
      kakaoMap: {
        ...existingKakaoMap,
        latitude: nextLatitude,
        longitude: nextLongitude,
        level: nextKakaoLevel,
        markerTitle: resolvedMarkerTitle,
      },
      greetingMessage: isWedding ? form.greetingMessage : form.greetingMessage.trim(),
      greetingAuthor: form.greetingAuthor.trim(),
      galleryImages: nextGalleryImages,
      coverImageThumbnailUrl: isTemporaryImagePreviewUrl(form.coverImageThumbnailUrl)
        ? form.coverImageUrl.trim()
        : form.coverImageThumbnailUrl.trim(),
      galleryImageThumbnailUrls: nextGalleryThumbnailUrls,
      venueGuide: readGuideItems(form.venueGuide),
      wreathGuide: readGuideItems(form.wreathGuide),
      giftInfo: {
        ...existingGiftInfo,
        message: form.giftMessage.trim(),
        groomAccounts: readAccountItems(form.groomAccounts),
        brideAccounts: readAccountItems(form.brideAccounts),
      },
      groom: {
        ...existingPageDataGroom,
        ...dashboard.page.config.couple.groom,
        name: groomName,
        order: form.groom.order.trim(),
        phone: form.groom.phone.trim(),
      },
      bride: {
        ...existingPageDataBride,
        ...dashboard.page.config.couple.bride,
        name: brideName,
        order: form.bride.order.trim(),
        phone: form.bride.phone.trim(),
      },
    },
  };

  // Wedding GIF fields are read-only. Omit unsupported and unedited legacy settings so
  // the server preserves them, even when this save changes other parts of the invitation.
  const storedIntro = readWeddingIntroDraft(dashboard.page.config);
  if (storedIntro === undefined) {
    nextConfig.introStyle = form.introStyle;
    if (form.introPresetId !== undefined) nextConfig.introPresetId = form.introPresetId;
  } else if (storedIntro && form.weddingIntro &&
    (weddingIntro !== undefined || !isSameWeddingIntro(storedIntro, form.weddingIntro))) {
    nextConfig.weddingIntro = form.weddingIntro;
  }

  // Cards authored separately on the web keep their own text until the user
  // explicitly changes the corresponding shared field in the app.
  const copyForNames = isWedding ? editorWeddingCopy : weddingCopyForNames;
  const change = weddingCopyChanges(
    copyForNames(original.couple.groom.name, original.couple.bride.name),
    copyForNames(groomName, brideName)
  );
  const shareTitle = copy.shareTitle.trim();
  const shareDescription = copy.shareDescription.trim();
  // Compare raw input with the suggestion a rename alone would have produced.
  // A manually entered default is still an edit, while an empty fallback is not.
  const renamed = groomName !== original.couple.groom.name.trim() || brideName !== original.couple.bride.name.trim();
  const saved = isWedding && renamed ? buildManageFormFromDashboard(dashboard) : null;
  const suggested = saved ? suggestWeddingCopy({ ...saved, groom: form.groom, bride: form.bride }, saved) : null;
  function cardText(key: 'title' | 'description', value: string | undefined, resolved: string) {
    const previous = existingMetadata[key] ?? '';
    if (!value || (isWedding && (!value.trim() || value === previous))) return resolved;
    const field = key === 'title' ? 'shareTitle' : 'shareDescription';
    const expected = suggested?.[field] ?? change[key](previous);
    return form[field].trim() !== expected.trim() ? resolved : change[key](value);
  }
  function updateCard(card: MobileInvitationMetadataText) {
    return {
      ...card,
      title: cardText('title', card.title, shareTitle),
      description: cardText('description', card.description, shareDescription),
    };
  }

  nextConfig.metadata = {
    ...existingMetadata,
    title: shareTitle,
    description: shareDescription,
    images: {
      ...existingMetadataImages,
      wedding: form.coverImageUrl.trim(),
      social: form.sharePreviewImageUrl.trim(),
      kakaoCard: form.kakaoCardImageUrl.trim(),
    },
    openGraph: updateCard(existingOpenGraph),
    twitter: updateCard(existingTwitter),
  };

  return nextConfig;
}
