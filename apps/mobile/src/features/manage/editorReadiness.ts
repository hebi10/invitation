import { getWeddingSchedulePreview } from './editorWeddingDateTime';
import type { EditorStepKey, ManageFormState } from './shared';

const placeholders = ['신랑 · 신부', '신랑 ♥ 신부', '신랑 입력 전 · 신부 입력 전'];
const defaultDescriptions = ['신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.', '신랑님과 신부님의 모바일 청첩장입니다.'];

function namesOf(form: ManageFormState) {
  const groom = form.groom.name.trim();
  const bride = form.bride.name.trim();
  return {
    complete: !['', '신랑', '신랑 입력 전'].includes(groom) && !['', '신부', '신부 입력 전'].includes(bride),
    title: `${groom} · ${bride}`,
    description: `${groom}님과 ${bride}님의 모바일 청첩장입니다.`,
  };
}

// Only generated copy follows a rename. Never replace a customer's own invitation text.
export function suggestWeddingCopy(form: ManageFormState, previous: ManageFormState) {
  if (form.weddingIntro === undefined) return form;
  const old = namesOf(previous);
  const next = namesOf(form);
  if (!next.complete && !old.complete) return form;
  const title = (text: string) => ['', old.title, ...placeholders].includes(text.trim())
    ? next.complete ? next.title : '' : text;
  const description = (text: string) => ['', old.description, ...defaultDescriptions].includes(text.trim())
    ? next.complete ? next.description : '' : text;
  return {
    ...form,
    displayName: title(form.displayName),
    shareTitle: title(form.shareTitle),
    description: description(form.description),
    shareDescription: description(form.shareDescription),
  };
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
