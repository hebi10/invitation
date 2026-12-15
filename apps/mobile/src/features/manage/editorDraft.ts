import { EDITOR_STEPS, isTemporaryImagePreviewUrl, type ManageFormState } from './shared';
import { normalizePhotoLayout } from '../../lib/weddingPhoto';
import { parseWeddingIntroSettings } from '../../lib/weddingIntro';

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

export function restoreEditorDraft(raw: string, baseline: ManageFormState, version: number, now = Date.now()) {
  try {
    const data = JSON.parse(raw);
    if (data?.schema !== 1 || data.version !== version || !Number.isFinite(data.savedAt) ||
      data.savedAt > now || now - data.savedAt > MAX_AGE || !Number.isInteger(data.step) || !EDITOR_STEPS[data.step] ||
      !data.fields || typeof data.fields !== 'object' || Array.isArray(data.fields)) return null;
    const form = { ...baseline };
    for (const [key, value] of Object.entries(data.fields)) {
      if (excluded.has(key)) return null;
      if (key === 'photoLayout') form.photoLayout = normalizePhotoLayout(value, 18) ?? {};
      else if (key === 'weddingIntro') {
        const intro = parseWeddingIntroSettings(value);
        if (!baseline.weddingIntro || !intro) return null;
        form.weddingIntro = intro;
      } else {
        if (!Object.prototype.hasOwnProperty.call(baseline, key) || !sameShape(value, baseline[key as keyof ManageFormState])) return null;
        Object.assign(form, { [key]: value });
      }
    }
    return { form, step: data.step as number, savedAt: data.savedAt as number };
  } catch {
    return null;
  }
}
