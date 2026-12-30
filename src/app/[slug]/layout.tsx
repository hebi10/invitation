import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { cache, type ReactNode } from 'react';

import { resolveEventPageRenderer } from '@/app/_components/eventPageRendererRegistry';
import PublicInvitationProviders from '@/app/PublicInvitationProviders';
import { DEFAULT_INVITATION_THEME } from '@/lib/invitationThemes';
import { getServerInvitationPageEventTypeBySlug } from '@/server/invitationPageServerService';

import {
  getCachedServerInvitationPreviewBySlug,
  getCachedServerPublicInvitationPageBySlug,
} from './serverInvitationPageCache';

export const dynamic = 'force-dynamic';

const getRenderer = cache(async (slug: string) => {
  const eventType = await getServerInvitationPageEventTypeBySlug(slug);
  return resolveEventPageRenderer(eventType).renderer;
});

export async function generateViewport({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Viewport> {
  const { slug } = await params;
  return (await getRenderer(slug)).viewport;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [page, renderer] = await Promise.all([
    getCachedServerPublicInvitationPageBySlug(slug),
    getRenderer(slug),
  ]);

  if (page) {
    return renderer.getMetadata(page);
  }

  const previewPage = await getCachedServerInvitationPreviewBySlug(slug);

  if (!previewPage) {
    notFound();
  }

  return renderer.getMetadata(null);
}

export default async function EventInvitationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const renderer = await getRenderer(slug);
  const Layout = renderer.createLayout(DEFAULT_INVITATION_THEME);

  return (
    <Layout>
      <PublicInvitationProviders>{children}</PublicInvitationProviders>
    </Layout>
  );
}
