import { composeGuide, guideSlots } from '@/contracts/weddingGuide';
import { createWeddingPageConfig } from './pages/helpers';
import type { InvitationPage } from '@/types/invitationPage';
import type { Comment } from '@/services/commentService';

export const SAMPLE_INVITATION_PATH = '/sample-invitation/';
export const SAMPLE_WEDDING_COVER = '/images/home-wedding/portrait.webp';
export const GUEST_SAMPLE_COVER = '/images/home-wedding/archway.webp';
export const SAMPLE_WEDDING_IMAGES = [
  '/images/home-wedding/steps.webp',
  '/images/home-wedding/walk.webp',
  '/images/home-wedding/bouquet.webp',
  GUEST_SAMPLE_COVER,
  '/images/home-wedding/closeup.webp',
];

const seed = createWeddingPageConfig({
  slug: 'homepage-sample',
  eventType: 'wedding',
  description: '서준과 하은의 새로운 시작에 소중한 분들을 초대합니다.',
  date: '2027년 4월 17일 토요일',
  venue: '메종 가든 · 샘플 예식장',
  couple: {
    groom: { name: '이서준', order: '아들', father: { relation: '아버지', name: '이정호' }, mother: { relation: '어머니', name: '김미영' } },
    bride: { name: '김하은', order: '딸', father: { relation: '아버지', name: '김성진' }, mother: { relation: '어머니', name: '박지연' } },
  },
  weddingDateTime: { year: 2027, month: 3, day: 17, hour: 14, minute: 0 },
  productTier: 'premium',
  features: { maxGalleryImages: 18, showCountdown: true, showGuestbook: true, showMusic: false, shareMode: 'none' },
  variants: { simple: { available: true, path: SAMPLE_INVITATION_PATH, displayName: '기본형 샘플' } },
  metadata: { title: '이서준 · 김하은 — 기본형 샘플', images: { wedding: SAMPLE_WEDDING_COVER, favicon: '/favicon.ico' } },
  pageData: {
    ceremonyTime: '오후 2:00',
    greetingMessage: '함께 걷는 길 위에서\n서로의 가장 편안한 하루가 되었습니다.\n\n작은 기쁨은 나누고\n어려운 날에는 손을 더 꼭 잡으며\n이제 평생을 함께하려 합니다.\n\n저희의 첫걸음에 함께하시어\n따뜻한 축복을 보내주시면 감사하겠습니다.',
    galleryImages: SAMPLE_WEDDING_IMAGES,
    mapDescription: '실제 청첩장에는 예식장 주소와 지도가 표시됩니다. 이 페이지의 인물과 예식 정보는 디자인 확인을 위한 예시입니다.',
    venueGuide: [{ title: '식사 안내', content: '예식 30분 전부터 식사를 즐기실 수 있습니다.\n소중한 분들을 위해 정성껏 준비하겠습니다.' }, { title: '주차 안내', content: '실제 청첩장에는 주차 위치와 이용 시간을 안내할 수 있습니다.' }],
  },
});

export const sampleWeddingPage: InvitationPage = {
  ...seed, published: true, displayPeriodEnabled: false, displayPeriodStart: null, displayPeriodEnd: null,
};

// Keep rich, fictional details out of the defaults used by editors and QA fixtures.
function sampleFamily(person: InvitationPage['couple']['groom'], order: string) {
  const phone = '000-0000-0000';
  return {
    ...person, order, phone,
    father: person.father && { ...person.father, phone },
    mother: person.mother && { ...person.mother, phone },
  };
}

const fullCouple = {
  groom: sampleFamily(seed.couple.groom, '장남'),
  bride: sampleFamily(seed.couple.bride, '장녀'),
};
const venue = '메종 가든';
const shareCard = {
  title: '이서준 · 김하은의 결혼식에 초대합니다',
  description: '2027년 4월 17일 토요일 오후 2시, 메종 가든 2층 그랜드홀에서 만나요.',
};
const [parking, lot, ticket, address] = guideSlots('venueGuide');
const [wreath] = guideSlots('wreathGuide');

