import type { AdminEventSettings } from '@/lib/adminEventSettings';
import { getInvitationDisplayPeriodEnd, INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS } from '@/lib/invitationProductPolicy';
import { requireInvitationContentVersion } from '@/lib/invitationContentVersion';
import 'server-only';

import {
  createInvitationPageFromSeed,
  getAllWeddingPageSeeds,
  getWeddingPageBySlug,
  type WeddingPageConfig,
} from '@/config/weddingPages';
import { getEventSamplePageBySlug } from '@/config/eventSamplePages';
import {
  buildInvitationVariants,
  createInvitationVariantAvailability,
  getAvailableInvitationVariantKeys,
  INVITATION_VARIANT_KEYS,
  resolveAvailableInvitationVariant,
  type InvitationVariantKey,
} from '@/lib/invitationVariants';
import {
  createInvitationPageDisplayName,
  generateInvitationPageSlugSuffix,
  mergeInvitationPageSeed,
  normalizeInvitationPageSlugInput,
  type InvitationPageDisplayPeriodRecord as DisplayPeriodRecord,
  type InvitationPageRegistryRecord,
} from '@/lib/invitationPagePersistence';
import { DEFAULT_EVENT_TYPE, normalizeEventTypeKey, type EventTypeKey } from '@/lib/eventTypes';
import { initializeDraftIntro } from '@/lib/invitationIntroSavePolicy';
import { assertInvitationReadyForPublication } from '@/lib/invitationPublication';
import {
  getInvitationPageSlugValidationErrorMessage,
  type InvitationPageSlugAvailabilityReason,
  validateInvitationPageSlugBase,
} from '@/lib/invitationPageSlug';
import {
  DEFAULT_INVITATION_PRODUCT_TIER,
  DEFAULT_INVITATION_THEME,
  normalizeInvitationProductTier,
  resolveInvitationFeatures,
} from '@/lib/invitationProducts';
import { getInvitationPublicAccessState } from '@/lib/invitationPublicAccess';
import {
  normalizeInvitationTheme,
  readString,
} from '@/lib/invitationPageNormalization';
import { resolveInvitationCreationTheme, withWeddingThemeAvailability } from '@/lib/weddingThemePolicy';
import type {
  EventDeletionMetadata,
  InvitationFeatureFlags,
  InvitationPage,
  InvitationPageSeed,
  InvitationProductTier,
  InvitationThemeKey,
} from '@/types/invitationPage';
import { sanitizeHeartIconPlaceholdersDeep } from '@/utils/textSanitizers';

import {
  firestoreEventRepository,
  resolveStoredEventBySlug,
} from './repositories/eventRepository';

export { buildServerTrustedMobileInvitationPageConfigForSave } from './invitationContentSavePolicy';

type BuiltInvitationPageRecord = {
  page: InvitationPage;
  dataSource: 'sample' | 'firestore';
  hasCustomConfig: boolean;
};

export type ServerInvitationPageSampleFallbackMode =
  | 'always'
  | 'when-firestore-unavailable'
  | 'never';

export interface ServerInvitationPageLookupOptions {
  includePrivate?: boolean;
  sampleFallbackMode?: ServerInvitationPageSampleFallbackMode;
}

export interface ServerEditableInvitationPageConfig {
  version: number;
  slug: string;
  config: InvitationPageSeed;
  published: boolean;
  defaultToPublic?: boolean;
  defaultTheme: InvitationThemeKey;
  productTier: InvitationProductTier;
  features: InvitationFeatureFlags;
  hasCustomConfig: boolean;
  dataSource: 'sample' | 'firestore';
  lastSavedAt: Date | null;
}

export interface ServerCreateInvitationPageDraftInput {
  seedSlug: string;
  slugBase: string;
  eventType?: EventTypeKey;
  groomName?: string;
  brideName?: string;
  published?: boolean;
  defaultToPublic?: boolean;
  defaultTheme?: InvitationThemeKey;
  productTier?: InvitationProductTier;
  initialDisplayPeriodMonths?: number;
}

export interface ServerCreateInvitationPageDraftResult {
  version: number;
  slug: string;
  config: InvitationPageSeed;
}

