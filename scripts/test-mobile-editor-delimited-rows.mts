import '../apps/mobile/tests/editor-delimited-rows.mts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as guide from '../src/contracts/weddingGuide';
import * as rows from '../apps/mobile/src/features/manage/editorDelimitedRows';
import { EMPTY_FORM, readAccountItems } from '../apps/mobile/src/features/manage/shared';

// Render the step with native controls replaced by their accessible props.
type Field = { accessibilityLabel?: string; keyboardType?: string; onChangeText(text: string): void };
const fields = new Map<string, Field>();
const actions = new Set<string>();
const jsx = (type: unknown, props: Field & { children?: unknown }) => ({ type, props });
function render(node: ReturnType<typeof jsx> | null) {
  if (!node) return;
  if (Array.isArray(node)) return node.forEach(render);
  if (typeof node.type === 'function') return render(node.type(node.props));
  if (!node.props) return;
  if (node.type === 'button') actions.add(String(node.props.children));
  if (node.type === 'field' && node.props.accessibilityLabel) fields.set(node.props.accessibilityLabel, node.props);
  render(node.props.children as ReturnType<typeof jsx>);
}
function loadComponent(path: string) {
  const exports = {};
  const code = ts.transpileModule(readFileSync('apps/mobile/src/features/manage/components/' + path + '.tsx', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(code, { exports, require(id: string) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (id === 'react') return { useRef: () => ({ current: null }), useEffect() {}, useContext: () => () => {},
      useState: (initial: unknown) => [initial, () => {}] };
    if (id === 'react-native') return { StyleSheet: { create: (styles: object) => styles }, useWindowDimensions: () => ({ width: 320 }) };
    if (id.endsWith('/PreferencesContext')) return { useVisualPreferences: () => ({ palette: {} }) };
    if (id.endsWith('/Disclosure')) return { Disclosure: (props: { expanded: boolean; children: unknown }) => props.expanded !== false ? props.children : null };
    if (id.endsWith('/TextField')) return { TextField: 'field' };
    if (id.endsWith('/SectionCard')) return { SectionCard: (props: { headerAction: unknown; children: unknown }) => [props.headerAction, props.children] };
    if (id.endsWith('/ActionButton')) return { ActionButton: 'button' };
    if (id === '../editorDelimitedRows') return rows;
    if (id.endsWith('/contracts/weddingGuide')) return guide;
    if (id === './DelimitedRowsEditor' || id === '../DelimitedRowsEditor') return loadComponent('DelimitedRowsEditor');
    if (id.includes('/components/')) return {};
    throw new Error('Unexpected editor dependency: ' + id);
  } });
  return exports;
}
const { GreetingEditorStep } = loadComponent('steps/GreetingEditorStep') as typeof import('../apps/mobile/src/features/manage/components/steps/GreetingEditorStep');
const form = { ...EMPTY_FORM, weddingIntro: null };
const renderStep = () => {
  fields.clear();
  actions.clear();
  render(GreetingEditorStep({ form, onUpdateField: (key, value) => Object.assign(form, { [key]: value }) }));
};
renderStep();
assert.ok(actions.has('계좌번호 입력'), '인사말 상단에서 계좌번호 입력으로 이동할 수 있어야 합니다.');
assert.ok(!actions.has('이 항목 삭제'), '빈 입력칸에는 삭제 버튼을 표시하지 않습니다.');
for (const side of ['신랑측', '신부측']) {
  const number = fields.get(side + ' 계좌 1번째 계좌번호');
  assert.equal(number?.keyboardType, 'number-pad', side + ' 첫 계좌번호는 펼치기나 추가 없이 보여야 합니다.');
}
assert.deepEqual(form.groomAccounts, []);
assert.deepEqual(form.brideAccounts, []);
fields.get('신부측 계좌 1번째 계좌번호')!.onChangeText('001-234');
assert.equal(rows.validateEditorRows(form.brideAccounts), 1);
renderStep();
assert.ok(actions.has('이 항목 삭제'));
fields.get('신부측 계좌 1번째 은행')!.onChangeText('가상은행');
renderStep();
fields.get('신부측 계좌 1번째 예금주')!.onChangeText('신부');
assert.deepEqual(readAccountItems(form.brideAccounts), [{ bank: '가상은행', accountNumber: '001-234', accountHolder: '신부' }]);
assert.deepEqual(form.groomAccounts, []);

const { WeddingGuideEditor } = loadComponent('WeddingGuideEditor') as typeof import('../apps/mobile/src/features/manage/components/WeddingGuideEditor');
let savedGuides: guide.GuideRow[] = [];
function renderGuide(kind: guide.GuideKind) {
  fields.clear();
  render(WeddingGuideEditor({ kind, value: savedGuides, onChange: next => { savedGuides = next; } }));
}
renderGuide('venueGuide');
for (const label of ['주차 방법', '주차장명', '가까운 주차구역', '이동 시간', '도보 이동', '무료 주차 시간', '등록 방법', '복사할 주차장 주소']) {
  assert.ok(fields.has(label), label);
}
fields.get('무료 주차 시간')!.onChangeText('1시간');
renderGuide('venueGuide');
fields.get('등록 방법')!.onChangeText('입구 등록');
assert.deepEqual(savedGuides, [{ title: '주차권 안내', content: '무료 주차 시간: 1시간\n등록 방법: 입구 등록' }]);
savedGuides = [];
renderGuide('wreathGuide');
fields.get('화환 접수 안내')!.onChangeText('감사합니다.');
assert.deepEqual(savedGuides, [{ title: '화환 안내', content: '감사합니다.' }]);
