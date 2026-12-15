import type { EventTypeKey } from '@/lib/eventTypes';
import { getInvitationIntroPreset, parseInvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import type { RegisteredInvitationIntroPreset } from '@/lib/invitationIntroCatalog';

export type PublicInvitationIntroDecision =
  | { kind: 'gif'; preset: RegisteredInvitationIntroPreset }
  | { kind: 'none' };

/** GIF playback is reserved for non-wedding invitations. */
export function resolvePublicInvitationIntro(
  introPresetId: unknown,
  _introStyle: unknown,
  eventType: EventTypeKey
): PublicInvitationIntroDecision {
  if (eventType === 'wedding') return { kind: 'none' };
  const choice = parseInvitationIntroChoice(introPresetId, eventType);
  if (choice === 'none') return { kind: 'none' };
  if (choice) {
    const preset = getInvitationIntroPreset(choice, eventType);
    if (preset) return { kind: 'gif', preset };
  }

  return { kind: 'none' };
}

/** Deep-linked sections and completed intros are not gated again in the same session. */
export function shouldShowPublicInvitationGifIntro({
  preview = false,
  hash = '',
  seen = false,
}: {
  preview?: boolean;
  hash?: string;
  seen?: boolean;
}) {
  return preview || (!hash && !seen);
}

export function publicInvitationGifIntroSessionKey(slug: string, presetId: string) {
  return `invitation-intro:gif:v1:${slug}:${presetId}`;
}
