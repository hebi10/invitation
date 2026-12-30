import { normalizeNaverPlaceUrl } from '../../../../../src/contracts/naverMapLink';
import type { WeddingPhotoLayout } from '../../lib/weddingPhoto';
import type {
  MobileInvitationAccountItem,
  MobileInvitationDashboard,
  MobileInvitationGiftInfo,
  MobileInvitationGuideItem,
  MobileInvitationKakaoMapData,
  MobileInvitationMapProvider,
  MobileInvitationMetadata,
  MobileInvitationPageData,
  MobileInvitationThemeKey,
} from '../../types/mobileInvitation';
import { normalizeWeddingIntroStyle, readWeddingIntroDraft, type WeddingIntroSettings, type WeddingIntroStyle } from '../../lib/weddingIntro';
import { parseInvitationIntroChoice, type InvitationIntroChoice } from '../../lib/invitationIntroCatalog';
import { DEFAULT_INVITATION_THEME } from '../../lib/invitationThemes';
import { createRandomSuffix } from '../../lib/id';
import { getWeddingDateTimeInputError, readWeddingDateTimeInputs, type WeddingDateTimeInputs } from './editorWeddingDateTime';
import { getEditorPageData } from './weddingPageData';

export type ManageParentState = {
  relation: string;
  name: string;
  phone: string;
};

export type ManagePersonState = {
  name: string;
  order: string;
  phone: string;
  father: ManageParentState;
  mother: ManageParentState;
};

export type ManageFormState = WeddingDateTimeInputs & {
  displayName: string;
  subtitle: string;
  description: string;
  groom: ManagePersonState;
  bride: ManagePersonState;
  legacyWeddingDateTimeLabel: string;
  venue: string;
  ceremonyTimeNote: string;
  ceremonyLocation: string;
  receptionTime: string;
  receptionLocation: string;
  ceremonyAddress: string;
  ceremonyContact: string;
  mapDescription: string;
  mapUrl: string;
  naverMapUrl: string;
  mapProviders: MobileInvitationMapProvider[];
  kakaoLatitude: string;
  kakaoLongitude: string;
  kakaoLevel: string;
  kakaoMarkerTitle: string;
  greetingMessage: string;
  greetingAuthor: string;
  photoLayout?: WeddingPhotoLayout;
  coverImageUrl: string;
  coverImageThumbnailUrl: string;
  sharePreviewImageUrl: string;
  sharePreviewImageThumbnailUrl: string;
  kakaoCardImageUrl: string;
  kakaoCardImageThumbnailUrl: string;
  galleryImages: string[];
  galleryImageThumbnailUrls: string[];
  galleryImagesText: string;
  giftMessage: string;
  groomAccounts: MobileInvitationAccountItem[];
  brideAccounts: MobileInvitationAccountItem[];
  venueGuide: MobileInvitationGuideItem[];
  wreathGuide: MobileInvitationGuideItem[];
  shareTitle: string;
  shareDescription: string;
  musicEnabled: boolean;
  introStyle: WeddingIntroStyle;
  introPresetId?: InvitationIntroChoice;
  weddingIntro?: WeddingIntroSettings | null;
  musicCategoryId: string;
  musicTrackId: string;
  musicStoragePath: string;
  musicVolume: string;
  published: boolean;
  defaultTheme: MobileInvitationThemeKey;
};

export type ManageStringFieldKey = {
  [K in keyof ManageFormState]-?: ManageFormState[K] extends string ? K : never;
}[keyof ManageFormState];

export type ManageFieldUpdater = <K extends ManageStringFieldKey | 'groomAccounts' | 'brideAccounts' | 'venueGuide' | 'wreathGuide'>(
  field: K, value: ManageFormState[K]
) => void;

export type GuestbookSortKey = 'latest' | 'oldest' | 'author-asc' | 'author-desc';
export type MusicDropdownPanel = 'category' | 'track' | null;
export type EditableImageAssetKind =
  | 'cover'
  | 'share-preview'
  | 'kakao-card'
  | 'gallery';
export type EditorStepKey =
  | 'basic'
  | 'schedule'
  | 'location'
  | 'greeting'
  | 'images'
  | 'music'
  | 'settings';

export type EditorStep = {
  key: EditorStepKey;
  title: string;
  description: string;
};

export type ManageGalleryPreviewItem = {
  id: string;
  originalUrl: string;
  previewUrl: string;
};

export const ONBOARDING_STEPS = [
  {
    key: 'cover',
    title: '1. 기본 문구와 이름',
    description: '제목, 소개 문구, 신랑과 신부 이름을 먼저 확인합니다.',
  },
  {
    key: 'schedule',
    title: '2. 예식 일정과 장소',
    description: '예식 일시와 장소, 상세 주소를 입력해 공개 페이지의 기본 정보를 채웁니다.',
  },
  {
    key: 'greeting',
    title: '3. 인사말과 공개 상태',
    description: '인사말을 입력하고, 저장 직후 공개 여부를 마지막으로 결정합니다.',
  },
] as const;

