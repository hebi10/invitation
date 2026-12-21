import { INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS, INVITATION_PREMIUM_PRICE_LABEL } from '../lib/invitationProductPolicy';
import { MOBILE_BILLING_PREMIUM_PRICE_KRW } from '../lib/mobileBillingProducts';
import type {
  MobileInvitationProductTier,
  MobileInvitationThemeKey,
} from '../types/mobileInvitation';
import {
  getInvitationThemeLabel,
  getInvitationThemePreviewDescription,
  getInvitationThemePreviewSampleUrl,
  getSelectableInvitationThemeKeys,
  isWeddingInvitationThemeKey,
  WEDDING_INVITATION_THEME_KEYS,
} from '../lib/invitationThemes';

export const servicePlans = [
  {
    name: 'PREMIUM',
    tier: 'premium' as MobileInvitationProductTier,
    price: MOBILE_BILLING_PREMIUM_PRICE_KRW,
    priceLabel: INVITATION_PREMIUM_PRICE_LABEL,
    description: '사진 최대 18장, 배경음악, 카카오톡 카드 공유, 캘린더·카운트다운과 방명록을 모두 제공합니다.',
    features: [
      `기본 노출 기간 ${INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월`,
      '기본형 청첩장',
      '관리 화면에서 디자인 6종 미리보기·공유',
      '갤러리 최대 18장',
      '배경음악 지원',
      '카카오톡 카드 공유',
      '캘린더·카운트다운',
      '방명록 기능',
    ],
  },
] as const;

export function getDesignPreview(key: MobileInvitationThemeKey) {
  return {
    key,
    label: getInvitationThemeLabel(key),
    description: getInvitationThemePreviewDescription(key),
  };
}

export const designThemes: ReadonlyArray<ReturnType<typeof getDesignPreview>> =
  getSelectableInvitationThemeKeys().map(getDesignPreview);

export const guideSections = [
  {
    title: '처음 청첩장 만들기',
    description: '계정 준비부터 제작 시작까지',
    items: [
      '계정이 없다면 회원가입 후 이메일 인증을 완료합니다.',
      '만들기 탭에서 고객 계정으로 로그인합니다.',
      `기본형 청첩장 ${INVITATION_PREMIUM_PRICE_LABEL} · ${INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월 이용 조건을 확인합니다.`,
      'Google Play 결제가 확인되면 청첩장 주소와 비공개 초안이 생성됩니다. 결제 전에는 두 사람의 정보를 입력하지 않습니다.',
      '마이페이지에서 신랑·신부 이름, 예식 정보, 사진 등을 7단계로 입력하고 저장합니다.',
      '7단계에서는 ‘하객에게 공개’가 기본으로 선택됩니다. 미리보기로 확인한 뒤 ‘저장 후 공개’를 누르거나 ‘비공개 유지’를 선택해 저장하세요.',
      '웹 미리보기에서는 결제와 실제 생성을 진행하지 않습니다.',
    ],
  },
  {
    title: '기존 청첩장 연결하기',
    description: '계정과 앱 연동 링크로 이어서 관리',
    items: [
      '내 청첩장에서 고객 계정에 연결된 청첩장을 불러올 수 있습니다.',
      '다른 기기에서는 앱 연동 링크로 내 청첩장을 이어서 관리할 수 있습니다.',
      '앱 연동 링크는 관리 권한을 연결하는 용도입니다. 하객에게 보내는 링크와 구분해 주세요.',
    ],
  },
  {
    title: '공개하고 공유하기',
    description: '미리보기와 하객용 링크 확인',
    items: [
      '예식 정보와 사진을 저장한 뒤 마이페이지에서 ‘청첩장 보내기’를 누릅니다.',
      '원하는 디자인을 선택하고 ‘미리보기’를 눌러 하객에게 보일 화면을 확인합니다.',
      '청첩장을 공개한 뒤 ‘링크 복사’ 또는 ‘카카오톡 공유’로 하객에게 보냅니다. 수정한 내용은 모든 디자인에 함께 반영됩니다.',
      '결과물 파일이 아닌 링크 형식으로 공유합니다. 앱 연동 링크나 소유자 미리보기 주소는 하객에게 보내지 마세요.',
    ],
  },
  {
    title: '이용 기간',
    description: `기본 이용 기간 ${INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월 · 기간 연장 상품 없음`,
    items: [
      `기본형 청첩장 제작 비용은 ${INVITATION_PREMIUM_PRICE_LABEL}입니다.`,
      `기본 이용 기간은 청첩장 생성일부터 ${INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월이며 제작 중인 기간도 포함됩니다.`,
      '이용 기간을 추가로 구매하는 연장 상품과 별도 티켓 상품은 제공하지 않습니다.',
      '이전 결제가 처리되지 않았다면 새 결제를 하지 말고 내 청첩장의 기존 결제 복구를 이용하거나 고객 지원으로 확인해 주세요.',
    ],
  },
  {
    title: '문의와 개인정보',
    description: '결제 문의 · 개인정보 처리 · 삭제 요청',
    items: [
      '환불 문의는 구매 내역과 주문번호를 준비해 고객 문의로 접수해 주세요.',
      '결제 내역 확인에 필요한 정보만 보내 주세요.',
    ],
  },
] as const;

