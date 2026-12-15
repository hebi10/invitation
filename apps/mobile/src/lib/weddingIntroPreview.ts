import {
  isWeddingIntroChoice,
  isWeddingIntroDesign,
  type WeddingIntroChoice,
  type WeddingIntroDesign,
} from './weddingIntro';
import { getInvitationIntroPreset, type InvitationIntroPresetId } from './invitationIntroCatalog';
import type { EventTypeKey } from '../../../../src/lib/eventTypes';

/**
 * The Android editor previews the shared public web animation with sample data.
 * Never place the couple's draft, owner token, or private photo URL in this link.
 */
export function buildWeddingIntroSamplePreviewUrl(
  apiBaseUrl: string,
  theme: WeddingIntroDesign,
  choice: WeddingIntroChoice,
) {
  if (!isWeddingIntroDesign(theme) || !isWeddingIntroChoice(choice)) {
    throw new Error('Unknown wedding opening');
  }
  const url = new URL('/mobile-intro-preview/', new URL(apiBaseUrl).origin);
  url.searchParams.set('theme', theme);
  url.searchParams.set('choice', choice);
  return url.toString();
}

/** Preview a registered GIF with sample data only; never include customer details. */
export function buildInvitationIntroSamplePreviewUrl(apiBaseUrl: string, presetId: InvitationIntroPresetId,
  eventType: EventTypeKey) {
  if (!eventType || eventType === 'wedding' || !getInvitationIntroPreset(presetId, eventType)) {
    throw new Error('Unknown invitation intro preset');
  }
  const url = new URL('/mobile-gif-intro-preview/', apiBaseUrl);
  url.searchParams.set('preset', presetId);
  url.searchParams.set('event', eventType);
  return url.toString();
}
