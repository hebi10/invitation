import { projectWeddingGuestSections } from '@/lib/weddingSectionVisibility';
import { invalidFamilyPhone, isValidPhone } from '@/contracts/weddingContact';
import { DEFAULT_WEDDING_GREETING, resolveWeddingGreeting, weddingCopyForNames } from '@/contracts/weddingCopy';
import { getAllWeddingPageSeeds } from '@/config/weddingPages';
import { initializeDraftIntro } from '@/lib/invitationIntroSavePolicy';
import { findInvitationMusicTrackById } from '@/lib/musicLibrary';
import {
  DEFAULT_INVITATION_PRODUCT_TIER,
  resolveInvitationFeatures,
} from '@/lib/invitationProducts';
import { isInvitationThemeKey } from '@/lib/invitationThemes';
import { getStableInvitationImageFile, isStableInvitationImageReference } from '@/lib/invitationStableMedia';
import {
  DEFAULT_EVENT_TYPE,
  getEventTypeMeta,
  normalizeEventTypeKey,
  type EventTypeKey,
} from '@/lib/eventTypes';
import { DEFAULT_BIRTHDAY_THEME } from '@/app/_components/birthday/birthdayThemes';
import { GENERAL_EVENT_DEFAULT_THEME } from '@/app/_components/generalEvent/generalEventThemes';
import type { InvitationPageSeed, InvitationThemeKey } from '@/types/invitationPage';

export const OPENING_DEFAULT_SUBTITLE = 'Grand Opening';
export const GENERAL_EVENT_DEFAULT_SUBTITLE = 'General Event';
export const GENERAL_EVENT_DEFAULT_DESCRIPTION = '소중한 자리에 초대합니다.';
export const OPENING_DEFAULT_DESCRIPTION = '새로운 공간의 시작에 초대합니다.';

import {
  applyFieldChanges,
  cloneConfig,
  normalizeFormConfig,
  normalizePerson,
  prepareConfigForSave,
} from './pageWizardEditorUtils';

export const MAX_GALLERY_IMAGES = resolveInvitationFeatures(
  DEFAULT_INVITATION_PRODUCT_TIER
).maxGalleryImages;
export const MAX_REPEATABLE_ITEMS = 3;
export const PLACEHOLDER_GROOM = '신랑';
export const PLACEHOLDER_BRIDE = '신부';

export type WizardStepKey =
  | 'eventType'
  | 'theme'
  | 'slug'
  | 'basic'
  | 'schedule'
  | 'venue'
  | 'greeting'
  | 'images'
  | 'intro'
  | 'extra'
  | 'music'
  | 'final';

export type StepValidation = {
  valid: boolean;
  messages: string[];
};

export type WizardStepDefinition = {
  key: WizardStepKey;
  number: string;
  title: string;
  description: string;
  previewSection?: 'cover' | 'wedding' | 'greeting' | 'gallery' | 'gift' | 'metadata';
  highlights: string[];
};

type WizardStepTemplate = Omit<WizardStepDefinition, 'number'>;

export type SlugStepState = {
  slugInput: string;
  persistedSlug: string | null;
  groomKoreanName: string;
  brideKoreanName: string;
  groomEnglishName: string;
  brideEnglishName: string;
};

const THEME_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'theme',
  title: '디자인 선택',
  description: '실제 청첩장을 미리 보고 디자인을 선택합니다.',
  previewSection: 'cover',
  highlights: ['기본 디자인', '사용 가능 기능 확인'],
};

const EVENT_TYPE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'eventType',
  title: '이벤트 타입 선택',
  description: '생성할 페이지의 이벤트 타입을 먼저 선택합니다.',
  previewSection: 'metadata',
  highlights: ['이벤트 타입', '공개 페이지 renderer', 'wizard step 구성'],
};

const SLUG_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'slug',
  title: '페이지 주소 설정',
  description: '청첩장에 사용할 최종 URL 주소를 정합니다.',
  previewSection: 'cover',
  highlights: ['공개 URL', '중복 주소 자동 보정', '확인 후 청첩장 생성'],
};

const BASIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'basic',
  title: '기본 정보',
  description: '표지에 표시될 이름을 확인합니다. 예식 일시와 장소는 다음 단계에서 입력합니다.',
  previewSection: 'cover',
  highlights: ['신랑 이름', '신부 이름', '표지 제목과 부제'],
};

const BIRTHDAY_THEME_STEP_TEMPLATE: WizardStepTemplate = {
  ...THEME_STEP_TEMPLATE,
  description: '생일 초대장에 사용할 디자인을 선택합니다.',
  highlights: ['생일 디자인', '사용 가능 기능 확인'],
};

const BIRTHDAY_BASIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'basic',
  title: '생일 주인공 정보',
  description: '첫 화면에 보일 생일 주인공 이름과 소개 문구를 입력합니다.',
  previewSection: 'cover',
  highlights: ['생일 주인공 이름', '표지 제목과 부제', '소개 문구'],
};

const BIRTHDAY_SCHEDULE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'schedule',
  title: '파티 일정과 장소',
  description: '파티 날짜, 시간, 장소와 오시는 길 정보를 입력합니다.',
  previewSection: 'wedding',
  highlights: ['파티 날짜와 시간', '파티 장소', '주소와 지도'],
};

const BIRTHDAY_GREETING_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'greeting',
  title: '초대 문구',
  description: '생일 초대장에 노출할 초대 문구와 서명을 입력합니다.',
  previewSection: 'greeting',
  highlights: ['초대 문구', '초대장 서명', '참석 안내'],
};

const FIRST_BIRTHDAY_THEME_STEP_TEMPLATE: WizardStepTemplate = {
  ...THEME_STEP_TEMPLATE,
  description: '돌잔치 초대장에 사용할 핑크 또는 민트 디자인을 선택합니다.',
  highlights: ['돌잔치 디자인', '성장 갤러리', '방명록 제공 범위'],
};

const FIRST_BIRTHDAY_BASIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'basic',
  title: '아기 기본 정보',
  description: '첫 화면에 보일 아기 이름, 부모 이름, 소개 문구를 입력합니다.',
  previewSection: 'cover',
  highlights: ['아기 이름', '아빠·엄마 이름', '표지 문구'],
};

const FIRST_BIRTHDAY_SCHEDULE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'schedule',
  title: '돌잔치 일정과 장소',
  description: '돌잔치 날짜, 시간, 장소와 오시는 길 정보를 입력합니다.',
  previewSection: 'wedding',
  highlights: ['돌잔치 날짜와 시간', '장소명', '주소와 지도'],
};

const FIRST_BIRTHDAY_GREETING_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'greeting',
  title: '인사말',
  description: '돌잔치 초대장에 노출할 인사말과 서명을 입력합니다.',
  previewSection: 'greeting',
  highlights: ['인사말', '부모 서명', '초대 문구'],
};

const FIRST_BIRTHDAY_IMAGES_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'images',
  title: '성장 사진',
  description: '대표 이미지와 성장 갤러리 이미지를 등록합니다.',
  previewSection: 'gallery',
  highlights: ['대표 이미지', '성장 갤러리 순서', '공유 이미지'],
};