export const EDITOR_STEPS: EditorStep[] = [
  {
    key: 'basic',
    title: '기본 정보',
    description: '페이지 제목, 신랑·신부, 혼주 정보를 먼저 정리합니다.',
  },
  {
    key: 'schedule',
    title: '예식 일정',
    description: '예식 일시와 본식·피로연 장소 정보를 자세히 입력합니다.',
  },
  {
    key: 'location',
    title: '오시는 길',
    description: '주소와 지도, 교통·주차 및 화환 안내를 확인해 주세요.',
  },
  {
    key: 'greeting',
    title: '인사말과 계좌',
    description: '인사말을 작성하고 필요하면 축의금 계좌를 입력해 주세요.',
  },
  {
    key: 'images',
    title: '이미지',
    description: '대표 사진과 갤러리의 순서와 구도를 확인해 주세요.',
  },
  {
    key: 'music',
    title: '인트로와 음악',
    description: '청첩장을 열 때 나올 인트로와 배경음악을 골라 주세요.',
  },
  {
    key: 'settings',
    title: '최종 확인과 공개',
    description: '공유 문구와 공개 상태를 마지막으로 확인합니다.',
  },
];

export const MOBILE_MAP_PROVIDERS: MobileInvitationMapProvider[] = ['naver', 'kakao', 'google'];
export const MOBILE_MAP_PROVIDER_LABELS: Record<MobileInvitationMapProvider, string> = {
  naver: '네이버 지도',
  kakao: '카카오맵',
  google: '구글 지도',
};

export function normalizeMobileMapProviders(value: unknown): MobileInvitationMapProvider[] {
  if (value === undefined) return [...MOBILE_MAP_PROVIDERS];
  if (!Array.isArray(value)) return [];
  return MOBILE_MAP_PROVIDERS.filter((provider) => value.includes(provider));
}

export const GUESTBOOK_PAGE_SIZE = 8;
export const DEFAULT_MUSIC_VOLUME = 0.35;

export const GUESTBOOK_SORT_OPTIONS: Array<{ key: GuestbookSortKey; label: string }> = [
  { key: 'latest', label: '최신순' },
  { key: 'oldest', label: '오래된순' },
  { key: 'author-asc', label: '작성자 가나다' },
  { key: 'author-desc', label: '작성자 역순' },
];

export const EMPTY_PARENT: ManageParentState = {
  relation: '',
  name: '',
  phone: '',
};

export const EMPTY_PERSON: ManagePersonState = {
  name: '',
  order: '',
  phone: '',
  father: { ...EMPTY_PARENT },
  mother: { ...EMPTY_PARENT },
};

export const EMPTY_FORM: ManageFormState = {
  displayName: '',
  subtitle: '',
  description: '',
  groom: { ...EMPTY_PERSON },
  bride: { ...EMPTY_PERSON },
  weddingDateInput: '',
  weddingTimeInput: '',
  legacyWeddingDateTimeLabel: '',
  venue: '',
  ceremonyTimeNote: '',
  ceremonyLocation: '',
  receptionTime: '',
  receptionLocation: '',
  ceremonyAddress: '',
  ceremonyContact: '',
  mapDescription: '',
  mapUrl: '',
  naverMapUrl: '',
  mapProviders: [...MOBILE_MAP_PROVIDERS],
  kakaoLatitude: '',
  kakaoLongitude: '',
  kakaoLevel: '',
  kakaoMarkerTitle: '',
  greetingMessage: '',
  greetingAuthor: '',
  coverImageUrl: '',
  coverImageThumbnailUrl: '',
  sharePreviewImageUrl: '',
  sharePreviewImageThumbnailUrl: '',
  kakaoCardImageUrl: '',
  kakaoCardImageThumbnailUrl: '',
  galleryImages: [],
  galleryImageThumbnailUrls: [],
  galleryImagesText: '',
  giftMessage: '',
  groomAccounts: [],
  brideAccounts: [],
  venueGuide: [],
  wreathGuide: [],
  shareTitle: '',
  shareDescription: '',
  musicEnabled: false,
  introStyle: 'none',
  musicCategoryId: '',
  musicTrackId: '',
  musicStoragePath: '',
  musicVolume: '',
  published: false,
  defaultTheme: DEFAULT_INVITATION_THEME,
};

export function readRecord<T extends object>(value: unknown): Partial<T> {
  return typeof value === 'object' && value !== null
    ? (value as Partial<T>)
    : {};
}

