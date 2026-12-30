import '../apps/mobile/tests/editor-delimited-rows.mts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as guideFields from '../apps/mobile/src/features/manage/weddingGuideFields';
import * as guide from '../src/contracts/weddingGuide';
import * as weddingCopy from '../src/contracts/weddingCopy';
import * as rows from '../apps/mobile/src/features/manage/editorDelimitedRows';
import { EMPTY_FORM, readAccountItems } from '../apps/mobile/src/features/manage/shared';

// Render the step with native controls replaced by their accessible props.
type Field = { label?: string; helperText?: string; nextInput?: () => void; accessibilityLabel?: string; keyboardType?: string; value?: string; onChangeText(text: string): void };
type Press = {
  onPress?: () => void; accessibilityState?: { selected?: boolean }; disabled?: boolean;
  fullWidth?: boolean; labelStyle?: { width?: string };
};
const buttons = new Map<string, Press>();
const summaries = new Map<string, string | undefined>();
const disclosures = new Map<string, boolean>();
const state = new Map<string, unknown>();
let owner = '', hook = 0;
function stateSlot(initial: unknown) {
  const key = owner + ':' + hook++;
  if (!state.has(key)) state.set(key, initial);
  return [state.get(key), (next: unknown) => state.set(key, typeof next === 'function' ? next(state.get(key)) : next)];
}
const fields = new Map<string, Field>();
const actions = new Set<string>();
const jsx = (type: unknown, props: Field & { children?: unknown }) => ({ type, props });
function render(node: ReturnType<typeof jsx> | null) {
  if (!node) return;
  if (Array.isArray(node)) return node.forEach(render);
  if (typeof node.type === 'function') {
    owner = node.type.name + ':' + ((node.props as { label?: string }).label ?? '');
    hook = 0;
    return render(node.type(node.props));
  }
  if (!node.props) return;
  if (node.type === 'button') {
    const name = Array.isArray(node.props.children) ? node.props.children.join('') : String(node.props.children);
    actions.add(name);
    buttons.set(name, node.props as Press);
  }
  if (node.type === 'field' && node.props.accessibilityLabel) fields.set(node.props.accessibilityLabel, node.props);
  if (node.type === 'field' && node.props.label === '인사말') fields.set(node.props.label, node.props);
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
      useState: stateSlot };
    if (id === 'react-native') return { StyleSheet: { create: (styles: object) => styles }, useWindowDimensions: () => ({ width: 320 }) };
    if (id.endsWith('/PreferencesContext')) return { useVisualPreferences: () => ({ palette: {} }) };
    if (id.endsWith('/Disclosure')) return { Disclosure: (props: { title: string; description?: string; expanded?: boolean; defaultExpanded?: boolean; children: unknown; onExpandedChange?: (open: boolean) => void }) => {
      const open = props.expanded ?? props.defaultExpanded ?? false;
      disclosures.set(props.title, open);
      summaries.set(props.title, props.description);
      buttons.set(props.title, { onPress: () => props.onExpandedChange?.(!open) });
      return open ? props.children : null;
    } };
    if (id.endsWith('/TextField')) return { TextField: 'field' };
    if (id.endsWith('/SectionCard')) return { SectionCard: (props: { headerAction: unknown; children: unknown }) => [props.headerAction, props.children] };
    if (id.endsWith('/ActionButton')) return { ActionButton: 'button' };
    if (id === '../editorDelimitedRows') return rows;
    if (id === './GuideChoiceField') return loadComponent('GuideChoiceField');
    if (id === '../weddingGuideFields') return guideFields;
    if (id.endsWith('/contracts/weddingGuide')) return guide;
    if (id.endsWith('/contracts/weddingCopy')) return weddingCopy;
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
assert.match(fields.get('인사말')?.helperText ?? '', /예시 문구가 자동 입력/);
assert.equal(fields.get('인사말')?.value, '');
assert.ok(actions.has('계좌번호 입력'), '인사말 상단에서 계좌번호 입력으로 이동할 수 있어야 합니다.');
assert.ok(!actions.has('이 항목 삭제'), '빈 입력칸에는 삭제 버튼을 표시하지 않습니다.');
for (const side of ['신랑측', '신부측']) {
  const number = fields.get(side + ' 계좌 1번째 계좌번호');
  assert.equal(typeof fields.get(side + ' 계좌 1번째 은행')?.nextInput, 'function');
  assert.equal(typeof number?.nextInput, 'function');
  assert.equal(fields.get(side + ' 계좌 1번째 예금주')?.nextInput, undefined);
  assert.equal(number?.keyboardType, 'number-pad', side + ' 첫 계좌번호는 펼치기나 추가 없이 보여야 합니다.');
}
assert.deepEqual(form.groomAccounts, []);
assert.deepEqual(form.brideAccounts, []);
fields.get('신부측 계좌 1번째 계좌번호')!.onChangeText('001-234');
assert.equal(rows.validateEditorRows(form.brideAccounts), 1);
renderStep();
assert.ok(actions.has('이 항목 삭제'));
assert.ok(actions.has('계좌 수정'));
fields.get('신부측 계좌 1번째 은행')!.onChangeText('가상은행');
renderStep();
fields.get('신부측 계좌 1번째 예금주')!.onChangeText('신부');
assert.deepEqual(readAccountItems(form.brideAccounts), [{ bank: '가상은행', accountNumber: '001-234', accountHolder: '신부' }]);
assert.deepEqual(form.groomAccounts, []);

