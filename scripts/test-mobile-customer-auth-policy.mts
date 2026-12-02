import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const repoRoot = process.cwd();
const routeFiles = [
  'src/app/api/mobile/billing/fulfill/route.ts',
  'src/app/api/mobile/client-editor/drafts/route.ts',
];

for (const relativePath of routeFiles) {
  const source = readFileSync(path.join(repoRoot, relativePath), 'utf8');

  assert.doesNotMatch(
    source,
    /from\s+['"]@\/server\/firebaseAdmin['"]/,
    `${relativePath} must not import Firebase Admin Auth directly.`
  );
  assert.doesNotMatch(
    source,
    /\.verifyIdToken\s*\(/,
    `${relativePath} must use customerApiAuth instead of verifying tokens directly.`
  );
  assert.match(
    source,
    /\bverifyCustomerRequest\s*\(/,
    `${relativePath} must verify Firebase customer tokens through customerApiAuth.`
  );
  assert.match(
    source,
    /Customer authentication is required\./,
    `${relativePath} must preserve the mobile authentication error message.`
  );
}

let forwardedPassword: unknown;
const loginRoute: { POST?: (request: Request) => Promise<Response> } = {};
const loginSource = readFileSync(path.join(repoRoot, 'src/app/api/mobile/auth/login/route.ts'), 'utf8');
runInNewContext(ts.transpileModule(loginSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports: loginRoute,
  process: { env: { NEXT_PUBLIC_FIREBASE_API_KEY: 'local-test-fixture' } },
  require(id: string) {
    if (id === 'next/server') return { NextResponse: Response };
    if (id === '@/server/requestRateLimit') {
      return { applyScopedRateLimit: async () => ({ allowed: true }), buildRateLimitHeaders: () => ({}) };
    }
    throw new Error(`Unexpected module: ${id}`);
  },
  async fetch(_url: string, init: { body: string }) {
    forwardedPassword = JSON.parse(init.body).password;
    return Response.json({ error: {} }, { status: 400 });
  },
});

assert.ok(loginRoute.POST);
const fixturePassword = ' local example password ';
await loginRoute.POST(new Request('https://invitation.test/api/mobile/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: 'local@example.test', password: fixturePassword }),
}));
assert.equal(forwardedPassword === fixturePassword, true, 'The mobile login route must preserve surrounding password whitespace');

const createScreen = readFileSync(path.join(repoRoot, 'apps/mobile/src/app/(tabs)/create.tsx'), 'utf8');
assert.match(createScreen, /<PaymentConfirmModal\s+visible=\{paymentVisible && canUseCheckout && recoveryStatus === 'none'\}/,
  'Creation payment requires verified email and a completed check for existing purchases');
assert.match(createScreen, /인증 상태 다시 확인/,
  'A customer who completes email verification outside the app must be able to recheck their account');
assert.doesNotMatch(createScreen, /고객 계정 로그인을 확인하지 못했습니다\. 입력 정보를 확인해 주세요\./,
  'A generic login error must not hide the actionable authentication error');

console.log('mobile customer auth policy checks passed');
