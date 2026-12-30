'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buildTrialPreview, isHomeTrial, TRIAL_READY, TRIAL_UPDATE, type HomeTrial } from '../_components/homeTrial';
import { previewSections, scrollPreviewSection } from '../wizard-preview/previewSections';
import { CENTER_CROP } from '@/contracts/weddingPhoto';
import AppQueryProvider from '../AppQueryProvider';
import WeddingBase from '../_components/public-invitations/wedding/WeddingBase';
import BackgroundMusic from '@/components/media/BackgroundMusic';
import WeddingIntroOverlay from '@/components/sections/WeddingIntro/WeddingIntroOverlay';
import { resolveWeddingOpening, type WeddingIntroChoice } from '@/lib/weddingIntroSettings';
import WeddingKakaoShareButton from '../_components/WeddingKakaoShareButton';
import { getWeddingShareContainer } from '../_components/weddingThemes';
import { composeGuide, guideSlots } from '@/contracts/weddingGuide';
import { WeddingClosing } from '../_components/WeddingClosing';
import { getClosingImage } from '../_components/weddingPageRenderers';
import { getInvitationThemeLabel, WEDDING_INVITATION_THEME_KEYS, type WeddingThemeKey } from '@/lib/invitationThemes';
import type { WeddingPageReadyState } from '../_components/weddingPageState';
import { fullSampleWeddingPage, sampleWeddingPage, sampleWeddingComments as defaultComments, SAMPLE_WEDDING_IMAGES, SAMPLE_WEDDING_COVER, GUEST_SAMPLE_COVER } from '@/config/homeWeddingSample';
import { getHomeLinkRenderProps, PLAY_STORE_URL } from '../_components/homeInteractionPolicy';
import styles from './page.module.css';

const sampleState: WeddingPageReadyState = {
  status: 'ready', blockMessage: null, pageConfig: sampleWeddingPage,
  isLoading: false, setIsLoading: () => {}, isRefreshingPage: false, refreshPage: async () => {}, imagesLoading: false,
  heroImageUrl: SAMPLE_WEDDING_COVER, mainImageUrl: SAMPLE_WEDDING_COVER,
  galleryImageUrls: SAMPLE_WEDDING_IMAGES, galleryPreviewImageUrls: SAMPLE_WEDDING_IMAGES, preloadImages: [], adminNotice: null,
  weddingDate: new Date('2027-04-17T14:00:00+09:00'),
  hasGiftAccounts: true,
  giftInfo: {
    groomAccounts: [{ bank: '가상은행', accountNumber: '000-000-000000', accountHolder: '샘플 신랑' }],
    brideAccounts: [{ bank: '가상은행', accountNumber: '000-000-000000', accountHolder: '샘플 신부' }],
    message: '예시 계좌입니다. 실제로 송금할 수 없습니다.',
  },
};

// Keep the richer home example out of existing app and visual verification fixtures.
const fullSampleState: WeddingPageReadyState = {
  ...sampleState,
  pageConfig: fullSampleWeddingPage,
  giftInfo: fullSampleWeddingPage.pageData?.giftInfo,
};

// Keep the three sample messages while avoiding the original couple's names in a custom preview.
const trialComments = defaultComments.map(comment => comment.id === 'sample-2'
  ? { ...comment, message: '결혼 축하해! 예식 날 만나자. 두 사람의 새로운 시작을 응원할게.' }
  : comment);