const { WeddingGuideEditor } = loadComponent('WeddingGuideEditor') as typeof import('../apps/mobile/src/features/manage/components/WeddingGuideEditor');
type Guides = { venueGuide: guide.GuideRow[]; wreathGuide: guide.GuideRow[] };
let current: Guides = { venueGuide: [], wreathGuide: [] };
let writes = 0;
let previews = 0;
function renderGuide(error?: { field: keyof Guides; row: number; column: number }) {
  fields.clear();
  buttons.clear();
  disclosures.clear();
  owner = 'WeddingGuideEditor';
  hook = 0;
  render(WeddingGuideEditor({
    form: current, rowError: error, onPreviewDraft: () => previews++,
    onUpdateField: (key, value) => { writes++; current = { ...current, [key]: value }; },
  }));
}
function tap(name: string) {
  const button = buttons.get(name); // Invoke the accessible control, never its underlying form updater.
  assert.ok(button?.onPress && !button.disabled, 'Missing active control ' + name);
  button.onPress();
  renderGuide();
}
function enter(label: string, text: string) {
  const field = fields.get(label);
  assert.ok(field, 'Missing field ' + label);
  field.onChangeText(text);
  renderGuide();
}
function checkWreathButtons(selected?: string) {
  assert.equal(buttons.get('직접 작성')?.accessibilityState?.selected, selected === '직접 작성');
  for (const title of ['화환을 받지 않습니다', '화환을 받습니다']) {
    const button = buttons.get(title);
    assert.ok(button, '화환 선택 문구가 바뀌었습니다. ' + title);
    assert.equal(button.accessibilityState?.selected, selected === title);
    assert.equal(button.fullWidth, true, title + ' 버튼은 한 행을 모두 사용해야 합니다.');
    assert.equal(button.labelStyle?.width, '100%', title + ' 문구는 버튼의 안쪽 폭을 모두 사용해야 합니다.');
  }
}
state.clear();
renderGuide();
assert.deepEqual([...disclosures], [['주차 안내', false], ['대중교통 안내', false], ['화환 안내', false]]);
assert.equal(fields.size, 0);
assert.ok(buttons.has('기타 안내 추가'));
tap('주차 안내');
assert.ok(fields.has('주차 방법'));
assert.equal(writes, 0, '안내를 여는 것만으로 입력값을 변경하지 않습니다.');
enter('주차 방법', '지하 주차장 이용');
assert.equal(current.venueGuide[0].content, '지하 주차장 이용');
enter('주차 방법', '');
assert.ok(!fields.has('주차장명'));
assert.ok(!fields.has('복사할 주차장 주소'));
for (const name of ['1시간', '1시간 30분', '2시간', '3시간', '직접 입력']) assert.ok(buttons.has(name));
assert.equal(writes, 2, '직접 입력과 지우기만 한 번씩 반영합니다.');
assert.deepEqual(current.venueGuide, []);
tap('1시간 30분');
assert.equal(buttons.get('1시간 30분')?.accessibilityState?.selected, true);
enter('등록 방법', '연회장 입구에서 등록');
assert.equal(current.venueGuide[0].content, '무료 주차 시간: 1시간 30분\n등록 방법: 연회장 입구에서 등록');
tap('2시간');
assert.equal(current.venueGuide[0].content, '무료 주차 시간: 1시간 30분\n등록 방법: 연회장 입구에서 등록');
tap('취소');
tap('직접 입력');
assert.equal(fields.get('무료 주차 시간')?.value, '1시간 30분');
enter('무료 주차 시간', '90분');
tap('1시간');
tap('시간 적용');
assert.equal(current.venueGuide[0].content, '무료 주차 시간: 1시간\n등록 방법: 연회장 입구에서 등록');
tap('외부 주차장 안내 추가');
for (const label of ['주차장명', '가까운 주차구역', '이동 시간', '도보 이동', '복사할 주차장 주소']) assert.ok(fields.has(label));
enter('주차장명', '가상 공영주차장');
enter('복사할 주차장 주소', '서울 가상구 가상로 10');
tap('외부 주차장 안내');
tap('주차 안내');
assert.match(summaries.get('주차 안내') ?? '', /무료 1시간 · 외부 주차장 1곳/);
tap('주차 안내');
assert.equal(guide.parkingAddress(current.venueGuide[2]), '서울 가상구 가상로 10');
tap('대중교통 안내');
enter('지하철', '3번 출구\n직진');
enter('버스', '1번 승강장');
tap('기타 안내 추가');
assert.ok(!buttons.has('기타 안내 추가'), 'Public transport and extra rows share the existing limit');
enter('기타 안내 1번째 제목', '셔틀버스');
enter('기타 안내 1번째 내용', '정각에 출발');
assert.deepEqual(Array.from(current.venueGuide.slice(-3), r => r.title), ['지하철', '버스', '셔틀버스']);
tap('화환 안내');
checkWreathButtons();
tap('화환을 받지 않습니다');
checkWreathButtons('화환을 받지 않습니다');
assert.equal(current.wreathGuide[0].content, '축하의 마음만 감사히 받겠습니다.\n화환은 정중히 사양합니다.');
assert.equal(fields.get('화환 접수 안내')?.value, current.wreathGuide[0].content);
enter('화환 접수 안내', '두 분의 축하만 감사히 받겠습니다.');
const savedText = JSON.stringify(current);
tap('화환을 받습니다');
checkWreathButtons('직접 작성');
assert.equal(JSON.stringify(current), savedText);
tap('취소');
checkWreathButtons('직접 작성');
tap('직접 작성');
assert.equal(JSON.stringify(current), savedText);
tap('청첩장 미리보기');
assert.equal(previews, 1);
assert.equal(JSON.stringify(current), savedText);
tap('화환을 받습니다');
tap('문구 적용');
checkWreathButtons('화환을 받습니다');
tap('화환 안내');
tap('화환 안내');
checkWreathButtons('화환을 받습니다');
assert.equal(current.wreathGuide[0].content, '보내주시는 축하 화환은 감사히 받겠습니다.');
assert.notEqual(JSON.stringify(current), savedText);