export const faqItems = [
  {
    question: '결제 후 바로 청첩장이 만들어지나요?',
    answer:
      '앱에서 Google Play 결제가 확인되면 청첩장이 생성됩니다. 이후 내 청첩장에서 예식 정보와 사진을 입력해 주세요. 웹 미리보기에서는 결제와 실제 생성을 진행하지 않습니다.',
  },
  {
    question: '청첩장 연동은 어떻게 하나요?',
    answer:
      '로그인한 고객 계정에 연결된 청첩장을 불러오거나 앱 연동 링크로 다른 기기에서 이어서 운영합니다.',
  },
  {
    question: '환불 정책은 어떻게 되나요?',
    answer:
      '구매 내역과 주문번호를 준비해 아래 고객 문의로 접수해 주세요. 결제 내역 확인에 필요한 정보만 보내 주세요.',
  },
] as const;

const GUIDE_SAMPLE_PRODUCT_TIERS: MobileInvitationProductTier[] = [
  'premium',
];

export const guideSamplePages = WEDDING_INVITATION_THEME_KEYS.map((themeKey) => ({
  title: getInvitationThemeLabel(themeKey),
  themeKey,
  items: GUIDE_SAMPLE_PRODUCT_TIERS.flatMap((tier) => {
    const url = findGuideSamplePageUrl(themeKey, tier);
    if (!url) {
      return [];
    }

    return [
      {
        label: `${tier.toUpperCase()} 샘플 보기`,
        tier,
        url,
      },
    ];
  }),
})) as ReadonlyArray<{
  title: string;
  themeKey: MobileInvitationThemeKey;
  items: Array<{
    label: string;
    tier: MobileInvitationProductTier;
    url: string;
  }>;
}>;

export function findGuideSamplePageUrl(
  themeKey: MobileInvitationThemeKey,
  tier: MobileInvitationProductTier
) {
  if (!isWeddingInvitationThemeKey(themeKey)) return null;
  const sampleUrl = getInvitationThemePreviewSampleUrl(themeKey, tier);
  return sampleUrl ? `${sampleUrl}&view=guest` : null;
}

export const sampleInvitations = [
  '청첩장 디자인 6종 둘러보기',
  '서비스 금액과 구성 확인하기',
] as const;

export const quickStartItems = [
  '새 청첩장 만들기',
  '기존 페이지 연동하기',
  '샘플 페이지 먼저 둘러보기',
] as const;

export const settingsNotes = [
  '청첩장 연동 정보는 이 기기에 저장됩니다.',
  '다른 기기에서 사용하려면 앱 연동 링크로 다시 연결해 주세요.',
  '테마와 글자 크기는 변경 즉시 적용됩니다.',
] as const;
