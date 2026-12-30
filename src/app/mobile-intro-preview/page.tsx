import type { Metadata } from 'next';
import { isWeddingIntroChoice, isWeddingIntroDesign } from '@/lib/weddingIntroSettings';
import { normalizeWeddingIntroStyle } from '@/lib/weddingIntro';
import IntroPreviewClient from './IntroPreviewClient';

export { weddingInvitationViewport as viewport } from '@/app/_components/EventInvitationLayout';

export const metadata: Metadata = {
  title: '청첩장 첫 화면 연출 미리보기',
  robots: { index: false, follow: false },
};

export default async function MobileIntroPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ style?: string; theme?: string; choice?: string }>;
}) {
  const { style, theme, choice } = await searchParams;
  const legacy = normalizeWeddingIntroStyle(style);
  return <IntroPreviewClient theme={isWeddingIntroDesign(theme) ? theme : 'simple'}
    choice={isWeddingIntroChoice(choice) ? choice : legacy === 'none' ? 'none' : 'auto'} />;
}
