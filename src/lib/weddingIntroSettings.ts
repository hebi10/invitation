import { parseInvitationIntroChoice } from './invitationIntroCatalog';
import type { WeddingThemeKey } from './invitationThemes';
import { normalizeWeddingIntroStyle } from './weddingIntro';

// This small, platform-neutral contract is also imported by the native editor.
export const WEDDING_INTRO_DESIGNS = [
  'simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard',
] as const satisfies readonly WeddingThemeKey[];
export type WeddingIntroDesign = typeof WEDDING_INTRO_DESIGNS[number];
const videoLabels = {
  'video-aisle': '햇살 속 버진로드',
  'video-hanji': '한지 원앙',
  'video-waltz': '달빛 왈츠',
} as const;
export type WeddingVideoChoice = keyof typeof videoLabels;

// Only the ID is persisted. Web and native both use the same fixed media catalog.
const videoIds = Object.keys(videoLabels) as WeddingVideoChoice[];
const videoRevision = '?v=2';
export const WEDDING_VIDEO_TIMING = {
  duration: 5000, fade: 1000, startup: 400, previewWait: 12000, stallAllowance: 600,
} as const;

export function weddingVideoOpacity(playbackMs: number, elapsedMs: number) {
  // Follow the media clock unless buffering would carry the clip past the safety limit.
  const { duration, fade, stallAllowance } = WEDDING_VIDEO_TIMING;
  const remaining = duration - Math.max(playbackMs, elapsedMs - stallAllowance);
  const t = Math.max(0, Math.min(1, remaining / fade));
  return t * t * (3 - 2 * t);
}

export const WEDDING_INTRO_VIDEOS = videoIds.map(id => {
  const base = '/assets/wedding-intro/' + id;
  return {
    id, label: videoLabels[id], kind: 'video', duration: WEDDING_VIDEO_TIMING.duration,
    src: base + '.mp4' + videoRevision,
    first: base + '-first.webp' + videoRevision,
    poster: base + '-poster.webp' + videoRevision,
  } as const;
});

type WeddingIntroVideo = typeof WEDDING_INTRO_VIDEOS[number];
export function isWeddingVideoChoice(value: unknown): value is WeddingVideoChoice {
  return videoIds.some(id => id === value);
}
export const WEDDING_INTRO_CHOICES = [
  'auto', 'none', 'type', 'envelope-auto', 'envelope-tap', ...videoIds,
] as const;
export type WeddingIntroChoice = typeof WEDDING_INTRO_CHOICES[number];
export const WEDDING_INTRO_LABELS: Record<WeddingIntroChoice, string> = {
  auto: '추천대로', none: '바로 열기', type: '이름과 날짜',
  'envelope-auto': '봉투 자동 개봉', 'envelope-tap': '봉투 터치 우선',
  ...videoLabels,
};

export type WeddingIntroSettings = {
  version: 1;
  enabled: boolean;
  byDesign: Record<WeddingIntroDesign, WeddingIntroChoice>;
};

export function isWeddingIntroDesign(value: unknown): value is WeddingIntroDesign {
  return WEDDING_INTRO_DESIGNS.some(key => key === value);
}

export function isWeddingIntroChoice(value: unknown): value is WeddingIntroChoice {
  return WEDDING_INTRO_CHOICES.some(choice => choice === value);
}

export function createWeddingIntroSettings(enabled = true): WeddingIntroSettings {
  return {
    version: 1, enabled,
    byDesign: { simple: 'auto', hanji: 'auto', swiss: 'auto', magazine: 'auto', garden: 'auto', postcard: 'auto' },
  };
}