export function readString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export function readStringArray(value: unknown, maxCount?: number) {
  if (!Array.isArray(value)) {
    return [];
  }

  const parsed = value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());

  if (typeof maxCount === 'number' && Number.isFinite(maxCount)) {
    return parsed.slice(0, Math.max(0, maxCount));
  }

  return parsed;
}

export function isTemporaryImagePreviewUrl(value: string) {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return (
    normalized.startsWith('file://') ||
    normalized.startsWith('content://') ||
    normalized.startsWith('ph://') ||
    normalized.startsWith('assets-library://') ||
    normalized.startsWith('blob:') ||
    normalized.startsWith('data:image/')
  );
}

export function readAccountItems(value: unknown): MobileInvitationAccountItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((item: unknown) => {
    const account = readRecord<MobileInvitationAccountItem>(item);
    return {
      bank: readString(account.bank).trim(),
      accountNumber: readString(account.accountNumber).trim(),
      accountHolder: readString(account.accountHolder).trim(),
    };
  }).filter(({ bank, accountNumber, accountHolder }) => bank || accountNumber || accountHolder);
}

// A guide's content can contain newlines and pipes. Keep the web editor's item boundaries.
export function readGuideItems(value: unknown): MobileInvitationGuideItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item: unknown) => {
      const guide = readRecord<MobileInvitationGuideItem>(item);
      return { title: readString(guide.title), content: readString(guide.content) };
    })
    .filter(({ title, content }) => title.trim() || content.trim());
}

export function parseOptionalNumber(value: string) {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function clampNumber(value: number | null, min: number, max: number, fallback: number) {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, value));
}

export function getCommentTimestamp(createdAt: string | null) {
  if (!createdAt) {
    return 0;
  }

  const parsed = Date.parse(createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildKakaoMapSearchUrl(address: string) {
  return `https://map.kakao.com/link/search/${encodeURIComponent(address)}`;
}

export function buildKakaoMapPinUrl(placeName: string, latitude: number, longitude: number) {
  return `https://map.kakao.com/link/map/${encodeURIComponent(placeName)},${latitude},${longitude}`;
}

export function hasValidCoordinates(latitude: number | null, longitude: number | null) {
  return (
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0)
  );
}

export function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }

  const nextItems = [...items];
  const [target] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, target);
  return nextItems;
}

export function getUploadFileExtension(mimeType: string) {
  if (mimeType === 'image/png') {
    return 'png';
  }

  if (mimeType === 'image/webp') {
    return 'webp';
  }

  return 'jpg';
}

export function buildUploadFileName(assetKind: EditableImageAssetKind, mimeType: string) {
  const extension = getUploadFileExtension(mimeType);
  return `${assetKind}-${Date.now()}-${createRandomSuffix()}.${extension}`;
}

export function toParentState(value: unknown): ManageParentState {
  const parent = readRecord<ManageParentState>(value);
  return {
    relation: readString(parent.relation),
    name: readString(parent.name),
    phone: readString(parent.phone),
  };
}

export function toPersonState(value: unknown, fallbackName = ''): ManagePersonState {
  const person = readRecord<ManagePersonState>(value);
  return {
    name: readString(person.name, fallbackName),
    order: readString(person.order),
    phone: readString(person.phone),
    father: toParentState(person.father),
    mother: toParentState(person.mother),
  };
}

export function getOnboardingValidationMessage(stepIndex: number, form: ManageFormState) {
  if (stepIndex === 0) {
    if (!form.groom.name.trim()) {
      return '신랑 이름을 입력해 주세요.';
    }

    if (!form.bride.name.trim()) {
      return '신부 이름을 입력해 주세요.';
    }

    if (!form.displayName.trim()) {
      return '페이지 제목을 입력해 주세요.';
    }
  }

  if (stepIndex === 1) {
    const scheduleError = getWeddingDateTimeInputError(form, true);
    if (scheduleError) return scheduleError;

    if (!form.venue.trim()) {
      return '예식 장소를 입력해 주세요.';
    }

    if (!form.ceremonyAddress.trim()) {
      return '예식장 상세 주소를 입력해 주세요.';
    }
  }

  if (stepIndex === 2 && !form.greetingMessage.trim()) {
    return '인사말을 입력해 주세요.';
  }

  return null;
}

