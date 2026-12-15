import { normalizeEventTypeKey } from '@/lib/eventTypes';
import { assertInvitationIntroChoiceForEvent, InvitationIntroEventError } from '@/lib/invitationIntroCatalog';
import { normalizeWeddingIntroStyle } from '@/lib/weddingIntro';
import { createWeddingIntroSettings, parseWeddingIntroSettings } from '@/lib/weddingIntroSettings';
import type { InvitationPageSeed } from '@/types/invitationPage';

type IntroFields = Pick<InvitationPageSeed, 'introPresetId' | 'introStyle' | 'weddingIntro'>;
type RequestedIntro = { [Key in keyof IntroFields]?: unknown };

const updateMessage = '청첩장 첫 화면 연출을 변경하려면 앱을 업데이트하거나 웹에서 수정해 주세요.';

/** A design template's opening choices belong to its owner, not the new invitation. */
export function initializeDraftIntro(draft: InvitationPageSeed) {
  delete draft.weddingIntro;
  if (normalizeEventTypeKey(draft.eventType) === 'wedding') {
    delete draft.introPresetId;
    delete draft.introStyle;
    draft.weddingIntro = createWeddingIntroSettings();
  }
}

/**
 * Called after the transaction's ownership and version checks. Compare the original request
 * with the stored fields, before any normalizer defaults an omitted style to "none".
 */
export function prepareInvitationIntroForSave(
  config: InvitationPageSeed,
  requested: RequestedIntro,
  stored: IntroFields | null,
): InvitationPageSeed {
  const eventType = normalizeEventTypeKey(config.eventType);
  const result = { ...config };
  delete result.weddingIntro;
  if (eventType !== 'wedding') {
    if (requested.weddingIntro !== undefined) throw new InvitationIntroEventError();
    assertInvitationIntroChoiceForEvent(requested.introPresetId, eventType);
    if (requested.introPresetId === undefined && stored?.introPresetId !== undefined) result.introPresetId = stored.introPresetId;
    if (requested.introStyle === undefined && stored?.introStyle !== undefined) result.introStyle = stored.introStyle;
    return result;
  }

  const presetChanged = requested.introPresetId !== undefined && requested.introPresetId !== stored?.introPresetId;
  const styleChanged = requested.introStyle !== undefined && requested.introStyle !== stored?.introStyle &&
    requested.introStyle !== normalizeWeddingIntroStyle(stored?.introStyle);
  const canDisableLegacy = stored !== null && stored.weddingIntro === undefined && requested.weddingIntro === undefined;
  if ((presetChanged && (!canDisableLegacy || requested.introPresetId !== 'none')) ||
      (styleChanged && (!canDisableLegacy || requested.introStyle !== 'none'))) {
    throw new InvitationIntroEventError(updateMessage);
  }

  delete result.introPresetId;
  delete result.introStyle;
  if (stored?.introPresetId !== undefined) result.introPresetId = stored.introPresetId;
  if (stored?.introStyle !== undefined) result.introStyle = stored.introStyle;
  if (presetChanged || styleChanged) result.introPresetId = 'none';
  if (styleChanged) result.introStyle = 'none';

  const incoming = parseWeddingIntroSettings(requested.weddingIntro);
  if (stored?.weddingIntro !== undefined && !parseWeddingIntroSettings(stored.weddingIntro)) {
    // Newer formats are read-only. An omitted field or the null view must preserve the raw data.
    const unchanged = requested.weddingIntro == null ||
      JSON.stringify(requested.weddingIntro) === JSON.stringify(stored.weddingIntro);
    if (!unchanged) throw new InvitationIntroEventError(updateMessage);
    result.weddingIntro = stored.weddingIntro;
  } else if (requested.weddingIntro !== undefined) {
    if (!incoming) throw new InvitationIntroEventError('청첩장 첫 화면 설정을 확인해 주세요.');
    result.weddingIntro = incoming;
  } else if (stored?.weddingIntro !== undefined) {
    result.weddingIntro = stored.weddingIntro;
  } else if (stored === null) {
    result.weddingIntro = createWeddingIntroSettings();
  }
  return result;
}