export function parseWeddingIntroSettings(value: unknown): WeddingIntroSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { version, enabled, byDesign } = value as Partial<WeddingIntroSettings>;
  if (version !== 1 || typeof enabled !== 'boolean' || !byDesign || typeof byDesign !== 'object' ||
      Array.isArray(byDesign) || Object.keys(value).length !== 3 ||
      Object.keys(byDesign).length !== WEDDING_INTRO_DESIGNS.length) return null;
  const result = createWeddingIntroSettings(enabled);
  for (const key of WEDDING_INTRO_DESIGNS) {
    if (!Object.prototype.hasOwnProperty.call(byDesign, key) || !isWeddingIntroChoice(byDesign[key])) return null;
    result.byDesign[key] = byDesign[key];
  }
  return result;
}

/** Resolve old invitations at read time. Missing settings never opt existing guests in. */
export function getWeddingIntroSettings(source: {
  weddingIntro?: unknown; introPresetId?: unknown; introStyle?: unknown;
}): WeddingIntroSettings {
  if (source.weddingIntro !== undefined) {
    return parseWeddingIntroSettings(source.weddingIntro) ?? createWeddingIntroSettings(false);
  }
  const old = parseInvitationIntroChoice(source.introPresetId, 'wedding');
  const enabled = old !== null ? old !== 'none' : normalizeWeddingIntroStyle(source.introStyle) !== 'none';
  const result = createWeddingIntroSettings(enabled);
  // Hanji normally opens directly. An existing explicit opt-in keeps the seal.
  if (enabled) result.byDesign.hanji = 'type';
  return result;
}

const openings = {
  none: { kind: 'none', duration: 0, label: '바로 열기' },
  simple: { kind: 'simple', duration: 1800, label: '이름과 날짜' },
  hanji: { kind: 'hanji', duration: 1200, label: '혼인 낙관' },
  swiss: { kind: 'swiss', duration: 1300, label: '포멀 라인' },
  magazine: { kind: 'magazine', duration: 2100, label: '흑백 커튼' },
  garden: { kind: 'garden', duration: 2000, label: '아치 열림' },
  type: { kind: 'type', duration: 1500, label: '이름과 날짜' },
  'envelope-auto': { kind: 'envelope', duration: 2400, label: '봉투 자동 개봉' },
  'envelope-tap': { kind: 'envelope', duration: 3000, label: '봉투 터치 우선' },
} as const;
export type WeddingOpening = (typeof openings)[keyof typeof openings] | WeddingIntroVideo;

export function resolveWeddingOpening(theme: WeddingIntroDesign, choice: WeddingIntroChoice): WeddingOpening {
  if (isWeddingVideoChoice(choice)) return WEDDING_INTRO_VIDEOS.find(video => video.id === choice)!;
  if (choice === 'auto') {
    if (theme === 'hanji') return openings.none;
    if (theme === 'postcard') return openings['envelope-auto'];
    return openings[theme];
  }
  if (choice === 'type' && (theme === 'simple' || theme === 'hanji' || theme === 'swiss')) return openings[theme];
  return openings[choice];
}

export function describeWeddingIntro(theme: WeddingIntroDesign, choice: WeddingIntroChoice): string {
  const { label, duration } = resolveWeddingOpening(theme, choice);
  return duration ? label + ' · ' + introDuration(choice, duration) : label;
}

function introDuration(choice: WeddingIntroChoice, duration: number): string {
  return duration ? (choice === 'envelope-tap' ? '최대 ' : '') + duration / 1000 + '초' : '';
}

export function getWeddingIntroOption(theme: WeddingIntroDesign, choice: WeddingIntroChoice) {
  const opening = resolveWeddingOpening(theme, choice);
  return {
    opening,
    label: choice === 'auto' ? WEDDING_INTRO_LABELS.auto : opening.label,
    detail: choice === 'auto' ? describeWeddingIntro(theme, choice) : introDuration(choice, opening.duration),
  };
}

export function weddingOpeningKey(slug: string, theme: WeddingIntroDesign) {
  return 'wedding:opening:v2:' + slug + ':' + theme;
}

export function shouldPlayWeddingOpening(input: {
  preview: boolean; hash: string; seen: boolean; scrollY: number;
}) {
  return input.preview || (!input.hash && !input.seen && input.scrollY <= 0);
}