export function buildManageFormFromDashboard(
  dashboard: MobileInvitationDashboard
): ManageFormState {
  const config = dashboard.page.config;
  const pageData = getEditorPageData(config);
  const ceremony = readRecord<NonNullable<MobileInvitationPageData['ceremony']>>(pageData.ceremony);
  const reception = readRecord<NonNullable<MobileInvitationPageData['reception']>>(pageData.reception);
  const kakaoMap = readRecord<MobileInvitationKakaoMapData>(pageData.kakaoMap);
  const marker = readString(kakaoMap.markerTitle).trim();
  // Only an explicitly different label should survive a change of venue or address.
  const autoMarker = [config.venue, pageData.venueName, pageData.ceremonyAddress]
    .some(value => readString(value).trim() === marker);
  const giftInfo = readRecord<MobileInvitationGiftInfo>(pageData.giftInfo);
  const metadata = readRecord<MobileInvitationMetadata>(config.metadata);
  const metadataImages = readRecord<NonNullable<MobileInvitationMetadata['images']>>(metadata.images);
  const galleryThumbnailCandidates = readStringArray(pageData.galleryImageThumbnailUrls);
  const galleryImages = readStringArray(
    pageData.galleryImages,
    dashboard.page.features.maxGalleryImages
  );
  const galleryImageThumbnailUrls = galleryImages.map(
    (imageUrl, index) => galleryThumbnailCandidates[index]?.trim() || imageUrl
  );
  const coverImageUrl = readString(metadataImages.wedding).trim();
  const coverImageThumbnailUrl =
    readString(pageData.coverImageThumbnailUrl).trim() || coverImageUrl;
  const sharePreviewImageUrl = readString(metadataImages.social).trim();
  const kakaoCardImageUrl = readString(metadataImages.kakaoCard).trim();

  return {
    displayName: readString(config.displayName),
    subtitle: readString(pageData.subtitle),
    description: readString(config.description),
    groom: toPersonState(config.couple?.groom, config.groomName),
    bride: toPersonState(config.couple?.bride, config.brideName),
    ...readWeddingDateTimeInputs(config),
    venue: readString(config.venue),
    ceremonyTimeNote: readString(pageData.ceremonyTimeNote),
    ceremonyLocation: readString(ceremony.location),
    receptionTime: readString(reception.time),
    receptionLocation: readString(reception.location),
    ceremonyAddress: readString(pageData.ceremonyAddress),
    ceremonyContact: readString(pageData.ceremonyContact),
    mapDescription: readString(pageData.mapDescription),
    mapUrl: readString(pageData.mapUrl),
    naverMapUrl: normalizeNaverPlaceUrl(pageData.naverMapUrl ?? pageData.mapUrl),
    mapProviders: normalizeMobileMapProviders(pageData.mapProviders),
    kakaoLatitude:
      typeof kakaoMap.latitude === 'number' && Number.isFinite(kakaoMap.latitude)
        ? String(kakaoMap.latitude)
        : '',
    kakaoLongitude:
      typeof kakaoMap.longitude === 'number' && Number.isFinite(kakaoMap.longitude)
        ? String(kakaoMap.longitude)
        : '',
    kakaoLevel:
      typeof kakaoMap.level === 'number' && Number.isFinite(kakaoMap.level)
        ? String(kakaoMap.level)
        : '',
    kakaoMarkerTitle: autoMarker ? '' : marker,
    greetingMessage: readString(pageData.greetingMessage),
    greetingAuthor: readString(pageData.greetingAuthor),
    ...(config.pageData?.photoLayout && { photoLayout: config.pageData.photoLayout }),
    coverImageUrl,
    coverImageThumbnailUrl,
    sharePreviewImageUrl,
    sharePreviewImageThumbnailUrl: sharePreviewImageUrl,
    kakaoCardImageUrl,
    kakaoCardImageThumbnailUrl: kakaoCardImageUrl,
    galleryImages,
    galleryImageThumbnailUrls,
    galleryImagesText: galleryImages.join('\n'),
    giftMessage: readString(giftInfo.message),
    groomAccounts: readAccountItems(giftInfo.groomAccounts),
    brideAccounts: readAccountItems(giftInfo.brideAccounts),
    venueGuide: readGuideItems(pageData.venueGuide),
    wreathGuide: readGuideItems(pageData.wreathGuide),
    shareTitle: readString(metadata.title),
    shareDescription: readString(metadata.description),
    musicEnabled: dashboard.page.features.showMusic ? config.musicEnabled === true : false,
    introStyle: normalizeWeddingIntroStyle(config.introStyle),
    introPresetId: parseInvitationIntroChoice(config.introPresetId) ?? undefined,
    weddingIntro: readWeddingIntroDraft(config),
    musicCategoryId: readString(config.musicCategoryId),
    musicTrackId: readString(config.musicTrackId),
    musicStoragePath: readString(config.musicStoragePath),
    musicVolume:
      typeof config.musicVolume === 'number' && Number.isFinite(config.musicVolume)
        ? String(config.musicVolume)
        : '',
    published: dashboard.page.published,
    defaultTheme: dashboard.page.defaultTheme,
  };
}