// Reopen older invitations. Editing an unrelated field never changes their rows.
const legacy: Guides = {
  venueGuide: [
    { title: '주차', content: '  주차 A | B\r\n\r\n기둥 17번  ' },
    { title: '주차권 안내', content: '기존 등록 안내 2시간' },
    { title: '지하철', content: '종전 문구' },
    { title: '버스', content: '마을버스' },
    { title: '교통', content: '' },
  ],
  wreathGuide: [{ title: '화환 안내', content: '기존 화환 문구입니다.\n\n1층 | 2층' }],
};
state.clear();
writes = 0;
current = structuredClone(legacy);
renderGuide();
tap('주차 안내');
tap('주차 항목별 입력으로 전환');
assert.ok(buttons.has('항목별 입력 적용'));
tap('취소');
tap('대중교통 안내');
tap('화환 안내');
tap('화환을 받지 않습니다');
tap('취소');
tap('청첩장 미리보기');
assert.equal(writes, 0);
assert.deepEqual(current, legacy);
enter('지하철', '7번 출구');
assert.deepEqual(structuredClone(current), { ...legacy, venueGuide: legacy.venueGuide.map((r, i) => i === 2 ? { ...r, content: '7번 출구' } : r) });
state.clear();
current = { venueGuide: [], wreathGuide: [] };
renderGuide();
tap('화환 안내');
tap('직접 작성');
assert.deepEqual(current.wreathGuide, []);
enter('화환 접수 안내', '직접 작성한 원문');
assert.deepEqual(structuredClone(current.wreathGuide), [{ title: '화환 안내', content: '직접 작성한 원문' }]);

// Preserve interleaved rows and focus the right group on a validation error.
state.clear();
current = {
  venueGuide: [
    { title: '지하철', content: 'A' },
    { title: '주차 안내', content: '지하 1층' },
    { title: '지하철', content: '' },
    { title: '기타', content: 'B' },
  ],
  wreathGuide: [],
};
renderGuide({ field: 'venueGuide', row: 2, column: 1 });
assert.equal(disclosures.get('대중교통 안내'), true);
assert.equal(disclosures.get('주차 안내'), false);
assert.ok(!fields.has('지하철'));
assert.equal(fields.get('기존 교통 안내 1번째 내용')?.value, 'A');
enter('기존 교통 안내 2번째 내용', 'C');
assert.deepEqual(Array.from(current.venueGuide, item => item.content), ['A', '지하 1층', 'C', 'B']);
enter('기타 안내 1번째 제목', '버스');
assert.equal(fields.get('기타 안내 1번째 제목')?.value, '버스');
enter('기타 안내 1번째 내용', 'D');
assert.deepEqual(Array.from(current.venueGuide, item => item.content), ['A', '지하 1층', 'C', 'D']);
tap('이 항목 삭제');
assert.deepEqual(Array.from(current.venueGuide, item => item.content), ['A', '지하 1층', 'C']);
assert.ok(buttons.has('기타 안내 추가'));

console.log('모바일 교통·방문 안내 선택, 취소, 미리보기와 기존 원문 보존 검증 통과');
