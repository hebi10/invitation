import { invalidFamilyPhone, isValidPhone } from '../../../../../src/contracts/weddingContact';
import { weddingCopyChanges, weddingCopyForNames } from '../../../../../src/contracts/weddingCopy';
import { getWeddingSchedulePreview } from './editorWeddingDateTime';
import type { EditorStepKey, ManageFormState } from './shared';

const placeholders = ['신랑 · 신부', '신랑 ♥ 신부', '신랑 입력 전 · 신부 입력 전'];
const defaultDescriptions = ['신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.', '신랑님과 신부님의 모바일 청첩장입니다.'];

// A blank input, a private draft marker and the default role in generated copy represent the same missing name.
export function editorWeddingCopy(groomName: string, brideName: string) {
  const groom = ['신랑', '신랑 입력 전'].includes(groomName.trim()) ? '' : groomName.trim();
  const bride = ['신부', '신부 입력 전'].includes(brideName.trim()) ? '' : brideName.trim();
  return { complete: Boolean(groom && bride), ...weddingCopyForNames(groom, bride) };
}

function namesOf(form: ManageFormState) {
  return editorWeddingCopy(form.groom.name, form.bride.name);
}

// 저장할 때와 공유 카드 미리보기에서 같은 문구를 사용합니다.
export function weddingDisplayCopy(form: ManageFormState) {
  const names = namesOf(form);
  const displayName = form.displayName.trim() || (names.complete ? names.title : '');
  return {
    displayName,
    shareTitle: form.shareTitle.trim() || displayName,
    shareDescription: form.shareDescription.trim() || form.description.trim() || (names.complete ? names.description : ''),
  };
}

export function automaticWeddingCopy(form: ManageFormState) {
  const names = namesOf(form);
  const wedding = form.weddingIntro !== undefined;
  const title = (value: string) => wedding && (!value.trim() || placeholders.includes(value.trim()) ||
    [names.title, names.webTitle].includes(value.trim()));
  const description = (value: string) => wedding && (!value.trim() || defaultDescriptions.includes(value.trim()) ||
    [names.description, names.webDescription].includes(value.trim()));
  return {
    displayName: title(form.displayName),
    shareTitle: title(form.shareTitle),
    description: Boolean(form.description.trim()) && description(form.description),
    shareDescription: description(form.shareDescription),
  };
}

// Only generated copy follows a rename. Never replace a customer's own invitation text.
export function suggestWeddingCopy(form: ManageFormState, previous: ManageFormState) {
  if (form.weddingIntro === undefined) return form;
  const old = namesOf(previous);
  const next = namesOf(form);
  const change = weddingCopyChanges(old, next);
  const automatic = automaticWeddingCopy(previous);
  const title = (text: string) => !text.trim() || placeholders.includes(text.trim())
    ? next.complete ? next.title : '' : change.title(text);
  const description = (text: string) => !text.trim() || defaultDescriptions.includes(text.trim())
    ? next.complete ? next.description : '' : change.description(text);
  return {
    ...form,
    displayName: automatic.displayName ? title(form.displayName) : form.displayName,
    shareTitle: automatic.shareTitle && (form.shareTitle.trim() || automatic.displayName)
      ? title(form.shareTitle) : form.shareTitle,
    greetingAuthor: change.title(form.greetingAuthor),
    description: automatic.description ? description(form.description) : form.description,
    shareDescription: automatic.shareDescription && (form.shareDescription.trim() || !form.description.trim())
      ? description(form.shareDescription) : form.shareDescription,
  };
}

// Keep the existing private draft placeholders in storage, never on a public save.
export function editorFormForStorage(form: ManageFormState, published: boolean): ManageFormState {
  if (published || form.weddingIntro === undefined) return form;
  return {
    ...form,
    groom: { ...form.groom, name: form.groom.name.trim() || '신랑 입력 전' },
    bride: { ...form.bride, name: form.bride.name.trim() || '신부 입력 전' },
  };
}

export function canSaveEditorNames(form: ManageFormState, published: boolean) {
  if (form.weddingIntro !== undefined) return !published || namesOf(form).complete;
  return Boolean(form.groom.name.trim() && form.bride.name.trim());
}

export function getEditorContactError(form: ManageFormState) {
  const contact = invalidFamilyPhone(form);
  if (contact) return { step: 'basic', message: contact + ' 연락처 형식을 확인해 주세요.' };
  if (!isValidPhone(form.ceremonyContact)) {
    return { step: 'location', message: '예식장 연락처 형식을 확인해 주세요.' };
  }
  return null;
}

export type ReviewTarget = 'names' | 'schedule' | 'venue' | 'address' | 'pin' | 'cover' | 'share';
export type ReviewStep = (step: EditorStepKey, target: ReviewTarget) => void;

export function weddingReadiness(form: ManageFormState) {
  const names = namesOf(form);
  const validNames = names.complete && !placeholders.includes(form.displayName.trim().replace(/\s+/g, ' '));
  const rows: { label: string; value: string; step: EditorStepKey; target: ReviewTarget }[] = [
    { label: names.complete ? '두 분의 이름과 제목' : '두 분의 이름', value: validNames ? form.displayName.trim() || names.title : '', step: 'basic', target: 'names' },
    { label: '예식 일시', value: getWeddingSchedulePreview(form)?.label ?? '', step: 'schedule', target: 'schedule' },
    { label: '예식장', value: form.venue.trim() ? [form.venue.trim(), form.ceremonyLocation.trim()].filter(Boolean).join(' · ') : '', step: 'schedule', target: 'venue' },
    { label: '주소', value: form.ceremonyAddress.trim(), step: 'location', target: 'address' },
  ];
  const missing = rows.filter(row => !row.value);
  return { rows, missing, label: `공개 필수 ${rows.length - missing.length}/${rows.length}` };
}