function buildSamplePage(pageSlug: string): InvitationPage | null {
  const eventSample = getEventSamplePageBySlug(pageSlug);
  if (eventSample) {
    return sanitizeHeartIconPlaceholdersDeep(eventSample);
  }

  const sample = getWeddingPageBySlug(pageSlug);
  if (!sample) {
    return null;
  }

  return sanitizeHeartIconPlaceholdersDeep(createInvitationPageFromSeed(sample));
}

function mergeDisplayPeriod(
  page: InvitationPage,
  period: DisplayPeriodRecord | null
): InvitationPage {
  if (!period) {
    return page;
  }

  return sanitizeHeartIconPlaceholdersDeep({
    ...page,
    displayPeriodEnabled: period.isActive,
    displayPeriodStart: period.startDate,
    displayPeriodEnd: period.endDate,
  });
}

function isPublicInvitationPage(
  page: InvitationPage,
  deletion?: EventDeletionMetadata | null
) {
  return getInvitationPublicAccessState({ ...page, deletion }).isPublic;
}

function canUseSampleFallback(
  mode: ServerInvitationPageSampleFallbackMode,
  firestoreAvailable: boolean
) {
  if (mode === 'never') {
    return false;
  }

  if (mode === 'when-firestore-unavailable') {
    return !firestoreAvailable;
  }

  return true;
}

function toEditableSeed(page: InvitationPage): InvitationPageSeed {
  const seed = { ...page } as Record<string, unknown>;
  delete seed.published;
  delete seed.displayPeriodEnabled;
  delete seed.displayPeriodStart;
  delete seed.displayPeriodEnd;
  return sanitizeHeartIconPlaceholdersDeep(seed as InvitationPageSeed);
}

function buildDraftConfigFromSeed(
  seed: InvitationPageSeed,
  overrides: {
    slug: string;
    eventType: EventTypeKey;
    groomName: string;
    brideName: string;
    productTier: InvitationProductTier;
    theme: InvitationThemeKey;
  }
) {
  const nextSeed = sanitizeHeartIconPlaceholdersDeep(
    JSON.parse(JSON.stringify(seed)) as InvitationPageSeed
  );
  const features = resolveInvitationFeatures(overrides.productTier);

  nextSeed.slug = overrides.slug;
  nextSeed.eventType = overrides.eventType;
  initializeDraftIntro(nextSeed);
  nextSeed.displayName = '';
  nextSeed.description = '';
  nextSeed.date = '';
  nextSeed.venue = '';
  nextSeed.productTier = overrides.productTier;
  nextSeed.features = features;
  nextSeed.groomName = overrides.groomName;
  nextSeed.brideName = overrides.brideName;
  nextSeed.couple.groom = {
    name: overrides.groomName,
    order: '',
    phone: '',
    father: {
      relation: '',
      name: '',
      phone: '',
    },
    mother: {
      relation: '',
      name: '',
      phone: '',
    },
  };
  nextSeed.couple.bride = {
    name: overrides.brideName,
    order: '',
    phone: '',
    father: {
      relation: '',
      name: '',
      phone: '',
    },
    mother: {
      relation: '',
      name: '',
      phone: '',
    },
  };
  nextSeed.weddingDateTime = {
    year: 0,
    month: 0,
    day: 0,
    hour: 0,
    minute: 0,
  };
  nextSeed.displayName = createInvitationPageDisplayName(
    overrides.groomName,
    overrides.brideName
  );
  nextSeed.description = `${overrides.groomName}님과 ${overrides.brideName}님의 모바일 청첩장입니다.`;
  nextSeed.date = '';
  nextSeed.venue = '';
  nextSeed.metadata.title = nextSeed.displayName;
  nextSeed.metadata.description = nextSeed.description;
  nextSeed.metadata.keywords = [overrides.groomName, overrides.brideName, '청첩장'];
  nextSeed.metadata.images = { wedding: '', favicon: '/favicon.ico', social: '', kakaoCard: '' };
  nextSeed.metadata.openGraph.title = nextSeed.displayName;
  nextSeed.metadata.openGraph.description = nextSeed.description;
  nextSeed.metadata.twitter.title = nextSeed.displayName;
  nextSeed.metadata.twitter.description = nextSeed.description;
  const { weddingCover, birthdayTheme, generalEventTheme, mapProviders, kakaoMap } = nextSeed.pageData ?? {};
  nextSeed.pageData = {
    ...(weddingCover && { weddingCover }),
    ...(birthdayTheme && { birthdayTheme }),
    ...(generalEventTheme && { generalEventTheme }),
    ...(mapProviders && { mapProviders }),
    subtitle: '',
    ceremonyTime: '',
    ceremonyAddress: '',
    ceremonyContact: '',
    ceremony: {
      time: '',
      location: '',
    },
    reception: {
      time: '',
      location: '',
    },
    galleryImages: [],
    greetingMessage: '',
    greetingAuthor: '',
    mapUrl: '',
    mapDescription: '',
    venueName: '',
    groom: {
      ...nextSeed.couple.groom,
    },
    bride: {
      ...nextSeed.couple.bride,
    },
    kakaoMap: {
      latitude: 0,
      longitude: 0,
      level: kakaoMap?.level ?? 3,
      markerTitle: '',
    },
    venueGuide: [],
    wreathGuide: [],
    giftInfo: {
      groomAccounts: [],
      brideAccounts: [],
      message: '',
    },
  };
  nextSeed.musicEnabled = false;
  nextSeed.musicCategoryId = '';
  nextSeed.musicTrackId = '';
  nextSeed.musicStoragePath = '';
  nextSeed.musicUrl = '';
  nextSeed.variants = buildInvitationVariants(overrides.slug, nextSeed.displayName, {
    availability: createInvitationVariantAvailability([overrides.theme as InvitationVariantKey]),
  });

  return withWeddingThemeAvailability(overrides.eventType === 'wedding'
    ? { ...nextSeed, weddingDesignAccess: 'six-designs' }
    : nextSeed);
}

