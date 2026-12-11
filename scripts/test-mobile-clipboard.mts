import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync(new URL(
  '../apps/mobile/src/lib/textTransfer.ts', import.meta.url,
), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function setupClipboard(copy: (value: string) => Promise<boolean>) {
  const shared: string[] = [];
  const exports: { copyTextWithFallback?: (value: string) => Promise<'clipboard' | 'share'> } = {};
  runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === 'expo-clipboard') return { setStringAsync: copy };
      if (name === 'react-native') return {
        Share: {
          async share(params: { message: string }) { shared.push(params.message); },
        },
      };
      throw new Error(`Unexpected test dependency ${name}`);
    },
  });
  assert.ok(exports.copyTextWithFallback);
  return { copyTextWithFallback: exports.copyTextWithFallback, shared };
}

const example = 'https://invite.msgnote.kr/test-invitation/';
const copied: string[] = [];
const clipboard = setupClipboard(async value => {
  copied.push(value);
  return true;
});
assert.equal(await clipboard.copyTextWithFallback(` ${example} `), 'clipboard');
assert.deepEqual(copied, [example]);
assert.deepEqual(clipboard.shared, []);

for (const copy of [async () => false, async () => { throw new Error('Clipboard unavailable'); }]) {
  const fallback = setupClipboard(copy);
  assert.equal(await fallback.copyTextWithFallback(example), 'share');
  assert.deepEqual(fallback.shared, [example]);
}

await assert.rejects(clipboard.copyTextWithFallback('  '), /Text is required/);
console.log('Mobile clipboard copy and share fallback passed');
