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
import { BASE_WEDDING_THEME, getInvitationThemeLabel, isWeddingInvitationThemeKey, type WeddingThemeKey } from '@/lib/invitationThemes';
import styles from './PageWizardWorkspace.module.css';
import { WizardFieldValidationProvider } from './WizardFieldValidation';
import { useDialogLayer } from '@/hooks/useDialogLayer';
import { isPreviewStep, type PreviewStep } from '../wizard-preview/previewSections';
import type { WeddingIntroControls, WeddingIntroPreviewRequest } from './steps/IntroSettings';
import type { InvitationPublicAccessState } from '@/lib/invitationPublicAccess';
import { FinalReviewTabs } from './steps/FinalStep';
import { weddingSectionVisibility } from '@/lib/weddingSectionVisibility';
import { getWeddingPreviewThemeKeys } from '@/lib/eventPreviewLinks';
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
  sharePreview?: ReactNode;
  savedPreviewPath?: (theme: WeddingThemeKey) => string;
  reviewImage?: string;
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
  sharePreview,
  savedPreviewPath,
  reviewImage,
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
  const [previewMode, setPreviewMode] = useState<'invitation' | 'sharing'>('invitation');
  const [isFullPreviewOpen, setIsFullPreviewOpen] = useState(false);
  const [focusedPreviewStep, setFocusedPreviewStep] = useState<PreviewStep>(activeStepKey);
  const [introPreview, setIntroPreview] = useState<WeddingIntroPreviewRequest | null>(null);
  const [selectedPreviewTheme, setPreviewTheme] = useState<WeddingThemeKey>();
  const previewTheme = selectedPreviewTheme ??
    (isWeddingInvitationThemeKey(initialPreviewTheme) ? initialPreviewTheme : BASE_WEDDING_THEME);
  useEffect(() => {
    setFocusedPreviewStep(activeStepKey);
    setPreviewMode('invitation');
    setIntroPreview(null);
  }, [activeStepKey]);
  useEffect(() => {
    setIntroPreview(null);
  }, [formState.weddingIntro]);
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
    ? cloneElement(fullPreview as ReactElement<Pick<WeddingIntroControls, 'theme' | 'onThemeChange'> & { activeStepKey: PreviewStep; introPreview: WeddingIntroPreviewRequest | null; hideThemeSelect: boolean }>, {
      activeStepKey: focusedPreviewStep,
      hideThemeSelect: true,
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
  const weddingEditor = Boolean(fullPreview) && !setupOnly;
  // 탭 아래의 패널로 이동하면 상단 고정 바가 탭을 가릴 수 있습니다.
  const tabbedStepKey = weddingEditor && (activeStepKey === 'schedule' || activeStepKey === 'final')
    ? activeStepKey : undefined;
  const guestPath = savedPreviewPath?.(previewTheme);
  const shareMode = Boolean(sharePreview) && isFinalSection && previewMode === 'sharing';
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
  const sectionNumber = primarySections.findIndex(section => section.id === activeSection.id) + 1;
  const sectionHeading = weddingEditor ? ({
    basic: '기본 정보 및 가족',
    review: '최종 확인 및 공유',
    accounts: '계좌번호 설정',
    intro: '첫 화면 연출',
  } as Partial<Record<WizardSectionId, string>>)[activeSection.id] ?? activeSection.title : activeSection.title;
  const enabled = { accounts: weddingSectionVisibility(formState).accounts, music: Boolean(formState.musicEnabled) };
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

    const optional = section.id === 'accounts' || section.id === 'music' ? enabled[section.id] : null;
    const hasError = !validation.valid && (hasPersistedData || section.steps.some(step => attemptedSteps.has(step.key)));
    return (
      <button
        key={section.id}
        type="button"
        className={`${styles.sectionButton} ${isActive ? styles.sectionButtonActive : ''}`}
        aria-current={isActive ? 'step' : undefined}
        data-status={hasError ? 'error' : hasMeaningfulInput && validation.valid ? 'complete' : 'empty'}
        disabled={isSaving}
        onClick={() => handleSectionSelect(section.id)}
      >
        {!isOptionalWizardSection(section) ? <span className={styles.sectionIndex} aria-hidden="true">{index + 1}</span> : null}
        <span className={styles.sectionButtonText}>
          <strong>{section.id === 'accounts' ? '계좌번호' : weddingEditor && section.id === 'intro' ? '첫 화면 연출' : section.title}</strong>
          {hasError ? <span className={styles.errorFlag}>확인 필요</span>
            : optional !== null ? <span className={styles.switchStatus} data-enabled={optional}>{optional ? 'ON' : 'OFF'}</span>
            : hasMeaningfulInput && validation.valid ? <span className={styles.completeMark} aria-label="입력 완료" role="img" />
            : <span className={styles.visuallyHidden}>{statusLabel}</span>}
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

  const reviewSummary = isFinalSection ? (
    <section className={styles.reviewSummary} aria-label="입력 내용 검토" data-step-key={tabbedStepKey ? undefined : 'final'} tabIndex={-1}>
      <h3>입력한 내용</h3>
      <dl className={styles.reviewFacts}>
        {mainReviewFacts.map((fact) => (
          <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
        ))}
        <div><dt>현재 공개 상태</dt><dd>{publication.label}</dd></div>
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
      {reviewImage ? (
        <img className={styles.reviewImage} src={reviewImage} alt="등록한 대표 이미지 확인" />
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
  ) : null;
  const stepList = (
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
            data-step-key={step.key === 'final' || step.key === tabbedStepKey ? undefined : step.key}
            aria-labelledby={`wizard-step-${step.key}`}
            aria-current={isActiveStep ? 'step' : undefined}
            tabIndex={-1}
            onClickCapture={event => {
              const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
              if (tab && isPreviewStep(tab.dataset.previewStep)) focusPreview(tab.dataset.previewStep);
            }}
            onFocusCapture={(event) => {
              if (!fullPreview) return;
              const target = (event.target as HTMLElement).closest<HTMLElement>('[data-preview-step]')?.dataset.previewStep;
              if (step.key !== 'final') focusPreview(isPreviewStep(target) ? target : step.key);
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
  );
  const previewPanel = (
    <>
      <div className={styles.previewToolbar}>
        {sharePreview ? <div className={styles.modeSwitch} role="group" aria-label="미리보기 종류">
          <button type="button" aria-pressed={!shareMode} onClick={() => setPreviewMode('invitation')}>청첩장 미리보기</button>
          <button type="button" aria-pressed={shareMode} onClick={() => setPreviewMode('sharing')}>공유 카드</button>
        </div> : <h2>청첩장 미리보기</h2>}
        {fullPreview && <select aria-label="미리볼 디자인" value={previewTheme}
          onChange={event => {
            const theme = event.target.value;
            if (isWeddingInvitationThemeKey(theme)) introControls.onThemeChange(theme);
          }}>
          {getWeddingPreviewThemeKeys().map(theme => (
            <option key={theme} value={theme}>{getInvitationThemeLabel(theme)}</option>
          ))}
        </select>}
      </div>
      <div className={styles.previewBody} key={shareMode ? 'sharing' : 'invitation'}>{shareMode ? sharePreview : focusedPreview}</div>
    </>
  );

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
            {onReturnToList ? <button type="button" className={styles.returnAction} onClick={onReturnToList} disabled={isSaving}>{returnToListLabel}</button> : null}
            <div className={styles.titleBlock}>
              <h1 title={subtitle}>{weddingEditor ? formState.displayName.trim() || title : title}</h1>
              {!weddingEditor && <p>{subtitle}</p>}
            </div>
            <div className={styles.statusGroup} role="status" aria-live="polite">
              <span className={styles.publicationStatus} data-live={publication.isPublic && !experience}>
                {experience ? '체험 중' : publication.isPublic ? '공개 노출 중' : publication.label}
              </span>
              <span className={`${styles.saveStatus} ${styles[`saveStatus_${saveStatus}`]}`}>
                {getWizardSaveStatusLabel(saveStatus)}
              </span>
              {lastSavedAt && saveStatus === 'saved' ? (
                <time className={styles.savedTime} dateTime={lastSavedAt.toISOString()}>
                  {lastSavedAt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
                </time>
              ) : null}
            </div>
          </div>
          <div className={styles.topActions}>
            {guestPath ? (
              <a className={styles.secondaryAction} href={guestPath} target="_blank" rel="noopener noreferrer"
                aria-label="마지막으로 저장한 청첩장 새 창에서 보기"
                title="마지막으로 저장한 청첩장을 새 창에서 봅니다. 저장 전 내용은 편집기 미리보기에서 확인하세요.">
                새 창에서 보기
              </a>
            ) : null}
            {(fullPreview || activePreviewStep) && (
              <button type="button" className={`${styles.secondaryAction} ${fullPreview ? styles.compactPreview : ''}`}
                onClick={() => fullPreview ? setIsFullPreviewOpen(true) : activePreviewStep && openPreview(activePreviewStep.key)}>
                {fullPreview ? '미리보기' : '입력 내용 확인'}
              </button>
            )}
            <button type="button" className={styles.primaryAction} onClick={() => attempt(onSave, true)} disabled={isSaving}>
              {isSaving ? busyLabel : saveStatus === 'error' ? '저장 다시 시도'
                : setupOnly ? (hasPersistedData ? '설정 저장' : '초대장 생성')
                : persistedPublished ? '변경사항 저장' : '임시 저장'}
            </button>
            {reloadAction ? <details className={styles.moreActions}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
              <summary aria-label="더보기" title="더보기">···</summary>
              <div className={styles.sectionTools} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); }}>
                <span>{subtitle}</span>
                {guestPath && <a className={styles.mobileGuestLink} href={guestPath} target="_blank" rel="noopener noreferrer">저장본 새 창에서 보기</a>}
                {reloadAction}
              </div>
            </details> : null}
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
            <header className={styles.sectionHeader} data-step-key={tabbedStepKey}
              tabIndex={tabbedStepKey ? -1 : undefined}>
              <div className={styles.sectionTitleRow}>
                <h2>{weddingEditor && !isOptionalSection ? `${sectionNumber}. ${sectionHeading} (${sectionNumber}/${primarySections.length})` : sectionHeading}</h2>
                {!weddingEditor && <span className={styles.sectionPosition}>{sectionPosition}</span>}
              </div>
              <p>{weddingEditor && activeSection.id === 'basic' ? '첫 화면에 필요한 기본 정보와 가족 연락처를 입력합니다.'
                : weddingEditor && activeSection.id === 'schedule' ? '예식 일정, 장소와 하객을 위한 안내 정보를 입력합니다.'
                : activeSection.description}</p>
            </header>
          </div>
          {notice}
          {isFinalSection && sharePreview ? (
            <FinalReviewTabs review={reviewSummary} disabled={isSaving}
              publicationMessage={publicationSaveMessage}
              onTabChange={tab => setPreviewMode(tab === 'sharing' ? 'sharing' : 'invitation')}>
              {stepList}
            </FinalReviewTabs>
          ) : <>{reviewSummary}{stepList}</>}
          {activeSection.id === 'setup' && canManageSetup ? setupContent : null}
        </main>
        {fullPreview ? <aside className={styles.livePreview} aria-label="청첩장 실시간 미리보기">
          {!isFullPreviewOpen && previewPanel}
        </aside> : null}
      </div>

      <footer className={styles.actionBar}>
        <div className={styles.actionBarInner}>
          <div className={styles.actionContext}>
            <p id="wizard-save-publication">{showPublicationReviewAction
              ? '검토 요청을 보내면 관리자가 내용을 확인한 뒤 공개할 수 있습니다.'
              : saveStatus === 'saved' && publication.isPublic && !experience && published === persistedPublished
                ? '변경된 내용 없음 (마지막 저장 기준)' : publicationSaveMessage}</p>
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
                {isSaving ? busyLabel : onRequestPublicationReview ? '저장하고 검토 요청'
                  : persistedPublished && published ? '최종 저장 완료' : !canManageSetup ? '내용 저장 완료' : published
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
                {isSaving ? busyLabel : setupOnly ? (hasPersistedData ? '내용 입력으로' : '초대장 생성') : nextSection?.id === 'review' ? '저장하고 최종 확인' : '저장하고 다음'}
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
          <div className={styles.previewContent}>{previewPanel}</div>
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