// A paid order starts without customer data. Never inherit a sample's names,
// photos, optional sections or sharing text.
export function buildEmptySaleInvitation(slug: string): InvitationPageSeed {
  const productTier = DEFAULT_INVITATION_PRODUCT_TIER;
  const blank: InvitationPageSeed = {
    slug, eventType: 'wedding', weddingDesignAccess: 'six-designs',
    productTier, features: resolveInvitationFeatures(productTier),
    displayName: '', description: '', date: '', venue: '', groomName: '', brideName: '',
    couple: { groom: { name: '' }, bride: { name: '' } },
    weddingDateTime: { year: 0, month: 0, day: 0, hour: 0, minute: 0 },
    musicEnabled: false,
    metadata: {
      title: '', description: '', keywords: [],
      images: { wedding: '', favicon: '/favicon.ico', social: '', kakaoCard: '' },
      openGraph: { title: '', description: '' },
      twitter: { title: '', description: '' },
    },
    pageData: {
      greetingMessage: '', greetingAuthor: '',
      galleryImages: [], venueGuide: [], wreathGuide: [],
      giftInfo: { groomAccounts: [], brideAccounts: [], message: '' },
    },
    variants: buildInvitationVariants(slug, ''),
  };
  initializeDraftIntro(blank);
  return withWeddingThemeAvailability(blank);
}

async function isInvitationPageSlugTaken(pageSlug: string) {
  return firestoreEventRepository.isSlugTaken(pageSlug);
}

async function createUniqueInvitationPageSlug(slugBase: string) {
  const slugValidation = validateInvitationPageSlugBase(slugBase);
  if (!slugValidation.isValid) {
    throw new Error(getInvitationPageSlugValidationErrorMessage(slugValidation.reason));
  }

  const normalizedSlugBase = slugValidation.normalizedSlugBase;

  if (!(await isInvitationPageSlugTaken(normalizedSlugBase))) {
    return normalizedSlugBase;
  }

  let nextSlug = `${normalizedSlugBase}-${generateInvitationPageSlugSuffix()}`;

  while (await isInvitationPageSlugTaken(nextSlug)) {
    nextSlug = `${normalizedSlugBase}-${generateInvitationPageSlugSuffix()}`;
  }

  return nextSlug;
}