const FIRST_BIRTHDAY_EXTRA_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'extra',
  title: '마음 전하기와 안내',
  description: '마음 전하기 계좌, 교통 안내, 답례품 안내를 필요한 만큼 설정합니다.',
  previewSection: 'gift',
  highlights: ['마음 전하기', '교통 안내', '추가 안내'],
};

const SCHEDULE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'schedule',
  title: '예식 일정과 장소',
  description: '예식 날짜, 시간, 장소와 오시는 길 정보를 한 번에 입력합니다.',
  previewSection: 'wedding',
  highlights: ['예식 날짜와 시간', '본식 장소', '예식장 이름과 주소'],
};

const GREETING_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'greeting',
  title: '인사말과 가족 정보',
  description: '인사말과 양가 정보를 입력합니다.',
  previewSection: 'greeting',
  highlights: ['인사말', '신랑·신부 정보', '혼주 연락처'],
};

const IMAGES_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'images',
  title: '사진',
  description: '대표 이미지와 갤러리 이미지를 등록합니다.',
  previewSection: 'gallery',
  highlights: ['대표 이미지', '갤러리 순서', '노출 이미지'],
};

const EXTRA_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'extra',
  title: '추가 정보',
  description: '축의금, 교통 안내, 화환 안내, 배경음악을 필요한 만큼 설정합니다.',
  previewSection: 'gift',
  highlights: ['축의금 계좌', '교통·화환 안내', '배경음악'],
};

const BIRTHDAY_EXTRA_STEP_TEMPLATE: WizardStepTemplate = {
  ...EXTRA_STEP_TEMPLATE,
  title: '추가 안내',
  description: '교통, 드레스코드, 준비물 같은 참석 안내를 필요한 만큼 설정합니다.',
  highlights: ['교통 안내', '참석 안내', '배경음악'],
};

const GENERAL_EVENT_THEME_STEP_TEMPLATE: WizardStepTemplate = {
  ...THEME_STEP_TEMPLATE,
  description: '일반 행사 초대장에 사용할 elegant 또는 vivid 디자인을 선택합니다.',
  highlights: ['행사 전용 디자인', '방명록 제공 범위'],
};

const GENERAL_EVENT_BASIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'basic',
  title: '행사 기본 정보',
  description: '첫 화면에 보일 행사명, 라벨, 소개 문구를 입력합니다.',
  previewSection: 'cover',
  highlights: ['행사명', '행사 라벨', '소개 문구'],
};

const GENERAL_EVENT_SCHEDULE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'schedule',
  title: '행사 일시와 장소',
  description: '행사 날짜, 시간, 장소와 오시는 길 정보를 입력합니다.',
  previewSection: 'wedding',
  highlights: ['행사 날짜와 시간', '장소명', '주소와 지도'],
};

const GENERAL_EVENT_GREETING_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'greeting',
  title: '초대의 글',
  description: '행사 초대장에 노출할 인사말과 주최자 서명을 입력합니다.',
  previewSection: 'greeting',
  highlights: ['초대 문구', '주최자 서명', '참석 안내'],
};

const GENERAL_EVENT_EXTRA_STEP_TEMPLATE: WizardStepTemplate = {
  ...EXTRA_STEP_TEMPLATE,
  title: '프로그램과 추가 안내',
  description: '교통, 참석 안내, 프로그램 메모처럼 행사에 필요한 안내를 정리합니다.',
  highlights: ['행사 안내', '참석 안내', '프로그램 메모'],
};

const OPENING_THEME_STEP_TEMPLATE: WizardStepTemplate = {
  ...THEME_STEP_TEMPLATE,
  description: '개업 초대장에 사용할 내추럴 또는 모던 디자인을 선택합니다.',
  highlights: ['개업 전용 디자인', '브랜드 톤', '방명록 제공 범위'],
};

const OPENING_BASIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'basic',
  title: '매장 기본 정보',
  description: '상호명, 영문명 또는 브랜드 라벨, 태그라인을 입력합니다.',
  previewSection: 'cover',
  highlights: ['상호명', '브랜드 라벨', '태그라인'],
};

const OPENING_SCHEDULE_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'schedule',
  title: '오픈 일정',
  description: '오픈일, 오픈 시간, 매장 위치를 입력합니다.',
  previewSection: 'wedding',
  highlights: ['오픈일', '오픈 시간', '매장 주소'],
};

const OPENING_GREETING_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'greeting',
  title: '개업 인사말',
  description: '초대장에 보여줄 개업 인사말과 서명을 입력합니다.',
  previewSection: 'greeting',
  highlights: ['인사말', '대표자 또는 매장명', '초대 문구'],
};

const OPENING_EXTRA_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'extra',
  title: '브랜드 소개와 오픈 혜택',
  description: '브랜드 소개, 대표 메뉴/서비스, 오픈 기념 혜택을 입력합니다.',
  previewSection: 'gift',
  highlights: ['브랜드 소개', '오픈 혜택', '방문 안내'],
};

const INTRO_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'intro',
  title: '인트로 선택',
  description: '원하는 GIF를 미리 보고 선택한 뒤 저장합니다.',
  previewSection: 'cover',
  highlights: ['GIF 미리보기', '사용 여부', '선택 후 저장'],
};

const MUSIC_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'music',
  title: '배경음악',
  description: '필요한 경우에만 배경음악을 켜고 곡과 볼륨을 따로 설정합니다.',
  previewSection: 'metadata',
  highlights: ['사용 여부', '카테고리', '곡 선택과 볼륨'],
};

const FINAL_STEP_TEMPLATE: WizardStepTemplate = {
  key: 'final',
  title: '최종 확인',
  description: '공개 여부와 공유 문구를 확인하고 저장합니다.',
  previewSection: 'metadata',
  highlights: ['공개 상태', '공유 제목', '공유 설명'],
};

function withStepNumbers(steps: WizardStepTemplate[]): WizardStepDefinition[] {
  return steps.map((step, index) => ({
    ...step,
    number: String(index + 1).padStart(2, '0'),
  }));
}

const WIZARD_STEP_TEMPLATE_MAP: Record<WizardStepKey, WizardStepTemplate> = {
  eventType: EVENT_TYPE_STEP_TEMPLATE,
  theme: THEME_STEP_TEMPLATE,
  slug: SLUG_STEP_TEMPLATE,
  basic: BASIC_STEP_TEMPLATE,
  schedule: SCHEDULE_STEP_TEMPLATE,
  venue: SCHEDULE_STEP_TEMPLATE,
  greeting: GREETING_STEP_TEMPLATE,
  images: IMAGES_STEP_TEMPLATE,
  intro: INTRO_STEP_TEMPLATE,
  extra: EXTRA_STEP_TEMPLATE,
  music: MUSIC_STEP_TEMPLATE,
  final: FINAL_STEP_TEMPLATE,
};

const BIRTHDAY_WIZARD_STEP_TEMPLATE_MAP: Partial<
  Record<WizardStepKey, WizardStepTemplate>
