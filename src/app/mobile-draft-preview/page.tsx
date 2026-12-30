import type { Metadata } from 'next';
import MobileDraftPreviewClient from './MobileDraftPreviewClient';

export { weddingInvitationViewport as viewport } from '@/app/_components/EventInvitationLayout';

export const metadata: Metadata = {
  title: '청첩장 편집본 미리보기',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function MobileDraftPreviewPage() {
  return <MobileDraftPreviewClient />;
}
