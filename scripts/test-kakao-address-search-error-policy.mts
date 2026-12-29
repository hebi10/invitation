import assert from 'node:assert/strict';
import fs from 'node:fs';

const routeSource = fs.readFileSync(
  'src/app/api/kakao/local/address-search/route.ts',
  'utf8'
);
const serviceSource = fs.readFileSync('src/services/kakaoLocalService.ts', 'utf8');

assert.equal(
  routeSource.includes("status: 503"),
  true,
  'missing Kakao REST API key should be reported as service unavailable'
);
assert.equal(
  routeSource.includes("status: 502"),
  true,
  'network-level Kakao address search failures should be reported as bad gateway'
);
assert.equal(
  serviceSource.includes("const KAKAO_REST_API_ERROR_KEYWORD = 'Kakao Local REST API'"),
  true,
  'client service should keep the Kakao REST API keyword used for browser SDK fallback'
);
assert.equal(
  serviceSource.includes("'주소 검색에 실패했습니다.'"),
  true,
  'client service should keep a readable Korean fallback error message'
);

console.log('kakao address search error policy checks passed');

// Drive the actual hook with deliberately delayed responses and a simulated editor cleanup.
const { default: ts } = await import('typescript');
const { runInNewContext } = await import('node:vm');
const source = fs.readFileSync('apps/mobile/src/features/manage/hooks/useAddressSearch.ts', 'utf8');
const hookModule = {};
let choices = [];
const requests = [];
const notices = [];
let loading = false;
let invalidate = () => {};
let form = { ceremonyAddress: 'A', kakaoMarkerTitle: '', venue: '' };
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports: hookModule,
  require(id) {
    if (id === 'react') return {
      useRef: value => ({ current: value }),
      useLayoutEffect: setup => { invalidate = setup(); },
      useCallback: fn => fn,
      useState: value => [value, next => { if (Array.isArray(value)) choices = next; else loading = next; }],
    };
    if (id.endsWith('/api')) return {
      fetchMobileKakaoAddressSearch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    };
    if (id.endsWith('/shared')) return { buildKakaoMapSearchUrl: address => 'map/' + address };
    throw new Error(id);
  },
});
const addressSearch = hookModule.useAddressSearch({
  apiBaseUrl: 'https://example.test', address: 'A', editorSlug: 'first',
  setForm: update => { form = update(form); }, setNotice: message => notices.push(message),
});
const { handleSearchAddress } = addressSearch;
// Exercise the production save callback even before React has rendered the loading state.
const screenPath = 'apps/mobile/src/features/screens/manage.tsx';
const screen = ts.createSourceFile(screenPath, fs.readFileSync(screenPath, 'utf8'), ts.ScriptTarget.Latest);
const component = screen.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'ManageScreen');
const save = component.body.statements.filter(ts.isVariableStatement)
  .flatMap(statement => statement.declarationList.declarations)
  .find(declaration => declaration.name.getText(screen) === 'handleSaveEditor');
