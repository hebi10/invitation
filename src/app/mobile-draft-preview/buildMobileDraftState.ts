import { MAX_PREVIEW_PHOTOS } from '@/contracts/mobileDraftPreview';
import { isValidWeddingDateTime } from '@/contracts/weddingDateTime';
import { normalizePhotoLayout } from '@/contracts/weddingPhoto';
import type { InvitationPage, InvitationPageData } from '@/types/invitationPage';
import type { WeddingPageReadyState } from '../_components/weddingPageState';

type Draft = Pick<InvitationPage, 'date' | 'venue' | 'groomName' | 'brideName' | 'couple' | 'weddingDateTime' | 'weddingIntro'> & {
  cover: number | null; gallery: number[]; pageData: InvitationPageData; showCountdown: boolean;
};

export function buildMobileDraftState(content: Draft, photos: ReadonlyMap<number, string>): WeddingPageReadyState {
  const { date, venue, groomName, brideName, couple, weddingDateTime, weddingIntro, pageData } = content;
  if (!isValidWeddingDateTime(weddingDateTime) || !Array.isArray(content.gallery)
    || content.gallery.length >= MAX_PREVIEW_PHOTOS || !couple.groom || !couple.bride) {
    throw new Error('편집본을 확인해 주세요.');
  }
  const { year, month, day, hour, minute } = weddingDateTime;
  const cover = content.cover === null ? '' : photos.get(content.cover) ?? '';
  const layout = normalizePhotoLayout(pageData.photoLayout);
  // Keep the crop and photo paired if a thumbnail was unavailable.
  const gallery: string[] = [];
  const settings = content.gallery.flatMap((index, position) => {
    const photo = photos.get(index);
    if (!photo) return [];
    gallery.push(photo);
    return [layout.gallery?.[position] ?? null];
  });
  const { giftInfo } = pageData;
  const page: InvitationPage = {
    eventType: 'wedding', slug: 'local-draft-preview', displayName: [groomName, brideName].filter(Boolean).join(' · '), description: '',
    date, venue, groomName, brideName, couple, weddingDateTime, weddingIntro,
    published: false, displayPeriodEnabled: false, displayPeriodStart: null, displayPeriodEnd: null,
    productTier: 'premium', musicEnabled: false, variants: {},
    features: { shareMode: 'none', showMusic: false, showGuestbook: false, showCountdown: content.showCountdown },
    metadata: {
      title: '', description: '', keywords: [], images: { wedding: cover, favicon: '' },
      openGraph: { title: '', description: '' }, twitter: { title: '', description: '' },
    },
    pageData: {
      ...pageData, mapUrl: undefined, kakaoMap: undefined, themeOverrides: undefined,
      coverImageThumbnailUrl: cover, galleryImages: gallery, galleryImageThumbnailUrls: gallery,
      photoLayout: { cover: layout.cover, gallery: settings },
    },
  };
  return {
    status: 'ready', blockMessage: null, pageConfig: page, isLoading: false,
    setIsLoading: () => {}, isRefreshingPage: false, refreshPage: async () => {}, imagesLoading: false,
    heroImageUrl: cover, mainImageUrl: cover, galleryImageUrls: gallery, galleryPreviewImageUrls: gallery,
    preloadImages: [], adminNotice: null, weddingDate: new Date(year, month, day, hour, minute), giftInfo,
    hasGiftAccounts: Boolean(giftInfo?.groomAccounts?.length || giftInfo?.brideAccounts?.length),
  };
}