> = {
  theme: BIRTHDAY_THEME_STEP_TEMPLATE,
  basic: BIRTHDAY_BASIC_STEP_TEMPLATE,
  schedule: BIRTHDAY_SCHEDULE_STEP_TEMPLATE,
  greeting: BIRTHDAY_GREETING_STEP_TEMPLATE,
  extra: BIRTHDAY_EXTRA_STEP_TEMPLATE,
};

const FIRST_BIRTHDAY_WIZARD_STEP_TEMPLATE_MAP: Partial<
  Record<WizardStepKey, WizardStepTemplate>
> = {
  theme: FIRST_BIRTHDAY_THEME_STEP_TEMPLATE,
  basic: FIRST_BIRTHDAY_BASIC_STEP_TEMPLATE,
  schedule: FIRST_BIRTHDAY_SCHEDULE_STEP_TEMPLATE,
  greeting: FIRST_BIRTHDAY_GREETING_STEP_TEMPLATE,
  images: FIRST_BIRTHDAY_IMAGES_STEP_TEMPLATE,
  extra: FIRST_BIRTHDAY_EXTRA_STEP_TEMPLATE,
};

const OPENING_WIZARD_STEP_TEMPLATE_MAP: Partial<
  Record<WizardStepKey, WizardStepTemplate>
> = {
  theme: OPENING_THEME_STEP_TEMPLATE,
  basic: OPENING_BASIC_STEP_TEMPLATE,
  schedule: OPENING_SCHEDULE_STEP_TEMPLATE,
  greeting: OPENING_GREETING_STEP_TEMPLATE,
  extra: OPENING_EXTRA_STEP_TEMPLATE,
};

const GENERAL_EVENT_WIZARD_STEP_TEMPLATE_MAP: Partial<
  Record<WizardStepKey, WizardStepTemplate>
> = {
  theme: GENERAL_EVENT_THEME_STEP_TEMPLATE,
  basic: GENERAL_EVENT_BASIC_STEP_TEMPLATE,
  schedule: GENERAL_EVENT_SCHEDULE_STEP_TEMPLATE,
  greeting: GENERAL_EVENT_GREETING_STEP_TEMPLATE,
  extra: GENERAL_EVENT_EXTRA_STEP_TEMPLATE,
};

export type WizardStepConfigKey =
  | 'wedding-page-wizard'
  | 'first-birthday-page-wizard'
  | 'birthday-page-wizard'
  | 'general-event-page-wizard'
  | 'opening-page-wizard'
  | 'seventieth-page-wizard'
  | 'generic-page-wizard';

type WizardStepConfigDefinition = {
  key: WizardStepConfigKey;
  eventType: EventTypeKey;
  commonSetupSteps: WizardStepKey[];
  eventSpecificSteps: WizardStepKey[];
  editSteps: WizardStepKey[];
};

const WEDDING_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'images',
  'intro',
  'music',
  'extra',
  'final',
];

const BIRTHDAY_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'images',
  'music',
  'extra',
  'intro',
  'final',
];

const FIRST_BIRTHDAY_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'images',
  'music',
  'extra',
  'intro',
  'final',
];

const GENERAL_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'images',
  'extra',
  'intro',
  'final',
];

const OPENING_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'extra',
  'images',
  'intro',
  'final',
];

const LEGACY_OTHER_EVENT_STEP_KEYS: WizardStepKey[] = [
  'basic',
  'schedule',
  'greeting',
  'images',
  'music',
  'extra',
  'intro',
  'final',
];

const WIZARD_STEP_CONFIGS: Record<WizardStepConfigKey, WizardStepConfigDefinition> = {
  'wedding-page-wizard': {
    key: 'wedding-page-wizard',
    eventType: 'wedding',
    commonSetupSteps: ['eventType', 'slug'],
    eventSpecificSteps: WEDDING_EVENT_STEP_KEYS,
    editSteps: WEDDING_EVENT_STEP_KEYS,
  },
  'birthday-page-wizard': {
    key: 'birthday-page-wizard',
    eventType: 'birthday',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: BIRTHDAY_EVENT_STEP_KEYS,
    editSteps: BIRTHDAY_EVENT_STEP_KEYS,
  },
  'first-birthday-page-wizard': {
    key: 'first-birthday-page-wizard',
    eventType: 'first-birthday',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: FIRST_BIRTHDAY_EVENT_STEP_KEYS,
    editSteps: FIRST_BIRTHDAY_EVENT_STEP_KEYS,
  },
  'general-event-page-wizard': {
    key: 'general-event-page-wizard',
    eventType: 'general-event',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: GENERAL_EVENT_STEP_KEYS,
    editSteps: GENERAL_EVENT_STEP_KEYS,
  },
  'opening-page-wizard': {
    key: 'opening-page-wizard',
    eventType: 'opening',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: OPENING_EVENT_STEP_KEYS,
    editSteps: OPENING_EVENT_STEP_KEYS,
  },
  'seventieth-page-wizard': {
    key: 'seventieth-page-wizard',
    eventType: 'seventieth',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: LEGACY_OTHER_EVENT_STEP_KEYS,
    editSteps: LEGACY_OTHER_EVENT_STEP_KEYS,
  },
  'generic-page-wizard': {
    key: 'generic-page-wizard',
    eventType: 'etc',
    commonSetupSteps: ['eventType', 'theme', 'slug'],
    eventSpecificSteps: LEGACY_OTHER_EVENT_STEP_KEYS,
    editSteps: LEGACY_OTHER_EVENT_STEP_KEYS,
  },
};

function getWizardStepTemplate(stepKey: WizardStepKey, eventType?: EventTypeKey) {
  if (stepKey === 'intro' && (eventType ?? DEFAULT_EVENT_TYPE) === 'wedding') {
    return {
      ...INTRO_STEP_TEMPLATE,
      title: '첫 화면 연출',
      description: '공유한 디자인에 맞춰 청첩장이 열리는 모습을 확인해 보세요.',
      highlights: ['디자인별 설정', '미리보기', '사용 여부'],
    };
  }
  if (eventType === 'birthday') {
    return BIRTHDAY_WIZARD_STEP_TEMPLATE_MAP[stepKey] ?? WIZARD_STEP_TEMPLATE_MAP[stepKey];
  }

  if (eventType === 'first-birthday') {
    return FIRST_BIRTHDAY_WIZARD_STEP_TEMPLATE_MAP[stepKey] ?? WIZARD_STEP_TEMPLATE_MAP[stepKey];
  }

  if (eventType === 'opening') {
    return OPENING_WIZARD_STEP_TEMPLATE_MAP[stepKey] ?? WIZARD_STEP_TEMPLATE_MAP[stepKey];
  }

  if (eventType === 'general-event') {
    return GENERAL_EVENT_WIZARD_STEP_TEMPLATE_MAP[stepKey] ?? WIZARD_STEP_TEMPLATE_MAP[stepKey];
  }

  return WIZARD_STEP_TEMPLATE_MAP[stepKey];
}

function buildWizardStepsFromKeys(stepKeys: WizardStepKey[], eventType?: EventTypeKey) {
  return withStepNumbers(stepKeys.map((stepKey) => getWizardStepTemplate(stepKey, eventType)));
}

