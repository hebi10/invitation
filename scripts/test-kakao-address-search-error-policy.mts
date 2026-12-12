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
      useState: value => [value, next => { loading = next; }],
    };
    if (id.endsWith('/api')) return {
      fetchMobileKakaoAddressSearch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    };
    if (id.endsWith('/shared')) return { buildKakaoMapSearchUrl: address => 'map/' + address };
    throw new Error(id);
  },
});
const { handleSearchAddress } = hookModule.useAddressSearch({
  apiBaseUrl: 'https://example.test', address: 'A', editorSlug: 'first',
  setForm: update => { form = update(form); }, setNotice: message => notices.push(message),
});
const previous = handleSearchAddress('A');
form = { ...form, ceremonyAddress: 'B' };
invalidate();
const latest = handleSearchAddress('B');
requests[0].resolve({ addressName: 'A', latitude: 37, longitude: 127 });
await previous;
assert.equal(form.ceremonyAddress, 'B', '이전 검색 결과가 수정한 주소를 되돌리면 안 됩니다.');
assert.equal(loading, true, '이전 요청이 최신 검색의 대기 표시를 지우면 안 됩니다.');
assert.equal(notices.length, 0);
requests[1].resolve({ addressName: 'B 도로명', latitude: 36, longitude: 128 });
await latest;
assert.equal(form.ceremonyAddress, 'B 도로명');
assert.equal(form.kakaoLongitude, '128');
assert.equal(loading, false);
const older = handleSearchAddress('B 도로명');
const newer = handleSearchAddress('B 도로명');
requests[3].resolve({ addressName: 'B 도로명', latitude: 35, longitude: 129 });
await newer;
requests[2].resolve({ addressName: 'old', latitude: 33, longitude: 123 });
await older;
assert.equal(form.kakaoLongitude, '129');
const closed = handleSearchAddress('B 도로명');
invalidate();
requests[4].reject(new Error('이전 편집 화면 오류'));
await closed;
assert.equal(notices.length, 2);
assert.equal(loading, false);
console.log('주소 수정, 중복 요청, 역순 응답, 편집 종료 검증 통과');
