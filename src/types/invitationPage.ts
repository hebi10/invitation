import type { WeddingPhotoLayout } from '@/contracts/weddingPhoto';
import type { InvitationThemeKey as RegisteredInvitationThemeKey, WeddingDesignAccess } from '@/lib/invitationThemes';
import type { EventTypeKey } from '@/lib/eventTypes';
import type { WeddingIntroStyle } from '@/lib/weddingIntro';
import type { WeddingIntroSettings } from '@/lib/weddingIntroSettings';
import type { InvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import type { WeddingCoverSettings } from '@/lib/weddingCover';
import type { WeddingMapProvider } from '@/lib/weddingMapProviders';

export interface FamilyMember {
  relation: string;
  name: string;
  phone?: string;
}

export interface PersonInfo {
  name: string;
  order?: string;
  father?: FamilyMember;
  mother?: FamilyMember;
  phone?: string;
}

export interface WeddingCoupleInfo {
  groom: PersonInfo;
  bride: PersonInfo;
}

export interface BankAccount {
  bank: string;
  accountNumber: string;
  accountHolder: string;
}

export type InvitationShareMode = 'link' | 'card' | 'none';
export type InvitationProductTier = 'standard' | 'deluxe' | 'premium';
export type InvitationThemeKey = RegisteredInvitationThemeKey;

export type EventDeletionJobStatus = 'pending' | 'running' | 'failed';

export type EventDeletionStep =
  | 'block-access'
  | 'delete-comments'
  | 'delete-images'
  | 'delete-ownership-references'
  | 'delete-content-and-indexes'
  | 'delete-event-root';

export type EventDeletionMetadata = {
  jobId: string;
  status: EventDeletionJobStatus;
  currentStep: EventDeletionStep;
  requestedAt: string;
  retryable?: boolean;
};

export interface InvitationFeatureFlags {
  maxGalleryImages: number;
  shareMode: InvitationShareMode;
  showMusic: boolean;
  showCountdown: boolean;
  showGuestbook: boolean;
}

export interface InvitationPageMetadata {
  title: string;
  description: string;
  keywords: string[];
  images: {
    wedding: string;
    favicon: string;
    social?: string;
    kakaoCard?: string;
  };
  openGraph: {
    title: string;
    description: string;
  };
  twitter: {
    title: string;
    description: string;
  };
}

export interface InvitationScheduleDetail {
  time?: string;
  location?: string;
}

export interface InvitationPageDataBase {
  subtitle?: string;
  weddingCover?: WeddingCoverSettings;
  photoLayout?: WeddingPhotoLayout;
  birthdayTheme?: string;
  generalEventTheme?: string;
  ceremonyTime?: string;
  ceremonyTimeNote?: string;
  ceremonyAddress?: string;
  ceremonyContact?: string;
  ceremony?: InvitationScheduleDetail;
  reception?: InvitationScheduleDetail;
  galleryImages?: string[];
  coverImageThumbnailUrl?: string;
  galleryImageThumbnailUrls?: string[];
  greetingMessage?: string;
  greetingAuthor?: string;
  mapUrl?: string;
  mapProviders?: WeddingMapProvider[];
  mapDescription?: string;
  venueName?: string;
  groom?: PersonInfo;
  bride?: PersonInfo;
  kakaoMap?: {
    latitude: number;
    longitude: number;
    level?: number;
    markerTitle?: string;
  };
  venueGuide?: Array<{
    title: string;
    content: string;
  }>;
  wreathGuide?: Array<{
    title: string;
    content: string;
  }>;
  programItems?: Array<{
    time: string;
    title: string;
    description?: string;
  }>;
  giftInfo?: {
    groomAccounts?: BankAccount[];
    brideAccounts?: BankAccount[];
    message?: string;
  };
}

export type InvitationThemePageDataOverride = Partial<InvitationPageDataBase>;

export interface InvitationPageData extends InvitationPageDataBase {
  /** Absent on older invitations. These apply to every wedding design. */
  showGroomFamily?: boolean;
  showBrideFamily?: boolean;
  showAccounts?: boolean;
  showWreathGuide?: boolean;
  themeOverrides?: Partial<
    Record<InvitationThemeKey, InvitationThemePageDataOverride>
  >;
}

export interface InvitationPageVariantLink {
  available: boolean;
  path: string;
  displayName: string;
}

export type InvitationPageVariants = Partial<
  Record<InvitationThemeKey, InvitationPageVariantLink>
>;

export interface InvitationPage {
  eventType?: EventTypeKey;
  weddingDesignAccess?: WeddingDesignAccess;
  slug: string;
  displayName: string;
  description: string;
  date: string;
  venue: string;
  groomName: string;
  brideName: string;
  couple: WeddingCoupleInfo;
  weddingDateTime: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
  };
  published: boolean;
  displayPeriodEnabled: boolean;
  displayPeriodStart: Date | null;
  displayPeriodEnd: Date | null;
  productTier?: InvitationProductTier;
  features?: Partial<InvitationFeatureFlags>;
  musicEnabled?: boolean;
  introStyle?: WeddingIntroStyle;
  introPresetId?: InvitationIntroChoice;
  /** Omitted on legacy pages. Null is the read-only view of an unsupported saved version. */
  weddingIntro?: WeddingIntroSettings | null;
  musicVolume?: number;
  musicCategoryId?: string;
  musicTrackId?: string;
  musicStoragePath?: string;
  musicUrl?: string;
  metadata: InvitationPageMetadata;
  pageData?: InvitationPageData;
  variants: InvitationPageVariants;
}

export interface InvitationPageSeed
  extends Omit<
    InvitationPage,
    'published' | 'displayPeriodEnabled' | 'displayPeriodStart' | 'displayPeriodEnd'
  > {}

export interface InvitationPublicationReviewState {
  status: 'pending' | 'stale';
  requestedContentVersion: number;
  requestedAt: string;
}
