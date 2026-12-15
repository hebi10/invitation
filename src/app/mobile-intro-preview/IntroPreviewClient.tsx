'use client';

import type { WeddingIntroChoice, WeddingIntroDesign } from '@/lib/weddingIntroSettings';
import SampleInvitation from '../sample-invitation/SampleInvitation';

export default function IntroPreviewClient({ theme, choice }: { theme: WeddingIntroDesign; choice: WeddingIntroChoice }) {
  return <SampleInvitation theme={theme} intro={choice} mobilePreview />;
}
