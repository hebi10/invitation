import { resolveWeddingGreeting } from '@/contracts/weddingCopy';
import { formatWeddingTimeLabel, isValidWeddingDateTime } from '@/contracts/weddingDateTime';
import { GUEST_SAMPLE_COVER, SAMPLE_WEDDING_COVER, SAMPLE_WEDDING_IMAGES, fullSampleWeddingPage } from '@/config/homeWeddingSample';
import { isWeddingInvitationThemeKey, type WeddingThemeKey } from '@/lib/invitationThemes';
import { toKoreanWeddingInstant } from '@/lib/weddingCalendar';
import type { InvitationPage } from '@/types/invitationPage';

export const TRIAL_READY = 'home-trial:ready';
export const TRIAL_UPDATE = 'home-trial:update';
export const TRIAL_PHOTOS = [SAMPLE_WEDDING_COVER, GUEST_SAMPLE_COVER, SAMPLE_WEDDING_IMAGES[2]];
export const TRIAL_LIMITS = { groom: 12, bride: 12, venue: 48, greeting: 300 };
const sections = ['cover', 'schedule', 'venue', 'greeting', 'final'] as const;

export interface HomeTrial {
  theme: WeddingThemeKey;
  section: typeof sections[number];
  photo: number;
  groom: string;
  bride: string;
  venue: string;
  greeting: string;
  date: string;
  time: string;
}

const two = (n: number) => String(n).padStart(2, '0');
const { year, month, day, hour, minute } = fullSampleWeddingPage.weddingDateTime;
export const INITIAL_TRIAL: HomeTrial = {
  theme: 'simple', section: 'cover', photo: 0,
  groom: fullSampleWeddingPage.groomName, bride: fullSampleWeddingPage.brideName,
  venue: fullSampleWeddingPage.venue,
  greeting: fullSampleWeddingPage.pageData?.greetingMessage ?? '',
  date: [year, two(month + 1), two(day)].join('-'),
  time: [two(hour), two(minute)].join(':'),
};

function weddingTime(date: string, time: string) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return { year, month: month - 1, day, hour, minute };
}

// The iframe accepts only bounded input values, never page objects or image URLs.
export function isHomeTrial(value: unknown): value is HomeTrial {
  if (!value || typeof value !== 'object') return false;
  const trial = value as Partial<HomeTrial>;
  return isWeddingInvitationThemeKey(trial.theme) &&
    sections.some(section => section === trial.section) &&
    typeof trial.photo === 'number' && Number.isInteger(trial.photo) &&
    trial.photo >= 0 && trial.photo < TRIAL_PHOTOS.length &&
    Object.entries(TRIAL_LIMITS).every(([key, limit]) => {
      const field = trial[key as keyof typeof TRIAL_LIMITS];
      return typeof field === 'string' && field.length <= limit;
    }) &&
    typeof trial.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(trial.date) &&
    typeof trial.time === 'string' && /^\d{2}:\d{2}$/.test(trial.time) &&
    isValidWeddingDateTime(weddingTime(trial.date, trial.time));
}

export function buildTrialPreview(trial: HomeTrial) {
  const groomName = trial.groom.trim() || INITIAL_TRIAL.groom;
  const brideName = trial.bride.trim() || INITIAL_TRIAL.bride;
  const venue = trial.venue.trim() || INITIAL_TRIAL.venue;
  const groom = { ...fullSampleWeddingPage.couple.groom, name: groomName };
  const bride = { ...fullSampleWeddingPage.couple.bride, name: brideName };
  const displayName = groomName + ' · ' + brideName;
  const weddingDateTime = weddingTime(trial.date, trial.time);
  const weddingDate = toKoreanWeddingInstant(weddingDateTime);
  const date = weddingDate.toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  });
  const image = TRIAL_PHOTOS[trial.photo];
  const ceremonyTime = formatWeddingTimeLabel(weddingDateTime);
  const shareCard = {
    title: displayName + '의 결혼식에 초대합니다',
    description: date + ' ' + ceremonyTime + ' · ' + venue,
  };
  const pageConfig: InvitationPage = {
    ...fullSampleWeddingPage,
    groomName, brideName, displayName, couple: { groom, bride }, venue, date, weddingDateTime,
    description: shareCard.description,
    metadata: {
      ...fullSampleWeddingPage.metadata, ...shareCard,
      openGraph: { ...shareCard }, twitter: { ...shareCard },
      images: { ...fullSampleWeddingPage.metadata.images, wedding: image },
    },
    pageData: {
      ...fullSampleWeddingPage.pageData,
      groom, bride, venueName: venue,
      ceremonyTime,
      ceremony: { ...fullSampleWeddingPage.pageData?.ceremony, time: ceremonyTime },
      greetingAuthor: displayName + ' 올림',
      greetingMessage: resolveWeddingGreeting(trial.greeting),
    },
  };
  return { pageConfig, weddingDate, heroImageUrl: image, mainImageUrl: image };
}