export const fullSampleWeddingPage: InvitationPage = {
  ...sampleWeddingPage,
  displayName: '이서준 · 김하은 결혼합니다',
  venue,
  couple: fullCouple,
  metadata: {
    ...sampleWeddingPage.metadata,
    ...shareCard,
    openGraph: { ...shareCard },
    twitter: { ...shareCard },
  },
  pageData: {
    ...sampleWeddingPage.pageData,
    ...fullCouple,
    subtitle: '봄날, 저희 두 사람이 부부가 됩니다.',
    greetingAuthor: '이서준 · 김하은 올림',
    venueName: venue,
    ceremony: { location: '2층 그랜드홀' },
    ceremonyTimeNote: '예식 30분 전부터 입장하실 수 있습니다.',
    ceremonyAddress: '가상시 가든구 봄길 17',
    ceremonyContact: '000-0000-0000',
    mapDescription: '정문 오른쪽 엘리베이터를 타고 2층 그랜드홀로 오세요.',
    reception: { time: '본식 직후부터 2시간 동안', location: '1층 가든 연회장' },
    venueGuide: [
      composeGuide(parking, ['예식장 지하 1·2층에 주차하실 수 있습니다. 만차 시 맞은편 공영주차장을 이용해 주세요.']),
      composeGuide(lot, ['봄길 공영주차장', '지하 1층 A·B 구역', '도보 5분', '1번 출구로 나와 횡단보도를 건너세요.']),
      composeGuide(ticket, ['3시간', '연회장 입구에서 등록해 주세요.']),
      composeGuide(address, ['가상시 가든구 봄길 25']),
      { title: '지하철', content: '정원역 4번 출구에서 봄길을 따라 3분 정도 걸어오세요.' },
      { title: '버스', content: '가든 01번을 타고 봄길공원 정류장에서 내리시면 바로 앞입니다.' },
      { title: '셔틀버스', content: '예식 1시간 전부터 정원역 1번 출구에서 15분 간격으로 운행합니다.' },
    ],
    wreathGuide: [
      composeGuide(wreath, ['축하 화환을 보내실 수 있습니다. 따뜻한 마음에 감사드립니다.']),
      { title: '배송 안내', content: '예식 1시간 전까지 1층 안내 데스크에 신랑·신부 이름을 알려 주세요.' },
    ],
    giftInfo: {
      message: '멀리서 전해 주시는 축하의 마음도 소중히 간직하겠습니다.\n예시 계좌입니다. 실제로 송금할 수 없습니다.',
      groomAccounts: [{ bank: '가상은행', accountNumber: '000-000-000000', accountHolder: '샘플 신랑' }],
      brideAccounts: [{ bank: '가상은행', accountNumber: '000-000-000000', accountHolder: '샘플 신부' }],
    },
  },
};

export const sampleWeddingComments: Comment[] = [
  { id: 'sample-1', author: '수민', message: '함께 있을 때 가장 행복해 보이는 두 사람! 결혼 정말 축하해. 앞으로도 지금처럼 다정하게 살아가길 바라 🤍', createdAt: new Date('2026-09-09T09:00:00+09:00'), pageSlug: seed.slug },
  { id: 'sample-2', author: '지훈', message: '서준아, 하은아 결혼 축하해! 예쁜 봄날에 만나자. 두 사람의 새로운 시작을 응원할게.', createdAt: new Date('2026-09-08T18:00:00+09:00'), pageSlug: seed.slug },
  { id: 'sample-3', author: '예린', message: '사진만 봐도 미소가 지어져요. 서로에게 든든한 편이 되어 오래오래 행복하세요.', createdAt: new Date('2026-09-07T12:00:00+09:00'), pageSlug: seed.slug },
];