export function resolveWizardStepConfig(eventType: unknown) {
  const normalizedEventType = normalizeEventTypeKey(eventType, DEFAULT_EVENT_TYPE);
  const stepConfigKey =
    getEventTypeMeta(normalizedEventType).defaultWizardStepConfigKey as WizardStepConfigKey;

  return WIZARD_STEP_CONFIGS[stepConfigKey] ?? WIZARD_STEP_CONFIGS['wedding-page-wizard'];
}

export function getWizardSteps(options: {
  setupOnly?: boolean;
  eventType?: EventTypeKey;
  includeSetupSteps: boolean;
  includeEventTypeStep?: boolean;
  includeMusic?: boolean;
}) {
  const stepConfig = resolveWizardStepConfig(options.eventType);
  const baseKeys = options.includeSetupSteps
    ? [...stepConfig.commonSetupSteps, ...stepConfig.eventSpecificSteps]
    : [...stepConfig.editSteps];
  const stepKeys = baseKeys.filter((stepKey) => {
    if (options.setupOnly && options.includeSetupSteps && !stepConfig.commonSetupSteps.includes(stepKey)) return false;
    if (options.includeEventTypeStep === false && stepKey === 'eventType') {
      return false;
    }

    if (options.includeMusic === false && stepKey === 'music') {
      return false;
    }

    return true;
  });

  return buildWizardStepsFromKeys(stepKeys, stepConfig.eventType);
}

export const CREATE_WIZARD_STEPS = buildWizardStepsFromKeys([
  ...WIZARD_STEP_CONFIGS['wedding-page-wizard'].commonSetupSteps,
  ...WIZARD_STEP_CONFIGS['wedding-page-wizard'].eventSpecificSteps,
]);

export const CUSTOMER_WIZARD_STEPS = buildWizardStepsFromKeys(
  WIZARD_STEP_CONFIGS['wedding-page-wizard'].editSteps
);

export const WIZARD_STEPS = CREATE_WIZARD_STEPS;
export const DEFAULT_GREETING_MESSAGE = DEFAULT_WEDDING_GREETING;

export const DEFAULT_BIRTHDAY_GREETING_MESSAGE = `소중한 분들과 함께
특별한 날을 나누고 싶어요.

편한 마음으로 오셔서
따뜻한 축하를 전해 주세요.`;

export const DEFAULT_OPENING_GREETING_MESSAGE = `새로운 공간의 시작을
소중한 분들과 함께 나누고자 합니다.

방문해 주시는 발걸음마다
좋은 경험으로 보답하겠습니다.`;

export const GREETING_TEMPLATES = [
  {
    label: '격식형',
    value: DEFAULT_GREETING_MESSAGE,
  },
  {
    label: '따뜻한형',
    value:
      `서로의 마음을 모아 하나가 되는 날,
소중한 분들과 이 기쁨을 함께 나누고 싶습니다.

귀한 걸음으로 오셔서
따뜻한 축복 보내주시면 감사하겠습니다.`,
  },
  {
    label: '담백형',
    value:
      `두 사람의 새로운 시작에
함께해 주시면 큰 기쁨이겠습니다.

편한 마음으로 오셔서
축복해 주세요.`,
  },
];

export const BIRTHDAY_GREETING_TEMPLATES = [
  {
    label: '따뜻한 초대',
    value: DEFAULT_BIRTHDAY_GREETING_MESSAGE,
  },
  {
    label: '담백한 초대',
    value:
      `작지만 소중한 생일 자리를 마련했습니다.

함께 웃고 이야기 나누며
즐거운 시간을 보내면 좋겠습니다.`,
  },
  {
    label: '파티형',
    value:
      `생일을 핑계 삼아
좋아하는 사람들과 즐거운 시간을 보내려 합니다.

가벼운 마음으로 함께해 주세요.`,
  },
];

export const GUIDE_TEMPLATES = [
  {
    label: '주차 안내',
    value: '예식장 건물 내 주차장을 이용하실 수 있습니다.',
  },
  {
    label: '대중교통',
    value: '대중교통 이용 시 도보 이동이 편리한 위치에 있습니다.',
  },
  {
    label: '화환 안내',
    value: '축하 화환은 예식장 안내에 따라 전달 부탁드립니다.',
  },
];

export function hasText(value?: string | null) {
  return Boolean(value?.trim());
}

export function composeDisplayName(groomName: string, brideName: string) {
  return weddingCopyForNames(groomName, brideName).webTitle;
}

export function composeDescription(groomName: string, brideName: string) {
  return weddingCopyForNames(groomName, brideName).webDescription;
}

export function composeGreetingAuthor(groomName: string, brideName: string) {
  return weddingCopyForNames(groomName, brideName).title;
}

export function composeBirthdayDisplayName(name: string) {
  return name.trim() || '생일 주인공';
}

export function composeBirthdayDescription(name: string) {
  const birthdayName = name.trim() || '소중한 분';
  return `${birthdayName}님의 생일 자리에 초대합니다.`;
}

export function composeOpeningDisplayName(name: string) {
  return name.trim() || '새 매장';
}

export function composeOpeningDescription(name: string) {
  const businessName = name.trim() || '새 매장';
  return `${businessName} 개업 소식에 초대합니다.`;
}

export function formatDateLabel(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(date);
}

export function formatTimeLabel(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export type WizardDateInputParts = {
  year: number;
  month: number;
  day: number;
};

export type WizardTimeInputParts = {
  hour: number;
  minute: number;
};

export function parseWizardDateInput(value: string): WizardDateInputParts | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function parseWizardTimeInput(value: string): WizardTimeInputParts | null {
  const match = value.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);

  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  return { hour, minute };
}

// A new draft starts with all zeros, while a dated 00:00 is an explicit midnight.
// Missing day/hour values exist only while editing and are rejected before saving.
const MISSING_SCHEDULE_PART = -1;

function isBlankSchedule({ year, month, day, hour, minute }: InvitationPageSeed['weddingDateTime']) {
  return year === 0 && month === 0 && day === 0 && hour === 0 && minute === 0;
}

export function getWizardScheduleInputs(config: InvitationPageSeed) {
  const { year, month, day, hour, minute } = config.weddingDateTime;
  const pad = (part: number) => String(part).padStart(2, '0');
  const date = `${year}-${pad(month + 1)}-${pad(day)}`;
  const time = `${pad(hour)}:${pad(minute)}`;
  return {
    date: parseWizardDateInput(date) ? date : '',
    time: !isBlankSchedule(config.weddingDateTime) && parseWizardTimeInput(time) ? time : '',
  };
}

export function applyWizardDateInputToConfig(
  config: InvitationPageSeed,
  value: string
) {
  const parsed = value === ''
    ? { year: 0, month: 0, day: MISSING_SCHEDULE_PART }
    : parseWizardDateInput(value);
  if (!parsed) {
    return false;
  }

  if (isBlankSchedule(config.weddingDateTime)) config.weddingDateTime.hour = MISSING_SCHEDULE_PART;
  config.weddingDateTime.year = parsed.year;
  config.weddingDateTime.month = parsed.month;
  config.weddingDateTime.day = parsed.day;
  return true;
}

