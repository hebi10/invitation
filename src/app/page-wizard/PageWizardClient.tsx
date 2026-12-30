'use client';

import { DEMO_EXPERIENCE_IMAGE_OPTIONS } from '@/config/demoExperienceSeeds';

import WeddingWizardPreview from './WeddingWizardPreview';
import ShareCardPreview from './steps/ShareCardPreview';
import WeddingScheduleTabs, { type WeddingScheduleTab } from './steps/WeddingScheduleTabs';
import { buildCustomerInvitationPreviewPath } from '@/lib/customerInvitationWorkspace';
import WizardCustomerConnection from './WizardCustomerConnection';
import IntroCatalogSettings from './steps/IntroCatalogSettings';
import type { SavedWeddingIntro, WeddingIntroControls } from './steps/IntroSettings';
import { parseInvitationIntroChoice, type InvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import { initializeDraftIntro } from '@/lib/invitationIntroSavePolicy';
import { createWizardMutationGuard } from './wizardImageUploadState';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import FirebaseAuthLoginCard from '@/app/_components/FirebaseAuthLoginCard';
import CustomerEmailVerificationGate from './CustomerEmailVerificationGate';
import {
  cloneConfig,
  getWizardEditorConfig,
  normalizeFormConfig,
  updateWizardEditorConfig,
} from '@/app/page-wizard/pageWizardEditorUtils';
import { useAdmin } from '@/contexts';
import { buildAppRoutes, type AppRoutes } from '@/lib/demoExperienceRoutes';
import { getAdminWizardReturnHref, withAdminWizardReturnTo } from '@/lib/adminWizardNavigation';
import {
  appQueryKeys,
  THIRTY_MINUTES_MS,
} from '@/lib/appQuery';
import {
  DEFAULT_EVENT_TYPE,
  getEventTypeMeta,
  normalizeEventTypeKey,
  type EventTypeKey,
} from '@/lib/eventTypes';
import {
  normalizeInvitationProductTier,
  resolveInvitationFeatures,
} from '@/lib/invitationProducts';
import { setInvitationMusicLibrary } from '@/lib/musicLibrary';
import { toUserFacingKoreanErrorMessage } from '@/lib/userFacingErrorMessage';
import type { InvitationPublicAccessState } from '@/lib/invitationPublicAccess';
import { getStorageDownloadUrl } from '@/services/imageService';
import { searchKakaoLocalAddress } from '@/services/kakaoLocalService';
import { getInvitationMusicLibraryFromStorage } from '@/services/musicService';
import {
  getCustomerEditableInvitationPageState,
  listOwnedCustomerEvents,
  type CustomerOwnedEventSummary,
} from '@/services/customerEventService';
import {
  type EditableInvitationPageConfig,
  getEditableInvitationPageConfig,
  getInvitationPageSeedTemplates,
  normalizeInvitationPageSlugBase,
} from '@/services/invitationPageService';
import { toDate } from '@/lib/invitationPageNormalization';
import type {
  InvitationPageSeed,
  InvitationThemeKey,
} from '@/types/invitationPage';
import { buildKakaoMapSearchUrl } from '@/utils/kakaoMaps';

import PageWizardStepPreview from './PageWizardStepPreview';
import PageWizardWorkspace from './PageWizardWorkspace';
import { revealWizardStep } from './pageWizardFocus';
import { createWizardFormActions } from './pageWizardFormActions';
import { useImageUpload } from './hooks/useImageUpload';
import { useWizardDerivedState } from './hooks/useWizardDerivedState';
import { useWizardMediaDisplay } from './hooks/useWizardMediaDisplay';
import { useWizardNavigation } from './hooks/useWizardNavigation';
import { useWizardPersistence } from './hooks/useWizardPersistence';
import { useWizardPreviewState } from './hooks/useWizardPreviewState';
import { useWizardValidation } from './hooks/useWizardValidation';
import { useWizardVisibilityState } from './hooks/useWizardVisibilityState';
import styles from './page.module.css';
import {
  composeGreetingAuthor,
  createInitialWizardConfig,
  type WizardStepKey,
} from './pageWizardData';
import {
  buildOwnedEventSampleEditableConfig,
  buildSlugFromEnglishNames,
  composeAutoGreetingMessage,
  deriveEnglishNamesFromSlug,
} from './pageWizardClientUtils';
import { getWizardCopy } from './pageWizardCopy';
import {
  getDefaultThemeForEventType,
  isThemeSelectableForEventType,
} from './pageWizardEventConfig';
import { resolveWeddingRouteTheme } from '@/lib/weddingThemePolicy';
import { getPageWizardPresentation } from './pageWizardPresentation';
import {
  buildWizardSections,
  getWizardSectionValidation,
} from './pageWizardSections';
import {
  markWizardStepInteraction,
  resolveWizardSelectionInteraction,
  resolveWizardSaveStatus,
} from './pageWizardWorkspaceState';
import {
  demoExperienceWizardPersistenceGateway,
  productionWizardPersistenceGateway,
  type WizardPersistenceGateway,
} from './wizardPersistenceGateway';
import {
  getNoticeClassName,
  type MusicPreviewState,
  type NoticeState,
  type NoticeSource,
  type UploadFieldKind,
} from './pageWizardShared';
import {
  BasicStep,
  BirthdayBasicStep,
  BirthdayGreetingStep,
  BirthdayScheduleStep,
  BirthdayThemeStep,
  ExtraStep,
  FinalStep,
  GreetingStep,
  ImagesStep,
  MusicStep,
  EventTypeStep,
  ScheduleStep,
  SlugStep,
  ThemeStep,
  VenueStep,
} from './steps';

const DEFAULT_SEED_SLUG = getInvitationPageSeedTemplates()[0]?.seedSlug ?? null;
const IS_DEV_NOTICE_MODE = process.env.NODE_ENV !== 'production';

interface PageWizardClientProps {
  initialSlug: string | null;
  setupOnly?: boolean;
  forcedEventType?: EventTypeKey;
  gateway?: WizardPersistenceGateway;
  routes?: AppRoutes;
  experience?: boolean;
}

type ExistingWizardLoadState =
  | {
      status: 'ready';
      editableConfig: EditableInvitationPageConfig;
      version: number | null;
      publicAccess?: InvitationPublicAccessState;
    }
  | {
      status: 'claim';
    }
  | {
      status: 'blocked';
      message: string;
    };

export default function PageWizardClient({
  initialSlug,
  setupOnly = !initialSlug,
  forcedEventType,
  gateway: gatewayOverride,
  routes: routesOverride,
  experience = false,
}: PageWizardClientProps) {
  const gateway = gatewayOverride ??
    (experience
      ? demoExperienceWizardPersistenceGateway
      : productionWizardPersistenceGateway);
  const routes = routesOverride ?? buildAppRoutes(experience ? 'experience' : 'production');
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedEventType = normalizeEventTypeKey(
    forcedEventType ?? searchParams?.get('eventType'),
    DEFAULT_EVENT_TYPE
  );
  const isEventTypeFixed = Boolean(forcedEventType);
  const queryClient = useQueryClient();
  const { authUser, isAdminLoading, isAdminLoggedIn, isLoggedIn } = useAdmin();
  const requiresEmailVerification =
    !experience && isLoggedIn && !isAdminLoggedIn && authUser?.emailVerified !== true;

  const [sourceForm, setFormState] = useState<InvitationPageSeed | null>(null);
  const [storedConfig, setStoredConfig] = useState<InvitationPageSeed | null>(null);
  const [savedWeddingIntro, setSavedWeddingIntro] = useState<SavedWeddingIntro | null>(null);
  const normalizeStoredConfig = useCallback((config: InvitationPageSeed) => {
    const { weddingIntro, introPresetId, introStyle } = config;
    setSavedWeddingIntro((config.eventType ?? 'wedding') === 'wedding' ? { weddingIntro, introPresetId, introStyle } : null);
    setStoredConfig((config.eventType ?? 'wedding') === 'wedding' && config.pageData?.themeOverrides?.simple ? config : null);
    return normalizeFormConfig(config);
  }, []);
  const formState = useMemo(() => sourceForm && getWizardEditorConfig(sourceForm), [sourceForm]);
  const formStateRef = useRef<InvitationPageSeed | null>(null);
  formStateRef.current = sourceForm;
  const [eventType, setEventType] = useState<EventTypeKey>(requestedEventType);
  const [defaultTheme, setDefaultTheme] = useState<InvitationThemeKey>(
    getDefaultThemeForEventType(requestedEventType)
  );
  const [interactedStepKeys, setInteractedStepKeys] = useState<Set<WizardStepKey>>(
    () => new Set()
  );
  const {
    published,
    persistedPublished,
    setPersistedPublished,
    setPublished,
    applyPublishedState,
    resetPublishedState,
  } = useWizardVisibilityState(false);
  const [persistedSlug, setPersistedSlug] = useState<string | null>(initialSlug);
  const [persistedVersion, setPersistedVersion] = useState<number | null>(null);
  const [hasVersionConflict, setHasVersionConflict] = useState(false);
  const [slugInput, setSlugInput] = useState(initialSlug ?? '');
  const [hasManualSlugOverride, setHasManualSlugOverride] = useState(
    Boolean(initialSlug?.trim())
  );
  const [groomEnglishName, setGroomEnglishName] = useState('');
  const [brideEnglishName, setBrideEnglishName] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [savedIntroPresetId, setSavedIntroPresetId] = useState<InvitationIntroChoice | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const reloadInFlightRef = useRef(false);
  const loadedEditorIdentityRef = useRef<string | null>(null);
  const editorIdentity = JSON.stringify([initialSlug, authUser?.uid, isAdminLoggedIn, experience, requestedEventType]);
  const mutationGuard = useRef(createWizardMutationGuard()).current;
  const [uploadingField, setUploadingField] = useState<UploadFieldKind | null>(null);
  useEffect(() => {
    if (!hasUnsavedChanges && !uploadingField) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, uploadingField]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isConnectingCustomer, setIsConnectingCustomer] = useState(false);
  const [isSearchingVenueAddress, setIsSearchingVenueAddress] = useState(false);
  const [requiresOwnershipClaim, setRequiresOwnershipClaim] = useState(false);
  const [accessErrorMessage, setAccessErrorMessage] = useState<string | null>(null);
  const [scheduleTab, setScheduleTab] = useState<WeddingScheduleTab>('primary');
  const [activeStepKey, setActiveStepKey] = useState<WizardStepKey>(
    setupOnly
      ? (isEventTypeFixed ? (requestedEventType === 'wedding' ? 'slug' : 'theme') : 'eventType')
      : 'basic'
  );
  const {
    openChoicePanel,
    setOpenChoicePanel,
    toggleChoicePanel,
  } = useWizardPreviewState();
  const [previewStepKey, setPreviewStepKey] = useState<WizardStepKey | null>(null);
  const [musicPreviewState, setMusicPreviewState] = useState<MusicPreviewState>('idle');
  const wizardCopy = getWizardCopy(eventType);

  const coverUploadInputRef = useRef<HTMLInputElement | null>(null);
  const sharePreviewUploadInputRef = useRef<HTMLInputElement | null>(null);
  const kakaoCardUploadInputRef = useRef<HTMLInputElement | null>(null);
  const galleryUploadInputRef = useRef<HTMLInputElement | null>(null);

  const canCreateNew = isAdminLoggedIn;
  const canOpenExistingWizard = Boolean(initialSlug && isLoggedIn && !requiresEmailVerification);
  const canUploadImages =
    !experience && !requiresEmailVerification && (isAdminLoggedIn || Boolean(initialSlug && isLoggedIn));
  const wizardPresentation = getPageWizardPresentation(eventType);
  const pageClassName = styles.page;
  const ownedEventsQuery = useQuery<CustomerOwnedEventSummary[]>({
    queryKey: appQueryKeys.ownedCustomerEvents(authUser?.uid ?? null),
    enabled:
      Boolean(initialSlug) &&
      !isAdminLoading &&
      isLoggedIn &&
      !requiresEmailVerification &&
      !isAdminLoggedIn &&
      !experience &&
      Boolean(authUser?.uid),
    queryFn: async () => listOwnedCustomerEvents(authUser?.uid ?? ''),
    staleTime: 0,
    gcTime: THIRTY_MINUTES_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  const ownedEventForInitialSlug = useMemo(() => {
    const normalizedInitialSlug = initialSlug
      ? normalizeInvitationPageSlugBase(initialSlug)
      : '';
    if (!normalizedInitialSlug) {
      return null;
    }

    return (
      (ownedEventsQuery.data ?? []).find((event) => {
        return normalizeInvitationPageSlugBase(event.slug) === normalizedInitialSlug;
      }) ?? null
    );
  }, [initialSlug, ownedEventsQuery.data]);
  const ownedEventFallbackEditableConfig = useMemo(
    () =>
      ownedEventForInitialSlug
        ? buildOwnedEventSampleEditableConfig(ownedEventForInitialSlug)
        : null,
    [ownedEventForInitialSlug]
  );
  const isOwnedEventsCheckPendingForInitialSlug = Boolean(
    initialSlug &&
      !isAdminLoading &&
      !isAdminLoggedIn &&
      isLoggedIn &&
      !requiresEmailVerification &&
      authUser?.uid &&
      !ownedEventForInitialSlug &&
      !ownedEventsQuery.isError &&
      (ownedEventsQuery.isPending || ownedEventsQuery.isFetching)
  );
  const wizardLoadQuery = useQuery<ExistingWizardLoadState>({
    queryKey: [
      'page-wizard-existing',
      initialSlug,
      authUser?.uid ?? null,
      isAdminLoggedIn,
      isLoggedIn,
    ],
    enabled:
      Boolean(initialSlug) &&
      !isAdminLoading &&
      !requiresEmailVerification &&
      (isAdminLoggedIn || isLoggedIn),
    queryFn: async () => {
      if (!initialSlug) {
        throw new Error('기존 청첩장 slug가 없습니다.');
      }

      if (experience) {
        const editable = await gateway.loadEditable(initialSlug, isAdminLoggedIn);
        return {
          status: 'ready',
          editableConfig: editable,
          version: editable.version,
        } satisfies ExistingWizardLoadState;
      }

      let rawEditableConfig: EditableInvitationPageConfig | null = null;
      let publicAccess: InvitationPublicAccessState | undefined;
      if (isAdminLoggedIn) {
        rawEditableConfig = await getEditableInvitationPageConfig(initialSlug);
        publicAccess = rawEditableConfig?.publicAccess;
      } else {
        const loadOwnedEventFallback = async () => {
          if (!authUser?.uid) {
            return null;
          }

          const ownedEvents = await listOwnedCustomerEvents(authUser.uid);
          const normalizedInitialSlug = normalizeInvitationPageSlugBase(initialSlug);
          const ownedEvent = ownedEvents.find((event) => {
            return normalizeInvitationPageSlugBase(event.slug) === normalizedInitialSlug;
          });

          return ownedEvent ? buildOwnedEventSampleEditableConfig(ownedEvent) : null;
        };
        const customerState = await getCustomerEditableInvitationPageState(initialSlug);
        if (customerState.status === 'ready') publicAccess = customerState.summary.publicAccess;
        if (customerState.status === 'blocked') {
          return {
            status: 'blocked',
            message: customerState.message,
          } satisfies ExistingWizardLoadState;
        }

        if (customerState.status !== 'ready') {
          const sampleEditableConfig = await loadOwnedEventFallback();
          if (sampleEditableConfig) {
            rawEditableConfig = sampleEditableConfig;
          } else {
            return { status: 'claim' } satisfies ExistingWizardLoadState;
          }
        } else {
          rawEditableConfig = customerState.editableConfig;
        }

        if (!rawEditableConfig) {
          const sampleEditableConfig = await loadOwnedEventFallback();
          if (sampleEditableConfig) {
            rawEditableConfig = sampleEditableConfig;
          }
        }

        if (!rawEditableConfig) {
          return { status: 'claim' } satisfies ExistingWizardLoadState;
        }
      }

      const editableConfig = rawEditableConfig;

      if (!editableConfig) {
        return { status: 'claim' } satisfies ExistingWizardLoadState;
      }

      return {
        status: 'ready',
        editableConfig,
        version: editableConfig.version,
        publicAccess,
      } satisfies ExistingWizardLoadState;
    },
    staleTime: 0,
    gcTime: THIRTY_MINUTES_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  const {
    wizardSteps,
    previewFormState,
    autoGeneratedSlug,
    normalizedSlugInput,
    resolvedPersistedSlug,
    previewSlug,
    maxGalleryImages,
    slugStepState,
    currentWeddingSummary,
  } = useWizardDerivedState({
    activeEventType: eventType,
    brideEnglishName,
    formState,
    groomEnglishName,
    includeEventTypeStep: !isEventTypeFixed,
    canManageSetup: isAdminLoggedIn && setupOnly,
    setupOnly,
    initialSlug,
    persistedSlug,
    slugInput,
  });
  const wizardMedia = useWizardMediaDisplay(
    previewFormState, resolvedPersistedSlug ?? '', !experience && isLoggedIn && !isAdminLoading ? authUser?.uid ?? '' : '',
  );
  const wizardSections = useMemo(
    () => buildWizardSections(wizardSteps, eventType),
    [wizardSteps, eventType]
  );
  const { getValidationForStep, finalReviewSummary } = useWizardValidation({
    experience,
    activeStepKey,
    defaultTheme,
    previewFormState,
    slugStepState,
    steps: wizardSteps,
  });

  const resolveErrorNoticeMessage = useCallback(
    (error: unknown, fallback?: string) => {
      const userFacingMessage = toUserFacingKoreanErrorMessage(error, fallback);

      if (!IS_DEV_NOTICE_MODE) {
        return userFacingMessage;
      }

      const rawMessage =
        error instanceof Error
          ? error.message.trim()
          : typeof error === 'string'
            ? error.trim()
            : '';

      if (!rawMessage || rawMessage === userFacingMessage) {
        return userFacingMessage;
      }

      return `${userFacingMessage} (원본: ${rawMessage})`;
    },
    []
  );

  const showNotice = useCallback((
    tone: 'success' | 'error' | 'neutral',
    message: string,
    source: NoticeSource = 'general'
  ) => {
    const nextMessage =
      tone === 'error' ? resolveErrorNoticeMessage(message) : message;

    setNotice({ tone, message: nextMessage, source });
  }, [resolveErrorNoticeMessage]);

  const showErrorNotice = useCallback(
    (
      error: unknown,
      fallback?: string,
      source: NoticeSource = 'general'
    ) => {
      setNotice({
        tone: 'error',
        message: resolveErrorNoticeMessage(error, fallback),
        source,
      });
    },
    [resolveErrorNoticeMessage]
  );

  const applyLoadedEditableConfig = useCallback(
    (editableConfig: EditableInvitationPageConfig, version: number | null = null) => {
      const nextConfig = normalizeStoredConfig(editableConfig.config);
      const nextEventType = normalizeEventTypeKey(
        editableConfig.config.eventType,
        DEFAULT_EVENT_TYPE
      );

      setFormState(nextConfig);
      setSavedIntroPresetId(parseInvitationIntroChoice(nextConfig.introPresetId));
      setEventType(nextEventType);
      setInteractedStepKeys(new Set());
      setPersistedSlug(initialSlug);
      setSlugInput(initialSlug ?? editableConfig.slug);
      setHasManualSlugOverride(true);
      applyPublishedState(editableConfig.published);
      const nextDefaultTheme =
        editableConfig.defaultTheme ?? getDefaultThemeForEventType(nextEventType);
      setDefaultTheme(
        nextEventType === 'wedding'
          ? resolveWeddingRouteTheme(nextConfig, null, editableConfig.defaultTheme) ?? nextDefaultTheme
          : isThemeSelectableForEventType(nextEventType, nextDefaultTheme)
            ? nextDefaultTheme
            : getDefaultThemeForEventType(nextEventType)
      );
      setLastSavedAt(toDate(editableConfig.lastSavedAt));
      setHasUnsavedChanges(false);
      setPersistedVersion(version ?? editableConfig.version);
      setHasVersionConflict(false);
      setRequiresOwnershipClaim(false);
      setAccessErrorMessage(null);
    },
    [applyPublishedState, initialSlug, normalizeStoredConfig]
  );

  useEffect(() => {
    if (
      !initialSlug ||
      !ownedEventFallbackEditableConfig ||
      isAdminLoading ||
      requiresEmailVerification ||
      !isLoggedIn
    ) {
      return;
    }

    if (formState && !requiresOwnershipClaim) {
      return;
    }

    queryClient.setQueryData(
      [
        'page-wizard-existing',
        initialSlug,
        authUser?.uid ?? null,
        isAdminLoggedIn,
        isLoggedIn,
      ],
      {
        status: 'ready',
        editableConfig: ownedEventFallbackEditableConfig,
        version: ownedEventFallbackEditableConfig.version,
      } satisfies ExistingWizardLoadState
    );
    applyLoadedEditableConfig(ownedEventFallbackEditableConfig);
    setIsLoading(false);
    setRequiresOwnershipClaim(false);
    setAccessErrorMessage(null);
  }, [
    applyLoadedEditableConfig,
    authUser?.uid,
    formState,
    initialSlug,
    isAdminLoading,
    isAdminLoggedIn,
    isLoggedIn,
    ownedEventFallbackEditableConfig,
    requiresEmailVerification,
    queryClient,
    requiresOwnershipClaim,
  ]);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  /* State updaters */

  const updateForm = useCallback((updater: (draft: InvitationPageSeed) => void) => {
    const current = formStateRef.current;
    if (!current) {
      return;
    }

    const next = updateWizardEditorConfig(current, updater);
    if (next === current) return;
    formStateRef.current = next;
    setFormState(next);
    setHasUnsavedChanges(true);
  }, []);

  const moveToStep = useCallback((stepKey: WizardStepKey) => {
    if (!wizardSteps.some((step) => step.key === stepKey)) {
      return;
    }

    if (stepKey === 'schedule') setScheduleTab('primary');
    setActiveStepKey(stepKey);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        revealWizardStep(stepKey);
      });
    }
  }, [wizardSteps]);

  const handleGroomEnglishNameChange = useCallback(
    (value: string) => {
      setHasUnsavedChanges(true);
      setGroomEnglishName(value);

      if (resolvedPersistedSlug || hasManualSlugOverride) {
        return;
      }

      setSlugInput(buildSlugFromEnglishNames(value, brideEnglishName));
    },
    [brideEnglishName, hasManualSlugOverride, resolvedPersistedSlug]
  );

  const handleBrideEnglishNameChange = useCallback(
    (value: string) => {
      setHasUnsavedChanges(true);
      setBrideEnglishName(value);

      if (resolvedPersistedSlug || hasManualSlugOverride) {
        return;
      }

      setSlugInput(buildSlugFromEnglishNames(groomEnglishName, value));
    },
    [groomEnglishName, hasManualSlugOverride, resolvedPersistedSlug]
  );

  const handleSlugInputChange = useCallback(
    (value: string) => {
      setHasUnsavedChanges(true);
      setSlugInput(value);

      if (resolvedPersistedSlug) {
        return;
      }

      const trimmedValue = value.trim();
      if (!trimmedValue) {
        setHasManualSlugOverride(false);
        return;
      }

      const normalizedValue = normalizeInvitationPageSlugBase(value);
      setHasManualSlugOverride(normalizedValue !== autoGeneratedSlug);
    },
    [autoGeneratedSlug, resolvedPersistedSlug]
  );

  /* Effects */

  useEffect(() => {
    const derivedNames = deriveEnglishNamesFromSlug(initialSlug);
    setGroomEnglishName(derivedNames.groomEnglishName);
    setBrideEnglishName(derivedNames.brideEnglishName);
    setHasManualSlugOverride(Boolean(initialSlug?.trim()));
  }, [initialSlug]);

  useEffect(() => {
    let cancelled = false;

    const loadMusicLibrary = async () => {
      if (experience) {
        return;
      }
      const storageLibrary = await getInvitationMusicLibraryFromStorage();

      if (cancelled || storageLibrary.length === 0) {
        return;
      }

      const applied = setInvitationMusicLibrary(storageLibrary);
      if (!applied || cancelled) {
        return;
      }

      setFormState((current) => (current ? { ...current } : current));
    };

    void loadMusicLibrary();

    return () => {
      cancelled = true;
    };
  }, [experience]);

  useEffect(() => {
    if (resolvedPersistedSlug || hasManualSlugOverride) {
      return;
    }

    setSlugInput(autoGeneratedSlug);
  }, [autoGeneratedSlug, hasManualSlugOverride, resolvedPersistedSlug]);

  useEffect(() => {
    if (isAdminLoading || isLoading || wizardSteps.some((step) => step.key === activeStepKey)) {
      return;
    }

    setActiveStepKey(wizardSteps[0]?.key ?? 'basic');
  }, [activeStepKey, wizardSteps, isAdminLoading, isLoading]);

  useEffect(() => {
    setFormState((current) => {
      if (!current?.pageData) {
        return current;
      }

      if (current.eventType === 'general-event') {
        return current;
      }

      const groomName = current.couple.groom.name;
      const brideName = current.couple.bride.name;
      const autoGreetingMessage = composeAutoGreetingMessage(groomName, brideName);
      const autoGreetingAuthor = composeGreetingAuthor(groomName, brideName);
      let changed = false;
      const next = cloneConfig(current);
      const nextPageData = next.pageData;

      if (!nextPageData) {
        return current;
      }

      const simple = (next.eventType ?? 'wedding') === 'wedding' ? nextPageData.themeOverrides?.simple : undefined;
      if (!nextPageData.greetingMessage?.trim() && simple?.greetingMessage === undefined) {
        nextPageData.greetingMessage = autoGreetingMessage;
        changed = true;
      }

      if (!nextPageData.greetingAuthor?.trim() && simple?.greetingAuthor === undefined) {
        nextPageData.greetingAuthor = autoGreetingAuthor;
        changed = true;
      }

      if (nextPageData.groom?.name !== next.couple.groom.name) {
        nextPageData.groom = cloneConfig(next.couple.groom);
        changed = true;
      }

      if (nextPageData.bride?.name !== next.couple.bride.name) {
        nextPageData.bride = cloneConfig(next.couple.bride);
        changed = true;
      }

      return changed ? next : current;
    });
  }, [formState?.couple.bride.name, formState?.couple.groom.name]);

  useEffect(() => {
    if (isAdminLoading) {
      return;
    }

    if (requiresEmailVerification || (!isAdminLoggedIn && (setupOnly || !initialSlug || !isLoggedIn))) {
      loadedEditorIdentityRef.current = null;
      setStoredConfig(null);
      setFormState(null);
      setRequiresOwnershipClaim(false);
      setAccessErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (!initialSlug) {
      if (loadedEditorIdentityRef.current === editorIdentity) return;
      const nextConfig = createInitialWizardConfig(requestedEventType);

      setStoredConfig(null);
      setFormState(nextConfig);
      setSavedIntroPresetId(null);
      setSavedWeddingIntro(null);
      setEventType(normalizeEventTypeKey(nextConfig.eventType, DEFAULT_EVENT_TYPE));
      setInteractedStepKeys(new Set());
      setPersistedSlug(null);
      setSlugInput('');
      setHasManualSlugOverride(false);
      setGroomEnglishName('');
      setBrideEnglishName('');
      resetPublishedState();
      setDefaultTheme(getDefaultThemeForEventType(requestedEventType));
      setLastSavedAt(null);
      setHasUnsavedChanges(false);
      setPersistedVersion(null);
      setHasVersionConflict(false);
      setRequiresOwnershipClaim(false);
      setAccessErrorMessage(null);
      setIsLoading(false);
      loadedEditorIdentityRef.current = editorIdentity;
      return;
    }

    if (wizardLoadQuery.isPending || wizardLoadQuery.isFetching) {
      setRequiresOwnershipClaim(false);
      setAccessErrorMessage(null);
      setIsLoading(loadedEditorIdentityRef.current !== editorIdentity);
      return;
    }

    if (wizardLoadQuery.error) {
      if (loadedEditorIdentityRef.current !== editorIdentity && ownedEventFallbackEditableConfig) {
        applyLoadedEditableConfig(ownedEventFallbackEditableConfig);
        loadedEditorIdentityRef.current = editorIdentity;
      }
      showErrorNotice(wizardLoadQuery.error, wizardPresentation.loadErrorMessage);
      setIsLoading(false);
      return;
    }

    if (wizardLoadQuery.data?.status === 'claim') {
      if (ownedEventFallbackEditableConfig) {
        queryClient.setQueryData(
          [
            'page-wizard-existing',
            initialSlug,
            authUser?.uid ?? null,
            isAdminLoggedIn,
            isLoggedIn,
          ],
          {
            status: 'ready',
            editableConfig: ownedEventFallbackEditableConfig,
            version: ownedEventFallbackEditableConfig.version,
          } satisfies ExistingWizardLoadState
        );
        if (loadedEditorIdentityRef.current !== editorIdentity) {
          applyLoadedEditableConfig(ownedEventFallbackEditableConfig);
          loadedEditorIdentityRef.current = editorIdentity;
        }
        setIsLoading(false);
        return;
      }

      if (isOwnedEventsCheckPendingForInitialSlug) {
        setRequiresOwnershipClaim(false);
        setAccessErrorMessage(null);
        setIsLoading(true);
        return;
      }

      setStoredConfig(null);
      setFormState(null);
      setRequiresOwnershipClaim(true);
      loadedEditorIdentityRef.current = null;
      setAccessErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (wizardLoadQuery.data?.status === 'blocked') {
      loadedEditorIdentityRef.current = null;
      setStoredConfig(null);
      setFormState(null);
      setRequiresOwnershipClaim(false);
      setAccessErrorMessage(wizardLoadQuery.data.message);
      setIsLoading(false);
      return;
    }

    if (wizardLoadQuery.data?.status === 'ready') {
      if (loadedEditorIdentityRef.current !== editorIdentity) {
        applyLoadedEditableConfig(
          wizardLoadQuery.data.editableConfig,
          wizardLoadQuery.data.version
        );
        loadedEditorIdentityRef.current = editorIdentity;
      }
      setIsLoading(false);
      return;
    }
  }, [
    applyLoadedEditableConfig,
    authUser?.uid,
    initialSlug,
    isAdminLoading,
    isAdminLoggedIn,
    isLoggedIn,
    setupOnly,
    requiresEmailVerification,
    isOwnedEventsCheckPendingForInitialSlug,
    ownedEventFallbackEditableConfig,
    queryClient,
    requestedEventType,
    editorIdentity,
    resetPublishedState,
    showErrorNotice,
    wizardPresentation.loadErrorMessage,
    wizardLoadQuery.data,
    wizardLoadQuery.error,
    wizardLoadQuery.isFetching,
    wizardLoadQuery.isPending,
  ]);

  useEffect(() => {
    if (initialSlug) {
      return;
    }

    setFormState((current) => {
      if (!current) {
        return current;
      }

      if (eventType === current.eventType) return current;
      const next = { ...current, eventType };
      initializeDraftIntro(next);
      return next;
    });
  }, [eventType, initialSlug]);

  useEffect(() => {
    if (initialSlug) {
      return;
    }

    setDefaultTheme((current) =>
      isThemeSelectableForEventType(eventType, current)
        ? current
        : getDefaultThemeForEventType(eventType)
    );
  }, [eventType, initialSlug]);

  useEffect(() => {
    if (!formState?.musicEnabled) {
      setMusicPreviewState('idle');
      return;
    }

    if (formState.musicUrl?.trim()) {
      setMusicPreviewState('ready');
      return;
    }

    const musicStoragePath = formState.musicStoragePath?.trim();
    if (!musicStoragePath) {
      setMusicPreviewState('error');
      return;
    }

    let cancelled = false;
    setMusicPreviewState('loading');

    const resolveMusicUrl = async () => {
      const downloadUrl = await getStorageDownloadUrl(musicStoragePath);
      if (cancelled) {
        return;
      }

      if (!downloadUrl) {
        setMusicPreviewState('error');
        return;
      }

      setFormState((current) => {
        if (!current || current.musicStoragePath?.trim() !== musicStoragePath) {
          return current;
        }

        if (current.musicUrl?.trim()) {
          return current;
        }

        return {
          ...current,
          musicUrl: downloadUrl,
        };
      });

      setMusicPreviewState('ready');
    };

    void resolveMusicUrl();

    return () => {
      cancelled = true;
    };
  }, [formState?.musicEnabled, formState?.musicStoragePath, formState?.musicUrl]);

  /* Handlers: Person fields */

  const {
    handlePersonFieldChange, handleSlugPrimaryKoreanNameChange, handleParentFieldChange,
    handleDateInputChange, handleTimeInputChange,
    handleGuideAdd, handleGuideRemove, handleGuideChange, handleGuideTemplateApply,
    handleAccountAdd, handleAccountRemove, handleAccountChange,
  } = createWizardFormActions({ eventType, updateForm });

  const venueRequestId = useRef(0);
  useLayoutEffect(() => () => {
    venueRequestId.current += 1;
    setIsSearchingVenueAddress(false);
  }, [editorIdentity, persistedSlug, activeStepKey, formState?.pageData?.ceremonyAddress, isSaving, isReloading]);

  const handleVenueAddressSearch = async () => {
    const query = formState?.pageData?.ceremonyAddress?.trim() ?? '';
    if (!query) {
      showErrorNotice(
        eventType === 'general-event'
          ? wizardCopy.addressRequired
          : eventType === 'birthday'
            ? '파티 장소 주소를 먼저 입력해 주세요.'
          : eventType === 'first-birthday'
            ? '돌잔치 장소 주소를 먼저 입력해 주세요.'
            : '예식장 주소를 먼저 입력해 주세요.'
      );
      return;
    }

    const requestId = ++venueRequestId.current;
    setIsSearchingVenueAddress(true);

    try {
      const result = await searchKakaoLocalAddress(query);
      const source = formStateRef.current;
      if (requestId !== venueRequestId.current || !source || getWizardEditorConfig(source).pageData?.ceremonyAddress?.trim() !== query) return;

      updateForm((draft) => {
        if (!draft.pageData) {
          return;
        }

        draft.pageData.ceremonyAddress = result.addressName;
        draft.pageData.mapUrl = buildKakaoMapSearchUrl(result.addressName);
        draft.pageData.kakaoMap = {
          latitude: result.latitude,
          longitude: result.longitude,
          level: draft.pageData.kakaoMap?.level ?? 3,
          markerTitle:
            draft.pageData.kakaoMap?.markerTitle?.trim() ||
            draft.pageData.venueName?.trim() ||
            draft.venue.trim() ||
            result.addressName,
        };
      });

    } catch (error) {
      if (requestId === venueRequestId.current) showErrorNotice(error, '주소 검색에 실패했습니다.');
    } finally {
      if (requestId === venueRequestId.current) setIsSearchingVenueAddress(false);
    }
  };

  const { ensureDraftCreated, persistDraft } = useWizardPersistence({
    mutationGuard,
    formState: sourceForm,
    storedConfig,
    previewFormState,
    eventType,
    defaultTheme,
    published: persistedPublished,
    resolvedPersistedSlug,
    slugInput,
    defaultSeedSlug: DEFAULT_SEED_SLUG,
    isAdminLoggedIn,
    setPersistedSlug,
    setSlugInput,
    setFormState,
    setPublished,
    setLastSavedAt,
    setIsSaving,
    normalizeFormState: normalizeStoredConfig,
    showNotice,
    showErrorNotice,
    gateway,
    persistedVersion,
    setPersistedVersion,
    onVersionConflict: () => setHasVersionConflict(true),
    onPersisted: async ({ slug, config, version, published: nextPublished }) => {
      setPersistedPublished(nextPublished);
      setSavedIntroPresetId(parseInvitationIntroChoice(config.introPresetId));
      setHasUnsavedChanges(published !== nextPublished);
      const nextProductTier = normalizeInvitationProductTier(config.productTier);

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: appQueryKeys.editableInvitationPage(slug),
        }),
        queryClient.invalidateQueries({
          queryKey: appQueryKeys.ownedCustomerEvents(authUser?.uid ?? null),
        }),
        queryClient.invalidateQueries({
          queryKey: appQueryKeys.customerEventOwnership(slug, authUser?.uid ?? null),
        }),
        queryClient.invalidateQueries({
          queryKey: ['page-wizard-existing', slug],
        }),
        queryClient.invalidateQueries({
          queryKey: ['page-wizard-result', slug],
        }),
      ]);

      queryClient.setQueryData(appQueryKeys.editableInvitationPage(slug), {
        slug,
        version,
        config,
        published: nextPublished,
        defaultTheme,
        productTier: nextProductTier,
        features: resolveInvitationFeatures(nextProductTier, config.features),
        hasCustomConfig: true,
        dataSource: 'firestore',
        lastSavedAt: new Date(),
      } satisfies EditableInvitationPageConfig);
    },
  });

  const handleReloadWizard = async () => {
    if (reloadInFlightRef.current || isSaving || uploadingField || isConnectingCustomer) return;
    if (hasUnsavedChanges && !window.confirm('저장하지 않은 변경사항을 버리고 저장된 내용을 다시 불러올까요? 불러오기에 실패하면 현재 입력은 유지됩니다.')) return;
    const release = mutationGuard.tryStart();
    if (!release) return;
    reloadInFlightRef.current = true;
    setIsReloading(true);
    try {
      const result = await wizardLoadQuery.refetch();
      if (result.error) {
        showErrorNotice(result.error, '다시 불러오지 못했습니다. 현재 입력은 유지됩니다.');
        return;
      }
      if (result.data?.status === 'ready') {
        applyLoadedEditableConfig(result.data.editableConfig, result.data.version);
        loadedEditorIdentityRef.current = editorIdentity;
        showNotice('neutral', '저장된 내용을 다시 불러왔습니다.');
      }
    } catch (error) {
      showErrorNotice(error, '다시 불러오지 못했습니다. 현재 입력은 유지됩니다.');
    } finally {
      reloadInFlightRef.current = false;
      setIsReloading(false);
      release();
    }
  };

  const handleReturnToList = () => {
    if (isSaving || uploadingField || isConnectingCustomer || reloadInFlightRef.current) return;
    if (hasUnsavedChanges && !window.confirm('저장하지 않은 변경사항이 있습니다. 저장하지 않고 목록으로 이동할까요?')) return;
    router.push(isAdminLoggedIn
      ? getAdminWizardReturnHref(searchParams?.get('returnTo'), routes)
      : routes.customerDashboard());
  };

  const {
    handleTriggerPicker,
    handleCoverUpload,
    handleSharePreviewUpload,
    handleKakaoCardUpload,
    handleGalleryUpload,
    handleCoverImageRemove,
    handleSharePreviewImageRemove,
    handleKakaoCardImageRemove,
    handleGalleryImageRemove,
    handleGalleryImageMove,
  } = useImageUpload({
    mutationGuard,
    canUploadImages,
    uploadRole: isAdminLoggedIn ? 'admin' : 'owner',
    formState,
    maxGalleryImages,
    coverUploadInputRef,
    sharePreviewUploadInputRef,
    kakaoCardUploadInputRef,
    galleryUploadInputRef,
    ensureDraftCreated,
    updateForm,
    setUploadingField,
    showNotice,
    showErrorNotice,
  });

  const {
    activeStep,
    activeSection,
    handleMoveNext,
    handleMovePrevious,
    handleSelectSection,
    handleFinalConfirm,
  } = useWizardNavigation({
    activeStepKey,
    defaultTheme,
    previewFormState,
    slugStepState,
    published,
    resolvedPersistedSlug,
    steps: wizardSteps,
    sections: wizardSections,
    getValidationForStep,
    persistDraft,
    getEditPath: routes.wizardEdit,
    slideToStep: moveToStep,
    clearNotice,
    showErrorNotice,
    onComplete: (savedSlug) => {
      const returnTo = searchParams?.get('returnTo');
      const resultRoutes = isAdminLoggedIn && returnTo ? withAdminWizardReturnTo(routes, returnTo) : routes;
      router.push(resultRoutes.wizardResult(savedSlug), {
        scroll: false,
      });
    },
  });

  /* Step content renderer */

  const handleCreateInSetup = async () => {
    if (!isAdminLoggedIn || isSaving || resolvedPersistedSlug) return;
    const setup = wizardSections.find(section => section.id === 'setup');
    if (!setup) return;
    const validation = getWizardSectionValidation(setup, getValidationForStep);
    setInteractedStepKeys(current => new Set([...current, ...setup.steps.map(step => step.key)]));
    if (!validation.valid) {
      moveToStep(validation.invalidStepKeys[0]);
      showErrorNotice(validation.messages[0], undefined, 'validation');
      return;
    }
    const slug = await persistDraft({ successMessage: '초대장을 생성했습니다. 고객을 연결해 주세요.' });
    if (slug && !experience) window.history.replaceState(null, '', `/page-wizard/edit?slug=${encodeURIComponent(slug)}`);
  };

  const renderStepContent = (stepKey: WizardStepKey, imageMode: 'photos' | 'sharing' = 'photos', controls?: WeddingIntroControls): ReactNode => {
    if (!formState || !previewFormState) {
      return null;
    }

    const markStepInteraction = (stepKey: WizardStepKey) => {
      setInteractedStepKeys((current) => markWizardStepInteraction(current, stepKey));
    };
    const sharedProps = {
      formState,
      previewFormState,
      updateForm: (updater: (draft: InvitationPageSeed) => void) => {
        markStepInteraction(stepKey);
        updateForm(updater);
      },
    };
    const setDirtyEventType = (nextEventType: EventTypeKey) => {
      const selection = resolveWizardSelectionInteraction(eventType, nextEventType);
      if (selection.hasExplicitSelection) {
        markStepInteraction('eventType');
      }
      if (!selection.hasUnsavedChanges) {
        return;
      }

      setEventType(nextEventType);
      setHasUnsavedChanges(true);
    };
    const setDirtyDefaultTheme = (nextTheme: InvitationThemeKey) => {
      const selection = resolveWizardSelectionInteraction(defaultTheme, nextTheme);
      if (selection.hasExplicitSelection) {
        markStepInteraction('theme');
      }
      if (!selection.hasUnsavedChanges) {
        return;
      }

      setDefaultTheme(nextTheme);
      setHasUnsavedChanges(true);
    };
    const setDirtyPublished = (nextPublished: boolean) => {
      setHasUnsavedChanges(true);
      setPublished(nextPublished);
    };

    switch (stepKey) {
      case 'theme':
        if (eventType === 'birthday') {
          return (
            <BirthdayThemeStep
              {...sharedProps}
              eventType={eventType}
              defaultTheme={defaultTheme}
              setDefaultTheme={setDirtyDefaultTheme}
              openChoicePanel={openChoicePanel}
              toggleChoicePanel={toggleChoicePanel}
              setOpenChoicePanel={setOpenChoicePanel}
              isSelectionLocked={Boolean(resolvedPersistedSlug)}
            />
          );
        }

        return (
          <ThemeStep
            {...sharedProps}
            eventType={eventType}
            defaultTheme={defaultTheme}
            setDefaultTheme={setDirtyDefaultTheme}
            openChoicePanel={openChoicePanel}
            toggleChoicePanel={toggleChoicePanel}
            setOpenChoicePanel={setOpenChoicePanel}
            isSelectionLocked={Boolean(resolvedPersistedSlug)}
          />
        );
      case 'eventType':
        return (
          <EventTypeStep
            {...sharedProps}
            eventType={eventType}
            setEventType={setDirtyEventType}
          />
        );
      case 'slug':
        return (
          <SlugStep
            eventType={eventType}
            groomKoreanName={
              eventType === 'first-birthday'
                ? formState.displayName
                : formState.couple.groom.name
            }
            brideKoreanName={formState.couple.bride.name}
            groomEnglishName={groomEnglishName}
            brideEnglishName={brideEnglishName}
            onGroomKoreanNameChange={handleSlugPrimaryKoreanNameChange}
            onBrideKoreanNameChange={(value) =>
              handlePersonFieldChange('bride', 'name', value)
            }
            onGroomEnglishNameChange={handleGroomEnglishNameChange}
            onBrideEnglishNameChange={handleBrideEnglishNameChange}
            slugInput={slugInput}
            onSlugInputChange={handleSlugInputChange}
            autoGeneratedSlug={autoGeneratedSlug}
            normalizedSlugInput={normalizedSlugInput}
            persistedSlug={resolvedPersistedSlug}
            previewSlug={previewSlug}
          />
        );
      case 'basic':
        if (eventType === 'birthday') {
          return (
            <BirthdayBasicStep
              {...sharedProps}
              onPersonFieldChange={handlePersonFieldChange}
            />
          );
        }
        return (
          <>
            <BasicStep {...sharedProps} onPersonFieldChange={handlePersonFieldChange} />
            {eventType === 'wedding' ? <GreetingStep {...sharedProps} mode="family" onPersonFieldChange={handlePersonFieldChange} onParentFieldChange={handleParentFieldChange} /> : null}
          </>
        );
      case 'schedule':
        if (eventType === 'birthday' || eventType === 'first-birthday') {
          return (
            <>
              <BirthdayScheduleStep
                {...sharedProps}
                currentWeddingSummary={currentWeddingSummary}
                onDateInputChange={handleDateInputChange}
                onTimeInputChange={handleTimeInputChange}
              />
              <VenueStep
                {...sharedProps}
                isSearchingAddress={isSearchingVenueAddress}
                onSearchAddress={() => void handleVenueAddressSearch()}
              />
            </>
          );
        }
        {
          const scheduleProps = {
            ...sharedProps, currentWeddingSummary,
            onDateInputChange: handleDateInputChange,
            onTimeInputChange: handleTimeInputChange,
          };
          const venue = <VenueStep {...sharedProps} isSearchingAddress={isSearchingVenueAddress}
            onSearchAddress={() => void handleVenueAddressSearch()} />;
          if (eventType !== 'wedding') return <><ScheduleStep {...scheduleProps} />{venue}</>;

          return (
            <WeddingScheduleTabs active={scheduleTab} onChange={setScheduleTab}>
              {scheduleTab === 'primary' ? <><ScheduleStep {...scheduleProps} mode="primary" />{venue}</>
                : scheduleTab === 'details' ? <ScheduleStep {...scheduleProps} mode="details" />
                : <ExtraStep key={scheduleTab} {...sharedProps} mode="guides" guideTab={scheduleTab}
                    onAccountAdd={handleAccountAdd} onAccountRemove={handleAccountRemove} onAccountChange={handleAccountChange}
                    onGuideAdd={handleGuideAdd} onGuideRemove={handleGuideRemove}
                    onGuideChange={handleGuideChange} onGuideTemplateApply={handleGuideTemplateApply} />}
            </WeddingScheduleTabs>
          );
        }
      case 'greeting':
        if (eventType === 'birthday') {
          return (
            <BirthdayGreetingStep
              {...sharedProps}
              onPersonFieldChange={handlePersonFieldChange}
              onParentFieldChange={handleParentFieldChange}
            />
          );
        }
        return (
          <GreetingStep
            mode={eventType === 'wedding' ? 'greeting' : 'all'}
            {...sharedProps}
            onPersonFieldChange={handlePersonFieldChange}
            onParentFieldChange={handleParentFieldChange}
          />
        );
      case 'images':
        return (
          <ImagesStep
            mode={eventType === 'wedding' ? imageMode : 'all'}
            {...sharedProps}
            isAdminLoggedIn={isAdminLoggedIn}
            canUploadImages={canUploadImages}
            imageLibraryPageSlug={!experience && isAdminLoggedIn ? resolvedPersistedSlug ?? undefined : undefined}
            resolveImageDisplayUrl={wizardMedia.resolve}
            protectedMediaLoading={wizardMedia.loading}
            protectedMediaError={wizardMedia.error}
            maxGalleryImages={maxGalleryImages}
            uploadingField={uploadingField}
            coverUploadInputRef={coverUploadInputRef}
            sharePreviewUploadInputRef={sharePreviewUploadInputRef}
            kakaoCardUploadInputRef={kakaoCardUploadInputRef}
            galleryUploadInputRef={galleryUploadInputRef}
            onTriggerPicker={handleTriggerPicker}
            onCoverUpload={handleCoverUpload}
            onSharePreviewUpload={handleSharePreviewUpload}
            onKakaoCardUpload={handleKakaoCardUpload}
            onGalleryUpload={handleGalleryUpload}
            onCoverImageRemove={handleCoverImageRemove}
            onSharePreviewImageRemove={handleSharePreviewImageRemove}
            onKakaoCardImageRemove={handleKakaoCardImageRemove}
            onGalleryImageRemove={handleGalleryImageRemove}
            onGalleryImageMove={handleGalleryImageMove}
            experience={experience}
            onDemoImageSelect={(imageUrl) => {
              updateForm((draft) => {
                draft.metadata.images.wedding = imageUrl;
                draft.metadata.images.social = imageUrl;
                draft.metadata.images.kakaoCard = imageUrl;
                if (draft.pageData) {
                  draft.pageData.galleryImages = DEMO_EXPERIENCE_IMAGE_OPTIONS.filter(image => image !== imageUrl);
                }
              });
            }}
          />
        );
      case 'extra':
        return (
          <ExtraStep
            mode={eventType === 'wedding' ? 'accounts' : 'all'}
            {...sharedProps}
            onAccountAdd={handleAccountAdd}
            onAccountRemove={handleAccountRemove}
            onAccountChange={handleAccountChange}
            onGuideAdd={handleGuideAdd}
            onGuideRemove={handleGuideRemove}
            onGuideChange={handleGuideChange}
            onGuideTemplateApply={handleGuideTemplateApply}
          />
        );
      case 'intro':
        return <IntroCatalogSettings {...sharedProps} savedValue={savedIntroPresetId}
          savedWeddingIntro={savedWeddingIntro} controls={controls} />;
      case 'music':
        return <MusicStep {...sharedProps} musicPreviewState={musicPreviewState} />;
      case 'final':
        return (
          <FinalStep {...sharedProps} resolveImageDisplayUrl={wizardMedia.resolve}
            protectedMediaLoading={wizardMedia.loading} canManagePublication={isAdminLoggedIn}
            published={published} setPublished={setDirtyPublished}>
            {eventType === 'wedding' ? renderStepContent('images', 'sharing') : null}
          </FinalStep>
        );
      default:
        return null;
    }
  };

  /* Render helpers */

  const renderNotice = () => {
    if (!notice) {
      return null;
    }

    return (
      <div className={getNoticeClassName(notice.tone)} role={notice.tone === 'error' ? 'alert' : 'status'}>
        {notice.message}
        {hasVersionConflict && initialSlug ? (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void wizardLoadQuery.refetch()}
          >
            작성 내용 버리고 최신 내용 불러오기
          </button>
        ) : null}
      </div>
    );
  };
  const isExistingWizardRefreshable = Boolean(
    initialSlug && (isAdminLoggedIn || isLoggedIn)
  );
  const isWizardRefreshing = wizardLoadQuery.isRefetching;
  const isCheckingOwnedEventsBeforeClaim = Boolean(
    initialSlug &&
      requiresOwnershipClaim &&
      isOwnedEventsCheckPendingForInitialSlug &&
      !ownedEventForInitialSlug
  );

  /* ── Loading state ── */

  if (!isAdminLoading && requiresEmailVerification) {
    return <CustomerEmailVerificationGate />;
  }

  if (isLoading || isAdminLoading || isCheckingOwnedEventsBeforeClaim) {
    return (
      <main className={pageClassName} data-operation-ui>
        <div className={`${styles.shell} ${styles.gateShell}`}>
          <section className={`${styles.centerCard} ${styles.gateCard} ${styles.loadingGateCard}`}>
            <div className={styles.gateLoader} aria-hidden />
            <p className={styles.eyebrow}>불러오는 중</p>
            <h1 className={styles.centerTitle}>{wizardPresentation.loadingTitle}</h1>
            <p className={styles.centerText}>{wizardPresentation.loadingDescription}</p>
          </section>
        </div>
      </main>
    );
  }

  if (!isAdminLoggedIn && (setupOnly || !initialSlug || !isLoggedIn)) {
    return (
      <main className={pageClassName} data-operation-ui>
        <div className={`${styles.shell} ${styles.gateShell}`}>
          <section className={`${styles.centerCard} ${styles.gateCard}`}>
            <FirebaseAuthLoginCard
              title={
                initialSlug && !setupOnly
                  ? wizardPresentation.editLoginTitle
                  : wizardPresentation.createLoginTitle
              }
              description={
                initialSlug && !setupOnly
                  ? wizardPresentation.editLoginDescription
                  : wizardPresentation.createLoginDescription
              }
              helperText={
                initialSlug && !setupOnly
                  ? wizardPresentation.editLoginHelper
                  : wizardPresentation.createLoginHelper
              }
              requireAdmin={!initialSlug}
              allowSignUp={Boolean(initialSlug)}
              returnTo={initialSlug && !setupOnly ? routes.wizardEdit(initialSlug) : null}
            />
          </section>
        </div>
      </main>
    );
  }

  if (initialSlug && requiresOwnershipClaim) {
    return (
      <main className={pageClassName} data-operation-ui>
        <div className={`${styles.shell} ${styles.gateShell}`}>
          {renderNotice()}
          <section className={`${styles.centerCard} ${styles.gateCard}`}>
            <p className={styles.eyebrow}>계정 연결 필요</p>
            <h1 className={styles.centerTitle}>관리자의 고객 연결이 필요합니다.</h1>
            <p className={styles.centerText}>관리자가 이 초대장을 고객 계정에 연결한 뒤 편집할 수 있습니다. 연결을 요청한 후 다시 확인해 주세요.</p>
            <div className={styles.inlineActions}>

              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => void wizardLoadQuery.refetch()}
                disabled={isWizardRefreshing}
              >
                {isWizardRefreshing ? '다시 불러오는 중...' : '다시 불러오기'}
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (initialSlug && accessErrorMessage) {
    return (
      <main className={pageClassName} data-operation-ui>
        <div className={`${styles.shell} ${styles.gateShell}`}>
          <section className={`${styles.centerCard} ${styles.gateCard}`}>
            <p className={styles.eyebrow}>접근 제한</p>
            <h1 className={styles.centerTitle}>{wizardPresentation.accessTitle}</h1>
            <p className={styles.centerText}>{accessErrorMessage}</p>
            <div className={styles.inlineActions}>
              {isExistingWizardRefreshable ? (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void wizardLoadQuery.refetch()}
                  disabled={isWizardRefreshing}
                >
                  {isWizardRefreshing ? '다시 불러오는 중...' : '다시 불러오기'}
                </button>
              ) : null}
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() =>
                  void router.push(routes.customerDashboard(), { scroll: false })
                }
              >
                {wizardPresentation.myPagesLabel}
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (
    !formState ||
    !previewFormState ||
    !activeSection ||
    !(canCreateNew || canOpenExistingWizard)
  ) {
    return (
      <main className={pageClassName} data-operation-ui>
        <div className={`${styles.shell} ${styles.gateShell}`}>
          {renderNotice()}
          <section className={`${styles.centerCard} ${styles.gateCard}`}>
            <p className={styles.eyebrow}>상태 확인</p>
            <h1 className={styles.centerTitle}>{wizardPresentation.fallbackTitle}</h1>
            <p className={styles.centerText}>{wizardPresentation.fallbackDescription}</p>
            {isExistingWizardRefreshable ? (
              <div className={styles.inlineActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void wizardLoadQuery.refetch()}
                  disabled={isWizardRefreshing}
                >
                  {isWizardRefreshing ? '다시 불러오는 중...' : '다시 불러오기'}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      </main>
    );
  }

  /* ── Main wizard ── */

  const eventTypeMeta = getEventTypeMeta(eventType);
  const canRequestPublicationReview = !experience && !isAdminLoggedIn && !persistedPublished &&
    wizardLoadQuery.data?.status === 'ready' && wizardLoadQuery.data.editableConfig.dataSource === 'firestore';
  const saveStatus = resolveWizardSaveStatus({
    isSaving,
    hasUnsavedChanges,
    lastSavedAt,
    notice,
  });

  return (
    <PageWizardWorkspace
      key={initialSlug}
      experience={experience}
      canManageSetup={isAdminLoggedIn}
      setupOnly={setupOnly}
      setupContent={isAdminLoggedIn && setupOnly ? <WizardCustomerConnection slug={resolvedPersistedSlug} disabled={isSaving}
        experience={experience} onBusyChange={setIsConnectingCustomer} /> : undefined}
      fullPreview={eventType === 'wedding' ? <WeddingWizardPreview formState={wizardMedia.displayConfig ?? formState} activeStepKey={activeStepKey} showSampleCover={setupOnly} /> : undefined}
      sharePreview={eventType === 'wedding' && activeSection.id === 'review' ? (
        <ShareCardPreview previewFormState={previewFormState} resolveImageDisplayUrl={wizardMedia.resolve}
          protectedMediaLoading={wizardMedia.loading} protectedMediaError={wizardMedia.error} />
      ) : undefined}
      reviewImage={wizardMedia.resolve(formState.metadata.images.wedding)}
      savedPreviewPath={resolvedPersistedSlug && eventType === 'wedding' ? theme =>
        experience || isAdminLoggedIn || (wizardLoadQuery.data?.status === 'ready' && wizardLoadQuery.data.publicAccess?.isPublic)
          ? routes.preview(resolvedPersistedSlug, theme, eventType)
          : buildCustomerInvitationPreviewPath(resolvedPersistedSlug, theme) : undefined}
      title={`${eventTypeMeta.label} ${setupOnly ? '생성 및 고객 연결' : '내용 입력'}`}
      subtitle={resolvedPersistedSlug ? `${formState.displayName || eventTypeMeta.label} · /${resolvedPersistedSlug}` : '관리자 전용 · 초대장을 만든 뒤 고객에게 연결해 주세요.'}
      sections={wizardSections}
      activeSection={activeSection}
      activeStepKey={activeStep.key}
      getSectionValidation={(section) =>
        getWizardSectionValidation(section, getValidationForStep)
      }
      getStepValidation={getValidationForStep}
      formState={formState}
      slugStepState={slugStepState}
      interactedStepKeys={interactedStepKeys}
      hasPersistedData={Boolean(resolvedPersistedSlug)}
      saveStatus={saveStatus}
      lastSavedAt={lastSavedAt}
      persistedPublished={persistedPublished}
      publicAccess={wizardLoadQuery.data?.status === 'ready' ? wizardLoadQuery.data.publicAccess : undefined}
      publicAccessIfPublished={wizardLoadQuery.data?.status === 'ready' ? wizardLoadQuery.data.editableConfig.publicAccessIfPublished : undefined}
      onReturnToList={handleReturnToList}
      returnToListLabel={isAdminLoggedIn ? '이벤트 목록' : '내 이벤트'}
      notice={renderNotice()}
      reloadAction={isExistingWizardRefreshable ? (
        <button
          type="button"
          onClick={() => void handleReloadWizard()}
          disabled={isWizardRefreshing || isReloading || isSaving || Boolean(uploadingField) || isConnectingCustomer}
        >
          {isWizardRefreshing ? '다시 불러오는 중...' : '다시 불러오기'}
        </button>
      ) : null}
      isSaving={isSaving || isReloading || isConnectingCustomer || uploadingField !== null}
      busyLabel={isReloading ? '다시 불러오는 중' : uploadingField ? '이미지 업로드 중' : isConnectingCustomer ? '고객 연결 중' : '저장 중'}
      published={published}
      previewStepKey={previewStepKey}
      initialPreviewTheme={defaultTheme}
      renderStepContent={(stepKey, controls) => renderStepContent(stepKey, 'photos', controls)}
      renderStepPreview={(stepKey) => (
        <PageWizardStepPreview
          stepKey={stepKey}
          theme={defaultTheme}
          slug={previewSlug}
          formState={wizardMedia.displayConfig ?? previewFormState}
          published={published}
          reviewSummary={stepKey === 'final' ? finalReviewSummary : undefined}
        />
      )}
      onSelectSection={handleSelectSection}
      onOpenPreview={setPreviewStepKey}
      onClosePreview={() => setPreviewStepKey(null)}
      onPrevious={handleMovePrevious}
      onNext={() => {
        if (!setupOnly) { void handleMoveNext(); return; }
        if (!resolvedPersistedSlug) { void handleCreateInSetup(); return; }
        void (async () => {
          if (hasUnsavedChanges && !await persistDraft({ silent: true })) return;
          router.push(routes.wizardEdit(resolvedPersistedSlug));
        })();
      }}
      onFinalConfirm={() => void handleFinalConfirm()}
      onRequestPublicationReview={canRequestPublicationReview ? () => void handleFinalConfirm(true) : undefined}
      onSave={() => setupOnly && !resolvedPersistedSlug ? void handleCreateInSetup() : void persistDraft({ successMessage: '내용을 저장했습니다. 공개 상태는 유지됩니다.' })}
    />
  );
}