export type ServerInvitationPageSlugAvailability = {
  normalizedSlugBase: string;
  available: boolean;
  reason: InvitationPageSlugAvailabilityReason;
};

export async function getServerInvitationPageSlugAvailability(
  slugBase: string
): Promise<ServerInvitationPageSlugAvailability> {
  if (!firestoreEventRepository.isAvailable()) {
    throw new Error('Server Firestore is not available.');
  }

  const slugValidation = validateInvitationPageSlugBase(slugBase);
  if (!slugValidation.isValid) {
    return {
      normalizedSlugBase: slugValidation.normalizedSlugBase,
      available: false,
      reason: slugValidation.reason ?? 'invalid',
    };
  }

  const taken = await isInvitationPageSlugTaken(slugValidation.normalizedSlugBase);
  return {
    normalizedSlugBase: slugValidation.normalizedSlugBase,
    available: !taken,
    reason: taken ? 'taken' : 'ok',
  };
}

function buildInvitationPageRecord(
  pageSlug: string,
  configSeed: InvitationPageSeed | null,
  registryRecord: InvitationPageRegistryRecord | null,
  options: {
    includeImplicitSampleFallback?: boolean;
  } = {}
): BuiltInvitationPageRecord | null {
  const sample = getWeddingPageBySlug(pageSlug);
  const hasCustomConfig = registryRecord?.hasCustomConfig ?? Boolean(configSeed);
  const canUseSampleSource =
    Boolean(sample) &&
    (options.includeImplicitSampleFallback !== false || Boolean(registryRecord));
  const selectedSeed =
    hasCustomConfig && configSeed
      ? configSeed
      : configSeed && !sample
        ? configSeed
        : canUseSampleSource
          ? sample
          : null;

  if (!selectedSeed) {
    return null;
  }

  const page = sanitizeHeartIconPlaceholdersDeep(
    createInvitationPageFromSeed(selectedSeed, {
      published: registryRecord?.published ?? true,
    })
  );

  return {
    page,
    dataSource: hasCustomConfig && configSeed ? 'firestore' : 'sample',
    hasCustomConfig: hasCustomConfig && Boolean(configSeed),
  };
}

async function getDisplayPeriodByPageSlug(pageSlug: string) {
  return firestoreEventRepository.findDisplayPeriodBySlug(pageSlug);
}

export async function getServerInvitationPageDisplayPeriodSummary(pageSlug: string) {
  const displayPeriod = await getDisplayPeriodByPageSlug(pageSlug);

  return {
    enabled: displayPeriod?.isActive === true,
    startDate: displayPeriod?.startDate ?? null,
    endDate: displayPeriod?.endDate ?? null,
  };
}

async function getRegistryByPageSlug(pageSlug: string) {
  return firestoreEventRepository.findRegistryBySlug(pageSlug);
}

async function getConfigByPageSlug(pageSlug: string) {
  const record = await firestoreEventRepository.findContentBySlug(pageSlug);
  return record?.config ?? null;
}

async function upsertDisplayPeriodRecord(
  pageSlug: string,
  payload: {
    isActive: boolean;
    startDate: Date | null;
    endDate: Date | null;
  }
) {
  await firestoreEventRepository.upsertDisplayPeriodBySlug(pageSlug, payload);
}