export function applyWizardTimeInputToConfig(
  config: InvitationPageSeed,
  value: string
) {
  const parsed = value === ''
    ? { hour: MISSING_SCHEDULE_PART, minute: 0 }
    : parseWizardTimeInput(value);
  if (!parsed) {
    return false;
  }

  if (isBlankSchedule(config.weddingDateTime)) config.weddingDateTime.day = MISSING_SCHEDULE_PART;
  config.weddingDateTime.hour = parsed.hour;
  config.weddingDateTime.minute = parsed.minute;
  return true;
}

export function buildWeddingDateObject(formState: InvitationPageSeed) {
  const { year, month, day, hour, minute } = formState.weddingDateTime;

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    year < 1900 ||
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const nextDate = new Date(year, month, day, hour, minute);

  if (
    nextDate.getFullYear() !== year ||
    nextDate.getMonth() !== month ||
    nextDate.getDate() !== day ||
    nextDate.getHours() !== hour ||
    nextDate.getMinutes() !== minute
  ) {
    return null;
  }

  return nextDate;
}

export function isValidUrl(value?: string | null) {
  if (!hasText(value)) {
    return true;
  }

  try {
    const parsed = new URL(value!);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export { isValidPhone };

type EventDefaultsContext = {
  groomName: string;
  brideName: string;
  babyName: string;
  currentDisplayName: string;
};

type EventDefaultsComposer = {
  displayName: (ctx: EventDefaultsContext) => string;
  description: (ctx: EventDefaultsContext, displayName: string) => string;
  greetingAuthor: (ctx: EventDefaultsContext, displayName: string) => string;
  keepBrideName: boolean;
};

const EVENT_DEFAULTS_COMPOSERS: Record<EventTypeKey, EventDefaultsComposer> = {
  wedding: {
    displayName: ({ groomName, brideName }) => composeDisplayName(groomName, brideName),
    description: ({ groomName, brideName }) => composeDescription(groomName, brideName),
    greetingAuthor: ({ groomName, brideName }) => composeGreetingAuthor(groomName, brideName),
    keepBrideName: true,
  },
  birthday: {
    displayName: ({ groomName }) => composeBirthdayDisplayName(groomName),
    description: ({ groomName }) => composeBirthdayDescription(groomName),
    greetingAuthor: ({ groomName }) => composeBirthdayDisplayName(groomName),
    keepBrideName: false,
  },
  'first-birthday': {
    displayName: ({ babyName }) => babyName || '아기 이름',
    description: (_ctx, displayName) => `${displayName}의 첫 번째 생일잔치에 초대합니다.`,
    greetingAuthor: ({ groomName, brideName }) =>
      `${groomName || '아빠'} · ${brideName || '엄마'}`,
    keepBrideName: true,
  },
  'general-event': {
    displayName: ({ groomName }) => groomName || '일반 행사',
    description: (_ctx, displayName) => `${displayName}에 초대합니다.`,
    greetingAuthor: () => '주최자',
    keepBrideName: true,
  },
  opening: {
    displayName: ({ groomName, currentDisplayName }) =>
      composeOpeningDisplayName(groomName || currentDisplayName),
    description: ({ groomName }, displayName) =>
      composeOpeningDescription(displayName || groomName),
    greetingAuthor: ({ groomName }, displayName) => displayName || groomName || '대표',
    keepBrideName: true,
  },
  seventieth: {
    displayName: ({ groomName, brideName }) => composeDisplayName(groomName, brideName),
    description: ({ groomName, brideName }) => composeDescription(groomName, brideName),
    greetingAuthor: ({ groomName, brideName }) => composeGreetingAuthor(groomName, brideName),
    keepBrideName: true,
  },
  etc: {
    displayName: ({ groomName, brideName }) => composeDisplayName(groomName, brideName),
    description: ({ groomName, brideName }) => composeDescription(groomName, brideName),
    greetingAuthor: ({ groomName, brideName }) => composeGreetingAuthor(groomName, brideName),
    keepBrideName: true,
  },
};

export function applyDerivedWizardDefaults(config: InvitationPageSeed) {
  const nextConfig = normalizeFormConfig(cloneConfig(config));
  const normalizedEventType = normalizeEventTypeKey(nextConfig.eventType, DEFAULT_EVENT_TYPE);
  const composer =
    EVENT_DEFAULTS_COMPOSERS[normalizedEventType] ?? EVENT_DEFAULTS_COMPOSERS.wedding;
  const groomName = nextConfig.couple.groom.name.trim();
  const brideName = nextConfig.couple.bride.name.trim();
  const babyName =
    nextConfig.displayName.trim() || nextConfig.metadata.title.trim() || nextConfig.groomName.trim();
  const weddingDate = buildWeddingDateObject(nextConfig);

  const composerContext: EventDefaultsContext = {
    groomName,
    brideName,
    babyName,
    currentDisplayName: nextConfig.displayName,
  };

  nextConfig.groomName = groomName;
  nextConfig.brideName = composer.keepBrideName ? brideName : '';
  nextConfig.displayName =
    nextConfig.displayName.trim() || composer.displayName(composerContext);
  const defaultDescription = composer.description(composerContext, nextConfig.displayName);
  nextConfig.description = nextConfig.description.trim() ||
    (normalizedEventType === 'wedding' ? '' : defaultDescription);
  nextConfig.metadata.title =
    nextConfig.metadata.title.trim() || nextConfig.displayName;
  nextConfig.metadata.description =
    nextConfig.metadata.description.trim() || nextConfig.description || defaultDescription;
  nextConfig.metadata.openGraph.title =
    nextConfig.metadata.openGraph.title.trim() || nextConfig.metadata.title;
  nextConfig.metadata.openGraph.description =
    nextConfig.metadata.openGraph.description.trim() ||
    nextConfig.metadata.description;
  nextConfig.metadata.twitter.title =
    nextConfig.metadata.twitter.title.trim() || nextConfig.metadata.title;
  nextConfig.metadata.twitter.description =
    nextConfig.metadata.twitter.description.trim() ||
    nextConfig.metadata.description;
  nextConfig.metadata.images.favicon =
    nextConfig.metadata.images.favicon.trim() || '/favicon.ico';
  nextConfig.metadata.images.social =
    nextConfig.metadata.images.social?.trim() || '';
  nextConfig.metadata.images.kakaoCard =
    nextConfig.metadata.images.kakaoCard?.trim() || '';

  if (weddingDate) {
    nextConfig.date = formatDateLabel(weddingDate);
    if (nextConfig.pageData) {
      nextConfig.pageData.ceremonyTime = formatTimeLabel(weddingDate);
      nextConfig.pageData.ceremony = {
        ...nextConfig.pageData.ceremony,
        time: formatTimeLabel(weddingDate),
      };
    }
  } else if (nextConfig.weddingDateTime.day === MISSING_SCHEDULE_PART || nextConfig.weddingDateTime.hour === MISSING_SCHEDULE_PART) {
    nextConfig.date = '';
    if (nextConfig.pageData) {
      nextConfig.pageData.ceremonyTime = '';
      nextConfig.pageData.ceremony = { ...nextConfig.pageData.ceremony, time: '' };
    }
  }

  if (nextConfig.pageData) {
    nextConfig.pageData.venueName =
      nextConfig.pageData.venueName?.trim() || nextConfig.venue;
    if (normalizedEventType === 'wedding') {
      if (nextConfig.pageData.themeOverrides?.simple?.greetingMessage === undefined) {
        nextConfig.pageData.greetingMessage = resolveWeddingGreeting(nextConfig.pageData.greetingMessage);
      }
      nextConfig.pageData.greetingAuthor = nextConfig.pageData.greetingAuthor?.trim() ?? '';
    } else {
      nextConfig.pageData.greetingAuthor =
        nextConfig.pageData.greetingAuthor?.trim() ||
        composer.greetingAuthor(composerContext, nextConfig.displayName);
    }
    nextConfig.pageData.groom = cloneConfig(nextConfig.couple.groom);
    nextConfig.pageData.bride = cloneConfig(nextConfig.couple.bride);
  }

  return nextConfig;
}

export function createInitialWizardConfig(eventType: EventTypeKey = DEFAULT_EVENT_TYPE) {
  const seed = getAllWeddingPageSeeds()[0];
  if (!seed) {
    throw new Error('청첩장 기본 템플릿을 찾을 수 없습니다.');
  }

  const nextConfig = normalizeFormConfig(cloneConfig(seed));

  nextConfig.eventType = normalizeEventTypeKey(eventType, DEFAULT_EVENT_TYPE);
  initializeDraftIntro(nextConfig);
  nextConfig.slug = 'new-page';
  nextConfig.displayName = '';
  nextConfig.description = '';
  nextConfig.groomName = '';
  nextConfig.brideName = '';
  nextConfig.date = '';
  nextConfig.venue = '';
  nextConfig.couple = {
    groom: normalizePerson(undefined),
    bride: normalizePerson(undefined),
  };
  nextConfig.weddingDateTime = {
    year: 0,
    month: 0,
    day: 0,
    hour: 0,
    minute: 0,
  };
  nextConfig.metadata.title = '';
  nextConfig.metadata.description = '';
  nextConfig.metadata.openGraph.title = '';
  nextConfig.metadata.openGraph.description = '';
  nextConfig.metadata.twitter.title = '';
  nextConfig.metadata.twitter.description = '';
  nextConfig.metadata.keywords = [];
  nextConfig.metadata.images.wedding = '';
  nextConfig.metadata.images.favicon = '/favicon.ico';
  nextConfig.metadata.images.social = '';
  nextConfig.metadata.images.kakaoCard = '';
  nextConfig.productTier = DEFAULT_INVITATION_PRODUCT_TIER;
  nextConfig.features = resolveInvitationFeatures(DEFAULT_INVITATION_PRODUCT_TIER);
  nextConfig.musicEnabled = false;
  nextConfig.musicCategoryId = '';
  nextConfig.musicTrackId = '';
  nextConfig.musicStoragePath = '';
  nextConfig.musicUrl = '';
  nextConfig.pageData = {
    ...nextConfig.pageData,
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
    groom: normalizePerson(undefined),
    bride: normalizePerson(undefined),
    kakaoMap: undefined,
    venueGuide: [],
    wreathGuide: [],
    giftInfo: {
      groomAccounts: [],
      brideAccounts: [],
      message: '',
    },
  };

  if (nextConfig.eventType === 'wedding') {
    nextConfig.pageData.ceremonyTimeNote = '';
    delete nextConfig.pageData.themeOverrides;
  }

  if (nextConfig.eventType === 'general-event') {
    nextConfig.description = GENERAL_EVENT_DEFAULT_DESCRIPTION;
    nextConfig.pageData.generalEventTheme = GENERAL_EVENT_DEFAULT_THEME;
    nextConfig.pageData.subtitle = GENERAL_EVENT_DEFAULT_SUBTITLE;
    nextConfig.pageData.greetingMessage = `소중한 분들을 모시고 뜻깊은 시간을 함께 나누고자 합니다.

편한 마음으로 참석하셔서 자리를 빛내 주세요.`;
    nextConfig.pageData.greetingAuthor = '주최자';
  }

  if (nextConfig.eventType === 'opening') {
    nextConfig.description = OPENING_DEFAULT_DESCRIPTION;
    nextConfig.pageData.subtitle = OPENING_DEFAULT_SUBTITLE;
    nextConfig.pageData.greetingMessage = DEFAULT_OPENING_GREETING_MESSAGE;
    nextConfig.pageData.greetingAuthor = '대표';
    nextConfig.pageData.venueGuide = [
      { title: '스페셜티 커피', content: '대표 메뉴와 서비스를 정성껏 준비했습니다.' },
      { title: '자연 친화 공간', content: '편안히 머무를 수 있는 공간을 마련했습니다.' },
      { title: '수제 디저트', content: '오픈 기간에만 만나는 특별 메뉴를 소개합니다.' },
    ];
    nextConfig.pageData.wreathGuide = [
      { title: '오픈 기념 혜택', content: '오픈 기간 방문 고객에게 특별 혜택을 제공합니다.' },
      { title: '선착순 이벤트', content: '준비 수량 소진 시까지 웰컴 혜택을 드립니다.' },
    ];
  }

  if (nextConfig.eventType === 'birthday') {
    nextConfig.description = '소중한 생일 자리에 초대합니다.';
    nextConfig.pageData.birthdayTheme = DEFAULT_BIRTHDAY_THEME;
    nextConfig.pageData.subtitle = '소중한 분들과 함께하는 특별한 하루';
    nextConfig.pageData.greetingMessage = DEFAULT_BIRTHDAY_GREETING_MESSAGE;
    nextConfig.pageData.greetingAuthor = '';
  }

  if (nextConfig.eventType === 'first-birthday') {
    nextConfig.description = '첫 번째 생일잔치에 초대합니다.';
    nextConfig.pageData.subtitle = '첫 번째 생일잔치에 초대합니다';
    nextConfig.pageData.greetingMessage = `어느새 첫 번째 생일을 맞이한 우리 아이의 특별한 날에
소중한 분들을 모시고 감사한 마음을 나누고자 합니다.

따뜻한 축하로 함께해 주시면 큰 기쁨이겠습니다.`;
    nextConfig.pageData.greetingAuthor = '아빠 · 엄마';
  }

  return nextConfig;
}

export function prepareWizardConfigForSave(config: InvitationPageSeed, slug: string, stored?: InvitationPageSeed | null) {
  if (config.weddingDateTime.day === MISSING_SCHEDULE_PART || config.weddingDateTime.hour === MISSING_SCHEDULE_PART) {
    throw new Error('일정과 장소에서 날짜와 시간을 모두 입력해 주세요.');
  }
  const prepared = serializeWizardConfig(config, slug);
  if ((config.eventType ?? 'wedding') === 'wedding' && stored?.slug === slug &&
      stored.pageData?.themeOverrides?.simple && prepared.pageData) {
    // The server compares these fields to the original, not to the editor's
    // formatted defaults. A generated time or empty list must not replace simple.
    const before = serializeWizardConfig(stored, slug);
    if (before.pageData) prepared.pageData = applyFieldChanges(stored.pageData, before.pageData, prepared.pageData);
  }
  // Resolve an old shared design's own value only after diffing the original fields.
  const simple = prepared.pageData?.themeOverrides?.simple;
  if ((config.eventType ?? 'wedding') === 'wedding' && prepared.pageData) {
    if (simple?.greetingMessage !== undefined) {
      prepared.pageData.themeOverrides = {
        ...prepared.pageData.themeOverrides,
        simple: { ...simple, greetingMessage: resolveWeddingGreeting(simple.greetingMessage) },
      };
    } else {
      prepared.pageData.greetingMessage = resolveWeddingGreeting(prepared.pageData.greetingMessage);
    }
  }
  return prepared;
}

function serializeWizardConfig(config: InvitationPageSeed, slug: string) {
  const withDefaults = applyDerivedWizardDefaults(config);
  const prepared = prepareConfigForSave(
    {
      ...withDefaults,
      eventType: normalizeEventTypeKey(withDefaults.eventType, DEFAULT_EVENT_TYPE),
      slug,
    },
    slug
  );
  const features = resolveInvitationFeatures(prepared.productTier, prepared.features);
  prepared.features = features;

  if (prepared.pageData?.galleryImages) {
    prepared.pageData.galleryImages = prepared.pageData.galleryImages
      .map((imageUrl) => imageUrl.trim())
      .filter(Boolean)
      .slice(0, features.maxGalleryImages);
  }

  const weddingDate = buildWeddingDateObject(prepared);
  if (weddingDate) {
    prepared.date = formatDateLabel(weddingDate);
    if (prepared.pageData) {
      prepared.pageData.ceremonyTime = formatTimeLabel(weddingDate);
      prepared.pageData.ceremony = {
        ...prepared.pageData.ceremony,
        time: formatTimeLabel(weddingDate),
      };
    }
  }

  prepared.metadata.images.favicon =
    prepared.metadata.images.favicon.trim() || '/favicon.ico';
  prepared.metadata.images.social =
    prepared.metadata.images.social?.trim() || '';
  prepared.metadata.images.kakaoCard =
    prepared.metadata.images.kakaoCard?.trim() || '';

  return prepared;
}

export function buildStepValidation(
  stepKey: WizardStepKey,
  theme: InvitationThemeKey | null,
  formState: InvitationPageSeed | null,
  slugState: SlugStepState,
  allowedImagePaths: readonly string[] = []
): StepValidation {
  if (!formState && stepKey !== 'theme' && stepKey !== 'slug') {
    return { valid: false, messages: ['페이지 데이터를 먼저 불러와 주세요.'] };
  }

  switch (stepKey) {
    case 'eventType': {
      const selectedEventType = normalizeEventTypeKey(formState?.eventType, DEFAULT_EVENT_TYPE);
      const eventTypeMeta = getEventTypeMeta(selectedEventType);
      const messages: string[] = [];

      if (!eventTypeMeta.enabled) {
        messages.push('현재 선택한 이벤트 타입은 아직 생성에 사용할 수 없습니다.');
      }

      return { valid: messages.length === 0, messages };
    }
    case 'theme': {
      const hasValidTheme = isInvitationThemeKey(theme);
      return {
        valid: hasValidTheme,
        messages: hasValidTheme ? [] : ['디자인을 선택해 주세요.'],
      };
    }
    case 'slug': {
      const messages: string[] = [];
      const isGeneralEvent = formState?.eventType === 'general-event';
      const isFirstBirthday = formState?.eventType === 'first-birthday';
      const isBirthday = formState?.eventType === 'birthday';
      const isOpening = formState?.eventType === 'opening';

      if (!hasText(slugState.groomKoreanName)) {
        messages.push(
          isBirthday
            ? '생일 주인공 이름을 입력해 주세요.'
            : isFirstBirthday
            ? '아기 이름을 입력해 주세요.'
            : isOpening
              ? '상호명을 입력해 주세요.'
            : isGeneralEvent
              ? '행사명을 입력해 주세요.'
              : '예비 신랑 한글 이름을 입력해 주세요.'
        );
      }
      if (!isGeneralEvent && !isFirstBirthday && !isBirthday && !isOpening && !hasText(slugState.brideKoreanName)) {
        messages.push('예비 신부 한글 이름을 입력해 주세요.');
      }
      if (!slugState.persistedSlug && !hasText(slugState.groomEnglishName)) {
        messages.push(
          isBirthday
            ? '생일 주인공 영문 표기를 입력해 주세요.'
            : isFirstBirthday
            ? '아기 이름 영문 표기를 입력해 주세요.'
            : isOpening
              ? '주소 영문 키워드를 입력해 주세요.'
            : isGeneralEvent
              ? '주소 영문 키워드를 입력해 주세요.'
              : '예비 신랑 영문 이름을 입력해 주세요.'
        );
      }
      if (
        !isGeneralEvent &&
        !isFirstBirthday &&
        !isBirthday &&
        !isOpening &&
        !slugState.persistedSlug &&
        !hasText(slugState.brideEnglishName)
      ) {
        messages.push('예비 신부 영문 이름을 입력해 주세요.');
      }
      const rawSlug = slugState.slugInput.trim();
      if (!rawSlug) {
        messages.push('페이지 주소를 입력해 주세요.');
        return { valid: false, messages };
      }

      const normalizedSlug = rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '');

      if (!normalizedSlug || normalizedSlug !== rawSlug.toLowerCase()) {
        messages.push('영문 소문자, 숫자, 하이픈만 사용할 수 있습니다.');
      }

      return { valid: messages.length === 0, messages };
    }
    case 'basic': {
      const messages: string[] = [];
      if (formState?.eventType === 'first-birthday') {
        if (!hasText(formState?.displayName)) {
          messages.push('아기 이름을 입력해 주세요.');
        }
        if (!hasText(formState?.couple.groom.name)) {
          messages.push('아빠 이름을 입력해 주세요.');
        }
        if (!hasText(formState?.couple.bride.name)) {
          messages.push('엄마 이름을 입력해 주세요.');
        }
        return { valid: messages.length === 0, messages };
      }

      if (formState?.eventType === 'general-event') {
        if (!hasText(formState?.displayName)) {
          messages.push('행사명을 입력해 주세요.');
        }
        return { valid: messages.length === 0, messages };
      }

      if (formState?.eventType === 'opening') {
        if (!hasText(formState?.displayName)) {
          messages.push('상호명을 입력해 주세요.');
        }
        return { valid: messages.length === 0, messages };
      }

      if (formState?.eventType === 'birthday') {
        if (!hasText(formState?.couple.groom.name)) {
          messages.push('생일 주인공 이름을 입력해 주세요.');
        }
        return { valid: messages.length === 0, messages };
      }

      const wedding = (formState?.eventType ?? DEFAULT_EVENT_TYPE) === 'wedding';
      const groom = formState?.couple.groom.name.trim();
      const bride = formState?.couple.bride.name.trim();
      if (!groom || (wedding && (groom === PLACEHOLDER_GROOM || groom === '신랑 입력 전'))) {
        messages.push('신랑 이름을 입력해 주세요.');
      }
      if (!bride || (wedding && (bride === PLACEHOLDER_BRIDE || bride === '신부 입력 전'))) {
        messages.push('신부 이름을 입력해 주세요.');
      }
      const badPhone = formState && invalidFamilyPhone(projectWeddingGuestSections(formState).couple);
      if (badPhone) messages.push(badPhone + ' 연락처 형식을 확인해 주세요.');
      return { valid: messages.length === 0, messages };
    }
    case 'schedule': {
      const messages: string[] = [];
      if (!formState || !buildWeddingDateObject(formState)) {
        messages.push(
          formState?.eventType === 'birthday'
            ? '올바른 파티 날짜와 시간을 입력해 주세요.'
            : formState?.eventType === 'first-birthday'
            ? '올바른 돌잔치 날짜와 시간을 입력해 주세요.'
            : formState?.eventType === 'opening'
              ? '올바른 오픈 날짜와 시간을 입력해 주세요.'
            : '올바른 예식 날짜와 시간을 입력해 주세요.'
        );
      }
      if (!hasText(formState?.venue)) {
        messages.push(
          formState?.eventType === 'birthday'
            ? '파티 장소명을 입력해 주세요.'
            : formState?.eventType === 'first-birthday'
            ? '돌잔치 장소명을 입력해 주세요.'
            : formState?.eventType === 'opening'
              ? '매장명을 입력해 주세요.'
            : '예식장 이름을 입력해 주세요.'
        );
      }
      if (!hasText(formState?.pageData?.ceremonyAddress)) {
        messages.push(
          formState?.eventType === 'birthday'
            ? '파티 장소 주소를 입력해 주세요.'
            : formState?.eventType === 'first-birthday'
            ? '돌잔치 장소 주소를 입력해 주세요.'
            : formState?.eventType === 'opening'
              ? '매장 주소를 입력해 주세요.'
            : '예식장 주소를 입력해 주세요.'
        );
      }
      if (
        !formState?.pageData?.kakaoMap ||
        !Number.isFinite(formState.pageData.kakaoMap.latitude) ||
        !Number.isFinite(formState.pageData.kakaoMap.longitude) ||
        formState.pageData.kakaoMap.latitude === 0 ||
        formState.pageData.kakaoMap.longitude === 0
      ) {
        messages.push('주소 검색으로 지도 좌표를 확인해 주세요.');
      }
      if (!isValidUrl(formState?.pageData?.mapUrl)) {
        messages.push('지도 링크는 http 또는 https로 시작해야 합니다.');
      }
      if (!isValidPhone(formState?.pageData?.ceremonyContact)) {
        messages.push(
          formState?.eventType === 'birthday'
            ? '파티 장소 연락처 형식을 확인해 주세요.'
            : formState?.eventType === 'opening'
              ? '매장 연락처 형식을 확인해 주세요.'
            : '예식장 연락처 형식을 확인해 주세요.'
        );
      }
      return { valid: messages.length === 0, messages };
    }
    case 'venue':
      return buildStepValidation('schedule', theme, formState, slugState);
    case 'greeting': {
      const messages: string[] = [];
      if ((formState?.eventType ?? DEFAULT_EVENT_TYPE) !== 'wedding' && !hasText(formState?.pageData?.greetingMessage)) {
        messages.push(
          formState?.eventType === 'birthday'
            ? '초대 문구를 입력해 주세요.'
            : '인사말을 입력해 주세요.'
        );
      }
      return { valid: messages.length === 0, messages };
    }
    case 'intro':
      // The new GIF choice is optional. Existing customers keep their saved legacy style.
      return { valid: true, messages: [] };
    case 'images': {
      const messages: string[] = [];
      const validImage = (value: string | undefined) => {
        if (!value?.trim()) return false;
        if (isStableInvitationImageReference(value)) {
          return Boolean(getStableInvitationImageFile(value, formState?.slug ?? ''));
        }
        return allowedImagePaths.includes(value) || isValidUrl(value);
      };
      const coverImage = formState?.metadata.images.wedding;
      const hasCoverImage = hasText(coverImage);
      if (!hasCoverImage && formState?.eventType !== 'wedding') {
        messages.push('대표 이미지를 업로드해 주세요.');
      } else if (hasCoverImage && !validImage(coverImage)) {
        messages.push('대표 이미지를 다시 업로드해 주세요.');
      }
      if ((formState?.pageData?.galleryImages ?? []).some((value) => !validImage(value))) {
        messages.push('갤러리 이미지를 다시 업로드해 주세요.');
      }
      return { valid: messages.length === 0, messages };
    }
    case 'extra': {
      const messages: string[] = [];
      if (formState?.pageData?.showAccounts === false && (formState.eventType ?? 'wedding') === 'wedding') {
        return { valid: true, messages };
      }
      const accounts = [
        ...(formState?.pageData?.giftInfo?.groomAccounts ?? []),
        ...(formState?.pageData?.giftInfo?.brideAccounts ?? []),
      ];

      const hasPartialAccount = accounts.some((account) => {
        const filledCount = [
          hasText(account.bank),
          hasText(account.accountNumber),
          hasText(account.accountHolder),
        ].filter(Boolean).length;

        return filledCount > 0 && filledCount < 3;
      });

      if (hasPartialAccount) {
        messages.push('계좌를 입력했다면 은행명, 계좌번호, 예금주를 모두 입력해 주세요.');
      }

      return { valid: messages.length === 0, messages };
    }
    case 'music': {
      const messages: string[] = [];
      const musicEnabled = Boolean(formState?.musicEnabled);

      if (musicEnabled && !hasText(formState?.musicStoragePath) && !hasText(formState?.musicUrl)) {
        messages.push('배경음악을 켠 경우 사용할 곡을 먼저 선택해 주세요.');
      }

      if (
        musicEnabled &&
        hasText(formState?.musicTrackId) &&
        !findInvitationMusicTrackById(formState?.musicTrackId)
      ) {
        messages.push('선택한 배경음악이 라이브러리에 없습니다. 곡을 다시 선택해 주세요.');
      }

      if (
        typeof formState?.musicVolume === 'number' &&
        (formState.musicVolume < 0 || formState.musicVolume > 1)
      ) {
        messages.push('배경음악 볼륨은 0에서 1 사이 값으로 저장됩니다.');
      }

      return { valid: messages.length === 0, messages };
    }
    case 'final':
    default:
      return { valid: true, messages: [] };
  }
}

export function buildReviewSummary(
  steps: WizardStepDefinition[],
  theme: InvitationThemeKey | null,
  formState: InvitationPageSeed | null,
  slugState: SlugStepState,
  allowedImagePaths: readonly string[] = []
) {
  return steps.map((step) => ({
    step,
    validation: buildStepValidation(step.key, theme, formState, slugState, allowedImagePaths),
  }));
}
