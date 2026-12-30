import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import {
  PUBLIC_SITE_URL,
  resolveInvitationAssetUrl,
  resolveInvitationFaviconUrl,
} from '@/lib/invitationMetadata';
import { isWeddingInvitationThemeKey } from '@/lib/invitationThemes';
import type { InvitationPage } from '@/types/invitationPage';

import { type EventThemeKey, getEventThemeDefinition } from './eventPageThemes';

export const eventInvitationViewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// Keep the authored colors (including the dark magazine design) from first paint.
export const weddingInvitationViewport: Viewport = {
  ...eventInvitationViewport,
  colorScheme: 'only light',
};

export async function generateInvitationPreviewViewport({
  params,
}: {
  params: Promise<{ theme: string }>;
}): Promise<Viewport> {
  const { theme } = await params;
  return isWeddingInvitationThemeKey(theme) ? weddingInvitationViewport : eventInvitationViewport;
}

const genericInvitationMetadata: Metadata = {
  metadataBase: PUBLIC_SITE_URL,
  title: 'Mobile Wedding Invitation',
  description: 'Wedding invitation page',
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/favicon.ico',
  },
};

export function getEventInvitationMetadata(page?: InvitationPage | null): Metadata {
  if (!page) {
    return genericInvitationMetadata;
  }

  const socialPreviewImageUrl =
    page.metadata.images.social?.trim() || page.metadata.images.wedding?.trim() || '';
  const absoluteSocialPreviewImageUrl = resolveInvitationAssetUrl(
    socialPreviewImageUrl,
    PUBLIC_SITE_URL
  );
  const faviconUrl = resolveInvitationFaviconUrl(page.metadata.images.favicon);

  return {
    metadataBase: PUBLIC_SITE_URL,
    title: page.metadata.title || page.displayName,
    description: page.metadata.description || page.description,
    keywords: page.metadata.keywords,
    robots: genericInvitationMetadata.robots,
    icons: {
      icon: faviconUrl,
      shortcut: faviconUrl,
      apple: faviconUrl,
    },
    openGraph: {
      type: 'website',
      locale: 'ko_KR',
      title: page.metadata.openGraph.title || page.metadata.title || page.displayName,
      description:
        page.metadata.openGraph.description ||
        page.metadata.description ||
        page.description,
      images: absoluteSocialPreviewImageUrl
        ? [
            {
              url: absoluteSocialPreviewImageUrl,
              alt: page.displayName,
            },
          ]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: page.metadata.twitter.title || page.metadata.title || page.displayName,
      description:
        page.metadata.twitter.description ||
        page.metadata.description ||
        page.description,
      images: absoluteSocialPreviewImageUrl ? [absoluteSocialPreviewImageUrl] : undefined,
    },
  };
}

export function createEventInvitationLayout({ theme }: { theme: EventThemeKey }) {
  getEventThemeDefinition(theme);

  function EventInvitationLayout({ children }: { children: ReactNode }) {
    return <>{children}</>;
  }

  EventInvitationLayout.displayName = `${theme}-layout`;

  return EventInvitationLayout;
}