const sampleDirections = {
  ceremonyAddress: '가상시 가든구 봄길 17 · 2층',
  mapDescription: '',
  venueGuide: [
    { title: '지하철', content: '정원역 4번 출구에서 도보 3분' },
    { title: '주차 안내', content: '건물 내 지하 주차장 2시간 무료' },
  ],
};
const guestVenue = '메종 가든 · 그랜드홀';
const guestPhotos = SAMPLE_WEDDING_IMAGES.filter(image => image !== GUEST_SAMPLE_COVER);
const guestState: WeddingPageReadyState = {
  ...sampleState,
  heroImageUrl: GUEST_SAMPLE_COVER,
  mainImageUrl: GUEST_SAMPLE_COVER,
  galleryImageUrls: guestPhotos,
  galleryPreviewImageUrls: guestPhotos,
  pageConfig: {
    ...sampleWeddingPage,
    venue: guestVenue,
    metadata: {
      ...sampleWeddingPage.metadata,
      images: { ...sampleWeddingPage.metadata.images, wedding: GUEST_SAMPLE_COVER },
    },
    pageData: {
      ...sampleWeddingPage.pageData,
      ...sampleDirections,
      venueName: guestVenue,
      galleryImages: guestPhotos,
      photoLayout: {
        cover: { byDesign: { hanji: { ...CENTER_CROP, y: 34 }, swiss: { ...CENTER_CROP, y: 36 } } },
      },
    },
  },
};

const qaState: WeddingPageReadyState = {
  ...sampleState,
  pageConfig: {
    ...sampleWeddingPage,
    pageData: { ...sampleWeddingPage.pageData, ...sampleDirections },
    couple: {
      groom: { ...sampleWeddingPage.couple.groom, phone: '000-0000-0000', father: { name: '이정호', relation: '아버지', phone: '000-0000-0000' } },
      bride: { ...sampleWeddingPage.couple.bride, phone: '000-0000-0000' },
    },
  },
};

type QAUI07Case = 'reference' | 'full' | 'family' | 'guides' | 'groom' | 'bride' | 'empty' | 'long';

function withoutPhone(person: typeof sampleWeddingPage.couple.groom) {
  return {
    ...person,
    phone: '',
    father: person.father ? { ...person.father, phone: '' } : undefined,
    mother: person.mother ? { ...person.mother, phone: '' } : undefined,
  };
}

