import { notFound } from 'next/navigation';

import { BASE_WEDDING_THEME, isWeddingInvitationThemeKey } from '@/lib/invitationThemes';

import ExperienceInvitationPreviewClient from './ExperienceInvitationPreviewClient';

export { weddingInvitationViewport as viewport } from '@/app/_components/EventInvitationLayout';

export default async function ExperienceInvitationPreviewPage({
  params,
}: {
  params: Promise<{ slug: string; theme?: string[] }>;
}) {
  const { slug, theme } = await params;
  const requestedTheme = (theme?.[0] ?? BASE_WEDDING_THEME).trim().toLowerCase();
  if (!slug.trim() || (theme?.length ?? 0) > 1 || !isWeddingInvitationThemeKey(requestedTheme)) {
    notFound();
  }

  return (
    <ExperienceInvitationPreviewClient
      slug={slug}
      theme={requestedTheme}
    />
  );
}
