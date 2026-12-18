import { getPostcardPhotoSequence } from '../../../../../src/lib/postcardPhotoSequence';
import { getPhotoAspectRatio, PHOTO_RATIOS, type PhotoCrop, type PhotoDesign } from '../../lib/weddingPhoto';
import type { PhotoSize } from './photoControls';
import type { ManageFormState } from './shared';

type Photos = Pick<ManageFormState, 'coverImageUrl' | 'galleryImages' | 'galleryImageThumbnailUrls'>;
export type PhotoGuide = { ratio: number; label: string; placement: string; arch: boolean };

const overviewSizes = { hanji: 4, swiss: 6, magazine: 3, garden: 4, postcard: 4 };
const standardRatios = new Map([
  [1, '1:1'], [3 / 4, '3:4'], [4 / 5, '4:5'], [9 / 16, '9:16'], [3 / 2, '3:2'],
  [4 / 3, '4:3'], [16 / 9, '16:9'], [5 / 8, '5:8'], [5 / 2, '5:2'],
]);

function guide(ratio: number, placement: string, arch = false): PhotoGuide {
  const shape = arch ? '아치형' : ratio === 1 ? '정사각형' : ratio > 1 ? '가로형' : '세로형';
  const dimensions = standardRatios.get(ratio) ??
    (ratio > 1 ? '약 ' + ratio.toFixed(2) + ':1' : '약 1:' + (1 / ratio).toFixed(2));
  return { ratio, placement, label: placement + ' · ' + shape + ' ' + dimensions, arch };
}

// Preserve the unmodified design guide so choosing 기본 restores its shape and slot.
export function resolvePhotoGuide(base: PhotoGuide, crop: PhotoCrop): PhotoGuide {
  const ratio = getPhotoAspectRatio(crop);
  if (!ratio) return base;
  const label = crop.aspect === 'original'
    ? guide(ratio, '원본').label
    : base.placement + ' · ' + crop.aspect;
  return { ratio, label, placement: base.placement, arch: false };
}

// Match the image area inside WeddingBase.module.css, including print borders
// and the Swiss layout's two-row opening photo. Insets vary with the guest viewport.
function galleryRatio(design: Exclude<PhotoDesign, 'simple'>, slot: number, count: number, width: number) {
  const firstLarge = slot === 0 && count !== 2;
  if (design === 'magazine') return firstLarge ? 1.45 : 1;
  if (design === 'garden') return firstLarge ? 1.13 : 1;
  if (design === 'swiss') {
    if (count === 1) return 1.5;
    if (count === 2) return 1.55;
    const gutter = Math.min(26, Math.max(18, width * .0612));
    const column = (width - 2 * gutter - 8) / 2;
    if (slot === 0) return column / (column / 1.06 + column / 1.83 + 8);
    if (slot === 1) return 1.06;
    if (slot === 2) return 1.83;
    return count === 4 ? 2.5 : 1;
  }
  const grid = width - 2 * Math.min(22, Math.max(16, width * .0515));
  if (design === 'hanji') {
    const paper = grid - 2 * 4;
    const cell = count === 1 ? paper : (paper - 12) / 2;
    return (cell - 4) / (cell / (count === 1 ? 1.25 : .955) - 4);
  }
  // The postcard grid extends 2px on each side. Its white paper is outside the image.
  const columns = count === 4 ? 3 : 2;
  const cell = firstLarge ? (grid + 4) * .8 : (grid + 4 - 11 * (columns - 1)) / columns;
  return firstLarge ? (cell - 20) / (cell / 1.26 - 34) : (cell - 12) / (cell / .8 - 24);
}

export function getPhotoGuides(design: PhotoDesign, form: Photos, viewportWidth: number) {
  const cover = guide(PHOTO_RATIOS[design], '표지', design === 'garden');
  const images = form.galleryImages;
  if (design === 'simple') {
    return { cover, gallery: images.map(() => guide(4 / 5, '갤러리')) };
  }
  const postcard = design === 'postcard'
    ? getPostcardPhotoSequence(images, form.coverImageUrl, form.galleryImageThumbnailUrls) : null;
  const overview = postcard?.previewIndices.length
    ? postcard.previewIndices : images.slice(0, overviewSizes[design]).map((_, i) => i);
  const width = Math.min(430, Math.max(240, viewportWidth));
  const gallery = images.map((_, index) => {
    const slot = overview.indexOf(index);
    if (slot < 0) return guide(1, '전체 사진 목록');
    const ratio = galleryRatio(design, slot, overview.length, width);
    return guide(ratio, '갤러리 ' + (slot + 1) + '번째', design === 'garden' && slot === 0 && overview.length !== 2);
  });
  return { cover, gallery };
}

// Only the on-screen frame shrinks. Saved zoom and position stay relative to the original.
export function fitPhotoWidth(available: PhotoSize, ratio: number) {
  return Math.min(430, available.width, Math.min(320, available.height) * ratio);
}
