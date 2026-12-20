import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

import { useAuth } from '../../../contexts/AuthContext';
import type { RefreshInvitationDashboardOptions, SaveInvitationConfigResult } from '../../../contexts/InvitationOpsContext';
import { useIsFocused } from '@react-navigation/native';
import { parseInvitationIntroChoice, type InvitationIntroChoice } from '../../../lib/invitationIntroCatalog';
import type { WeddingIntroSettings } from '../../../lib/weddingIntro';
import type {
  MobileInvitationDashboard,
  MobileInvitationSeed,
  MobileInvitationThemeKey,
  PendingManageOnboarding,
} from '../../../types/mobileInvitation';
import { buildConfigFromForm } from '../buildConfigFromForm';
import { rebaseEditorDraft, rebaseWeddingEditorDraft, resolveEditorSavePolicy } from '../editorSavePolicy';
import type { EditorRowError } from '../components/DelimitedRowsEditor';
import { canSaveEditorNames, editorFormForStorage, getEditorContactError, suggestWeddingCopy, weddingReadiness } from '../editorReadiness';
import { readEditorRows, validateEditorRows } from '../editorDelimitedRows';
import { getWeddingDateTimeInputError, readWeddingDateTimeInputs } from '../editorWeddingDateTime';
import {
  EDITOR_STEPS,
  EMPTY_FORM,
  ONBOARDING_STEPS,
  buildKakaoMapPinUrl,
  buildKakaoMapSearchUrl,
  buildManageFormFromDashboard,
  getOnboardingValidationMessage,
  hasValidCoordinates,
  normalizeMobileMapProviders,
  parseOptionalNumber,
  type ManageFormState,
  type ManageGalleryPreviewItem,
  type ManageParentState,
  type ManageFieldUpdater,
} from '../shared';

const RELATED_EDITOR_FIELDS: readonly (readonly (keyof ManageFormState)[])[] = [
  ['weddingDateInput', 'weddingTimeInput', 'legacyWeddingDateTimeLabel'],
  ['ceremonyAddress', 'mapUrl', 'kakaoLatitude', 'kakaoLongitude', 'kakaoLevel', 'kakaoMarkerTitle'],
  ['coverImageUrl', 'coverImageThumbnailUrl', 'galleryImages', 'galleryImageThumbnailUrls', 'galleryImagesText', 'photoLayout'],
  ['sharePreviewImageUrl', 'sharePreviewImageThumbnailUrl'],
  ['kakaoCardImageUrl', 'kakaoCardImageThumbnailUrl'],
  ['musicCategoryId', 'musicTrackId', 'musicStoragePath'],
];

function hasContentChanges(draft: ManageFormState, baseline: ManageFormState) {
  return JSON.stringify({ ...draft, published: baseline.published }) !== JSON.stringify(baseline);
}

type UseInvitationFormOptions = {
  dashboard: MobileInvitationDashboard | null;
  pendingManageOnboarding: PendingManageOnboarding | null;
  dashboardLoading: boolean;
  clearAuthError: () => void;
  clearPendingManageOnboarding: () => void;
  refreshDashboard: (options?: RefreshInvitationDashboardOptions) => Promise<boolean>;
  saveCurrentPageConfig: (
    config: MobileInvitationSeed,
    options?: {
      expectedVersion?: number;
      published?: boolean;
      defaultTheme?: MobileInvitationThemeKey;
    }
  ) => Promise<SaveInvitationConfigResult>;
  setPublishedState: (published: boolean) => Promise<boolean>;
  setNotice: (message: string) => void;
};

