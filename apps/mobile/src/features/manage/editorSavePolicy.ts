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
    hasPendingPublicationChange: published !== requestedPublished,
    requiresPublishConfirmation: !savedPublished && published,
  };
}

export function getEditorFinalActionLabel(savedPublished: boolean, requestedPublished: boolean) {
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

// Changes to a different shared design must survive applying the local draft.
export function rebaseWeddingEditorDraft(
  baseline: ManageFormState,
  draft: ManageFormState,
  latest: ManageFormState,
  relatedFields: readonly (readonly (keyof ManageFormState)[])[] = [],
) {
  const changes = rebaseEditorDraft(baseline, { ...draft, weddingIntro: baseline.weddingIntro }, latest, relatedFields);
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