function makeQAUI07State(variant: QAUI07Case): WeddingPageReadyState {
  if (variant === 'full') return qaState;

  if (variant === 'guides') {
    const [parking, lot, ticket, address] = guideSlots('venueGuide');
    return {
      ...qaState,
      pageConfig: {
        ...qaState.pageConfig,
        pageData: {
          ...qaState.pageConfig.pageData,
          venueGuide: [
            composeGuide(parking, ['예식장 내 주차 공간이 협소하여 만차 시 맞은편 공영주차장으로 안내해 드립니다.\n하객 여러분의 너른 양해 부탁드립니다.']),
            composeGuide(lot, ['가상 공영주차장', 'A~D 20~60번 (B1·B2층)', '도보 또는 셔틀버스 (5~10분 소요)', '가상역 지하통로 이용, 10번 출구 방향']),
            composeGuide(ticket, ['1시간 30분', '연회장 입구에서 등록']),
            composeGuide(address, ['서울 가상구 예시대로 123-1']),
          ],
          wreathGuide: [composeGuide(guideSlots('wreathGuide')[0], ['축하의 마음만 감사히 받겠습니다.\n화환은 정중히 사양합니다.'])],
        },
      },
    };
  }
  if (variant === 'family') {
    const { groom, bride } = qaState.pageConfig.couple;
    return {
      ...qaState,
      pageConfig: {
        ...qaState.pageConfig,
        pageData: {
          ...qaState.pageConfig.pageData,
          venueGuide: [{
            title: '주차',
            content: '차량 안내\n만차 시 별관으로\n\n이동해 주세요.\n\n<가상 주차장>\n\n▶ 셔틀 이용\n\n(5분)\n\n▶ 도보 이동 시 주차장과 연결된 통로를 따라 가상역 입구에서 오른쪽으로 이동해 주세요.',
          }, { title: '주차권 안내', content: '연회장 입구에서 1시간 30분 무료주차 등록' },
          { title: '가상 공영주차장 주소', content: '서울 가상구 예시대로 123-1' }],
          wreathGuide: [{ title: '화환 안내', content: '축하하는 마음만 받겠습니다.' }],
        },
        couple: {
          groom: {
            ...groom, order: '장남',
            mother: { name: '김수현', relation: '어머니', phone: '000-0000-0000' },
          },
          bride: {
            ...bride, order: '장녀',
            father: { name: '김민준', relation: '아버지', phone: '' },
            mother: { name: '이선영', relation: '어머니', phone: '000-0000-0000' },
          },
        },
      },
    };
  }

  // Short invitation copy for checking the layout alongside the five design boards.
  if (variant === 'reference') {
    const photos = [...SAMPLE_WEDDING_IMAGES, SAMPLE_WEDDING_COVER];
    return {
      ...qaState,
      pageConfig: {
        ...qaState.pageConfig,
        pageData: {
          ...qaState.pageConfig.pageData,
          greetingAuthor: '',
          greetingMessage: '서로가 마주 보며 걸어온 길을\n이제 같은 곳을 바라보며 함께 걸어가려 합니다.\n저희의 첫걸음을 축복해 주시면 감사하겠습니다.',
        },
      },
      galleryImageUrls: photos,
      galleryPreviewImageUrls: photos,
      giftInfo: { ...qaState.giftInfo, message: '' },
    };
  }

  if (variant === 'groom' || variant === 'bride') {
    const groomOnly = variant === 'groom';
    return {
      ...qaState,
      pageConfig: {
        ...qaState.pageConfig,
        couple: {
          groom: groomOnly ? qaState.pageConfig.couple.groom : withoutPhone(qaState.pageConfig.couple.groom),
          bride: groomOnly ? withoutPhone(qaState.pageConfig.couple.bride) : qaState.pageConfig.couple.bride,
        },
      },
      giftInfo: {
        ...qaState.giftInfo,
        groomAccounts: groomOnly ? qaState.giftInfo?.groomAccounts : [],
        brideAccounts: groomOnly ? [] : qaState.giftInfo?.brideAccounts,
      },
    };
  }

  if (variant === 'empty') {
    return {
      ...qaState,
      pageConfig: {
        ...qaState.pageConfig,
        couple: {
          groom: withoutPhone(qaState.pageConfig.couple.groom),
          bride: withoutPhone(qaState.pageConfig.couple.bride),
        },
        features: {
          ...qaState.pageConfig.features,
          showCountdown: false,
          showGuestbook: false,
        },
        pageData: {
          ...qaState.pageConfig.pageData,
          venueGuide: [],
          wreathGuide: [],
          reception: undefined,
        },
      },
      galleryImageUrls: [],
      galleryPreviewImageUrls: [],
      hasGiftAccounts: false,
      giftInfo: undefined,
    };
  }

  const longText = '가상 검증 데이터로 작성한 긴 예식 안내 문구입니다. 작은 화면에서도 내용이 겹치지 않고 줄바꿈이 자연스럽게 이어지는지 확인합니다. '.repeat(4);
  return {
    ...qaState,
    pageConfig: {
      ...qaState.pageConfig,
      venue: '가상의 긴 예식장 이름과 복합문화공간 안내 구역 — 2층 메인홀 · 3층 별도 안내실',
      pageData: {
        ...qaState.pageConfig.pageData,
        greetingMessage: longText + '\n\n' + longText,
        venueGuide: [{ title: '가상의 장문 주차·대중교통 안내', content: longText }],
      },
    },
    giftInfo: { ...qaState.giftInfo, message: longText },
  };
}

type QAUI07Map = 'off' | 'coordinates' | 'geocode';
type QAUI07MapProviders = 'default' | 'none' | 'naver' | 'naver-kakao';
const QA_MAP_PROVIDER_VARIANTS: Record<QAUI07MapProviders, Array<'naver' | 'kakao' | 'google'> | undefined> = {
  default: undefined,
  none: [],
  naver: ['naver'],
  'naver-kakao': ['naver', 'kakao'],
};

type SampleProps = {
  embedded?: boolean;
  guestView?: boolean;
  mobilePreview?: boolean;
  intro?: WeddingIntroChoice;
  theme?: WeddingThemeKey;
  qaMusic?: boolean;
  qaUI07?: boolean;
  qaUI07Case?: QAUI07Case;
  qaUI07Map?: QAUI07Map;
  qaMapProviders?: QAUI07MapProviders;
  qaR08GalleryCount?: number | null;
  qaR08NoCover?: boolean;
};

