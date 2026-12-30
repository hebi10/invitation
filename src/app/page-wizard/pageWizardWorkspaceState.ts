import type { NoticeState } from './pageWizardShared';
import type { WizardStepKey, SlugStepState } from './pageWizardData';
import { buildWeddingDateObject, formatDateLabel, formatTimeLabel } from './pageWizardData';
import { projectWeddingGuestSections } from '@/lib/weddingSectionVisibility';
import type { BankAccount, InvitationPageSeed } from '@/types/invitationPage';
import { normalizeWeddingIntroStyle, WEDDING_INTRO_OPTIONS } from '@/lib/weddingIntro';
import { getWeddingIntroSettings } from '@/lib/weddingIntroSettings';
import { getInvitationIntroPreset, parseInvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import { normalizeEventTypeKey } from '@/lib/eventTypes';
import type { InvitationPublicAccessState } from '@/lib/invitationPublicAccess';

export type WizardSaveStatus =
  | 'idle'
  | 'dirty'
  | 'saving'
  | 'saved'
  | 'error';

type WizardSectionStatusInput = {
  isActive: boolean;
  valid: boolean;
  hasMeaningfulInput: boolean;
  invalidStepCount?: number;
};

function hasText(value: string | null | undefined) {
  return Boolean(value?.trim());
}

function hasAccountInput(accounts: BankAccount[] | undefined) {
  return (accounts ?? []).some((account) =>
    hasText(account.bank) ||
    hasText(account.accountNumber) ||
    hasText(account.accountHolder)
  );
}

export function markWizardStepInteraction(
  currentStepKeys: ReadonlySet<WizardStepKey>,
  stepKey: WizardStepKey
) {
  return new Set([...currentStepKeys, stepKey]);
}

export function resolveWizardSelectionInteraction<T>(
  currentValue: T,
  nextValue: T
) {
  return {
    hasExplicitSelection: true,
    hasUnsavedChanges: currentValue !== nextValue,
  };
}

export function hasMeaningfulInputForWizardStep(
  stepKey: WizardStepKey,
  {
    formState,
    slugStepState,
    hasEventTypeSelection = false,
    hasThemeSelection = false,
    hasStepInteraction = false,
    hasPersistedData = false,
  }: {
    formState: InvitationPageSeed | null;
    slugStepState: SlugStepState;
    hasEventTypeSelection?: boolean;
    hasThemeSelection?: boolean;
    hasStepInteraction?: boolean;
    hasPersistedData?: boolean;
  }
) {
  switch (stepKey) {
    case 'eventType':
      return hasEventTypeSelection || hasStepInteraction || hasPersistedData;
    case 'final':
      return false;
    case 'theme':
      return hasThemeSelection || hasStepInteraction || hasPersistedData;
    case 'slug':
      return [
        slugStepState.slugInput,
        slugStepState.groomKoreanName,
        slugStepState.brideKoreanName,
        slugStepState.groomEnglishName,
        slugStepState.brideEnglishName,
      ].some(hasText);
    case 'basic':
      return [
        formState?.displayName,
        formState?.couple.groom.name,
        formState?.couple.bride.name,
      ].some(hasText);
    case 'schedule':
    case 'venue':
      return [
        formState?.date,
        formState?.venue,
        formState?.pageData?.ceremonyAddress,
        formState?.pageData?.mapUrl,
        formState?.pageData?.ceremonyContact,
      ].some(hasText);
    case 'greeting':
      return hasStepInteraction || hasPersistedData;
    case 'images':
      return hasText(formState?.metadata.images.wedding) ||
        (formState?.pageData?.galleryImages ?? []).some(hasText);
    case 'extra':
      return hasAccountInput(formState?.pageData?.giftInfo?.groomAccounts) ||
        hasAccountInput(formState?.pageData?.giftInfo?.brideAccounts) ||
        hasText(formState?.pageData?.giftInfo?.message);
    case 'intro':
      if (formState && (formState.eventType ?? 'wedding') === 'wedding') {
        return hasStepInteraction || Boolean(formState.weddingIntro) || getWeddingIntroSettings(formState).enabled;
      }
      return hasStepInteraction || Boolean(formState?.introPresetId) ||
        normalizeWeddingIntroStyle(formState?.introStyle) !== 'none';
    case 'music':
      return Boolean(formState?.musicEnabled) ||
        hasText(formState?.musicTrackId) ||
        hasText(formState?.musicStoragePath) ||
        hasText(formState?.musicUrl);
    default:
      return false;
  }
}

export function resolveWizardPublishedState(savedPublished: boolean, requestedPublished?: boolean) {
  return requestedPublished ?? savedPublished;
}

export function getWizardPublicationSaveMessage(
  savedPublished: boolean,
  access?: InvitationPublicAccessState,
  requestedPublished?: boolean,
  accessIfPublished?: InvitationPublicAccessState
) {
  if (!resolveWizardPublishedState(savedPublished, requestedPublished)) {
    return savedPublished
      ? '비공개로 저장합니다. 하객이 링크를 열 수 없습니다.'
      : '비공개 초안에 저장합니다. 하객이 링크를 열 수 없습니다.';
  }
  if (requestedPublished && !savedPublished) {
    if (accessIfPublished?.isPublic) return '저장 즉시 공개됩니다. 하객이 링크를 열 수 있습니다.';
    if (accessIfPublished?.adminDescription) return `공개 설정을 저장합니다. ${accessIfPublished.adminDescription}`;
    return '공개 설정을 저장합니다. 하객은 설정된 공개 기간에 링크를 열 수 있습니다.';
  }
  if (access?.isPublic) return '저장 즉시 하객이 보는 청첩장에 반영됩니다.';
  if (access?.adminDescription) return `내용을 저장합니다. ${access.adminDescription}`;

  return '내용을 저장합니다. 하객 링크의 공개 상태는 이벤트 목록에서 확인해 주세요.';
}

export function buildWizardReviewFacts(config: InvitationPageSeed, imagesValid: boolean) {
  const valueOrMissing = (value?: string) => value?.trim() || '미입력';
  const eventType = config.eventType ?? 'wedding';
  const facts: { label: string; value: string }[] = [];
  if (eventType === 'wedding') {
    facts.push({ label: '신랑 · 신부', value: `${valueOrMissing(config.couple.groom.name)} · ${valueOrMissing(config.couple.bride.name)}` });
  } else if (eventType === 'birthday') {
    facts.push({ label: '생일 주인공', value: valueOrMissing(config.couple.groom.name) });
  } else {
    facts.push({ label: eventType === 'first-birthday' ? '아기 이름' : eventType === 'opening' ? '상호명' : '행사명', value: valueOrMissing(config.displayName) });
  }
  if (eventType === 'wedding') {
    facts.push({ label: '첫 화면 연출', value: getWeddingIntroSettings(config).enabled ? '디자인에 맞춤' : '사용 안 함' });
  } else {
    const introChoice = parseInvitationIntroChoice(config.introPresetId);
    const introLabel = introChoice === 'none'
      ? '사용 안 함'
      : introChoice
        ? (getInvitationIntroPreset(introChoice, normalizeEventTypeKey(eventType))?.label ?? '현재 행사에서 사용 불가')
        : (WEDDING_INTRO_OPTIONS.find(option => option.value === normalizeWeddingIntroStyle(config.introStyle))?.label ?? '사용 안 함');
    facts.push({ label: '첫 화면 연출', value: introLabel });
  }
  if ((eventType === 'wedding' || eventType === 'birthday') && config.displayName.trim()) {
    facts.push({ label: '표지 제목', value: config.displayName.trim() });
  }
  if (eventType === 'first-birthday') {
    facts.push({ label: '아빠 · 엄마', value: `${valueOrMissing(config.couple.groom.name)} · ${valueOrMissing(config.couple.bride.name)}` });
  }
  const date = buildWeddingDateObject(config);
  facts.push(
    { label: '일정', value: date ? `${formatDateLabel(date)} ${formatTimeLabel(date)}` : '미입력 · 확인 필요' },
    { label: '장소', value: valueOrMissing(config.venue) },
    { label: '주소', value: valueOrMissing(config.pageData?.ceremonyAddress) },
    { label: '대표 이미지', value: `${config.metadata.images.wedding?.trim() ? '등록됨' : '미등록'}${imagesValid ? '' : ' · 사진 설정 확인 필요'}` },
  );
  if (eventType === 'wedding') {
    const guest = projectWeddingGuestSections(config);
    const gift = guest.pageData?.giftInfo;
    facts.push(
      { label: '갤러리', value: `${config.pageData?.galleryImages?.length ?? 0}장` },
      { label: '계좌 안내', value: config.pageData?.showAccounts === false ? '표시 안 함' : `신랑측 ${gift?.groomAccounts?.length ?? 0}개 · 신부측 ${gift?.brideAccounts?.length ?? 0}개` },
      { label: '연락처', value: `신랑 ${guest.couple.groom.phone?.trim() || '미공개'} · 신부 ${guest.couple.bride.phone?.trim() || '미공개'}` },
    );
  }
  return facts;
}

export function getWizardSaveStatusLabel(status: WizardSaveStatus) {
  return {
    idle: '편집 준비됨',
    dirty: '변경사항 있음',
    saving: '저장 중',
    saved: '저장됨',
    error: '저장 실패',
  }[status];
}

export function getWizardSectionStatus({
  isActive,
  valid,
  hasMeaningfulInput,
  invalidStepCount = 0,
}: WizardSectionStatusInput) {
  if (isActive) {
    return '현재 작업';
  }

  if (!valid) {
    return `확인 필요 ${invalidStepCount}개`;
  }

  return hasMeaningfulInput ? '완료' : '미입력';
}

export function resolveWizardSaveStatus({
  isSaving,
  hasUnsavedChanges,
  lastSavedAt,
  notice,
}: {
  isSaving: boolean;
  hasUnsavedChanges: boolean;
  lastSavedAt: Date | null;
  notice: NoticeState;
}): WizardSaveStatus {
  if (isSaving) {
    return 'saving';
  }

  if (notice?.tone === 'error' && notice.source === 'save') {
    return 'error';
  }

  if (hasUnsavedChanges) {
    return 'dirty';
  }

  return lastSavedAt ? 'saved' : 'idle';
}
