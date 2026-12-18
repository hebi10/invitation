'use client';

import { getPhotoAspectRatio, isPhotoDesign, photoStyle, resolvePhotoCrop, type WeddingPhotoLayout } from '@/contracts/weddingPhoto';
import { getPostcardPhotoSequence } from '@/lib/postcardPhotoSequence';
import type { ReactNode } from 'react';
import GalleryGridShared from '@/components/sections/Gallery/GalleryGridShared';
import type { InvitationThemeKey } from '@/lib/invitationThemes';

interface WeddingGalleryProps {
  theme: InvitationThemeKey;
  images: string[];
  coverUrl?: string;
  previewImages?: string[];
  photoSettings?: WeddingPhotoLayout['gallery'];
  imageAltPrefix: string;
  styles: Record<string, string>;
  title?: ReactNode;
}

const overviewSizes = { hanji: 4, swiss: 6, magazine: 3, garden: 4, postcard: 4 } as const;

export default function WeddingGallery({
  theme,
  images,
  previewImages,
  photoSettings,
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
  const crops = isPhotoDesign(theme) ? photoSettings?.map(item =>
    item ? resolvePhotoCrop(item, theme) : undefined) : undefined;

  return (
    <GalleryGridShared
      images={images}
      previewImages={previewImages}
      photoStyles={crops?.map(crop => crop && photoStyle(crop))}
      photoRatios={crops?.map(crop => crop && getPhotoAspectRatio(crop))}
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