export default function SampleInvitation(props: SampleProps) {
  return <AppQueryProvider><SampleContent {...props} /></AppQueryProvider>;
}

function useHomeTrial(enabled: boolean) {
  const [trial, setTrial] = useState<HomeTrial | null>(null);

  useEffect(() => {
    if (!enabled || window.parent === window) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin ||
          event.data?.type !== TRIAL_UPDATE) return;
      const draft: unknown = event.data.trial;
      if (draft === null || isHomeTrial(draft)) setTrial(draft);
    };
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: TRIAL_READY }, window.location.origin);
    return () => window.removeEventListener('message', receive);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const frame = window.requestAnimationFrame(() => {
      const section = trial?.section;
      const target = section && section !== 'cover' && section !== 'final'
        ? document.querySelector(previewSections[section].selector) : null;
      scrollPreviewSection(target);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [enabled, trial]);

  return enabled ? trial : null;
}

function SampleContent(props: SampleProps) {
  const {
    embedded = false, guestView = false, mobilePreview = false, intro,
    qaMusic = false, qaUI07 = false, qaUI07Case = 'full', qaUI07Map = 'off',
    qaMapProviders = 'default', qaR08GalleryCount = null, qaR08NoCover = false,
  } = props;
  const trial = useHomeTrial(embedded && !guestView && !mobilePreview && !qaUI07);
  const { theme = 'simple' } = trial ?? props;
  const sampleWeddingComments = trial ? trialComments : defaultComments;
  const [replay, setReplay] = useState(0);
  const choice = intro ?? (qaUI07 ? 'none' : 'auto');
  const canReplay = resolveWeddingOpening(theme, choice).kind !== 'none';
  const replayButton = canReplay ? (
    <button type="button" onClick={() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      setReplay(value => value + 1);
    }}>다시 보기</button>
  ) : null;
  const showcase = !guestView && !qaUI07 && !mobilePreview && !intro && !qaMusic;
  const weddingState = trial ? { ...fullSampleState, ...buildTrialPreview(trial) }
    : showcase ? fullSampleState
    : guestView ? guestState : qaUI07 ? makeQAUI07State(qaUI07Case) : sampleState;
  const galleryFixture = (images: string[]) => qaR08GalleryCount === null || !images.length
    ? images
    : Array.from({ length: qaR08GalleryCount }, (_, index) => images[index % images.length]);
  const visualState: WeddingPageReadyState = qaUI07 && (qaR08GalleryCount !== null || qaR08NoCover)
    ? {
        ...weddingState,
        mainImageUrl: qaR08NoCover ? '' : weddingState.mainImageUrl,
        heroImageUrl: qaR08NoCover ? '' : weddingState.heroImageUrl,
        galleryImageUrls: galleryFixture(weddingState.galleryImageUrls),
        galleryPreviewImageUrls: galleryFixture(weddingState.galleryPreviewImageUrls),
      }
    : weddingState;
  const baseMapState: WeddingPageReadyState = qaUI07 && qaUI07Map !== 'off'
    ? {
        ...visualState,
        pageConfig: {
          ...visualState.pageConfig,
          pageData: {
            ...visualState.pageConfig.pageData,
            ceremonyAddress: '가상시 검수구 모의로 100',
            ...(qaUI07Map === 'coordinates' ? {
              kakaoMap: {
                latitude: 37.50001,
                longitude: 127.00001,
                level: 3,
                markerTitle: '가상 검증 예식장',
              },
            } : {}),
          },
        },
      }
    : visualState;
  const qaSelectedProviders = qaUI07 ? QA_MAP_PROVIDER_VARIANTS[qaMapProviders] : undefined;
  const mapState: WeddingPageReadyState = qaSelectedProviders !== undefined
    ? {
        ...baseMapState,
        pageConfig: {
          ...baseMapState.pageConfig,
          pageData: { ...baseMapState.pageConfig.pageData, mapProviders: qaSelectedProviders },
        },
      }
    : baseMapState;
  const closingImageUrl = getClosingImage(mapState, theme);
  const sampleThemeName = getInvitationThemeLabel(theme);
  // Only the development-only QA fixture exercises the writer with in-memory comments.
  const invitation = (
    <WeddingBase
      state={mapState}
      options={{ slug: sampleWeddingPage.slug, theme }}
      theme={theme}
      demoComments={sampleWeddingComments}
      readOnlyGuestbook={!qaUI07}
      showMap={qaUI07 && qaUI07Map !== 'off'}
      sampleMap={qaUI07 && qaUI07Map === 'off' && (qaUI07Case === 'full' || qaUI07Case === 'reference') || guestView || showcase || !!trial}
      sampleContacts={showcase || !!trial}
    />
  );
  return <div className={styles.sample} data-sample-design={theme} id="theme-preview">
    {!guestView && !embedded && (intro || mobilePreview) ? (
      <nav className={styles.previewBar} aria-label="첫 화면 미리보기">
        {!mobilePreview && <Link href="/sample-invitation/intro-comparison/" prefetch={false}>‹ 인트로 비교</Link>}
        <span>{sampleThemeName} 예시</span>
        {replayButton}
      </nav>
    ) : !guestView && !embedded ? <nav className={styles.themeList} aria-label="청첩장 디자인 선택">
      {WEDDING_INVITATION_THEME_KEYS.map(key => (
        <Link key={key} href={'/sample-invitation/?theme=' + key} aria-current={key === theme ? 'page' : undefined} prefetch={false}>
          {getInvitationThemeLabel(key)}
        </Link>
      ))}
    </nav> : null}
    {!guestView && !intro && !mobilePreview && <p className={styles.notice}>
      {sampleThemeName} {trial ? '체험 · 저장되지 않는 미리보기' : '샘플 · AI 생성 사진과 예시 메시지'}
      {showcase ? ' · 전화·문자는 연결되지 않습니다.' : null}
      {!embedded && !qaUI07 && (theme === 'hanji'
        ? <Link href="/sample-invitation/?theme=hanji&intro=type" prefetch={false}>낙관 보기</Link>
        : replayButton)}
    </p>}
    {invitation}
    <WeddingClosing groomName={mapState.pageConfig.groomName} brideName={mapState.pageConfig.brideName} theme={theme}
      weddingDateTime={mapState.pageConfig.weddingDateTime} imageUrl={closingImageUrl} />
    {process.env.NODE_ENV === 'development' && qaUI07 && qaUI07Case === 'family' && !guestView ? (
      <div style={getWeddingShareContainer(theme)?.style}>
        <WeddingKakaoShareButton title="가상 청첩장" description="QA" imageUrl="" shareMode="link"
          guestFooter={{ design: theme, publicPath: '/wedding-ui07-demo/' + theme + '/' }} />
      </div>
    ) : null}
    {!embedded && <WeddingIntroOverlay key={theme + ':' + choice + ':' + replay} preview
      page={mapState.pageConfig} imageUrl={mapState.mainImageUrl} theme={theme} choice={choice} />}
    {qaMusic ? <BackgroundMusic alignToInvitation autoPlay={false} musicUrl="data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==" /> : null}
    {!guestView && !embedded && !mobilePreview ? (
      <footer className={styles.serviceLinks} aria-label="청첩장 서비스 안내">
        <p>이런 청첩장을 만들고 싶으신가요?</p>
        <nav aria-label="샘플 다음 단계">
          <Link href="/">홈으로 돌아가기</Link>
          <Link href="/sample-invitation/intro-comparison/" prefetch={false}>인트로 비교</Link>
          <a href={PLAY_STORE_URL} {...getHomeLinkRenderProps(true)}>Google Play에서 다운로드 <span>새 창</span></a>
          <a href="https://kmong.com/gig/686626" {...getHomeLinkRenderProps(true)}>제작 문의 <span>새 창</span></a>
        </nav>
      </footer>
    ) : null}
  </div>;
}
