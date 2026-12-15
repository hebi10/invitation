import { normalizeEventTypeKey } from '../../../../src/lib/eventTypes';
import {
  getWeddingIntroSettings,
  parseWeddingIntroSettings,
  WEDDING_INTRO_DESIGNS,
  type WeddingIntroSettings,
} from '../../../../src/lib/weddingIntroSettings';
import type { MobileInvitationSeed } from '../types/mobileInvitation';

export { WEDDING_INTRO_OPTIONS, normalizeWeddingIntroStyle } from '../../../../src/lib/weddingIntro';
export type { WeddingIntroStyle } from '../../../../src/lib/weddingIntro';
export { createWeddingIntroSettings } from '../../../../src/lib/weddingIntroSettings';
export * from '../../../../src/lib/weddingIntroSettings';

// An undefined draft belongs to another event. Null protects a newer, unsupported format.
export function readWeddingIntroDraft(config: MobileInvitationSeed) {
  if (normalizeEventTypeKey(config.eventType) !== 'wedding') return undefined;
  return config.weddingIntro === undefined
    ? getWeddingIntroSettings(config)
    : parseWeddingIntroSettings(config.weddingIntro);
}

export function isSameWeddingIntro(a: WeddingIntroSettings, b: WeddingIntroSettings) {
  return a.enabled === b.enabled && WEDDING_INTRO_DESIGNS.every(key => a.byDesign[key] === b.byDesign[key]);
}
