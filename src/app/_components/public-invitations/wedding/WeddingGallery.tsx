'use client';

import { getPostcardPhotoSequence } from '@/lib/postcardPhotoSequence';
import type { ReactNode } from 'react';
import GalleryGridShared from '@/components/sections/Gallery/GalleryGridShared';
import type { InvitationThemeKey } from '@/lib/invitationThemes';

interface WeddingGalleryProps {
  theme: InvitationThemeKey;
  images: string[];
  coverUrl?: string;
  previewImages?: string[];
  imageAltPrefix: string;
  styles: Record<string, string>;
  title?: ReactNode;
}

const overviewSizes = { hanji: 4, swiss: 6, magazine: 3, garden: 4, postcard: 4 } as const;

export default function WeddingGallery({
  theme,
  images,
  previewImages,
  coverUrl,
  imageAltPrefix,
  styles,
  title,
}: WeddingGalleryProps) {
  const size = theme in overviewSizes ? overviewSizes[theme as keyof typeof overviewSizes] : 0;
  const postcard = theme === 'postcard'
    ? getPostcardPhotoSequence(images, coverUrl ?? '', previewImages)
    : undefined;
  const overview = postcard?.previewIndices.length
    ? postcard.previewIndices
    : size ? images.slice(0, size).map((_, index) => index) : undefined;

  return (
    <GalleryGridShared
      images={images}
      previewImages={previewImages}
      imageAltPrefix={imageAltPrefix}
      title="사진"
      titleContent={title}
      layout={overview ? 'grid' : 'carousel'}
      gridOverview={Boolean(overview)}
      overviewIndices={overview}
      swiperVariant={overview ? undefined : 'simple'}
      showSwiperThumbnails={theme === 'simple'}
      styles={styles}
    />
  );
}
