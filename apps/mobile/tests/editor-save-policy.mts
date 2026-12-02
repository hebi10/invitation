import assert from 'node:assert/strict';

import * as editorSavePolicy from '../src/features/manage/editorSavePolicy';

const { resolveEditorSavePolicy, getEditorFinalActionLabel, rebaseEditorDraft } = editorSavePolicy;

assert.equal(typeof getEditorFinalActionLabel, 'function', '작은 화면에서도 최종 저장의 공개 변경 결과를 표시해야 합니다.');
assert.equal(getEditorFinalActionLabel(false, true), '저장 후 공개');
assert.equal(getEditorFinalActionLabel(true, false), '비공개로 저장');
assert.equal(getEditorFinalActionLabel(false, false), '저장 완료');

const initial = { title: '처음 제목', greeting: '처음 인사말', photos: ['a'], thumbnails: ['a-small'] };
const draft = { ...initial, title: '기기에서 입력한 제목', photos: ['b'] };
const latest = { ...initial, greeting: '다른 기기에서 저장한 인사말', thumbnails: ['a-new-small'] };

assert.equal(typeof rebaseEditorDraft, 'function', '내 입력과 최신 저장본을 독립적으로 검토할 수 있어야 합니다.');
assert.deepEqual(rebaseEditorDraft(initial, draft, latest, [['photos', 'thumbnails']]), {
  form: { ...draft, greeting: latest.greeting },
  hasOverlappingChanges: true,
});
assert.deepEqual(rebaseEditorDraft(initial, draft, { ...initial, greeting: latest.greeting }, [['photos', 'thumbnails']]), {
  form: { ...draft, greeting: latest.greeting },
  hasOverlappingChanges: false,
});

for (const savedPublished of [false, true]) {
  for (const requestedPublished of [false, true]) {
    const contentOnly = resolveEditorSavePolicy({ savedPublished, requestedPublished, applyPublicationChange: false });
    assert.equal(contentOnly.published, savedPublished, '내용 저장은 현재 공개 상태를 유지해야 합니다.');
    assert.equal(contentOnly.hasPendingPublicationChange, savedPublished !== requestedPublished);
    assert.equal(contentOnly.requiresPublishConfirmation, false);

    const finalSave = resolveEditorSavePolicy({ savedPublished, requestedPublished, applyPublicationChange: true });
    assert.equal(finalSave.published, requestedPublished, '최종 저장에서 선택한 공개 상태를 적용해야 합니다.');
    assert.equal(finalSave.hasPendingPublicationChange, false);
    assert.equal(finalSave.requiresPublishConfirmation, !savedPublished && requestedPublished);
  }
}

console.log('모바일 내용 저장·공개 변경 분리 정책 검증 통과');
