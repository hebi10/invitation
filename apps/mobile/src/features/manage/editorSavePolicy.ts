import { normalizePhotoLayout, type PhotoSettings } from '../../lib/weddingPhoto';
import type { ManageFormState } from './shared';

type EditorSavePolicyInput = {
  savedPublished: boolean;
  requestedPublished: boolean;
  applyPublicationChange: boolean;
};

export function resolveEditorSavePolicy({
  savedPublished,
  requestedPublished,
  applyPublicationChange,
}: EditorSavePolicyInput) {
  const published = applyPublicationChange ? requestedPublished : savedPublished;
  return {
    published,
    publicationUpdate: applyPublicationChange ? requestedPublished : undefined,
    hasPendingPublicationChange: published !== requestedPublished,
    isPublishing: !savedPublished && published,
  };
}

export function getEditorFinalActionLabel(savedPublished: boolean, requestedPublished: boolean, defaultToPublic = false) {
  if (defaultToPublic && !requestedPublished) return '비공개로 저장';
  if (savedPublished === requestedPublished) return '저장 완료';
  return requestedPublished ? '저장 후 공개' : '비공개로 저장';
}

export function rebaseEditorDraft<Form extends object>(
  baseline: Form,
  draft: Form,
  latest: Form,
  relatedFields: readonly (readonly (keyof Form)[])[] = [],
) {
  const form = { ...latest };
  const groupedFields = new Set(relatedFields.flat());
  const independentFields = (Object.keys(baseline) as (keyof Form)[])
    .filter((field) => !groupedFields.has(field))
    .map((field) => [field]);
  let hasOverlappingChanges = false;

  for (const fields of [...relatedFields, ...independentFields]) {
    const compare = (candidate: Form) => JSON.stringify(fields.map((field) => candidate[field]));
    const original = compare(baseline);
    const local = compare(draft);
    const remote = compare(latest);
    if (original === local) continue;
    if (original !== remote && local !== remote) hasOverlappingChanges = true;
    for (const field of fields) form[field] = draft[field];
  }

  return { form, hasOverlappingChanges };
}

// Only merge crop values when they still refer to the same photos. A replacement
// or reorder and its positions must travel together during conflict resolution.
function rebasePhotoSettings(baseline: ManageFormState, local: ManageFormState, remote: ManageFormState) {
  const images = (form: ManageFormState) => [form.coverImageUrl, ...form.galleryImages];
  const unchanged = [local, remote].every(form => JSON.stringify(images(form)) === JSON.stringify(images(baseline)));
  if (!unchanged) return null;

  let conflict = false;
  function combine(before?: PhotoSettings | null, mine?: PhotoSettings | null, latest?: PhotoSettings | null) {
    const keys = new Set([ ...Object.keys(before?.byDesign ?? {}), ...Object.keys(mine?.byDesign ?? {}),
      ...Object.keys(latest?.byDesign ?? {}) ]);
    const defaults = Object.fromEntries(Array.from(keys, key => [key, undefined]));
    const values = (settings?: PhotoSettings | null) => ({
      common: settings?.common, ...defaults, ...settings?.byDesign,
    });
    const merged = rebaseEditorDraft(values(before), values(mine), values(latest));
    conflict ||= merged.hasOverlappingChanges;
    const { common, ...byDesign } = merged.form;
    return { common, byDesign };
  }
  const cover = combine(baseline.photoLayout?.cover, local.photoLayout?.cover, remote.photoLayout?.cover);
  const gallery = baseline.galleryImages.map((_, i) =>
    combine(baseline.photoLayout?.gallery?.[i], local.photoLayout?.gallery?.[i], remote.photoLayout?.gallery?.[i]));
  return { conflict, layout: normalizePhotoLayout({ cover, gallery }, gallery.length) };
}

// Changes to a different shared design must survive applying the local draft.
export function rebaseWeddingEditorDraft(
  baseline: ManageFormState,
  draft: ManageFormState,
  latest: ManageFormState,
  relatedFields: readonly (readonly (keyof ManageFormState)[])[] = [],
) {
  const photoFields: (keyof ManageFormState)[] = ['photoLayout', 'coverImageUrl', 'coverImageThumbnailUrl',
    'galleryImages', 'galleryImageThumbnailUrls', 'galleryImagesText'];
  const groups = [...relatedFields.filter(fields => !fields.some(key => photoFields.includes(key))), photoFields];
  const mergedPhotos = baseline.photoLayout || draft.photoLayout || latest.photoLayout
    ? rebasePhotoSettings(baseline, draft, latest) : null;
  const changes = rebaseEditorDraft(baseline, {
    ...draft, weddingIntro: baseline.weddingIntro,
    ...(mergedPhotos && { photoLayout: baseline.photoLayout }),
  }, latest, groups);
  if (mergedPhotos) {
    changes.form.photoLayout = mergedPhotos.layout;
    changes.hasOverlappingChanges ||= mergedPhotos.conflict;
  }
  const before = baseline.weddingIntro;
  const local = draft.weddingIntro;
  const remote = latest.weddingIntro;
  if (!before || !local || !remote) return changes;

  const designs = rebaseEditorDraft(before.byDesign, local.byDesign, remote.byDesign);
  changes.form.weddingIntro = {
    version: 1,
    enabled: local.enabled === before.enabled ? remote.enabled : local.enabled,
    byDesign: designs.form,
  };
  changes.hasOverlappingChanges ||= designs.hasOverlappingChanges;
  return changes;
}
