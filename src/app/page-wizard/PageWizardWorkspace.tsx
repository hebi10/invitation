'use client';

import {
  type ReactNode,
  type ReactElement,
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type {
  StepValidation,
  SlugStepState,
  WizardStepKey,
} from './pageWizardData';
import type {
  WizardSection,
  WizardSectionId,
  WizardSectionValidation,
} from './pageWizardSections';
import { getAdjacentWizardSection, isOptionalWizardSection } from './pageWizardSections';
import {
  getWizardSaveStatusLabel,
  getWizardPublicationSaveMessage,
  buildWizardReviewFacts,
  getWizardSectionStatus,
  hasMeaningfulInputForWizardStep,
  type WizardSaveStatus,
} from './pageWizardWorkspaceState';
import type { InvitationPageSeed, InvitationThemeKey } from '@/types/invitationPage';
import { BASE_WEDDING_THEME, isWeddingInvitationThemeKey, type WeddingThemeKey } from '@/lib/invitationThemes';
import styles from './PageWizardWorkspace.module.css';
import { WizardFieldValidationProvider } from './WizardFieldValidation';
import { useDialogLayer } from '@/hooks/useDialogLayer';
import { isPreviewStep, type PreviewStep } from '../wizard-preview/previewSections';
import type { WeddingIntroControls, WeddingIntroPreviewRequest } from './steps/IntroSettings';
import type { InvitationPublicAccessState } from '@/lib/invitationPublicAccess';
import { getCustomerInvitationStatus } from '@/lib/customerInvitationWorkspace';

type PageWizardWorkspaceProps = {
  experience?: boolean;
  setupOnly?: boolean;
  canManageSetup?: boolean;
  setupContent?: ReactNode;
  title: string;
  subtitle: string;
  sections: WizardSection[];
  activeSection: WizardSection;
  activeStepKey: WizardStepKey;
  getSectionValidation: (section: WizardSection) => WizardSectionValidation;
  getStepValidation: (stepKey: WizardStepKey) => StepValidation;
  formState: InvitationPageSeed;
  slugStepState: SlugStepState;
  interactedStepKeys: ReadonlySet<WizardStepKey>;
  hasPersistedData: boolean;
  saveStatus: WizardSaveStatus;
  lastSavedAt: Date | null;
  persistedPublished: boolean;
  publicAccess?: InvitationPublicAccessState;
  publicAccessIfPublished?: InvitationPublicAccessState;
  onReturnToList?: () => void;
  returnToListLabel?: string;
  notice: ReactNode;
  reloadAction?: ReactNode;
  isSaving: boolean;
  busyLabel?: string;
  published: boolean;
  fullPreview?: ReactNode;
  initialPreviewTheme?: InvitationThemeKey;
  previewStepKey: WizardStepKey | null;
  renderStepContent: (stepKey: WizardStepKey, controls?: WeddingIntroControls) => ReactNode;
  renderStepPreview: (stepKey: WizardStepKey) => ReactNode;
  onSelectSection: (sectionId: WizardSectionId) => void;
  onOpenPreview: (stepKey: WizardStepKey) => void;
  onClosePreview: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onFinalConfirm: () => void;
  onRequestPublicationReview?: () => void;
  onSave: () => void;
};

const DIRECTION_CONTRACT = `<!--
THESIS: 초대장 편집기는 장식 화면이 아니라 누락 없이 정보를 완성하는 작업 공간이다.
OWN-WORLD: 중립 배경, 먹색 글자, 차콜 행동 강조, 시스템 고딕, 여백으로 구분한 입력 영역.
STORY: 핵심 정보를 먼저 입력하고, 선택 정보를 펼쳐 작성하며, 반영 위치를 확인하고 저장한다.
FIRST VIEWPORT: 상단 저장 바, 왼쪽 진행 목차, 중앙 입력 블록, 오른쪽 미리보기, 하단 다음 동작.
FORM: Operate 모드의 3열 데스크톱·단일 열 모바일 작성 도우미.
-->`;

function OptionalSettings({ invalid, title, children }: { invalid: boolean; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(invalid);

  useEffect(() => {
    if (invalid) setOpen(true);
  }, [invalid]);

  return (
    <details className={styles.optionalSection} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{title} 설정</summary>
      {children}
    </details>
  );
}

export default function PageWizardWorkspace({
  experience = false,
  setupOnly = false,
  canManageSetup = false,
  setupContent,
  title,
  subtitle,
  sections,
  activeSection,
  activeStepKey,
  getSectionValidation,
  getStepValidation,
  formState,
  slugStepState,
  interactedStepKeys,
  hasPersistedData,
  saveStatus,
  lastSavedAt,
  persistedPublished,
  publicAccess,
  publicAccessIfPublished,
  onReturnToList,
  returnToListLabel = '목록으로',
  notice,
  reloadAction,
  isSaving,
  busyLabel = '저장 중',
  published,
  previewStepKey,
  fullPreview,
  initialPreviewTheme,
  renderStepContent,
  renderStepPreview,
  onSelectSection,
  onOpenPreview,
  onClosePreview,
  onPrevious,
  onNext,
  onFinalConfirm,
  onRequestPublicationReview,
  onSave,
}: PageWizardWorkspaceProps) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const publication = getCustomerInvitationStatus(persistedPublished, publicAccess);
  const [isFullPreviewOpen, setIsFullPreviewOpen] = useState(false);
  const [focusedPreviewStep, setFocusedPreviewStep] = useState<PreviewStep>(activeStepKey);
  const [introPreview, setIntroPreview] = useState<WeddingIntroPreviewRequest | null>(null);
  const [selectedPreviewTheme, setPreviewTheme] = useState<WeddingThemeKey>();
  const previewTheme = selectedPreviewTheme ??
    (isWeddingInvitationThemeKey(initialPreviewTheme) ? initialPreviewTheme : BASE_WEDDING_THEME);
  useEffect(() => {
    setFocusedPreviewStep(activeStepKey);
    setIntroPreview(null);
  }, [activeStepKey, formState.weddingIntro]);
  const introControls: WeddingIntroControls = {
    theme: previewTheme,
    onThemeChange(theme) {
      setIntroPreview(null);
      setPreviewTheme(theme);
    },
    onPreview(choice) {
      setFocusedPreviewStep('intro');
      setIntroPreview({ choice });
      if (window.matchMedia('(max-width: 1199px)').matches) setIsFullPreviewOpen(true);
    },
  };
  const focusedPreview = isValidElement(fullPreview)
    ? cloneElement(fullPreview as ReactElement<Pick<WeddingIntroControls, 'theme' | 'onThemeChange'> & { activeStepKey: PreviewStep; introPreview: WeddingIntroPreviewRequest | null }>, {
      activeStepKey: focusedPreviewStep,
      introPreview,
      theme: previewTheme,
      onThemeChange: introControls.onThemeChange,
    })
    : fullPreview;
  const focusPreview = (step: PreviewStep, reveal = false) => {
    setFocusedPreviewStep(step);
    setIntroPreview(null);
    window.dispatchEvent(new CustomEvent('wizard-preview-focus', { detail: { step } }));
    if (reveal && window.matchMedia('(max-width: 1199px)').matches) setIsFullPreviewOpen(true);
  };
  const [attemptedSteps, setAttemptedSteps] = useState<Set<WizardStepKey>>(new Set());
  const fullPreviewDialogRef = useRef<HTMLElement | null>(null);
  const attempt = (action: () => void, allSections = false) => {
    const steps = allSections ? sections.flatMap(section => section.steps) : activeSection.steps;
    setAttemptedSteps(previous => new Set([...previous, ...steps.map(step => step.key)]));
    action();
  };
  const previewDialogRef = useRef<HTMLElement | null>(null);
  const mobileNavDialogRef = useRef<HTMLElement | null>(null);
  const activeSectionIndex = sections.findIndex(
    (section) => section.id === activeSection.id
  );
  const isFinalSection = activeSection.id === 'review';
  const showPublicationReviewAction = isFinalSection && Boolean(onRequestPublicationReview);
  const canOpenAfterPublishing = Boolean((persistedPublished ? publicAccess : publicAccessIfPublished)?.isPublic);
  const publicationSaveMessage = experience
    ? '체험 청첩장에 내용을 저장합니다.'
    : getWizardPublicationSaveMessage(
      persistedPublished,
      publicAccess,
      isFinalSection && canManageSetup ? published : undefined,
      publicAccessIfPublished
    );
  const primarySections = sections.filter(section => !isOptionalWizardSection(section));
  const optionalSections = sections.filter(isOptionalWizardSection);
  const isOptionalSection = isOptionalWizardSection(activeSection);
  const sectionPosition = isOptionalSection ? '선택 설정' : `${primarySections.findIndex(section => section.id === activeSection.id) + 1} / ${primarySections.length}`;
  const nextSection = getAdjacentWizardSection(sections, activeSection.id, 1);
  const reviewFacts = buildWizardReviewFacts(formState, getStepValidation('images').valid);
  const mainReviewFacts = reviewFacts.filter((fact, index) => index === 0 || ['일정', '장소', '주소', '대표 이미지'].includes(fact.label));
  const accountFact = sections.some(section => section.id === 'accounts')
    ? reviewFacts.find(fact => fact.label === '계좌 안내')
    : undefined;
  const additionalReviewFacts = reviewFacts.filter(fact => fact !== accountFact && !mainReviewFacts.includes(fact));
  const activePreviewStep = useMemo(
    () => activeSection.steps.find((step) => Boolean(step.previewSection)) ?? null,
    [activeSection.steps]
  );
  const isDialogOpen = isMobileNavOpen || isFullPreviewOpen || previewStepKey !== null;
  const closeFullPreview = () => {
    setIsFullPreviewOpen(false);
    setIntroPreview(null);
  };
  useDialogLayer(fullPreviewDialogRef, { open: isFullPreviewOpen, onClose: closeFullPreview });

  const closePreview = () => onClosePreview();
  const closeMobileNav = () => setIsMobileNavOpen(false);
  useDialogLayer(previewDialogRef, { open: previewStepKey !== null, onClose: closePreview });
  useDialogLayer(mobileNavDialogRef, { open: isMobileNavOpen, onClose: closeMobileNav });

  const handleSectionSelect = (sectionId: WizardSectionId) => {
    onSelectSection(sectionId);
    setIsMobileNavOpen(false);
  };

  const openPreview = (stepKey: WizardStepKey) => onOpenPreview(stepKey);

  const renderSectionButtons = (items: WizardSection[]) => items.map((section, index) => {
    const validation = getSectionValidation(section);
    const isActive = section.id === activeSection.id;
    const hasMeaningfulInput = section.steps.some((step) =>
      (hasPersistedData || interactedStepKeys.has(step.key) || attemptedSteps.has(step.key)) &&
      hasMeaningfulInputForWizardStep(step.key, {
        formState,
        slugStepState,
        hasStepInteraction: interactedStepKeys.has(step.key),
        hasPersistedData,
      })
    );
    const statusLabel = getWizardSectionStatus({
      isActive,
      valid: validation.valid || !(hasPersistedData || section.steps.some(step => interactedStepKeys.has(step.key) || attemptedSteps.has(step.key))),
      hasMeaningfulInput,
      invalidStepCount: validation.invalidStepKeys.length,
    });

    return (
      <button
        key={section.id}
        type="button"
        className={`${styles.sectionButton} ${isActive ? styles.sectionButtonActive : ''}`}
        aria-current={isActive ? 'step' : undefined}
        data-status={!validation.valid && (hasPersistedData || section.steps.some(step => attemptedSteps.has(step.key))) ? 'error' : hasMeaningfulInput && validation.valid ? 'complete' : 'empty'}
        disabled={isSaving}
        onClick={() => handleSectionSelect(section.id)}
      >
        {!isOptionalWizardSection(section) ? <span className={styles.sectionIndex} aria-hidden="true">{index + 1}</span> : null}
        <span className={styles.sectionButtonText}>
          <strong>{section.title}</strong>
          <span>{isOptionalWizardSection(section) && !isActive && validation.valid ? hasMeaningfulInput ? '설정됨' : '미사용' : section.id === 'review' && !isActive && validation.valid ? '확인 후 완료' : statusLabel}</span>
        </span>
      </button>
    );
  });

  const renderNavigation = () => <>
    <p className={styles.navHeading}>기본 작성</p>
    {renderSectionButtons(primarySections)}
    {optionalSections.length > 0 ? <div className={styles.optionalNav}>
      <p className={styles.navHeading}>선택 설정</p>
      {renderSectionButtons(optionalSections)}
    </div> : null}
  </>;

  return (
    <div className={styles.workspace} data-operation-ui data-experience-step={experience ? activeStepKey : undefined}>
      <div
        hidden
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: DIRECTION_CONTRACT }}
      />

      <div
        aria-hidden={isDialogOpen ? true : undefined}
      >
      <header className={styles.topBar}>
        <div className={styles.topBarInner}>
          <div className={styles.identity}>
            <div>
              {onReturnToList ? <button type="button" className={styles.returnAction} onClick={onReturnToList} disabled={isSaving}>{returnToListLabel}</button> : null}
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
          </div>
          <div className={styles.topActions}>
            <div className={styles.statusGroup}>
              <span className={styles.publicationStatus}>
                {publication.label}
              </span>
              <span
                className={`${styles.saveStatus} ${styles[`saveStatus_${saveStatus}`]}`}
                role="status"
                aria-live="polite"
              >
                {getWizardSaveStatusLabel(saveStatus)}
              </span>
              {lastSavedAt ? (
                <time className={styles.savedTime} dateTime={lastSavedAt.toISOString()}>
                  {lastSavedAt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                </time>
              ) : null}
            </div>
            <button type="button" className={styles.secondaryAction} onClick={() => attempt(onSave, true)} disabled={isSaving}>
              {isSaving ? busyLabel : showPublicationReviewAction ? '내용만 저장' : saveStatus === 'error' ? '저장 다시 시도' : setupOnly ? (hasPersistedData ? '설정 저장' : '초대장 생성') : publication.isPublic && !experience ? '저장 · 즉시 반영' : '내용 저장'}
            </button>
            {fullPreview || activePreviewStep ? (
              <button
                type="button"
                className={styles.secondaryAction}
                aria-label={fullPreview ? '청첩장 미리보기' : '입력 내용 확인'}
                onClick={() => fullPreview ? setIsFullPreviewOpen(true) : activePreviewStep && openPreview(activePreviewStep.key)}
              >
                {fullPreview ? <><span className={styles.previewButtonPrefix}>청첩장</span>미리보기</> : '입력 내용 확인'}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {!setupOnly ? <div className={styles.mobileProgress}>
        <div>
          <span>{sectionPosition}</span>
          <strong>{activeSection.title}</strong>
        </div>
        <button
          type="button"
          className={styles.mobileSectionTrigger}
          aria-expanded={isMobileNavOpen}
          onClick={() => setIsMobileNavOpen(true)}
        >
          전체 작업
        </button>
      </div> : null}

      <div className={`${styles.layout} ${fullPreview ? styles.layoutWithPreview : ''} ${setupOnly ? styles.setupLayout : ''}`}>
        <aside className={styles.desktopNav}>
          <nav className={styles.sectionNav} aria-label="작업 영역">
            {renderNavigation()}
          </nav>
        </aside>

        <main className={styles.content}>
          <div className={styles.sectionIntro}>
            <header className={styles.sectionHeader}>
              <div className={styles.sectionTitleRow}>
                <h2>{activeSection.title}</h2>
                <span className={styles.sectionPosition}>{sectionPosition}</span>
              </div>
              <p>{activeSection.description}</p>
            </header>
            {reloadAction ? <div className={styles.sectionTools}>{reloadAction}</div> : null}
          </div>
          {notice}
          {isFinalSection ? (
            <section className={styles.reviewSummary} aria-label="입력 내용 검토" data-step-key="final" tabIndex={-1}>
              <h3>공유 전 확인</h3>
              <dl className={styles.reviewFacts}>
                {mainReviewFacts.map((fact) => (
                  <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                ))}
                <div><dt>공개 설정</dt><dd>{published ? '켜짐' : '꺼짐'}</dd></div>
              </dl>
              {accountFact ? (
                <div className={styles.reviewChecks}>
                  <button type="button" className={styles.reviewCheck} disabled={isSaving}
                    onClick={() => handleSectionSelect('accounts')}>
                    <strong>계좌번호 입력·수정</strong>
                    <span>{accountFact.value}</span>
                  </button>
                </div>
              ) : null}
              {formState.metadata.images.wedding ? (
                <img className={styles.reviewImage} src={formState.metadata.images.wedding} alt="등록한 대표 이미지 확인" />
              ) : null}
              <details className={styles.reviewDetails}>
                <summary>추가 내용 확인·수정</summary>
                <dl className={styles.reviewFacts}>
                  {additionalReviewFacts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
                </dl>
                <div className={styles.reviewChecks}>
                {sections.filter((section) => section.id !== 'review').map((section) => {
                  const validation = getSectionValidation(section);
                  return (
                    <button key={section.id} type="button" disabled={isSaving} onClick={() => handleSectionSelect(section.id)} className={styles.reviewCheck}>
                      <strong>{section.title}</strong>
                      <span>{validation.valid ? '입력 확인 · 수정' : validation.messages[0] || '필수 입력 확인'}</span>
                    </button>
                  );
                })}
                </div>
              </details>
            </section>
          ) : null}
          <div className={styles.stepList}>
            {activeSection.steps.map((step) => {
              const validation = getStepValidation(step.key);
              const isActiveStep = step.key === activeStepKey;
              const isOnlyStepWithSectionTitle = activeSection.steps.length === 1;

              return (
                <section
                  key={step.key}
                  className={styles.stepSection}
                  data-single-step={isOnlyStepWithSectionTitle ? true : undefined}
                  data-step-key={step.key === 'final' ? undefined : step.key}
                  aria-labelledby={`wizard-step-${step.key}`}
                  aria-current={isActiveStep ? 'step' : undefined}
                  tabIndex={-1}
                  onFocusCapture={(event) => {
                    if (!fullPreview) return;
                    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-preview-step]')?.dataset.previewStep;
                    focusPreview(isPreviewStep(target) ? target : step.key);
                  }}
                >
                  <div className={isOnlyStepWithSectionTitle && fullPreview ? styles.visuallyHidden : styles.stepHeadingRow}>
                    <div>
                      <h3
                        id={`wizard-step-${step.key}`}
                        className={isOnlyStepWithSectionTitle ? styles.visuallyHidden : undefined}
                      >
                        {step.title}
                      </h3>
                      {!isOnlyStepWithSectionTitle ? <p>{step.description}</p> : null}
                    </div>
                    {step.previewSection && !fullPreview ? (
                      <button
                        type="button"
                        className={styles.stepPreviewAction}
                        aria-pressed={previewStepKey === step.key}
                        onClick={() => openPreview(step.key)}
                      >
                        입력 내용 확인
                      </button>
                    ) : null}
                  </div>

                  {!validation.valid && (interactedStepKeys.has(step.key) || attemptedSteps.has(step.key)) ? (
                    <div className={styles.validationNotice} role="alert">
                      {validation.messages.length ? <ul>{validation.messages.map(message => <li key={message}>{message}</li>)}</ul> : '입력 내용을 확인해 주세요.'}
                    </div>
                  ) : null}

                  <div className={styles.stepContent}>
                    <WizardFieldValidationProvider messages={validation.messages} enabled={!validation.valid && (interactedStepKeys.has(step.key) || attemptedSteps.has(step.key))}>
                    <fieldset className={styles.editorFields} disabled={isSaving} aria-label={`${step.title} 입력`}
                      onBlurCapture={() => setAttemptedSteps(previous => previous.has(step.key) ? previous : new Set([...previous, step.key]))}>
                    {(step.key === 'music' || step.key === 'extra') && activeSection.steps.length > 1 ? (
                      <OptionalSettings invalid={!validation.valid} title={step.title}>
                        {renderStepContent(step.key)}
                      </OptionalSettings>
                    ) : renderStepContent(step.key, step.key === 'intro' && fullPreview ? introControls : undefined)}
                    </fieldset>
                    </WizardFieldValidationProvider>
                  </div>
                </section>
              );
            })}
          </div>
          {activeSection.id === 'setup' && canManageSetup ? setupContent : null}
        </main>
        {fullPreview ? <aside className={styles.livePreview} aria-label="청첩장 실시간 미리보기">
          <h2>청첩장 미리보기</h2>
          {!isFullPreviewOpen && focusedPreview}
        </aside> : null}
      </div>

      <footer className={styles.actionBar}>
        <div className={styles.actionBarInner}>
          <div className={styles.actionContext}><span>{activeSection.title}</span>
            <p id="wizard-save-publication">{showPublicationReviewAction
              ? '검토 요청을 보내면 관리자가 내용을 확인한 뒤 공개할 수 있습니다.'
              : publicationSaveMessage}</p>
          </div>
          <div className={styles.actionButtons}>
            {!setupOnly ? <button
              type="button"
              className={styles.secondaryAction}
              onClick={onPrevious}
              disabled={activeSectionIndex === 0 || isSaving}
            >
              이전
            </button> : null}
            {isFinalSection ? (
              <button
                type="button"
                className={styles.primaryAction}
                onClick={() => attempt(onRequestPublicationReview ?? onFinalConfirm, true)}
                aria-describedby="wizard-save-publication"
                disabled={isSaving}
              >
                {isSaving ? busyLabel : onRequestPublicationReview ? '저장하고 검토 요청' : !canManageSetup ? '내용 저장 완료' : published
                  ? canOpenAfterPublishing ? '저장 후 공개' : '공개 설정 저장'
                  : persistedPublished ? '비공개로 저장' : '초안 저장'}
              </button>
            ) : (
              <button
                type="button"
                className={styles.primaryAction}
                onClick={() => attempt(onNext)}
                aria-describedby="wizard-save-publication"
                disabled={isSaving}
              >
                {isSaving ? busyLabel : setupOnly ? (hasPersistedData ? '내용 입력으로' : '초대장 생성') : nextSection?.id === 'review' ? '저장 후 최종 확인' : '저장 후 다음'}
              </button>
            )}
          </div>
        </div>
      </footer>
      </div>

      {isMobileNavOpen ? (
        <div className={styles.overlay}>
          <section
            ref={mobileNavDialogRef}
            className={styles.mobileNavDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wizard-mobile-nav-title"
          >
            <header className={styles.dialogHeader}>
              <h2 id="wizard-mobile-nav-title">작업 영역</h2>
              <button
                type="button"
                className={styles.closeAction}
                onClick={closeMobileNav}
                aria-label="작업 영역 닫기"
              >
                <img src="/images/admin/close.webp" width={16} height={16} alt="" />
              </button>
            </header>
            <nav className={styles.mobileNavList} aria-label="모바일 작업 영역">
              {renderNavigation()}
            </nav>
          </section>
        </div>
      ) : null}

      {isFullPreviewOpen ? <div className={styles.previewOverlay}>
        <section ref={fullPreviewDialogRef} className={styles.previewPanel} role="dialog" aria-modal="true" aria-labelledby="wizard-full-preview-title">
          <header className={styles.dialogHeader}>
            <h2 id="wizard-full-preview-title">청첩장 미리보기</h2>
            <button type="button" className={styles.closeAction} onClick={closeFullPreview} aria-label="미리보기 닫기"><img src="/images/admin/close.webp" width={16} height={16} alt="" /></button>
          </header>
          <div className={styles.previewContent}>{focusedPreview}</div>
        </section>
      </div> : null}
      {previewStepKey ? (
        <div className={styles.previewOverlay}>
          <section
            ref={previewDialogRef}
            className={styles.previewPanel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wizard-preview-title"
          >
            <header className={styles.dialogHeader}>
              <div>
                <span className={styles.dialogLabel}>입력 내용 확인</span>
                <h2 id="wizard-preview-title">
                  {activeSection.steps.find((step) => step.key === previewStepKey)?.title
                    ?? '초대장 화면'}
                </h2>
              </div>
              <button
                type="button"
                className={styles.closeAction}
                onClick={closePreview}
                aria-label="미리보기 닫기"
              >
                <img src="/images/admin/close.webp" width={16} height={16} alt="" />
              </button>
            </header>
            <div className={styles.previewContent}>
              {renderStepPreview(previewStepKey)}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
