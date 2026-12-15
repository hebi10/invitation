import { parseInvitationIntroChoice } from './invitationIntroCatalog';
import type { WeddingThemeKey } from './invitationThemes';
import { normalizeWeddingIntroStyle } from './weddingIntro';

// This small, platform-neutral contract is also imported by the native editor.
export const WEDDING_INTRO_DESIGNS = [
  'simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard',
] as const satisfies readonly WeddingThemeKey[];
export type WeddingIntroDesign = typeof WEDDING_INTRO_DESIGNS[number];
export const WEDDING_INTRO_CHOICES = ['auto', 'none', 'type', 'envelope-auto', 'envelope-tap'] as const;
export type WeddingIntroChoice = typeof WEDDING_INTRO_CHOICES[number];
export const WEDDING_INTRO_LABELS: Record<WeddingIntroChoice, string> = {
  auto: '추천대로', none: '바로 열기', type: '이름과 날짜',
  'envelope-auto': '봉투 자동 개봉', 'envelope-tap': '봉투 터치 우선',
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
export type WeddingOpening = (typeof openings)[keyof typeof openings];

export function resolveWeddingOpening(theme: WeddingIntroDesign, choice: WeddingIntroChoice): WeddingOpening {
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
  return duration ? label + ' · ' + (choice === 'envelope-tap' ? '최대 ' : '') + duration / 1000 + '초' : label;
}

export function weddingOpeningKey(slug: string, theme: WeddingIntroDesign) {
  return 'wedding:opening:v2:' + slug + ':' + theme;
}

export function shouldPlayWeddingOpening(input: {
  preview: boolean; hash: string; seen: boolean; scrollY: number;
}) {
  return input.preview || (!input.hash && !input.seen && input.scrollY <= 0);
}
