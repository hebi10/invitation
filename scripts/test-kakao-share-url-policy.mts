import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

import {
  buildKakaoShareImageCandidates,
  normalizeKakaoShareImageUrl,
} from '../src/app/_components/kakaoShareUtils.ts';

const origin = 'https://msgnote.kr';

assert.equal(
  normalizeKakaoShareImageUrl('/images/intro_romantic.png', origin),
  'https://msgnote.kr/images/intro_romantic.png'
);

assert.equal(
  normalizeKakaoShareImageUrl(
    'https://firebasestorage.googleapis.com/v0/b/invitation/o/image.jpg?alt=media',
    origin
  ),
  'https://firebasestorage.googleapis.com/v0/b/invitation/o/image.jpg?alt=media'
);

assert.equal(normalizeKakaoShareImageUrl('data:image/png;base64,abc', origin), '');
assert.equal(normalizeKakaoShareImageUrl('javascript:alert(1)', origin), '');
assert.equal(normalizeKakaoShareImageUrl('/images/intro_romantic.png', ''), '');

assert.deepEqual(
  buildKakaoShareImageCandidates(
    [
      '/images/intro_romantic.png',
      'https://msgnote.kr/images/intro_romantic.png',
      '',
      'data:image/png;base64,abc',
    ],
    origin
  ),
  ['https://msgnote.kr/images/intro_romantic.png']
);

// Mobile sendDefault validates both feed and text cards before opening KakaoTalk.
// Checking the desktop popup's form-action alone misses a blocked mobile request.
const config = ts.transpileModule(readFileSync('next.config.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const template = 'https://kapi.kakao.com/v2/api/kakaolink/talk/template/default';
for (const mode of ['production', 'development']) {
  const moduleExports: Record<string, unknown> = {};
  runInNewContext(config, { exports: moduleExports, process: { env: { NODE_ENV: mode } } });
  type Headers = { source: string; headers: { key: string; value: string }[] }[];
  const rules = await (moduleExports.default as { headers(): Promise<Headers> }).headers();
  const general = rules.find(rule => rule.source === '/:path*');
  const header = mode === 'production' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  const directives = general?.headers.find(h => h.key === header)?.value.split('; ') ?? [];
  const connect = directives.find(d => d.startsWith('connect-src '))?.split(' ') ?? [];
  assert.ok(connect.includes(template), `${mode}: 모바일 공유 기본 템플릿 검증 요청이 차단됩니다.`);
  assert.ok(!connect.some(source => ['*', 'https:', 'https://*.kakao.com', 'https://kapi.kakao.com'].includes(source)));
  assert.ok(directives.includes("form-action 'self' https://sharer.kakao.com"));
}

console.log('kakao share url policy checks passed');