let saved = 0;
let advanced = 0;
let allowSave = true;
const savingEditor = { current: false };
const saveEditor = runInNewContext(ts.transpileModule(`(${save.initializer.getText(screen)})`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText, {
  addressSearch, Keyboard: { dismiss() {} }, isEditorFinalizing: false, savingEditor,
  setNotice() {}, setIsEditorFinalizing() {}, setConfirmDiscard() {}, setSavedNextSteps() {},
  invitationForm: {
    persistForm: async () => { saved++; return allowSave; },
    closeEditorModal() {}, setEditorStepIndex() { advanced++; },
  },
  imageUpload: { failedUploads: [], finalizeTrackedUploads: async () => true },
  recovery: { clear() {} },
});
const previous = handleSearchAddress('A');
await saveEditor({ close: false, advance: true });
await saveEditor();
assert.equal(saved, 0, '주소 검색을 시작하자마자 다음 또는 저장을 눌러도 좌표 없이 저장하면 안 됩니다.');
assert.equal(advanced, 0);
form = { ...form, ceremonyAddress: 'B' };
invalidate();
const latest = handleSearchAddress('B');
requests[0].resolve({ addressName: 'A', latitude: 37, longitude: 127 });
await previous;
await saveEditor({ close: false });
assert.equal(saved, 0, '이전 응답이 최신 검색의 저장 제한을 해제하면 안 됩니다.');
assert.equal(form.ceremonyAddress, 'B', '이전 검색 결과가 수정한 주소를 되돌리면 안 됩니다.');
assert.equal(loading, true, '이전 요청이 최신 검색의 대기 표시를 지우면 안 됩니다.');
assert.equal(notices.length, 0);
requests[1].resolve({ addressName: 'B 도로명', latitude: 36, longitude: 128 });
await latest;
assert.equal(form.ceremonyAddress, 'B 도로명');
assert.equal(form.kakaoLongitude, '128');
assert.equal(form.kakaoMarkerTitle, '', '자동 지도 이름을 주소 검색 시점에 고정하지 않습니다.');
assert.equal(loading, false);
const firstSave = saveEditor({ close: false, advance: true });
const doubleTap = saveEditor({ close: false, advance: true });
assert.equal(await doubleTap, false, '두 번 눌러도 저장 요청은 한 건만 전송합니다.');
assert.equal(await firstSave, true);
assert.equal(saved, 1);
assert.equal(advanced, 1, '검색이 끝나면 다음 단계로 진행할 수 있어야 합니다.');
allowSave = false;
assert.equal(await saveEditor({ close: false, advance: true }), false);
assert.equal(advanced, 1, '저장 실패 시 현재 단계에 머뭅니다.');
assert.equal(savingEditor.current, false);
allowSave = true;
assert.equal(await saveEditor({ close: false, advance: true }), true);
assert.equal(advanced, 2, '다시 저장한 뒤에만 다음 단계로 이동합니다.');
assert.equal(saved, 3);
form = { ...form, kakaoMarkerTitle: '지정한 이름' };
const older = handleSearchAddress('B 도로명');
const newer = handleSearchAddress('B 도로명');
requests[3].resolve({ addressName: 'B 도로명', latitude: 35, longitude: 129 });
await newer;
requests[2].resolve({ addressName: 'old', latitude: 33, longitude: 123 });
await older;
assert.equal(form.kakaoLongitude, '129');
assert.equal(form.kakaoMarkerTitle, '지정한 이름', '직접 입력한 지도 이름은 검색 후에도 유지됩니다.');
const closed = handleSearchAddress('B 도로명');
invalidate();
requests[4].reject(new Error('이전 편집 화면 오류'));
await closed;
assert.equal(notices.length, 2);
assert.equal(loading, false);
const candidates = [
  { roadAddress: '중앙로 1', parcelAddress: '중앙동 1번지', addressName: '중앙로 1', latitude: 35, longitude: 127 },
  { roadAddress: '중앙로 2', parcelAddress: '중앙동 2번지', addressName: '중앙로 2', latitude: 37, longitude: 128 },
];
const search = handleSearchAddress('B 도로명');
requests[5].resolve({ ...candidates[0], candidates });
await search;
assert.equal(form.ceremonyAddress, 'B 도로명', '후보가 여러 개면 선택하기 전에 주소를 바꾸지 않습니다.');
assert.equal(choices[1].parcelAddress, '중앙동 2번지');
addressSearch.cancelSearch();
assert.equal(choices.length, 0);
assert.equal(form.ceremonyAddress, 'B 도로명');
form = { ...form, naverMapUrl: 'https://map.naver.com/p/entry/place/123' };
const retry = handleSearchAddress('B 도로명');
requests[6].resolve({ ...candidates[0], candidates });
await retry;
addressSearch.chooseAddress(choices[1]);
assert.equal(form.ceremonyAddress, '중앙로 2');
assert.equal(form.naverMapUrl, '', '새 주소에 이전 네이버 장소 링크를 연결하지 않음');
assert.equal(form.kakaoLongitude, '128');
assert.equal(choices.length, 0);
console.log('주소 수정, 중복 요청, 역순 응답, 편집 종료 및 후보 선택·취소 검증 통과');
