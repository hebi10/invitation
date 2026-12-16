import { EDITOR_STEPS, isTemporaryImagePreviewUrl, type ManageFormState } from './shared';
import { normalizePhotoLayout } from '../../lib/weddingPhoto';
import { parseWeddingIntroSettings } from '../../lib/weddingIntro';
import type { MobileInvitationGuideItem } from '../../types/mobileInvitation';

const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const excluded = new Set(['published', 'defaultTheme', 'introPresetId', 'introStyle', 'legacyWeddingDateTimeLabel']);

function stablePhotos(form: ManageFormState) {
  const source = (preview: string, original: string) => isTemporaryImagePreviewUrl(preview) ? original : preview;
  return {
    ...form,
    coverImageThumbnailUrl: source(form.coverImageThumbnailUrl, form.coverImageUrl),
    kakaoCardImageThumbnailUrl: source(form.kakaoCardImageThumbnailUrl, form.kakaoCardImageUrl),
    sharePreviewImageThumbnailUrl: source(form.sharePreviewImageThumbnailUrl, form.sharePreviewImageUrl),
    galleryImageThumbnailUrls: form.galleryImages.map((uri, i) => source(form.galleryImageThumbnailUrls[i] || uri, uri)),
  };
}

export function encodeEditorDraft(baseline: ManageFormState, form: ManageFormState,
  version: number, step: number, now = Date.now()) {
  const before = stablePhotos(baseline);
  const fields = Object.fromEntries(Object.entries(stablePhotos(form)).filter(([key, value]) =>
    !excluded.has(key) && value !== undefined && JSON.stringify(value) !== JSON.stringify(before[key as keyof ManageFormState])
  ));
  if (!Object.keys(fields).length) return null;
  return JSON.stringify({ schema: 1, version, step, savedAt: now, fields });
}

function sameShape(value: unknown, example: unknown): boolean {
  if (Array.isArray(example)) return Array.isArray(value) && value.every(item => typeof item === 'string');
  if (!example || typeof example !== 'object') return typeof value === typeof example;
  return Boolean(value && typeof value === 'object' && Object.keys(value).length === Object.keys(example).length &&
    Object.entries(example).every(([key, v]) => sameShape((value as Record<string, unknown>)[key], v)));
}

// Older drafts stored title|content lines, including literal newlines from web content.
// Only old drafts need this parser. New drafts keep the original item boundaries.
function restoreLegacyGuides(text: string, saved: MobileInvitationGuideItem[]) {
  if (!text) return [];
  if (saved.map(item => item.title.trim() + '|' + item.content.trim()).join('\n') === text) return saved;

  const items: MobileInvitationGuideItem[] = [];
  for (const part of text.split(/\r?\n(?=[^|\n]*\|)/)) {
    const separator = part.indexOf('|');
    if (separator < 0 || items.length >= 3) return null;
    items.push({ title: part.slice(0, separator), content: part.slice(separator + 1) });
  }
  return items;
}

export function restoreEditorDraft(raw: string, baseline: ManageFormState, version: number, now = Date.now()) {
  try {
    const data = JSON.parse(raw);
    if (data?.schema !== 1 || data.version !== version || !Number.isFinite(data.savedAt) ||
      data.savedAt > now || now - data.savedAt > MAX_AGE || !Number.isInteger(data.step) || !EDITOR_STEPS[data.step] ||
      !data.fields || typeof data.fields !== 'object' || Array.isArray(data.fields)) return null;
    const form = { ...baseline };
    let needsGuideReview = false;
    let needsAccountReview = false;
    for (const [key, value] of Object.entries(data.fields)) {
      if (excluded.has(key)) return null;
      if (key === 'groomAccountsText' || key === 'brideAccountsText') {
        const field = key === 'groomAccountsText' ? 'groomAccounts' : 'brideAccounts';
        if (typeof value !== 'string' || Object.prototype.hasOwnProperty.call(data.fields, field)) return null;
        // A legacy row with extra separators is unambiguous only if it matches a saved account.
        form[field] = value ? value.split(/\r?\n/).map(line => {
          const known = baseline[field].find(item => [item.bank, item.accountNumber, item.accountHolder].join('|') === line);
          if (known) return known;
          const cells = line.split('|');
          if (cells.length === 3) return { bank: cells[0], accountNumber: cells[1], accountHolder: cells[2] };
          needsAccountReview = true;
          return { bank: '', accountNumber: '', accountHolder: line };
        }) : [];
      } else if (key === 'groomAccounts' || key === 'brideAccounts') {
        if (!Array.isArray(value) || !value.every(item =>
          sameShape(item, { bank: '', accountNumber: '', accountHolder: '' }))) return null;
        form[key] = value;
      } else if (key === 'venueGuideText' || key === 'wreathGuideText') {
        const field = key === 'venueGuideText' ? 'venueGuide' : 'wreathGuide';
        if (typeof value !== 'string' || Object.prototype.hasOwnProperty.call(data.fields, field)) return null;
        const items = restoreLegacyGuides(value, baseline[field]);
        // Keep ambiguous text intact for the owner to review before saving.
        if (!items) needsGuideReview = true;
        form[field] = items ?? [{ title: '', content: value }];
      } else if (key === 'venueGuide' || key === 'wreathGuide') {
        if (!Array.isArray(value) || !value.every(item => sameShape(item, { title: '', content: '' }))) return null;
        form[key] = value;
      } else if (key === 'photoLayout') form.photoLayout = normalizePhotoLayout(value, 18) ?? {};
      else if (key === 'weddingIntro') {
        const intro = parseWeddingIntroSettings(value);
        if (!baseline.weddingIntro || !intro) return null;
        form.weddingIntro = intro;
      } else {
        if (!Object.prototype.hasOwnProperty.call(baseline, key) || !sameShape(value, baseline[key as keyof ManageFormState])) return null;
        Object.assign(form, { [key]: value });
      }
    }
    return { form, step: data.step as number, savedAt: data.savedAt as number, needsGuideReview, needsAccountReview };
  } catch {
    return null;
  }
}
