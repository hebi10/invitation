import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import type { NextConfig } from 'next';
import ts from 'typescript';

import {
  buildKakaoShareImageCandidates,
  normalizeKakaoShareImageUrl,
} from '../src/app/_components/kakaoShareUtils.ts';

const { unstable_getResponseFromNextConfig } = createRequire(import.meta.url)('next/experimental/testing/server') as
  typeof import('next/experimental/testing/server');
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
  const baseForm = "form-action 'self' https://sharer.kakao.com";
  assert.ok(directives.includes(baseForm));

  // Check effective headers after Next has applied all matching rules in order.
  const getPolicy = async (path: string) => {
    const response = await unstable_getResponseFromNextConfig({
      url: origin + path,
      nextConfig: moduleExports.default as NextConfig,
    });
    const policy = response.headers.get(header);
    assert.ok(policy, `${mode} ${path}: CSP header missing`);
    return policy;
  };
  const expected = directives.join('; ').replace(baseForm,
    baseForm + ' https://accounts.kakao.com/login/ https://accounts.kakao.com/talk_tms_auth/service/');
  for (const theme of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']) {
    for (const path of [`/wedding-couple/${theme}/`, `/mobile-share/couple-a/${theme}/`]) {
      assert.equal(await getPolicy(path), expected, mode + ' ' + path);
    }
  }
  for (const path of ['/', '/couple-a/birthday/', '/admin/hanji/', '/api/simple/', '/page-editor/hanji/',
    '/mobile-preview/couple-a/hanji/', '/mobile-draft-preview/simple/', '/experience/preview/couple-a/hanji/']) {
    assert.equal(await getPolicy(path), directives.join('; '), mode + ' ' + path);
  }
  for (const path of ['/sample-invitation/', '/wizard-preview/']) {
    const policy = await getPolicy(path);
    assert.ok(policy.includes("frame-ancestors 'self'"));
    assert.ok(!policy.includes('accounts.kakao.com'));
  }
}

console.log('kakao share url policy checks passed');
