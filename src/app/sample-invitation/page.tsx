import type { Metadata } from 'next';
import { sampleWeddingPage } from '@/config/homeWeddingSample';
import { isWeddingInvitationThemeKey } from '@/lib/invitationThemes';
import { isWeddingIntroChoice } from '@/lib/weddingIntroSettings';
import SampleInvitation from './SampleInvitation';

export { weddingInvitationViewport as viewport } from '@/app/_components/EventInvitationLayout';

type SamplePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: SamplePageProps): Promise<Metadata> {
  const guestView = (await searchParams).view === 'guest';
  return {
    title: guestView ? `${sampleWeddingPage.displayName} 결혼식에 초대합니다` : '모바일 청첩장 디자인 6종',
    description: guestView ? '가상 인물과 예식 정보로 구성한 예시 청첩장입니다.' : '사진과 예시 방명록이 담긴 청첩장 디자인 6종을 둘러보세요.',
    robots: { index: false, follow: false },
  };
}

export default async function SampleInvitationPage({ searchParams }: SamplePageProps) {
  const query = await searchParams;
  const intro = isWeddingIntroChoice(query.intro) ? query.intro : undefined;
  const selection = query.theme ?? query.qaTheme;
  const theme = isWeddingInvitationThemeKey(selection) ? selection : 'simple';
  if (query.view === 'guest') {
    return <SampleInvitation guestView theme={theme} intro={intro} />;
  }
  const qaUI07 = process.env.NODE_ENV !== 'production' && query.qaUI07 === '1';
  const qaUI07Case = qaUI07 && (query.qaUI07Case === 'reference' || query.qaUI07Case === 'family' || query.qaUI07Case === 'guides' || query.qaUI07Case === 'groom' || query.qaUI07Case === 'bride' || query.qaUI07Case === 'empty' || query.qaUI07Case === 'long')
    ? query.qaUI07Case
    : 'full';
  const qaUI07Map = qaUI07 && (query.qaUI07Map === 'coordinates' || query.qaUI07Map === 'geocode')
    ? query.qaUI07Map
    : 'off';
  const qaMapProviders = qaUI07 && (
    query.qaMapProviders === 'none' ||
    query.qaMapProviders === 'naver' ||
    query.qaMapProviders === 'naver-kakao'
  ) ? query.qaMapProviders : 'default';
  const qaR08GalleryCount = qaUI07 && typeof query.qaR08GalleryCount === 'string' && ['0', '1', '2', '3', '4', '6', '18'].includes(query.qaR08GalleryCount)
    ? Number(query.qaR08GalleryCount) : null;
  const qaR08NoCover = qaUI07 && query.qaR08NoCover === '1';
  return <SampleInvitation embedded={query.embed === '1'} intro={intro} theme={theme} qaMusic={query.qaMusic === '1'} qaUI07={qaUI07} qaUI07Case={qaUI07Case} qaUI07Map={qaUI07Map} qaMapProviders={qaMapProviders} qaR08GalleryCount={qaR08GalleryCount} qaR08NoCover={qaR08NoCover} />;
}
