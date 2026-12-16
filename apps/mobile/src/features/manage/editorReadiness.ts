import { invalidFamilyPhone, isValidPhone } from '../../../../../src/contracts/weddingContact';
import { weddingCopyChanges, weddingCopyForNames } from '../../../../../src/contracts/weddingCopy';
import { getWeddingSchedulePreview } from './editorWeddingDateTime';
import type { EditorStepKey, ManageFormState } from './shared';

const placeholders = ['신랑 · 신부', '신랑 ♥ 신부', '신랑 입력 전 · 신부 입력 전'];
const defaultDescriptions = ['신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.', '신랑님과 신부님의 모바일 청첩장입니다.'];

function namesOf(form: ManageFormState) {
  const groom = form.groom.name.trim();
  const bride = form.bride.name.trim();
  return {
    complete: !['', '신랑', '신랑 입력 전'].includes(groom) && !['', '신부', '신부 입력 전'].includes(bride),
    ...weddingCopyForNames(groom, bride),
  };
}

// Only generated copy follows a rename. Never replace a customer's own invitation text.
export function suggestWeddingCopy(form: ManageFormState, previous: ManageFormState) {
  if (form.weddingIntro === undefined) return form;
  const old = namesOf(previous);
  const next = namesOf(form);
  if (!next.complete && !old.complete) return form;
  const change = weddingCopyChanges(old, next);
  const title = (text: string) => !text.trim() || placeholders.includes(text.trim())
    ? next.complete ? next.title : '' : change.title(text);
  const description = (text: string) => !text.trim() || defaultDescriptions.includes(text.trim())
    ? next.complete ? next.description : '' : change.description(text);
  return {
    ...form,
    displayName: title(form.displayName),
    shareTitle: title(form.shareTitle),
    greetingAuthor: change.title(form.greetingAuthor),
    description: description(form.description),
    shareDescription: description(form.shareDescription),
  };
}

export function getEditorContactError(form: ManageFormState) {
  const contact = invalidFamilyPhone(form);
  if (contact) return { step: 'basic', message: contact + ' 연락처 형식을 확인해 주세요.' };
  if (!isValidPhone(form.ceremonyContact)) {
    return { step: 'location', message: '예식장 연락처 형식을 확인해 주세요.' };
  }
  return null;
}

export function weddingReadiness(form: ManageFormState) {
  const names = namesOf(form);
  const validNames = names.complete && !placeholders.includes(form.displayName.trim().replace(/\s+/g, ' '));
  const rows: { label: string; value: string; step: EditorStepKey }[] = [
    { label: names.complete ? '두 분의 이름과 제목' : '두 분의 이름', value: validNames ? names.title : '', step: 'basic' },
    { label: '예식 일시', value: getWeddingSchedulePreview(form)?.label ?? '', step: 'schedule' },
    { label: '예식장', value: form.venue.trim(), step: 'schedule' },
    { label: '주소', value: form.ceremonyAddress.trim(), step: 'location' },
  ];
  const missing = rows.filter(row => !row.value);
  return { rows, missing, label: `공개 필수 ${rows.length - missing.length}/${rows.length}` };
}