async function loadServerInvitationPageBySlug(
  pageSlug: string,
  options: Required<ServerInvitationPageLookupOptions>
) {
  const firestoreAvailable = firestoreEventRepository.isAvailable();
  const eventSamplePage = getEventSamplePageBySlug(pageSlug);
  const shouldUseSampleFallback = canUseSampleFallback(
    options.sampleFallbackMode,
    firestoreAvailable
  );
  const samplePage = eventSamplePage
    ? sanitizeHeartIconPlaceholdersDeep(eventSamplePage)
    : shouldUseSampleFallback
      ? buildSamplePage(pageSlug)
      : null;

  if (!firestoreAvailable) {
    if (!samplePage) {
      return null;
    }

    return options.includePrivate || isPublicInvitationPage(samplePage) ? samplePage : null;
  }

  try {
    const [registryRecord, configSeed, displayPeriod, resolvedEvent] = await Promise.all([
      getRegistryByPageSlug(pageSlug),
      getConfigByPageSlug(pageSlug),
      getDisplayPeriodByPageSlug(pageSlug),
      resolveStoredEventBySlug(pageSlug),
    ]);

    const sourceRecord = buildInvitationPageRecord(pageSlug, configSeed, registryRecord, {
      includeImplicitSampleFallback: shouldUseSampleFallback,
    });
    const basePage = sourceRecord?.page ?? samplePage;

    if (!basePage) {
      return null;
    }

    const mergedPage = mergeDisplayPeriod(basePage, displayPeriod);
    if (resolvedEvent?.summary.billingAccessHeld) {
      return options.includePrivate ? { ...mergedPage, published: false } : null;
    }
    const accessState = getInvitationPublicAccessState({
      ...mergedPage,
      deletion: resolvedEvent?.summary.deletion,
    });
    if (accessState.reason === 'deleting') {
      return options.includePrivate
        ? { ...mergedPage, published: false }
        : null;
    }

    return options.includePrivate || accessState.isPublic ? mergedPage : null;
  } catch (error) {
    console.error('[invitationPageServerService] failed to load invitation page', error);
    if (!samplePage) {
      return null;
    }

    return options.includePrivate || isPublicInvitationPage(samplePage) ? samplePage : null;
  }
}

export async function getServerInvitationPageBySlug(
  pageSlug: string | null | undefined,
  options: ServerInvitationPageLookupOptions = {}
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  return loadServerInvitationPageBySlug(normalizedPageSlug, {
    includePrivate: options.includePrivate === true,
    sampleFallbackMode: options.sampleFallbackMode ?? 'always',
  });
}

export async function getServerEditableInvitationPageConfig(
  pageSlug: string
): Promise<ServerEditableInvitationPageConfig | null> {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  const fallbackConfig = getWeddingPageBySlug(normalizedPageSlug);
  const fallbackProductTier = normalizeInvitationProductTier(
    fallbackConfig?.productTier,
    DEFAULT_INVITATION_PRODUCT_TIER
  );
  const fallbackFeatures = resolveInvitationFeatures(
    fallbackProductTier,
    fallbackConfig?.features
  );

  if (!firestoreEventRepository.isAvailable()) {
    return fallbackConfig
      ? {
          slug: normalizedPageSlug,
          config: sanitizeHeartIconPlaceholdersDeep({
            ...fallbackConfig,
            eventType: normalizeEventTypeKey(fallbackConfig.eventType, DEFAULT_EVENT_TYPE),
          }),
          published: true,
          defaultTheme: DEFAULT_INVITATION_THEME,
          productTier: fallbackProductTier,
          features: fallbackFeatures,
          hasCustomConfig: false,
          dataSource: 'sample',
          lastSavedAt: null,
          version: 0,
        }
      : null;
  }

  const editableRecord = await firestoreEventRepository.findEditableBySlug(normalizedPageSlug);
  const registryRecord = editableRecord?.registry ?? null;
  const contentRecord = editableRecord?.content ?? null;

  const configSeed = contentRecord?.config ?? null;
  const sourceRecord = buildInvitationPageRecord(
    normalizedPageSlug,
    configSeed,
    registryRecord
  );

  if (!sourceRecord) {
    return null;
  }

  const editableConfig =
    sourceRecord.hasCustomConfig && configSeed
      ? sanitizeHeartIconPlaceholdersDeep(configSeed)
      : fallbackConfig ?? toEditableSeed(sourceRecord.page);
  const productTier = normalizeInvitationProductTier(
    editableConfig.productTier,
    DEFAULT_INVITATION_PRODUCT_TIER
  );
  const features = resolveInvitationFeatures(productTier, editableConfig.features);

  return {
    slug: normalizedPageSlug,
    config: {
      ...editableConfig,
      eventType: normalizeEventTypeKey(editableConfig.eventType,
        normalizeEventTypeKey(sourceRecord.page.eventType, DEFAULT_EVENT_TYPE)),
    },
    published: sourceRecord.page.published,
    ...(editableRecord?.defaultToPublic && { defaultToPublic: true }),
    defaultTheme: registryRecord?.defaultTheme ?? DEFAULT_INVITATION_THEME,
    productTier,
    features,
    hasCustomConfig: sourceRecord.hasCustomConfig,
    dataSource: sourceRecord.dataSource,
    lastSavedAt: contentRecord?.updatedAt ?? null,
    version: contentRecord?.version ?? 0,
  };
}

