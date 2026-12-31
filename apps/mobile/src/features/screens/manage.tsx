import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Image } from 'expo-image';
import ivoryFlowers from '../../../assets/editorial/ivory-flowers.webp';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Keyboard, Linking, View } from 'react-native';
import { formatWeddingDateTimeLabel, isValidWeddingDateTime } from '../../../../../src/contracts/weddingDateTime';

import { EditorChangePicker } from '../manage/components/EditorChangePicker';
import { EditorPreparingModal } from '../manage/components/EditorPreparingModal';
import { LinkedInvitationsSection } from '../manage/components/LinkedInvitationsSection';
import { InvitationDesignModal, type DesignFeedback } from '../manage/components/InvitationThemeActionList';
import { LiveDraftPreview } from '../manage/components/LiveDraftPreview';
import { EditorStepNavigation } from '../manage/components/EditorStepNavigation';
import { weddingReadiness, type ReviewTarget, type ReviewStep } from '../manage/editorReadiness';
import { ManageEditorStepContent } from '../manage/components/ManageEditorStepContent';
import { OnboardingModal } from '../manage/components/OnboardingModal';
import { PeriodExtensionModal } from '../manage/components/PeriodExtensionModal';
import { useAddressSearch } from '../manage/hooks/useAddressSearch';
import { getWeddingSchedulePreview } from '../manage/editorWeddingDateTime';
import { formatDisplayPeriod } from '../manage/linkedInvitationDisplay';
import { getEditorFinalActionLabel } from '../manage/editorSavePolicy';
import { useImageUpload } from '../manage/hooks/useImageUpload';
import { useEditorRecovery } from '../manage/hooks/useEditorRecovery';
import { useInvitationSendCover } from '../manage/hooks/useInvitationSendCover';
import { useInvitationForm } from '../manage/hooks/useInvitationForm';
import { useLinkedInvitationManager } from '../manage/hooks/useLinkedInvitationManager';
import { useMusicLibrary } from '../manage/hooks/useMusicLibrary';
import { usePeriodExtensionPurchase } from '../manage/hooks/usePeriodExtensionPurchase';
import { manageStyles } from '../manage/manageStyles';
import { EDITOR_STEPS, type EditorStepKey } from '../manage/shared';
import { AccountInvitationsSection } from '../../components/AccountInvitationsSection';
import { ActionButton } from '../../components/ActionButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ModalFeedback } from '../../components/ModalPrimitives';
import { BulletList } from '../../components/BulletList';
import { DraftInvitationsSection } from '../../components/DraftInvitationsSection';
import { InvitationEditorWorkspace } from '../../components/manage/InvitationEditorWorkspace';
import { SectionCard } from '../../components/SectionCard';
import { useAuth } from '../../contexts/AuthContext';
import { useDrafts } from '../../contexts/DraftsContext';
import { useInvitationOps } from '../../contexts/InvitationOpsContext';
import { usePreferences } from '../../contexts/PreferencesContext';
import {
  issueMobileClientEditorLinkToken,
  revokeMobileClientEditorLinkTokens,
  validateMobileClientEditorSession,
} from '../../lib/api';
import { buildManageAppDeepLink } from '../../lib/appDeepLink';
import {
  getSelectedInvitationTheme,
  type InvitationThemeSelection,
  type LinkedInvitationCard,
} from '../../lib/linkedInvitationCards';
import { copyTextWithFallback } from '../../lib/textTransfer';
import { createPrivatePreviewUrl } from '../../lib/apiPreview';
import type { InvitationIntroPresetId } from '../../lib/invitationIntroCatalog';
import { WEDDING_INTRO_DESIGNS, isWeddingIntroDesign, type WeddingIntroChoice, type WeddingIntroDesign } from '../../lib/weddingIntro';
import { buildInvitationIntroSamplePreviewUrl, buildWeddingIntroSamplePreviewUrl } from '../../lib/weddingIntroPreview';
import { normalizeEventTypeKey } from '../../../../../src/lib/eventTypes';
import { getVerifiedMobileShareTarget, type MobileShareAction } from '../../lib/invitationSharing';
import type {
  MobileInvitationThemeKey,
} from '../../types/mobileInvitation';