export function useInvitationForm({
  dashboard,
  pendingManageOnboarding,
  dashboardLoading,
  clearAuthError,
  clearPendingManageOnboarding,
  refreshDashboard,
  saveCurrentPageConfig,
  setPublishedState,
  setNotice,
}: UseInvitationFormOptions) {
  const { runHighRiskAction } = useAuth();
  const isFocused = useIsFocused();
  const [form, setFormState] = useState<ManageFormState>(EMPTY_FORM);
  const [formBaseline, setFormBaseline] = useState(EMPTY_FORM);
  const formPageSlugRef = useRef<string | null>(null);
  const formVersionRef = useRef<number | undefined>(undefined);
  const [editorModalVisible, setEditorModalVisible] = useState(false);
  const [editorPreparingVisible, setEditorPreparingVisible] = useState(false);
  const [editorPreparingMessage, setEditorPreparingMessage] = useState('');
  const [editorStepIndex, setEditorStepIndex] = useState(0);
  const [onboardingVisible, setOnboardingVisible] = useState(false);
  const [onboardingStepIndex, setOnboardingStepIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isContentDirty, setIsContentDirty] = useState(false);
  const [savedPublished, setSavedPublished] = useState(false);
  const [savedIntroPresetId, setSavedIntroPresetId] = useState<InvitationIntroChoice | null>(null);
  const [hasUnknownSavedIntroPreset, setHasUnknownSavedIntroPreset] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [rowError, setRowError] = useState<EditorRowError>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [hasSaveConflict, setHasSaveConflict] = useState(false);
  const [conflictDashboard, setConflictDashboard] = useState<MobileInvitationDashboard | null>(null);

  const isEditingForm = editorModalVisible || onboardingVisible;
  const isFormDirty = isContentDirty || form.published !== savedPublished;
  const isFormHydrationLocked =
    editorModalVisible || editorPreparingVisible || onboardingVisible || isSaving;

  const updateSavedIntroPreset = useCallback((value: unknown) => {
    const choice = parseInvitationIntroChoice(value);
    setSavedIntroPresetId(choice);
    setHasUnknownSavedIntroPreset(typeof value === 'string' && choice === null);
  }, []);

  const hydrateForm = useCallback((nextDashboard: MobileInvitationDashboard | null) => {
    setRowError(undefined);
    formPageSlugRef.current = nextDashboard?.page.slug ?? null;
    formVersionRef.current = nextDashboard?.page.version;
    setSavedPublished(nextDashboard?.page.published ?? false);
    updateSavedIntroPreset(nextDashboard?.page.config.introPresetId);
    setLastSavedAt(nextDashboard?.page.lastSavedAt ?? null);
    setSaveFailed(false);
    setHasSaveConflict(false);
    setConflictDashboard(null);
    const savedForm = nextDashboard ? buildManageFormFromDashboard(nextDashboard) : EMPTY_FORM;
    setFormBaseline(savedForm);
    setFormState(savedForm);
    setIsContentDirty(false);
  }, [updateSavedIntroPreset]);

  const markFormDirty = useCallback(() => {
    if (isEditingForm) {
      setIsContentDirty(true);
      setSaveFailed(false);
    }
  }, [isEditingForm]);

  const onboardingValidationMessage = useMemo(
    () => getOnboardingValidationMessage(onboardingStepIndex, form),
    [form, onboardingStepIndex]
  );

  const galleryPreviewItems = useMemo<ManageGalleryPreviewItem[]>(
    () =>
      form.galleryImages.map((originalUrl, index) => ({
        id: `${index}-${originalUrl}`,
        originalUrl,
        previewUrl: form.galleryImageThumbnailUrls[index]?.trim() || originalUrl,
      })),
    [form.galleryImageThumbnailUrls, form.galleryImages]
  );

  const previewGalleryImages = useMemo(
    () => galleryPreviewItems.map((image) => image.originalUrl),
    [galleryPreviewItems]
  );

  const coverPreviewUrl = form.coverImageThumbnailUrl.trim() || form.coverImageUrl.trim();
  const mapLatitude = parseOptionalNumber(form.kakaoLatitude);
  const mapLongitude = parseOptionalNumber(form.kakaoLongitude);
  const mapMarkerTitle =
    form.kakaoMarkerTitle.trim() ||
    form.venue.trim() ||
    form.ceremonyAddress.trim() ||
    '선택한 위치';
  const mapPreviewUrl = useMemo(() => {
    if (hasValidCoordinates(mapLatitude, mapLongitude)) {
      return buildKakaoMapPinUrl(mapMarkerTitle, mapLatitude ?? 0, mapLongitude ?? 0);
    }

    if (form.ceremonyAddress.trim()) {
      return buildKakaoMapSearchUrl(form.ceremonyAddress.trim());
    }

    return '';
  }, [form.ceremonyAddress, mapLatitude, mapLongitude, mapMarkerTitle]);

  const currentEditorStep = EDITOR_STEPS[editorStepIndex] ?? EDITOR_STEPS[0];
  const isFirstEditorStep = editorStepIndex === 0;
  const isLastEditorStep = editorStepIndex === EDITOR_STEPS.length - 1;

  useEffect(() => {
    if (isFormHydrationLocked) {
      return;
    }

    hydrateForm(dashboard);
  }, [dashboard, hydrateForm, isFormHydrationLocked]);

  useEffect(() => {
    if (!isFocused || !dashboard || !pendingManageOnboarding) {
      return;
    }

    if (pendingManageOnboarding.pageSlug !== dashboard.page.slug) {
      return;
    }

    setOnboardingVisible(false);
    setOnboardingStepIndex(0);
    setEditorStepIndex(0);
    setEditorModalVisible(true);
    clearPendingManageOnboarding();
    setNotice('기본 정보부터 예식 내용을 입력해 주세요.');
  }, [clearPendingManageOnboarding, dashboard, isFocused, pendingManageOnboarding, setNotice]);

  const setForm = useCallback<Dispatch<SetStateAction<ManageFormState>>>(
    (value) => {
      markFormDirty();
      setFormState(value);
    },
    [markFormDirty]
  );

  const updateField = useCallback<ManageFieldUpdater>(
    (field, value) => {
      markFormDirty();
      setRowError(current => current?.field === field ? undefined : current);
      setFormState((current) => ({
        ...current,
        [field]: value,
        ...(field === 'ceremonyAddress' && current.ceremonyAddress !== value
          ? { kakaoLatitude: '', kakaoLongitude: '', mapUrl: '' }
          : {}),
      }));
    },
    [markFormDirty]
  );

  const setMapProviders = useCallback((value: ManageFormState['mapProviders']) => {
    markFormDirty();
    setFormState((current) => ({ ...current, mapProviders: normalizeMobileMapProviders(value) }));
  }, [markFormDirty]);

  const setPublished = useCallback(
    (published: boolean) => {
      setSaveFailed(false);
      setFormState((current) => ({
        ...current,
        published,
      }));
    },
    []
  );

  const setDefaultTheme = useCallback(
    (defaultTheme: MobileInvitationThemeKey) => {
      markFormDirty();
      setFormState((current) => ({
        ...current,
        defaultTheme,
      }));
    },
    [markFormDirty]
  );

  const setWeddingIntro = useCallback((weddingIntro: WeddingIntroSettings) => {
    if (!isEditingForm || !form.weddingIntro) return;
    setSaveFailed(false);
    setIsContentDirty(hasContentChanges({ ...form, weddingIntro }, formBaseline));
    setFormState((current) => ({ ...current, weddingIntro }));
  }, [form, formBaseline, isEditingForm]);

  const setIntroPresetId = useCallback((introPresetId: InvitationIntroChoice) => {
    if (form.weddingIntro !== undefined) return;
    if (form.introPresetId === introPresetId) return;
    markFormDirty();
    setFormState((current) => ({ ...current, introPresetId }));
  }, [form.introPresetId, form.weddingIntro, markFormDirty]);

  const setMusicEnabled = useCallback(
    (musicEnabled: boolean) => {
      markFormDirty();
      setFormState((current) => ({
        ...current,
        musicEnabled,
      }));
    },
    [markFormDirty]
  );

  const updatePersonField = useCallback(
    (role: 'groom' | 'bride', field: 'name' | 'order' | 'phone', value: string) => {
      markFormDirty();
      setFormState((current) => {
        const updated = { ...current, [role]: { ...current[role], [field]: value } };
        return field === 'name' ? suggestWeddingCopy(updated, current) : updated;
      });
    },
    [markFormDirty]
  );

  const updateParentField = useCallback(
    (
      role: 'groom' | 'bride',
      parent: 'father' | 'mother',
      field: keyof ManageParentState,
      value: string
    ) => {
      markFormDirty();
      setFormState((current) => ({
        ...current,
        [role]: {
          ...current[role],
          [parent]: {
            ...current[role][parent],
            [field]: value,
          },
        },
      }));
    },
    [markFormDirty]
  );

  const requestDashboardSync = useCallback(
    async (nextNotice?: string, options: RefreshInvitationDashboardOptions = {}) => {
      if (dashboardLoading) {
        return false;
      }

      clearAuthError();
      if (nextNotice) {
        setNotice(nextNotice);
      }

      return refreshDashboard(options);
    },
    [clearAuthError, dashboardLoading, refreshDashboard, setNotice]
  );

  const openEditorModal = useCallback(async (initialStep = 0) => {
    if (dashboardLoading || editorModalVisible || editorPreparingVisible || onboardingVisible) {
      return;
    }

    clearAuthError();
    setNotice('');
    setEditorPreparingMessage(
      dashboard
        ? '청첩장 편집 화면을 준비하고 있습니다.'
        : '최신 청첩장 정보를 불러오고 있습니다.'
    );
    setEditorPreparingVisible(true);

    try {
      const target = { dashboard };
      if (!target.dashboard) {
        setNotice('운영 데이터를 불러온 뒤 편집 작업을 시작합니다.');
        const synced = await requestDashboardSync(undefined, { onLoaded: (latest) => { target.dashboard = latest; } });
        if (!synced) {
          return;
        }
      }
      if (!target.dashboard?.permissions.canEditInvitation) {
        setNotice('현재 연동 상태에서는 내용을 수정할 수 없습니다. 편집 권한이 있는 계정이나 링크로 다시 연결해 주세요.');
        return;
      }

      hydrateForm(target.dashboard);
      await new Promise((resolve) => setTimeout(resolve, 120));
      setEditorStepIndex(EDITOR_STEPS[initialStep] ? initialStep : 0);
      setEditorModalVisible(true);
    } finally {
      setEditorPreparingVisible(false);
    }
  }, [
    clearAuthError,
    dashboard,
    dashboardLoading,
    editorModalVisible,
    editorPreparingVisible,
    hydrateForm,
    onboardingVisible,
    requestDashboardSync,
    setNotice,
  ]);

  const closeEditorModal = useCallback(() => {
    setEditorModalVisible(false);
    setEditorStepIndex(0);
    setIsContentDirty(false);
  }, []);

  const closeOnboarding = useCallback(() => {
    setOnboardingVisible(false);
    setOnboardingStepIndex(0);
    setIsContentDirty(false);
    clearPendingManageOnboarding();
  }, [clearPendingManageOnboarding]);

  const persistForm = useCallback(
    async (options: {
      onSavedVersion?: (version: number | undefined) => void;
      closeOnSuccess?: boolean;
      notice?: string;
      suppressNotice?: boolean;
      applyPublicationChange?: boolean;
    }) => {
      if (!dashboard) {
        return false;
      }
      if (formPageSlugRef.current !== dashboard.page.slug) {
        setNotice('편집 중인 청첩장이 변경되었습니다. 편집 창을 닫고 현재 청첩장을 다시 열어 주세요.');
        return false;
      }
      if (hasSaveConflict) {
        setNotice('작성한 내용은 그대로 있습니다. 최신 저장본을 확인한 뒤 다시 저장해 주세요.');
        return false;
      }

      setRowError(undefined);
      const savePolicy = resolveEditorSavePolicy({
        savedPublished,
        requestedPublished: form.published,
        applyPublicationChange: options.applyPublicationChange ?? true,
      });

      if (!canSaveEditorNames(form, savePolicy.published)) {
        setSaveFailed(true);
        setEditorStepIndex(0);
        setNotice('신랑과 신부 이름은 비워둘 수 없습니다.');
        return false;
      }

      const contactError = getEditorContactError(form);
      if (contactError) {
        setSaveFailed(true);
        setEditorStepIndex(EDITOR_STEPS.findIndex(step => step.key === contactError.step));
        setNotice(contactError.message);
        return false;
      }

      const savedSchedule = readWeddingDateTimeInputs(dashboard.page.config);
      const scheduleError = getWeddingDateTimeInputError(form, Boolean(savedSchedule.weddingDateInput));
      if (scheduleError) {
        setSaveFailed(true);
        setEditorStepIndex(EDITOR_STEPS.findIndex(step => step.key === 'schedule'));
        setNotice(scheduleError);
        return false;
      }

      for (const [label, field, stepKey] of [
        ['신랑측 계좌', 'groomAccounts', 'greeting'],
        ['신부측 계좌', 'brideAccounts', 'greeting'],
        ['교통 안내', 'venueGuide', 'location'],
        ['화환 안내', 'wreathGuide', 'location'],
      ] as const) {
        const value = form[field];
        const incomplete = validateEditorRows(value, stepKey === 'location' ? formBaseline[field] : undefined);
        if (incomplete !== null) {
          const row = incomplete - 1;
          const column = readEditorRows(value)[row].findIndex(cell => !cell.trim());
          setRowError({ field, row, column });
          setSaveFailed(true);
          setEditorStepIndex(EDITOR_STEPS.findIndex(step => step.key === stepKey));
          setNotice(`${label} ${incomplete}번째 항목을 모두 입력하거나 해당 항목을 삭제해 주세요.`);
          return false;
        }
      }

      const storedForm = editorFormForStorage(form, savePolicy.published);
      const nextConfig = buildConfigFromForm({ dashboard, form: storedForm });

      if (savePolicy.requiresPublishConfirmation && form.weddingIntro !== undefined) {
        const [first] = weddingReadiness(form).missing;
        if (first) {
          setSaveFailed(true);
          if (onboardingVisible) setOnboardingStepIndex(first.step === 'basic' ? 0 : 1);
          else setEditorStepIndex(EDITOR_STEPS.findIndex(step => step.key === first.step));
          setNotice(`공개 전에 ${first.label} 항목을 확인해 주세요. 비공개로 내용만 저장할 수도 있습니다.`);
          return false;
        }
      }

      let saveAttempted = false;
      let savedVersion: number | undefined;
      const performSave = async () => {
        saveAttempted = true;
        setIsSaving(true);
        try {
          const result = await saveCurrentPageConfig(nextConfig, {
            expectedVersion: formVersionRef.current,
            published: savePolicy.published,
            defaultTheme: form.defaultTheme,
          });
          if (result === 'conflict') {
            setHasSaveConflict(true);
            setConflictDashboard(null);
            setNotice('다른 곳에서 먼저 저장했습니다. 작성한 내용은 그대로 있습니다. 최신 저장본을 확인해 주세요.');
            return false;
          }
          savedVersion = result?.version;
          return result !== null;
        } finally {
          setIsSaving(false);
        }
      };

      const saved =
        savePolicy.requiresPublishConfirmation
          ? await runHighRiskAction(
              {
                title: '청첩장을 공개할까요?',
                description:
                  '공개 전환은 하객에게 바로 노출되는 민감한 작업입니다. 로그인 세션을 다시 확인한 뒤 저장합니다.',
                confirmLabel: '저장하고 공개',
              },
              performSave
            )
          : await performSave();

      if (!saved) {
        setSaveFailed(saveAttempted);
        return false;
      }

      formVersionRef.current = savedVersion;
      options.onSavedVersion?.(savedVersion);
      let savedForm = { ...form, published: savePolicy.published };
      if (form.legacyWeddingDateTimeLabel) {
        const { legacyWeddingDateTimeLabel } = readWeddingDateTimeInputs(nextConfig);
        setFormState(current => ({ ...current, legacyWeddingDateTimeLabel }));
        savedForm = { ...savedForm, legacyWeddingDateTimeLabel };
      }
      setFormBaseline(savedForm);
      setSavedPublished(savePolicy.published);
      updateSavedIntroPreset(nextConfig.introPresetId);
      setIsContentDirty(false);
      setSaveFailed(false);
      setLastSavedAt(new Date().toISOString());

      if (!options.suppressNotice && options.notice) {
        setNotice(options.notice);
      }

      if (options.closeOnSuccess) {
        closeOnboarding();
      }

      return true;
    },
    [
      closeOnboarding,
      dashboard,
      form,
      formBaseline,
      hasSaveConflict,
      onboardingVisible,
      runHighRiskAction,
      saveCurrentPageConfig,
      savedPublished,
      setNotice,
      updateSavedIntroPreset,
    ]
  );

  const reviewSaveConflict = useCallback(async () => {
    await requestDashboardSync(undefined, {
      onLoaded: (latest) => {
        if (formPageSlugRef.current !== latest.page.slug) return;
        setConflictDashboard(latest);
        setNotice('최신 저장본을 불러왔습니다. 변경사항을 확인한 뒤 다시 적용해 주세요.');
      },
    });
  }, [requestDashboardSync, setNotice]);

  const conflictChanges = useMemo(() => {
    if (!conflictDashboard) return null;
    const latest = buildManageFormFromDashboard(conflictDashboard);
    const changes = formBaseline.weddingIntro
      ? rebaseWeddingEditorDraft(formBaseline, form, latest, RELATED_EDITOR_FIELDS)
      : rebaseEditorDraft(formBaseline, form, latest, RELATED_EDITOR_FIELDS);
    return { ...changes, latest };
  }, [conflictDashboard, form, formBaseline]);

  const applySaveConflict = useCallback((chosen?: ManageFormState) => {
    if (!conflictDashboard || !conflictChanges || formPageSlugRef.current !== conflictDashboard.page.slug) return;
    const { latest } = conflictChanges;
    const rebased = chosen ?? conflictChanges.form;
    setFormBaseline(latest);
    formVersionRef.current = conflictDashboard.page.version;
    setFormState(rebased);
    setSavedPublished(latest.published);
    updateSavedIntroPreset(conflictDashboard.page.config.introPresetId);
    setLastSavedAt(conflictDashboard.page.lastSavedAt ?? null);
    setIsContentDirty(hasContentChanges(rebased, latest));
    setHasSaveConflict(false);
    setConflictDashboard(null);
    setSaveFailed(false);
    clearAuthError();
    setNotice('선택한 내용을 편집창에 적용했습니다. 내용을 확인한 뒤 저장해 주세요.');
  }, [clearAuthError, conflictChanges, conflictDashboard, setNotice, updateSavedIntroPreset]);

  const handleSave = useCallback(async () => {
    const saved = await persistForm({
      notice: '운영 정보를 저장했습니다.',
    });

    if (saved) {
      closeEditorModal();
    }
  }, [closeEditorModal, persistForm]);

  const handleOnboardingNext = useCallback(async () => {
    const validationMessage = getOnboardingValidationMessage(onboardingStepIndex, form);
    if (validationMessage) {
      setNotice(validationMessage);
      return;
    }

    if (onboardingStepIndex === ONBOARDING_STEPS.length - 1) {
      await persistForm({
        closeOnSuccess: true,
        notice: '기본 예식 정보를 저장했습니다.',
      });
      return;
    }

    setNotice('');
    setOnboardingStepIndex((current) => current + 1);
  }, [form, onboardingStepIndex, persistForm, setNotice]);

  const handleTogglePublished = useCallback(async () => {
    if (!dashboard) {
      return;
    }

    const nextPublished = !dashboard.page.published;
    const saved = buildManageFormFromDashboard(dashboard);
    if (nextPublished && saved.weddingIntro !== undefined) {
      const { missing } = weddingReadiness(saved);
      if (missing.length) {
        setNotice(`편집에서 ${missing.map(item => item.label).join(', ')} 항목을 채운 후 공개해 주세요.`);
        return;
      }
    }
    const changed = nextPublished
      ? await runHighRiskAction(
          {
            title: '청첩장을 공개할까요?',
            description:
              '공개 전환은 하객이 바로 볼 수 있는 민감한 작업입니다. 로그인 세션을 다시 확인한 뒤 진행합니다.',
            confirmLabel: '공개하기',
          },
          () => setPublishedState(true)
        )
      : await setPublishedState(false);

    if (changed) {
      setPublished(nextPublished);
      setNotice(
        nextPublished
          ? '페이지를 공개 상태로 전환했습니다.'
          : '페이지를 비공개 상태로 전환했습니다.'
      );
    }
  }, [dashboard, runHighRiskAction, setNotice, setPublished, setPublishedState]);

  return {
    form,
    setForm,
    formBaseline,
    formVersion: formVersionRef.current,
    formPageSlug: formPageSlugRef.current,
    rowError,
    editorModalVisible,
    editorPreparingVisible,
    editorPreparingMessage,
    editorStepIndex,
    onboardingVisible,
    onboardingStepIndex,
    isSaving,
    isContentDirty,
    isFormDirty,
    savedPublished,
    savedWeddingIntro: formBaseline.weddingIntro,
    savedIntroPresetId,
    hasUnknownSavedIntroPreset,
    lastSavedAt,
    saveFailed,
    hasSaveConflict,
    conflictChanges,
    reviewSaveConflict,
    applySaveConflict,
    onboardingValidationMessage,
    galleryPreviewItems,
    previewGalleryImages,
    coverPreviewUrl,
    mapLatitude,
    mapLongitude,
    mapMarkerTitle,
    mapPreviewUrl,
    currentEditorStep,
    isFirstEditorStep,
    isLastEditorStep,
    updateField,
    setMapProviders,
    setPublished,
    setDefaultTheme,
    setMusicEnabled,
    setWeddingIntro,
    setIntroPresetId,
    updatePersonField,
    updateParentField,
    requestDashboardSync,
    openEditorModal,
    closeEditorModal,
    closeOnboarding,
    handleSave,
    handleOnboardingNext,
    handleTogglePublished,
    persistForm,
    setEditorStepIndex,
    setOnboardingStepIndex,
  };
}