export async function saveServerInvitationPageConfig(
  config: InvitationPageSeed,
  options: {
    expectedVersion?: number;
    published?: boolean;
    defaultTheme?: InvitationThemeKey;
    customerOwnerUid?: string;
    requestPublicationReview?: boolean;
    requireSeparatePublicationReview?: boolean;
    allowFirstPublication?: boolean;
  } = {}
) {
  const fallbackTheme = options.defaultTheme
    ? normalizeInvitationTheme(options.defaultTheme)
    : resolveAvailableInvitationVariant(config.variants, DEFAULT_INVITATION_THEME) ??
      DEFAULT_INVITATION_THEME;

  const normalizedConfig = mergeInvitationPageSeed(
    getWeddingPageBySlug(config.slug),
    config as unknown as Record<string, unknown>,
    config.slug,
    {
      fallbackTheme,
    }
  );

  if (!normalizedConfig) {
    if (options.published === true || options.requestPublicationReview) {
      assertInvitationReadyForPublication(config);
    }
    throw Object.assign(new Error('초대 페이지 구성이 잘못되었습니다.'), { status: 400 });
  }

  if (!firestoreEventRepository.isAvailable()) {
    throw new Error('데이터 저장소 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  const now = new Date();
  const version = await firestoreEventRepository.saveContentBySlug({
    slug: normalizedConfig.slug,
    config: normalizedConfig,
    updatedAt: now,
    expectedVersion: requireInvitationContentVersion(options.expectedVersion),
    published: options.published,
    defaultTheme: options.defaultTheme,
    customerOwnerUid: options.customerOwnerUid,
    requestPublicationReview: options.requestPublicationReview,
    requireSeparatePublicationReview: options.requireSeparatePublicationReview,
    allowFirstPublication: options.allowFirstPublication,
    publicationConfig: config,
  });

  return { version, config: normalizedConfig };
}

export async function createServerInvitationPageDraftFromSeed(
  input: ServerCreateInvitationPageDraftInput
): Promise<ServerCreateInvitationPageDraftResult> {
  if (!firestoreEventRepository.isAvailable()) {
    throw new Error('Server Firestore is not available.');
  }

  const seed =
    getWeddingPageBySlug(input.seedSlug) ?? getAllWeddingPageSeeds()[0] ?? null;
  if (!seed) {
    throw new Error('Invitation page seed was not found.');
  }

  const groomName = (input.groomName ?? seed.couple.groom.name ?? seed.groomName).trim();
  const brideName = (input.brideName ?? seed.couple.bride.name ?? seed.brideName).trim();

  if (!groomName || !brideName) {
    throw new Error('Groom and bride names are required.');
  }

  const slug = await createUniqueInvitationPageSlug(input.slugBase);
  const eventType = normalizeEventTypeKey(input.eventType, DEFAULT_EVENT_TYPE);
  const defaultTheme = resolveInvitationCreationTheme(eventType, normalizeInvitationTheme(input.defaultTheme));
  const config = buildDraftConfigFromSeed(seed, {
    slug,
    eventType,
    groomName,
    brideName,
    productTier: DEFAULT_INVITATION_PRODUCT_TIER,
    theme: defaultTheme,
  });
  const now = new Date();
  const version = await firestoreEventRepository.saveContentBySlug({
    slug,
    config,
    expectedVersion: 0,
    published: input.published ?? false,
    defaultToPublic: input.defaultToPublic,
    defaultTheme,
    seedSourceSlug: seed.slug,
    createdAt: now,
    updatedAt: now,
  });

  const initialDisplayPeriodMonths =
    typeof input.initialDisplayPeriodMonths === 'number' &&
    Number.isFinite(input.initialDisplayPeriodMonths)
      ? Math.floor(input.initialDisplayPeriodMonths)
      : INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS;

  if (initialDisplayPeriodMonths > 0) {
    const displayPeriodStart = new Date(now);
    const displayPeriodEnd = getInvitationDisplayPeriodEnd(now, initialDisplayPeriodMonths);

    await upsertDisplayPeriodRecord(slug, {
      isActive: true,
      startDate: displayPeriodStart,
      endDate: displayPeriodEnd,
    });
  }

  return {
    version,
    slug,
    config,
  };
}

export async function restoreServerInvitationPageConfig(
  pageSlug: string,
  options: {
    published?: boolean;
    defaultTheme?: InvitationThemeKey;
  } = {}
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  const sample = normalizedPageSlug ? getWeddingPageBySlug(normalizedPageSlug) : null;
  if (!normalizedPageSlug || !sample) {
    throw new Error('해당 페이지 주소를 찾을 수 없습니다.');
  }

  await firestoreEventRepository.setPublicationBySlug(normalizedPageSlug, {
    defaultTheme: options.defaultTheme,
    sample,
    restoreSample: true,
  });
}

export async function setServerInvitationPagePublished(
  pageSlug: string,
  published: boolean,
  options: {
    defaultTheme?: InvitationThemeKey;
    expectedVersion?: number;
    expectedReviewRequestedAt?: string;
    settings?: AdminEventSettings;
    requireReviewMatch?: boolean;
    allowFirstPublication?: boolean;
  } = {}
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('올바른 페이지 주소가 필요합니다.');
  }

  await firestoreEventRepository.setPublicationBySlug(normalizedPageSlug, {
    ...options,
    published,
    sample: getEventSamplePageBySlug(normalizedPageSlug) ?? getWeddingPageBySlug(normalizedPageSlug),
  });
}

export async function setServerInvitationPageVariantAvailability(
  pageSlug: string,
  variantKey: InvitationVariantKey,
  available: boolean,
  options: {
    defaultTheme?: InvitationThemeKey;
  } = {}
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('올바른 페이지 주소가 필요합니다.');
  }

  const editableConfig = await getServerEditableInvitationPageConfig(normalizedPageSlug);

  if (!editableConfig) {
    throw new Error('해당 페이지 주소를 찾을 수 없습니다.');
  }

  const baseConfig = sanitizeHeartIconPlaceholdersDeep(
    JSON.parse(JSON.stringify(editableConfig.config)) as InvitationPageSeed
  );
  const supportedVariants = buildInvitationVariants(
    normalizedPageSlug,
    baseConfig.displayName,
    {
      availability: createInvitationVariantAvailability([]),
    }
  );

  const nextVariants = INVITATION_VARIANT_KEYS.reduce<InvitationPageSeed['variants']>(
    (variants, key) => {
      const builtVariant = supportedVariants[key];
      if (!builtVariant) {
        return variants;
      }

      const sourceVariant = baseConfig.variants?.[key];
      const nextAvailable =
        key === variantKey ? available : sourceVariant?.available === true;

      if (!sourceVariant && !nextAvailable) {
        return variants;
      }

      variants[key] = {
        ...builtVariant,
        ...(sourceVariant ?? {}),
        available: nextAvailable,
        path: builtVariant.path,
        displayName: readString(sourceVariant?.displayName, builtVariant.displayName),
      };

      return variants;
    },
    {}
  );

  if (getAvailableInvitationVariantKeys(nextVariants).length === 0) {
    const fallbackTheme = normalizeInvitationTheme(
      options.defaultTheme,
      editableConfig.defaultTheme
    );
    const fallbackVariant = supportedVariants[fallbackTheme];

    if (fallbackVariant) {
      nextVariants[fallbackTheme] = {
        ...fallbackVariant,
        available: true,
      };
    }
  }

  await saveServerInvitationPageConfig(
    {
      ...baseConfig,
      slug: normalizedPageSlug,
      variants: nextVariants,
    },
    {
      expectedVersion: editableConfig.version,
      defaultTheme: options.defaultTheme ?? editableConfig.defaultTheme,
    }
  );
}