export default function ManageScreen() {
  const { editSlug, designSlug } = useLocalSearchParams<{ editSlug?: string; designSlug?: string }>();
  const { apiBaseUrl, palette, fontScale } = usePreferences();
  const { drafts, isReady: draftsReady } = useDrafts();
  const {
    activateStoredSession,
    authError,
    clearAuthError,
    clearPendingManageOnboarding,
    customerSession,
    getHighRiskToken,
    logout,
    pendingManageOnboarding,
    runHighRiskAction,
    session,
  } = useAuth();
  const {
    dashboard,
    dashboardLoading,
    pageSummary,
    refreshDashboard,
    saveCurrentPageConfig,
    setPublishedState,
  } = useInvitationOps();
  const [notice, setNotice] = useState('');
  const [needsRefreshRetry, setNeedsRefreshRetry] = useState(false);
  const [openingReview, setOpeningReview] = useState(false);
  const [review, setReview] = useState<{ step: EditorStepKey; target: ReviewTarget }>();
  const savingEditor = useRef(false);
  const [showDraftPreview, setShowDraftPreview] = useState(false);
  const [isEditorFinalizing, setIsEditorFinalizing] = useState(false);
  const [isIssuingAppLink, setIsIssuingAppLink] = useState(false);
  const [isRevokingAppLink, setIsRevokingAppLink] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [savedNextSteps, setSavedNextSteps] = useState<{
    uid?: string; slug: string; version: number; theme: MobileInvitationThemeKey;
  } | null>(null);
  const [listTab, setListTab] = useState<'owned' | 'linked'>(() =>
    customerSession?.uid || !session ? 'owned' : 'linked');
  const activeCustomer = useRef(customerSession?.uid);
  activeCustomer.current = customerSession?.uid;
  useEffect(() => {
    setListTab(customerSession?.uid ? 'owned' : 'linked');
    setAdvancedExpanded(false);
  }, [customerSession?.uid]);
  const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const [selection, setSelection] = useState<InvitationThemeSelection | null>(null);
  const [designFeedback, setDesignFeedback] = useState<DesignFeedback | null>(null);
  const [pendingAction, setPendingAction] = useState<MobileShareAction['kind'] | 'preview' | null>(null);
  const isOpeningPreview = pendingAction === 'preview';
  const activeSession = useRef(session);
  activeSession.current = session;
  const reviewReturn = useRef<{ resume: () => void } | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') reviewReturn.current?.resume();
    });
    return () => {
      subscription.remove();
      reviewReturn.current = null;
    };
  }, [apiBaseUrl, customerSession?.uid, session?.pageSlug, session?.token]);

  const invitationForm = useInvitationForm({
    dashboard,
    pendingManageOnboarding,
    dashboardLoading,
    clearAuthError,
    clearPendingManageOnboarding,
    refreshDashboard,
    saveCurrentPageConfig,
    setPublishedState,
    setNotice,
  });

  const { openEditorModal, closeEditorModal, editorModalVisible, formPageSlug } = invitationForm;
  const editorIdentity = useRef({ apiBaseUrl, uid: customerSession?.uid, token: session?.token });
  if (!editorModalVisible && !invitationForm.editorPreparingVisible) {
    editorIdentity.current = { apiBaseUrl, uid: customerSession?.uid, token: session?.token };
  }
  const sameEditor = editorIdentity.current.apiBaseUrl === apiBaseUrl &&
    editorIdentity.current.uid === customerSession?.uid && editorIdentity.current.token === session?.token;
  const pendingPrivate = invitationForm.formBaseline.published && !invitationForm.form.published;
  const showOwned = listTab === 'owned' || (!session && !customerSession?.uid);
  useEffect(() => {
    setSavedNextSteps(null);
    setNotice('');
  }, [session?.pageSlug, customerSession?.uid, apiBaseUrl]);
  useEffect(() => {
    if (!editorModalVisible || (sameEditor && formPageSlug === session?.pageSlug)) return;
    closeEditorModal();
    setConfirmDiscard(false);
  }, [editorModalVisible, sameEditor, formPageSlug, session?.pageSlug, closeEditorModal]);
  useEffect(() => { setReview(undefined); setShowDraftPreview(false); }, [invitationForm.editorModalVisible, session?.pageSlug]);
  useEffect(() => {
    if (!editSlug || !session?.pageSlug) return;
    if (session.pageSlug !== editSlug) {
      router.setParams({ editSlug: '' });
      setNotice('편집할 청첩장이 바뀌었습니다. 목록에서 청첩장을 다시 선택해 주세요.');
      return;
    }
    if (dashboard?.page.slug !== editSlug || dashboardLoading) return;
    router.setParams({ editSlug: '' });
    void openEditorModal();
  }, [dashboard?.page.slug, dashboardLoading, editSlug, openEditorModal, session?.pageSlug]);

  const {
    activeLinkedInvitationCard,
    additionalLinkedInvitationCards,
    previewLinkTargetCard,
    previewLinkThemeKeys,
    activatingLinkedInvitationSlug,
    reloadLinkedInvitationCards,
    handleLinkAnotherInvitation,
    handleActivateLinkedInvitation,
    openPreviewLinkModal,
    closePreviewLinkModal,
  } = useLinkedInvitationManager({
    apiBaseUrl,
    dashboardConfig: dashboard?.page.config,
    links: dashboard?.links,
    pageSummary,
    session,
    activateStoredSession,
    logout,
    clearAuthError,
    setNotice,
  });

  useEffect(() => {
    setSelection(null);
    setDesignFeedback(null);
    closePreviewLinkModal();
  }, [apiBaseUrl, session?.token, session?.pageSlug, customerSession?.uid, closePreviewLinkModal]);

  useEffect(() => {
    if (!designSlug || !session?.pageSlug || editSlug) return;
    if (session.pageSlug !== designSlug) {
      router.setParams({ designSlug: '' });
      setNotice('청첩장이 바뀌었습니다. 목록에서 디자인을 다시 열어 주세요.');
      return;
    }
    if (dashboard?.page.slug !== designSlug || dashboardLoading) return;
    router.setParams({ designSlug: '' });
    setDesignFeedback(null);
    openPreviewLinkModal(designSlug);
  }, [dashboard?.page.slug, dashboardLoading, designSlug, editSlug, openPreviewLinkModal, session?.pageSlug]);

  const sendCover = useInvitationSendCover(apiBaseUrl, previewLinkTargetCard, dashboard);
  const selectedTheme = previewLinkTargetCard &&
    getSelectedInvitationTheme(previewLinkTargetCard, selection, previewLinkTargetCard.defaultTheme);
  const editorTheme = selection && selection.slug === dashboard?.page.slug
    ? selection.theme : invitationForm.form.defaultTheme;
  const isWedding = normalizeEventTypeKey(dashboard?.page.config.eventType) === 'wedding';
  const editorDesign = isWeddingIntroDesign(editorTheme) ? editorTheme : 'simple';
  const pageData = dashboard?.page.config.pageData;
  const cover = pageData?.themeOverrides?.simple?.weddingCover ?? pageData?.weddingCover;
  const matchingEditor = Boolean(sameEditor && dashboard?.permissions.canEditInvitation &&
    invitationForm.formPageSlug === dashboard.page.slug && session?.pageSlug === dashboard.page.slug);
  const chooseDesign = (theme: WeddingIntroDesign) => {
    if (dashboard) setSelection({ slug: dashboard.page.slug, theme });
  };
  const readiness = isWedding ? weddingReadiness(invitationForm.form) : null;
  const reviewTarget = review?.step === invitationForm.currentEditorStep.key ? review.target : undefined;
  const selectStep = (index: number) => {
    Keyboard.dismiss();
    setReview(undefined);
    invitationForm.setEditorStepIndex(index);
  };
  const editReviewItem: ReviewStep = (step, target) => {
    setReview({ step, target });
    invitationForm.setEditorStepIndex(EDITOR_STEPS.findIndex(item => item.key === step));
  };
  const returnToReview = () => {
    const item = readiness?.rows.find(row => row.target === reviewTarget);
    selectStep(EDITOR_STEPS.length - 1);
    const result = item ? item.label + (item.value ? ' 입력됨' : ' 확인 필요') : '편집본';
    AccessibilityInfo.announceForAccessibility('최종 확인 · ' + result);
  };
  const openDraft = isWedding && matchingEditor
    ? () => { Keyboard.dismiss(); setShowDraftPreview(true); } : undefined;

  const addressSearch = useAddressSearch({
    apiBaseUrl,
    editorSlug: invitationForm.editorModalVisible && !invitationForm.isSaving
      && invitationForm.currentEditorStep.key === 'location' && session?.pageSlug === dashboard?.page.slug
      ? dashboard?.page.slug ?? null : null,
    address: invitationForm.form.ceremonyAddress,
    setForm: invitationForm.setForm,
    setNotice,
  });

  const musicLibrary = useMusicLibrary({
    apiBaseUrl,
    supportsMusicFeature: dashboard?.page.features.showMusic ?? false,
    form: invitationForm.form,
    setForm: invitationForm.setForm,
    setNotice,
  });

  const imageUpload = useImageUpload({
    editorOpen: invitationForm.editorModalVisible,
    apiBaseUrl,
    dashboard,
    session,
    galleryPreviewItems: invitationForm.galleryPreviewItems,
    setForm: invitationForm.setForm,
    setNotice,
  });

  const recovery = useEditorRecovery({
    open: isWedding && invitationForm.editorModalVisible && matchingEditor,
    apiBaseUrl,
    slug: dashboard?.page.slug,
    identity: customerSession?.uid ? 'account:' + customerSession.uid : session ? 'link:' + session.token : undefined,
    baseline: invitationForm.formBaseline,
    form: invitationForm.form,
    dirty: invitationForm.isContentDirty,
    version: invitationForm.formVersion,
    step: invitationForm.editorStepIndex,
  });
  const recoveryPending = recovery.checking || Boolean(recovery.draft);

  const handleCloseEditorModal = async (discard = false) => {
    if (recoveryPending) {
      invitationForm.closeEditorModal();
      return;
    }
    if (imageUpload.uploadProgress) {
      setNotice('이미지 업로드가 끝난 뒤 편집창을 닫아 주세요.');
      return;
    }

    if (isEditorFinalizing || invitationForm.isSaving) {
      return;
    }

    if ((invitationForm.isFormDirty || imageUpload.failedUploads.length > 0) && !discard) {
      setConfirmDiscard(true);
      return;
    }

    setIsEditorFinalizing(true);
    try {
      recovery.clear();
      const cleaned = await imageUpload.discardTrackedUploads();
      invitationForm.closeEditorModal();
      setConfirmDiscard(false);

      if (!cleaned) {
        setNotice(
          '편집창은 닫았지만 임시 업로드 이미지를 정리하지 못했습니다. 잠시 후 다시 확인해 주세요.'
        );
      }
    } finally {
      setIsEditorFinalizing(false);
    }
  };

  const handleSaveEditor = async ({ close = true, advance = false, applyPublicationChange = true } = {}) => {
    Keyboard.dismiss();
    if (addressSearch.isSearchingAddress || addressSearch.hasPendingSearch()) {
      setNotice('주소 검색이 끝난 뒤 저장해 주세요.');
      return false;
    }
    if (imageUpload.uploadProgress) {
      setNotice('이미지 업로드가 끝난 뒤 저장해 주세요.');
      return false;
    }

    if (close && imageUpload.failedUploads.length) {
      setConfirmDiscard(false);
      invitationForm.setEditorStepIndex(EDITOR_STEPS.findIndex(step => step.key === 'images'));
      setNotice('올리지 못한 사진이 있습니다. 해당 사진을 재시도하거나 건너뛰기를 눌러 주세요.');
      return false;
    }
    if (savingEditor.current || invitationForm.isSaving || isEditorFinalizing) {
      return false;
    }

    savingEditor.current = true;
    setNotice('');
    setIsEditorFinalizing(true);
    try {
      let version: number | undefined;
      const saved = await invitationForm.persistForm({
        onSavedVersion: value => { version = value; },
        notice: '청첩장 내용을 저장했습니다.',
        suppressNotice: true,
        applyPublicationChange: applyPublicationChange && invitationForm.isLastEditorStep,
      });

      if (!saved) {
        setConfirmDiscard(false);
        return false;
      }

      recovery.clear();
      const cleaned = await imageUpload.finalizeTrackedUploads(invitationForm.form);
      if (close) {
        invitationForm.closeEditorModal();
        setConfirmDiscard(false);
        if (version !== undefined && session && activeSession.current?.token === session.token &&
            activeCustomer.current === customerSession?.uid) {
          setSavedNextSteps({
            uid: customerSession?.uid, slug: session.pageSlug, version,
            theme: activeLinkedInvitationCard?.slug === session.pageSlug
              ? getSelectedInvitationTheme(activeLinkedInvitationCard, selection, editorTheme)
              : editorTheme,
          });
        }
      } else if (advance) {
        invitationForm.setEditorStepIndex(current => Math.min(EDITOR_STEPS.length - 1, current + 1));
      }
      setNotice(
        cleaned
          ? (close ? '청첩장 내용을 저장했습니다.' : '')
          : '청첩장 내용은 저장했지만 임시 업로드 이미지를 정리하지 못했습니다. 잠시 후 다시 확인해 주세요.'
      );
      return true;
    } finally {
      savingEditor.current = false;
      setIsEditorFinalizing(false);
    }
  };

  const needsDashboard = Boolean(session && !dashboard);
  const accountListRefreshKey = editorModalVisible ? null : dashboard
    ? `${dashboard.page.slug}:${dashboard.page.version}:${dashboard.page.published}`
    : undefined;
  const dashboardDateTime = dashboard?.page.config.weddingDateTime;
  const dashboardWeddingDate = isValidWeddingDateTime(dashboardDateTime)
    ? formatWeddingDateTimeLabel(dashboardDateTime)
    : dashboard?.page.config.date;
  const canRequestDashboardSync = !dashboardLoading;
  const maxGalleryImageCount = dashboard?.page.features.maxGalleryImages ?? 0;
  const supportsMusicFeature = dashboard?.page.features.showMusic ?? false;
  const selectedMusicCategoryLabel =
    musicLibrary.selectedMusicCategory?.label ?? '선택해 주세요';
  const isEditorBusy =
    recoveryPending ||
    invitationForm.isSaving ||
    isEditorFinalizing ||
    (invitationForm.hasSaveConflict && dashboardLoading) ||
    Boolean(imageUpload.uploadProgress);
  const displayPeriod = dashboard?.displayPeriod ?? pageSummary?.displayPeriod;
  const schedule = getWeddingSchedulePreview(invitationForm.form, displayPeriod);
  const showSchedule = invitationForm.currentEditorStep.key === 'schedule' || invitationForm.isLastEditorStep;
  const finalLabel = getEditorFinalActionLabel(
    invitationForm.savedPublished, invitationForm.form.published, invitationForm.formBaseline.published
  );
  const draft = invitationForm.form;
  const stepSummaries = readiness ? {
    ...Object.fromEntries(['basic', 'schedule', 'location'].map(step => {
      const count = readiness.missing.filter(item => item.step === step).length;
      return [step, count ? '필수 ' + count + '개 남음' : '필수 입력 완료'];
    })),
    greeting: draft.greetingMessage.trim() || draft.groomAccounts.length || draft.brideAccounts.length ? '입력됨' : '선택',
    images: draft.coverImageUrl || draft.galleryImages.length ? '사진 있음' : '선택',
    music: draft.musicEnabled ? '음악 켜짐' : '음악 꺼짐',
    settings: draft.published ? '공개 선택' : '비공개 선택',
  } : undefined;

  const {
    extensionModalVisible,
    pendingExtensionSlug,
    isRecoveringExtension,
    openExtensionModal,
    closeExtensionModal,
    handleRecoverExtension,
  } = usePeriodExtensionPurchase({
    activeLinkedInvitationCard,
    refreshDashboard,
    setNotice,
  });

  const handlePreviewWeddingIntro = async (theme: WeddingIntroDesign, choice: WeddingIntroChoice) => {
    try {
      const url = buildWeddingIntroSamplePreviewUrl(apiBaseUrl, theme, choice);
      await WebBrowser.openBrowserAsync(url, { controlsColor: palette.accent });
    } catch {
      setNotice('인트로 미리보기를 열지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
    }
  };

  const handlePreviewIntroPreset = async (presetId: InvitationIntroPresetId) => {
    try {
      const url = buildInvitationIntroSamplePreviewUrl(apiBaseUrl, presetId,
        normalizeEventTypeKey(dashboard?.page.config.eventType));
      await WebBrowser.openBrowserAsync(url, { controlsColor: palette.accent });
    } catch {
      setNotice('GIF 미리보기를 열지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
    }
  };

  const handleOpenDesign = (card: LinkedInvitationCard) => {
    if (pendingAction) return;
    setDesignFeedback(null);
    setSelection((current) => current?.slug === card.slug ? current : null);
    openPreviewLinkModal(card.slug);
  };

  const handleShare = async (card: LinkedInvitationCard, action: MobileShareAction) => {
    if (pendingAction) return;
    const inform = (message: string, tone: DesignFeedback['tone'] = 'error') => {
      if (action.kind === 'base') setNotice(message);
      else setDesignFeedback({ tone, message });
    };
    setPendingAction(action.kind);
    setDesignFeedback(null);
    try {
      const { url, notice } = await getVerifiedMobileShareTarget(
        apiBaseUrl, card, action, validateMobileClientEditorSession
      );
      if (activeSession.current?.token !== session?.token || activeCustomer.current !== customerSession?.uid) return;
      if (!url) {
        inform(notice);
        return;
      }
      if (action.kind === 'kakao') {
        try {
          await WebBrowser.openBrowserAsync(url, {
            enableDefaultShareMenuItem: false,
            controlsColor: palette.accent,
            createTask: true,
          });
        } catch {
          await Linking.openURL(url);
        }
        return;
      }
      const method = await copyTextWithFallback(url);
      const copied = action.kind === 'base' ? '기본 디자인 주소를 복사했습니다.' : '이 디자인의 하객용 링크를 복사했습니다.';
      inform(method === 'clipboard' ? copied : '이 기기에서는 복사 대신 공유창을 열었습니다.', 'success');
    } catch {
      inform(action.kind === 'kakao'
        ? '카카오톡 공유 화면을 열지 못했습니다. 선택한 디자인의 링크를 복사해 보내 주세요.'
        : '청첩장 주소를 전달하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setPendingAction(null);
    }
  };

  const handleOpenInApp = async () => {
    const manageAppLink = buildManageAppDeepLink();

    try {
      await Linking.openURL(manageAppLink);
      setNotice('앱 운영 화면을 다시 열었습니다.');
    } catch {
      router.replace('/manage');
      setNotice('앱 운영 화면을 다시 열었습니다.');
    }
  };

  const handleCopyAppLink = async () => {
    if (!session) {
      setNotice('먼저 청첩장을 연동해 주세요.');
      return;
    }

    await runHighRiskAction(
      {
        title: '앱 연동 링크를 발급할까요?',
        description:
          '앱 연동 링크는 15분 안에 한 번만 사용할 수 있습니다. 로그인 세션을 다시 확인한 뒤 발급합니다.',
        confirmLabel: '링크 발급',
      },
      async () => {
        const highRiskToken = getHighRiskToken(session.pageSlug);
        if (!highRiskToken) {
          setNotice('재인증 정보를 확인하지 못했습니다. 다시 시도해 주세요.');
          return false;
        }

        setIsIssuingAppLink(true);

        try {
          const response = await issueMobileClientEditorLinkToken(
            apiBaseUrl,
            session.pageSlug,
            session.token,
            highRiskToken
          );
          const method = await copyTextWithFallback(response.webFallbackUrl);
          setNotice(
            method === 'clipboard'
              ? '앱 연동 링크를 복사했습니다. 15분 안에 한 번만 사용할 수 있습니다.'
              : '이 기기에서는 복사 대신 공유창을 열었습니다. 앱 연동 링크는 15분 안에 한 번만 사용할 수 있습니다.'
          );
          return true;
        } catch (error) {
          setNotice(
            error instanceof Error
              ? error.message
              : '앱 연동 링크를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.'
          );
          return false;
        } finally {
          setIsIssuingAppLink(false);
        }
      }
    );
  };

  const handleRevokeAppLink = async () => {
    if (!session) {
      setNotice('먼저 청첩장을 연동해 주세요.');
      return;
    }

    await runHighRiskAction(
      {
        title: '앱 연동 링크를 폐기할까요?',
        description:
          '현재 발급된 앱 연동 링크를 모두 무효화합니다. 로그인 세션을 다시 확인한 뒤 진행합니다.',
        confirmLabel: '링크 폐기',
      },
      async () => {
        const highRiskToken = getHighRiskToken(session.pageSlug);
        if (!highRiskToken) {
          setNotice('재인증 정보를 확인하지 못했습니다. 다시 시도해 주세요.');
          return false;
        }

        setIsRevokingAppLink(true);

        try {
          const response = await revokeMobileClientEditorLinkTokens(
            apiBaseUrl,
            session.pageSlug,
            session.token,
            highRiskToken
          );
          setNotice(
            response.revokedCount > 0
              ? `활성 앱 연동 링크 ${response.revokedCount}개를 폐기했습니다.`
              : '현재 폐기할 활성 앱 연동 링크가 없습니다.'
          );
          return true;
        } catch (error) {
          setNotice(
            error instanceof Error
              ? error.message
              : '앱 연동 링크를 폐기하지 못했습니다. 잠시 후 다시 시도해 주세요.'
          );
          return false;
        } finally {
          setIsRevokingAppLink(false);
        }
      }
    );
  };

  const handleOpenMapUrl = async () => {
    if (!invitationForm.mapPreviewUrl) {
      setNotice('지도 링크를 먼저 확인해 주세요.');
      return;
    }

    try {
      try {
        await WebBrowser.openBrowserAsync(invitationForm.mapPreviewUrl, {
          enableDefaultShareMenuItem: true,
          controlsColor: palette.accent,
          createTask: true,
        });
        return;
      } catch {
        // noop
      }

      await Linking.openURL(invitationForm.mapPreviewUrl);
    } catch {
      setNotice('지도를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  };

  const handleRefreshManageScreen = async () => {
    try {
      await reloadLinkedInvitationCards({ syncWithServer: true });
      const synced = await invitationForm.requestDashboardSync();
      if (!synced) {
        setNeedsRefreshRetry(true);
        setNotice('운영 정보를 새로고침하지 못했습니다. 다시 시도해 주세요.');
        return;
      }

      setNeedsRefreshRetry(false);
      setNotice('운영 정보를 새로고침했습니다.');
    } catch {
      setNeedsRefreshRetry(true);
      setNotice('운영 정보를 새로고침하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  const handleOpenThemeLink = async (
    card: LinkedInvitationCard,
    themeKey: MobileInvitationThemeKey,
    showError: (message: string) => void = setNotice,
  ) => {
    const previewSession = card.session ?? (session?.pageSlug === card.slug ? session : null);
    if (pendingAction) return;
    if (!previewSession || previewSession.pageSlug !== card.slug) {
      showError('다시 로그인한 뒤 미리보기를 열어 주세요.');
      return;
    }

    showError('');
    setPendingAction('preview');
    try {
      const targetUrl = await createPrivatePreviewUrl(apiBaseUrl, card.slug, previewSession.token, themeKey);
      if (activeSession.current?.token !== session?.token || activeCustomer.current !== customerSession?.uid) return;
      try {
        await WebBrowser.openBrowserAsync(targetUrl, {
          enableDefaultShareMenuItem: false,
          controlsColor: palette.accent,
          createTask: true,
        });
        return;
      } catch {
        // noop
      }

      await Linking.openURL(targetUrl);
    } catch {
      showError('미리보기를 열지 못했습니다. 로그인과 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      setPendingAction(null);
    }
  };

  const reviewPage = session && dashboard?.page.slug === session.pageSlug && !dashboard.page.published &&
    dashboard.page.reviewStatus ? dashboard.page : null;
  const openReviewEditor = async () => {
    if (!session || !reviewPage || openingReview || !dashboard?.permissions.canManagePublication) return;
    const sameEditorSession = () => activeSession.current?.token === session.token &&
      activeSession.current?.pageSlug === reviewPage.slug && activeCustomer.current === customerSession?.uid;
    const request = {
      resume: () => {
        if (reviewReturn.current !== request) return;
        reviewReturn.current = null;
        if (sameEditorSession()) void refreshDashboard();
      },
    };
    reviewReturn.current = request;
    setOpeningReview(true);
    try {
      const url = new URL('/page-wizard/' + encodeURIComponent(reviewPage.slug), new URL(apiBaseUrl).origin);
      const result = await WebBrowser.openBrowserAsync(url.toString(), { controlsColor: palette.accent });
      // Android resolves on launch. Wait for the app to become active again.
      if (result.type !== 'opened') request.resume();
    } catch {
      if (reviewReturn.current === request) {
        reviewReturn.current = null;
        if (sameEditorSession()) setNotice('웹 편집 화면을 열지 못했습니다. 웹의 내 청첩장에서 수정하기를 선택해 주세요.');
      }
    } finally {
      setOpeningReview(false);
    }
  };

  const { conflictChanges } = invitationForm;
  const conflictRecovery = invitationForm.hasSaveConflict ? (
    <View style={{ gap: 8 }}>
      <ModalFeedback palette={palette} tone="notice">
        {conflictChanges?.hasOverlappingChanges
          ? '같은 항목을 두 곳에서 수정했습니다. 두 값을 비교하고 적용할 항목을 선택하세요. 저장은 별도로 진행합니다.'
          : '다른 곳에서 먼저 저장했습니다. 최신 저장본에 내 수정 사항을 다시 적용할 수 있습니다.'}
      </ModalFeedback>
      {conflictChanges ? (
        <>
          {activeLinkedInvitationCard ? <ActionButton
            variant="secondary"
            loading={isOpeningPreview}
            onPress={() => void handleOpenThemeLink(activeLinkedInvitationCard, getSelectedInvitationTheme(activeLinkedInvitationCard, selection))}
            fullWidth
          >
            최신 저장본 미리보기
          </ActionButton> : null}
          <EditorChangePicker latest={conflictChanges.latest} proposed={conflictChanges.form}
            onApply={invitationForm.applySaveConflict} />
        </>
      ) : (
        <ActionButton onPress={() => void invitationForm.reviewSaveConflict()} loading={dashboardLoading} fullWidth>
          최신 저장본 불러오기
        </ActionButton>
      )}
    </View>
  ) : null;

  return (
    <>
      <AppScreen
        title="마이페이지"
        subtitle="청첩장 목록 · 수정 · 공유 · 이용기간 관리"
      >
        {needsDashboard ? (
          <SectionCard
            title={dashboardLoading ? '운영 데이터를 불러오는 중' : '청첩장 정보를 확인해 주세요'}
            description="페이지 설정과 공개 링크를 서버에서 확인하고 있습니다."
          >
            {dashboardLoading ? <View style={manageStyles.loadingRow} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={palette.accent} />
              <AppText variant="muted" style={manageStyles.loadingText}>
                운영 데이터를 동기화하고 있습니다.
              </AppText>
            </View> : <ActionButton variant="secondary" onPress={() => void invitationForm.requestDashboardSync()} fullWidth>
              운영 정보 다시 불러오기
            </ActionButton>}
          </SectionCard>
        ) : null}

        {notice ? (
          <View
            style={[
              manageStyles.noticeBanner,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.cardBorder,
              },
            ]}
          >
            <AppText color={palette.textMuted} accessibilityLiveRegion="polite" style={manageStyles.noticeText}>
              {notice}
            </AppText>
          </View>
        ) : null}

        {authError ? (
          <View
            style={[
              manageStyles.noticeBanner,
              {
                backgroundColor: palette.dangerSoft,
                borderColor: palette.danger,
              },
            ]}
          >
            <AppText color={palette.danger} accessibilityRole="alert" style={manageStyles.noticeText}>
              {authError}
            </AppText>
          </View>
        ) : null}

        {reviewPage ? (
          <SectionCard
            title={reviewPage.reviewStatus === 'stale' ? '공개 검토 재요청 필요' : '공개 검토 중'}
            description={reviewPage.reviewStatus === 'stale'
              ? `${reviewPage.config.displayName} · 수정한 내용을 다시 검토 요청해 주세요. 웹에서 소유자 계정으로 로그인하고 최종 확인 단계에서 ‘저장하고 검토 요청’을 누르세요.`
              : `${reviewPage.config.displayName} · 관리자가 최신 저장본을 검토하고 있습니다. 공개 전까지 하객은 볼 수 없습니다.`}
          >
            {reviewPage.reviewStatus === 'stale' && dashboard?.permissions.canManagePublication ? (
              <ActionButton fullWidth loading={openingReview} disabled={dashboardLoading}
                onPress={() => void openReviewEditor()}>웹 편집 화면 열기</ActionButton>
            ) : null}
            <ActionButton fullWidth variant="secondary" loading={dashboardLoading} disabled={openingReview}
              onPress={() => void refreshDashboard()}>검토 상태 새로고침</ActionButton>
          </SectionCard>
        ) : null}

        {!reviewPage && savedNextSteps && activeLinkedInvitationCard && dashboard &&
          savedNextSteps.uid === customerSession?.uid &&
          savedNextSteps.slug === session?.pageSlug &&
          savedNextSteps.slug === activeLinkedInvitationCard.slug &&
          savedNextSteps.slug === dashboard.page.slug &&
          savedNextSteps.version === dashboard.page.version ? <SectionCard title="내용을 저장했습니다."
          description="저장된 내용을 미리보기에서 확인한 뒤 하객에게 공유하세요.">
          <View style={manageStyles.actionRow}>
            <ActionButton variant="secondary" style={manageStyles.actionHalfButton}
              loading={isOpeningPreview} onPress={() => void handleOpenThemeLink(activeLinkedInvitationCard, savedNextSteps.theme)}>
              저장본 미리보기
            </ActionButton>
            <ActionButton style={manageStyles.actionHalfButton} disabled={Boolean(pendingAction)}
              onPress={() => {
                setSelection({ slug: savedNextSteps.slug, theme: savedNextSteps.theme });
                handleOpenDesign(activeLinkedInvitationCard);
              }}>보내기</ActionButton>
          </View>
        </SectionCard> : null}

        {session || customerSession?.uid ? (
          <View style={manageStyles.actionRow}>
            <ActionButton style={manageStyles.actionHalfButton} variant={showOwned ? 'primary' : 'secondary'}
              accessibilityState={{ selected: showOwned }} onPress={() => setListTab('owned')}>
              내 청첩장
            </ActionButton>
            <ActionButton style={manageStyles.actionHalfButton} variant={showOwned ? 'secondary' : 'primary'}
              accessibilityState={{ selected: !showOwned }} onPress={() => setListTab('linked')}>
              기기 연동
            </ActionButton>
          </View>
        ) : null}
        {showOwned ? (
          <AccountInvitationsSection key={customerSession?.uid ?? 'login'} refreshKey={accountListRefreshKey} />
        ) : null}

        {!showOwned ? <LinkedInvitationsSection
          activeLinkedInvitationCard={activeLinkedInvitationCard}
          additionalLinkedInvitationCards={additionalLinkedInvitationCards}
          palette={palette}
          hasDashboard={Boolean(dashboard)}
          dashboardPublicUrl={dashboard?.links.publicUrl ?? null}
          dashboardPublished={dashboard?.page.published ?? false}
          dashboardWeddingDate={dashboardWeddingDate}
          dashboardCoverImageUrl={dashboard?.page.config.pageData?.coverImageThumbnailUrl || dashboard?.page.config.metadata?.images?.wedding || null}
          canRequestDashboardSync={canRequestDashboardSync}
          needsRefreshRetry={needsRefreshRetry}
          activatingLinkedInvitationSlug={activatingLinkedInvitationSlug}
          onOpenEditor={() => void invitationForm.openEditorModal()}
          onOpenDesign={handleOpenDesign}
          onTogglePublished={() => void invitationForm.handleTogglePublished()}
          pendingExtensionSlug={pendingExtensionSlug}
          onRecoverPendingPurchase={openExtensionModal}
          onCopyPublicUrl={(card) => void handleShare(card, { kind: 'base' })}
          onOpenInApp={() => void handleOpenInApp()}
          onRefresh={() => void handleRefreshManageScreen()}
          onActivateLinkedInvitation={(card) => void handleActivateLinkedInvitation(card)}
        /> : null}

        {!showOwned && !needsDashboard && !activeLinkedInvitationCard && draftsReady && drafts.length === 0 ? (
          <SectionCard
            title="이 기기에 연결된 청첩장이 없습니다"
            description="고객 계정에서 기존 청첩장을 불러오거나 새 청첩장을 만들어 보세요."
          >
            <Image
              source={ivoryFlowers}
              contentFit="cover"
              style={manageStyles.emptyIllustration}
              alt="아이보리 웨딩 꽃 장식"
            />
            <ActionButton fullWidth onPress={() => router.push('/create')}>
              새 청첩장 만들기
            </ActionButton>
          </SectionCard>
        ) : null}

        {showOwned ? <DraftInvitationsSection /> : null}

        <ActionButton variant="secondary" onPress={() => setAdvancedExpanded(value => !value)}>
          {advancedExpanded ? '기기 연동 설정 접기' : '다른 기기·청첩장 연동 설정'}
        </ActionButton>
        {advancedExpanded && session ? (
          <SectionCard
            title="앱 연동 링크"
            description="다른 기기에서는 1회용 앱 연동 링크로 바로 진입할 수 있습니다."
          >
            <BulletList
              items={[
                '링크는 발급 후 15분 동안만 유효합니다.',
                '발급된 링크는 1회만 사용할 수 있습니다.',
                '새 링크를 발급하면 이전 링크는 자동으로 무효화됩니다.',
              ]}
            />
            <View style={manageStyles.actionRow}>
              <ActionButton
                onPress={() => void handleCopyAppLink()}
                loading={isIssuingAppLink}
                disabled={isRevokingAppLink}
                style={manageStyles.actionHalfButton}
              >
                앱 연동 링크 복사
              </ActionButton>
              <ActionButton
                variant="secondary"
                onPress={() => void handleRevokeAppLink()}
                loading={isRevokingAppLink}
                disabled={isIssuingAppLink}
                style={manageStyles.actionHalfButton}
              >
                활성 링크 폐기
              </ActionButton>
            </View>
          </SectionCard>
        ) : null}

        {advancedExpanded ? <SectionCard
          title="연동 전환"
          description="현재 연동을 종료하고 다른 청첩장을 새로 연동합니다."
        >
          <ActionButton variant="secondary" onPress={() => void handleLinkAnotherInvitation()} fullWidth>
            다른 청첩장 연동하기
          </ActionButton>
        </SectionCard> : null}
      </AppScreen>

      <EditorPreparingModal
        visible={sameEditor && invitationForm.editorPreparingVisible}
        message={invitationForm.editorPreparingMessage}
      />

      <InvitationEditorWorkspace
        visible={sameEditor && invitationForm.editorModalVisible && formPageSlug === session?.pageSlug}
        onClose={() => void handleCloseEditorModal()}
        title={!isWedding && invitationForm.currentEditorStep.key === 'music' ? '배경음악' : invitationForm.currentEditorStep.title}
        description={!isWedding && invitationForm.currentEditorStep.key === 'music'
          ? '배경음악을 설정해 주세요.' : invitationForm.currentEditorStep.description}
        status={invitationForm.isSaving || isEditorFinalizing ? '저장 중' : invitationForm.saveFailed
          ? '저장 실패 · 입력은 유지됩니다' : invitationForm.isFormDirty
            ? recovery.savedLocally && invitationForm.isContentDirty ? '기기에 임시 저장됨' : '변경사항 있음' : '저장됨'}
        statusTone={invitationForm.saveFailed ? 'danger' : isEditorBusy || invitationForm.isFormDirty ? 'notice' : 'success'}
        publicationLabel={`현재 저장 상태 · ${invitationForm.savedPublished ? '공개 설정' : '비공개 설정'}`}
        steps={isWedding ? EDITOR_STEPS : EDITOR_STEPS.map(step => step.key === 'music' ? { ...step, title: '배경음악' } : step)}
        focusOnRowError={Boolean(invitationForm.rowError)}
        completionLabel={readiness?.label}
        published={invitationForm.savedPublished}
        pendingPrivate={pendingPrivate && invitationForm.savedPublished}
        onPreviewDraft={openDraft}
        activeStepIndex={invitationForm.editorStepIndex}
        onSelectStep={selectStep}
        stepSummaries={stepSummaries}
        reviewing={Boolean(reviewTarget)}
        onSaveCurrent={() => void handleSaveEditor({ close: false, applyPublicationChange: false })}
        saveDisabled={addressSearch.isSearchingAddress}
        onPreview={() => {
          if (activeLinkedInvitationCard) {
            const savedOnly = invitationForm.isFormDirty ? '저장된 내용으로 미리봅니다. 아직 저장하지 않은 변경사항은 편집창에 남아 있습니다.' : '';
            void handleOpenThemeLink(
              activeLinkedInvitationCard,
              getSelectedInvitationTheme(activeLinkedInvitationCard, selection),
              (error) => setNotice(error || savedOnly)
            );
          }
        }}
        busy={isEditorBusy || isOpeningPreview}
        compactFooter={<ActionButton fullWidth loading={isEditorBusy} disabled={addressSearch.isSearchingAddress}
          onPress={() => void handleSaveEditor({ close: false, applyPublicationChange: false })}>
          {invitationForm.isLastEditorStep ? '내용만 저장' : '내용 저장'}
        </ActionButton>}
        confirmation={recovery.checking ? <AppText>기기의 임시본을 확인하고 있습니다.</AppText> :
          recovery.draft ? <View style={{ gap: 8 }}>
            <AppText accessibilityRole="alert">{recovery.draft.stale
              ? '다른 곳에서 저장한 내용이 있습니다. 임시본을 비교해 주세요.'
              : '이 기기에 저장하지 않은 편집 내용이 있습니다. 이어서 작성할까요?'}</AppText>
            <AppText variant="caption" color={palette.textMuted}>
              {new Date(recovery.draft.savedAt).toLocaleString('ko-KR')} · 7일 내 복구 가능 · 공개 설정은 현재 상태로 유지됩니다.
            </AppText>
            <EditorChangePicker latest={invitationForm.formBaseline} proposed={recovery.draft.form} recovery skipped={recovery.draft.skipped}
              onApply={chosen => {
              if (!recovery.draft) return;
              invitationForm.setForm(chosen);
              invitationForm.setEditorStepIndex(recovery.draft.step);
              recovery.choose(true);
              const review = [
                recovery.draft.needsGuideReview && '이전 임시본의 안내 원문을 불러왔습니다. 오시는 길에서 제목과 내용을 확인해 주세요.',
                recovery.draft.needsAccountReview && '이전 임시본에서 계좌를 구분할 수 없어 원문을 보존했습니다. 축의금 계좌를 확인해 주세요.',
              ].filter(Boolean).join(' ');
              setNotice(review || '기기 임시본을 불러왔습니다. 사진과 내용을 확인한 뒤 저장해 주세요.');
            }} />
            <ActionButton fullWidth variant="secondary" onPress={() => recovery.choose(false)}>임시본 버리고 저장본 열기</ActionButton>
          </View> : confirmDiscard ? <View style={{ gap: 8 }}>
          <ModalFeedback palette={palette} tone="notice">
            {imageUpload.failedUploads.length
              ? '올리지 못한 사진이 있습니다. 닫으면 재시도 목록이 사라집니다.'
              : pendingPrivate && invitationForm.savedPublished
                ? '현재 공개 중입니다. 비공개로 저장하면 하객이 더 이상 볼 수 없습니다.'
                : '저장하지 않은 변경사항이 있습니다. 공개 설정 변경은 최종 단계에서 적용합니다.'}
          </ModalFeedback>
          <ActionButton onPress={() => {
            if (pendingPrivate && !invitationForm.isLastEditorStep) {
              setConfirmDiscard(false);
              invitationForm.setEditorStepIndex(EDITOR_STEPS.length - 1);
              return;
            }
            void handleSaveEditor({ applyPublicationChange: pendingPrivate });
          }} loading={isEditorBusy} disabled={addressSearch.isSearchingAddress} fullWidth>
            {pendingPrivate ? (invitationForm.isLastEditorStep ? '비공개로 저장' : '비공개 저장 확인하기') : '내용 저장 후 닫기'}
          </ActionButton>
          <ActionButton variant="secondary" onPress={() => setConfirmDiscard(false)} disabled={isEditorBusy} fullWidth>
            계속 편집
          </ActionButton>
          <ActionButton variant="danger" disabled={isEditorBusy} onPress={() => void handleCloseEditorModal(true)} fullWidth>
            변경 취소하고 닫기
          </ActionButton>
        </View> : undefined}
        footer={<EditorStepNavigation
          first={invitationForm.isFirstEditorStep} last={invitationForm.isLastEditorStep}
          reviewing={Boolean(reviewTarget)} finalLabel={finalLabel} busy={isEditorBusy}
          disabled={addressSearch.isSearchingAddress}
          onBack={() => selectStep(invitationForm.editorStepIndex - 1)}
          onReturn={returnToReview}
          onNext={() => void handleSaveEditor({ close: false, advance: true, applyPublicationChange: false })}
          onFinish={() => void handleSaveEditor()}
        />}
      >
        {recovery.error ? <AppText accessibilityRole="alert" color={palette.notice}>{recovery.error}</AppText> : null}
        {notice ? <AppText accessibilityRole="alert" color={invitationForm.saveFailed ? palette.danger : palette.textMuted}>{notice}</AppText> : null}
        {authError ? <AppText accessibilityRole="alert" color={palette.danger}>{authError}</AppText> : null}
        {conflictRecovery}
        {showSchedule && schedule?.outsidePeriod ? (
          <AppText accessibilityRole="alert" color={palette.notice}>
            예식 시각에는 하객이 청첩장을 열 수 없습니다. 이용 기간을 확인해 주세요. {formatDisplayPeriod(displayPeriod)}
          </AppText>
        ) : null}
        <ManageEditorStepContent
          stepKey={invitationForm.currentEditorStep.key}
          form={invitationForm.form}
          eventType={normalizeEventTypeKey(dashboard?.page.config.eventType)}
          rowError={invitationForm.rowError}
          onReviewStep={editReviewItem}
          reviewTarget={reviewTarget}
          focusContact={invitationForm.saveFailed}
          onPreviewDraft={openDraft}
          previewOpen={showDraftPreview}
          photoEditor={{
            design: editorDesign,
            availableDesigns: WEDDING_INTRO_DESIGNS,
            onChangeDesign: chooseDesign,
            onChangeLayout: photoLayout => invitationForm.setForm(current => ({ ...current, photoLayout })),
            coverFallback: { x: cover?.focusX ?? 50, y: cover?.focusY ?? 50, zoom: 1, fit: 'cover' },
            coverTextPosition: cover?.textPosition ?? 'theme',
            failedUploads: imageUpload.failedUploads,
            onRetryUpload: imageUpload.handleRetryUpload,
            onDismissUpload: imageUpload.handleDismissUpload,
            onReorderGallery: imageUpload.handleReorderGallery,
          }}
          weddingIntroEditor={{
            initialDesign: editorDesign,
            onChangeDesign: chooseDesign,
            saved: invitationForm.savedWeddingIntro,
            onChange: invitationForm.setWeddingIntro,
            onPreview: handlePreviewWeddingIntro,
          }}
          savedPublished={invitationForm.savedPublished}
          savedIntroPresetId={invitationForm.savedIntroPresetId}
          hasUnknownSavedIntroPreset={invitationForm.hasUnknownSavedIntroPreset}
          introAssetBaseUrl={apiBaseUrl}
          mapPreviewUrl={invitationForm.mapPreviewUrl}
          mapLatitude={invitationForm.mapLatitude}
          mapLongitude={invitationForm.mapLongitude}
          galleryPreviewItems={invitationForm.galleryPreviewItems}
          maxGalleryImageCount={maxGalleryImageCount}
          supportsMusicFeature={supportsMusicFeature}
          musicLibraryLoading={musicLibrary.musicLibraryLoading}
          musicCategories={musicLibrary.musicCategories}
          openMusicDropdown={musicLibrary.openMusicDropdown}
          selectedMusicCategoryLabel={selectedMusicCategoryLabel}
          selectedMusicTrackLabel={musicLibrary.selectedMusicTrackLabel}
          availableMusicTracks={musicLibrary.availableMusicTracks}
          uploadingImageKind={imageUpload.uploadingImageKind}
          uploadProgress={imageUpload.uploadProgress}
          isSearchingAddress={addressSearch.isSearchingAddress}
          addressChoices={addressSearch.choices}
          onChooseAddress={addressSearch.chooseAddress}
          onCancelAddress={addressSearch.cancelSearch}
          onUpdateField={invitationForm.updateField}
          onSetMapProviders={invitationForm.setMapProviders}
          onUpdatePersonField={invitationForm.updatePersonField}
          onUpdateParentField={invitationForm.updateParentField}
          onUploadImage={imageUpload.handleUploadImage}
          onRemoveSingleImage={imageUpload.handleRemoveSingleImage}
          onMoveGalleryImage={imageUpload.handleMoveGalleryImage}
          onRemoveGalleryImage={imageUpload.handleRemoveGalleryImage}
          onSearchAddress={() => addressSearch.handleSearchAddress(invitationForm.form.ceremonyAddress)}
          onOpenMapUrl={handleOpenMapUrl}
          onSetMusicEnabled={invitationForm.setMusicEnabled}
          onSetPublished={invitationForm.setPublished}
          onSetIntroPresetId={invitationForm.setIntroPresetId}
          onPreviewIntroPreset={(presetId) => void handlePreviewIntroPreset(presetId)}
          onToggleMusicDropdown={musicLibrary.setOpenMusicDropdown}
          onSelectMusicCategory={musicLibrary.handleSelectMusicCategory}
          onSelectMusicTrack={musicLibrary.handleSelectMusicTrack}
        />

        {sameEditor && showDraftPreview && openDraft && invitationForm.editorModalVisible && dashboard ? (
          <LiveDraftPreview
            form={invitationForm.form} dashboard={dashboard} design={editorDesign}
            availableDesigns={WEDDING_INTRO_DESIGNS} onClose={() => setShowDraftPreview(false)}
          />
        ) : null}
      </InvitationEditorWorkspace>

      <PeriodExtensionModal
        visible={extensionModalVisible}
        onClose={closeExtensionModal}
        palette={palette}
        fontScale={fontScale}
        targetName={activeLinkedInvitationCard?.displayName || activeLinkedInvitationCard?.slug || '청첩장'}
        customerAuthenticated={Boolean(customerSession)}
        recovering={isRecoveringExtension}
        pendingTargetSlug={pendingExtensionSlug}
        currentPageSlug={activeLinkedInvitationCard?.slug ?? null}
        onRecover={() => void handleRecoverExtension()}
      />

      {previewLinkTargetCard && selectedTheme ? (
        <InvitationDesignModal
          name={previewLinkTargetCard.displayName.trim() || '연동된 청첩장'}
          themes={previewLinkThemeKeys}
          visibility={sendCover.visibility}
          dateLabel={sendCover.dateLabel}
          onEdit={previewLinkTargetCard.slug === dashboard?.page.slug && dashboard.permissions.canEditInvitation
            ? step => {
              closePreviewLinkModal();
              void openEditorModal(EDITOR_STEPS.findIndex(item => item.key === step));
            }
            : undefined}
          cover={sendCover.cover}
          coverMessage={sendCover.message}
          currentTheme={selectedTheme}
          pending={pendingAction === 'base' ? null : pendingAction}
          feedback={designFeedback}
          onClose={closePreviewLinkModal}
          onSelect={(theme) => {
            setSelection({ slug: previewLinkTargetCard.slug, theme });
            setDesignFeedback(null);
          }}
          onPreview={() => {
            void handleOpenThemeLink(previewLinkTargetCard, selectedTheme, (message) => {
              setDesignFeedback(message ? { tone: 'error', message } : null);
            });
          }}
          onShare={(kind) => void handleShare(previewLinkTargetCard, { kind, theme: selectedTheme })}
        />
      ) : null}

      <OnboardingModal
        visible={invitationForm.onboardingVisible}
        stepIndex={invitationForm.onboardingStepIndex}
        form={invitationForm.form}
        isSaving={isEditorBusy || isOpeningPreview}
        authError={authError}
        conflictRecovery={conflictRecovery}
        validationMessage={invitationForm.onboardingValidationMessage}
        onClose={invitationForm.closeOnboarding}
        onPrevious={() =>
          invitationForm.setOnboardingStepIndex((current) => Math.max(0, current - 1))
        }
        onNext={invitationForm.handleOnboardingNext}
        onUpdateField={invitationForm.updateField}
        onUpdatePersonName={(role, value) =>
          invitationForm.updatePersonField(role, 'name', value)
        }
        onSetPublished={invitationForm.setPublished}
      />
    </>
  );
}
