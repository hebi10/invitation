import type { Metadata } from 'next';
import { isWeddingInvitationThemeKey } from '@/lib/invitationThemes';
import SampleInvitation from './SampleInvitation';

export const metadata: Metadata = {
  title: '모바일 청첩장 디자인 6종',
  description: '사진과 예시 방명록이 담긴 청첩장 디자인 6종을 둘러보세요.',
  robots: { index: false, follow: false },
};

export default async function SampleInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ theme?: string | string[]; embed?: string | string[]; intro?: string | string[]; qaTheme?: string | string[]; qaMusic?: string | string[]; qaUI07?: string | string[]; qaUI07Case?: string | string[]; qaUI07Map?: string | string[]; qaMapProviders?: string | string[]; qaUI07Intro?: string | string[]; qaR08GalleryCount?: string | string[]; qaR08NoCover?: string | string[] }>;
}) {
  const query = await searchParams;
  const intro = query.intro === 'bouquet' || query.intro === 'seal' || query.intro === 'portrait' ? query.intro : undefined;
  const selection = query.theme ?? query.qaTheme;
  const theme = isWeddingInvitationThemeKey(selection) ? selection : 'simple';
  const qaUI07 = process.env.NODE_ENV !== 'production' && query.qaUI07 === '1';
  const qaUI07Case = qaUI07 && (query.qaUI07Case === 'reference' || query.qaUI07Case === 'groom' || query.qaUI07Case === 'bride' || query.qaUI07Case === 'empty' || query.qaUI07Case === 'long')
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
  const qaUI07Intro = qaUI07 && (query.qaUI07Intro === 'light' || query.qaUI07Intro === 'cinema' || query.qaUI07Intro === 'envelope')
    ? query.qaUI07Intro
    : 'none';
  const qaR08GalleryCount = qaUI07 && typeof query.qaR08GalleryCount === 'string' && ['0', '1', '2', '3', '4', '6', '18'].includes(query.qaR08GalleryCount)
    ? Number(query.qaR08GalleryCount) : null;
  const qaR08NoCover = qaUI07 && query.qaR08NoCover === '1';
  return <SampleInvitation embedded={query.embed === '1'} intro={intro} theme={theme} qaMusic={query.qaMusic === '1'} qaUI07={qaUI07} qaUI07Case={qaUI07Case} qaUI07Map={qaUI07Map} qaMapProviders={qaMapProviders} qaUI07Intro={qaUI07Intro} qaR08GalleryCount={qaR08GalleryCount} qaR08NoCover={qaR08NoCover} />;
}