export async function extendServerInvitationPageDisplayPeriod(
  pageSlug: string,
  months = 1
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('Page slug is required.');
  }

  const normalizedMonths =
    Number.isFinite(months) && Math.trunc(months) > 0 ? Math.trunc(months) : 1;
  const currentDisplayPeriod = await getDisplayPeriodByPageSlug(normalizedPageSlug);

  if (!currentDisplayPeriod?.startDate || !currentDisplayPeriod?.endDate) {
    throw new Error('Display period is not configured.');
  }

  const nextStartDate = new Date(currentDisplayPeriod.startDate);
  const nextEndDate = new Date(currentDisplayPeriod.endDate);
  nextEndDate.setMonth(nextEndDate.getMonth() + normalizedMonths);

  await upsertDisplayPeriodRecord(normalizedPageSlug, {
    isActive: true,
    startDate: nextStartDate,
    endDate: nextEndDate,
  });

  return {
    startDate: nextStartDate,
    endDate: nextEndDate,
  };
}

export async function setServerInvitationPageDisplayPeriod(
  pageSlug: string,
  payload: {
    enabled: boolean;
    startDate: Date | null;
    endDate: Date | null;
  }
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    throw new Error('Page slug is required.');
  }

  const editableConfig = await getServerEditableInvitationPageConfig(normalizedPageSlug);
  if (!editableConfig) {
    throw new Error('Invitation page was not found.');
  }

  if (payload.enabled && (!payload.startDate || !payload.endDate)) {
    throw new Error('Display period dates are required.');
  }

  await upsertDisplayPeriodRecord(normalizedPageSlug, {
    isActive: payload.enabled,
    startDate: payload.startDate,
    endDate: payload.endDate,
  });

  return {
    enabled: payload.enabled,
    startDate: payload.enabled ? payload.startDate : null,
    endDate: payload.enabled ? payload.endDate : null,
  };
}

