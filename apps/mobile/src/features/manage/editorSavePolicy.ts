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
