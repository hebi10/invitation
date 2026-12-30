import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isInvitationThemeKey } from '@/lib/invitationThemes';
import MobileInvitationPreviewClient from './MobileInvitationPreviewClient';

export { generateInvitationPreviewViewport as generateViewport } from '@/app/_components/EventInvitationLayout';

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function PreviewPage({ params }: { params: Promise<{ slug: string; theme: string }> }) {
  const { slug, theme } = await params;
  if (!isInvitationThemeKey(theme)) notFound();
  return <MobileInvitationPreviewClient key={`${slug}:${theme}`} slug={slug} theme={theme} />;
}