export async function getServerInvitationPageDefaultThemeBySlug(
  pageSlug: string | null | undefined
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return DEFAULT_INVITATION_THEME;
  }

  const samplePage = buildSamplePage(normalizedPageSlug);
  const sampleDefaultTheme = samplePage
    ? getAvailableInvitationVariantKeys(samplePage.variants)[0]
    : null;
  if (sampleDefaultTheme && !firestoreEventRepository.isAvailable()) {
    return sampleDefaultTheme;
  }

  try {
    const registryRecord = await getRegistryByPageSlug(normalizedPageSlug);
    return registryRecord?.defaultTheme ?? sampleDefaultTheme ?? DEFAULT_INVITATION_THEME;
  } catch (error) {
    console.error(
      '[invitationPageServerService] failed to load invitation default theme',
      error
    );
    return DEFAULT_INVITATION_THEME;
  }
}

export async function getServerInvitationPageEventTypeBySlug(
  pageSlug: string | null | undefined
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return DEFAULT_EVENT_TYPE;
  }

  const samplePage = buildSamplePage(normalizedPageSlug);
  if (samplePage?.eventType) {
    return normalizeEventTypeKey(samplePage.eventType, DEFAULT_EVENT_TYPE);
  }

  try {
    const resolvedEvent = await resolveStoredEventBySlug(normalizedPageSlug);
    return normalizeEventTypeKey(resolvedEvent?.summary.eventType, DEFAULT_EVENT_TYPE);
  } catch (error) {
    console.error(
      '[invitationPageServerService] failed to load invitation event type',
      error
    );
    return DEFAULT_EVENT_TYPE;
  }
}

export async function getServerInvitationPageSampleBySlug(
  pageSlug: string | null | undefined
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return null;
  }

  return (
    getEventSamplePageBySlug(normalizedPageSlug) ??
    getWeddingPageBySlug(normalizedPageSlug) ??
    null
  );
}

export async function getServerInvitationPageOrSampleSeed(
  pageSlug: string | null | undefined
) {
  const normalizedPageSlug = normalizeInvitationPageSlugInput(pageSlug);
  if (!normalizedPageSlug) {
    return {
      page: null,
      sample: null,
    };
  }

  const page = await getServerInvitationPageBySlug(normalizedPageSlug);
  const sample = getWeddingPageBySlug(normalizedPageSlug);

  return {
    page,
    sample,
  };
}

export function isKnownInvitationPageSample(pageSlug: string): pageSlug is WeddingPageConfig['slug'] {
  return Boolean(getWeddingPageBySlug(pageSlug));
}
