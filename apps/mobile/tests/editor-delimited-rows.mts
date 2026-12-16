import assert from 'node:assert/strict';
import { readEditorRows, updateEditorCell, removeEditorRow, appendEditorRow, validateEditorRows } from '../src/features/manage/editorDelimitedRows';

const original = [
  { bank: '국민|은행', accountNumber: '123-456', accountHolder: '김 | 신랑' },
  { bank: '신한은행', accountNumber: '', accountHolder: '박신부' },
];
assert.deepEqual(readEditorRows(original), [['국민|은행', '123-456', '김 | 신랑'], ['신한은행', '', '박신부']]);
assert.equal(validateEditorRows(original), 2, '미완성 계좌를 저장하면 안 됩니다.');
const filled = updateEditorCell(original, 1, 1, '987-654');
assert.equal(validateEditorRows(filled), null);
assert.deepEqual(filled[1], { bank: '신한은행', accountNumber: '987-654', accountHolder: '박신부' });
assert.equal(original[1].accountNumber, '');
assert.equal(updateEditorCell(original, 1, 2, '김|영')[1].accountHolder, '김|영');
assert.deepEqual(removeEditorRow(original, 0), [original[1]]);
const third = appendEditorRow(filled);
assert.equal(third.length, 3);
assert.deepEqual(third[2], { bank: '', accountNumber: '', accountHolder: '' });
assert.equal(validateEditorRows(third), null);
assert.equal(appendEditorRow(third).length, 3);
assert.deepEqual(removeEditorRow(appendEditorRow([]), 0), []);
const guides = [{ title: '접수 | 안내', content: '1층\n\n방명록 옆 | 안내대' }];
assert.deepEqual(readEditorRows(guides), [['접수 | 안내', '1층\n\n방명록 옆 | 안내대']]);
assert.equal(validateEditorRows(guides), null);
assert.equal(validateEditorRows([...guides, { title: '주차', content: ' ' }]), 2);
const saved = [{ title: '', content: '기존 웹 안내\n2층' }];
assert.equal(validateEditorRows([...saved, ...guides], saved), null, '웹에서 저장한 제목 없는 안내는 다른 수정을 막지 않습니다.');
assert.equal(validateEditorRows([{ title: '', content: '새 안내' }], saved), 1);
console.log('모바일 계좌·안내 입력행 변환 검증 통과');
