import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire, register } from 'node:module';

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { default: GuestbookThemed } = await import('../src/components/sections/Guestbook/GuestbookThemed.tsx');
const props = { pageSlug: 'sample', styles: {}, title: '방명록', subtitle: '', statusColors: { success: '#333', error: '#933' } };
function render(status: 'pending' | 'error' | 'success', cached = false, hasMore = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
  const query = client.getQueryCache().build(client, { queryKey: ['guestbook-comments', 'sample', 'page', null] });
  query.setState({ status, error: status === 'error' ? new Error('offline') : null,
    data: status === 'success' || cached ? { comments: cached ? [{ id: 'one', author: '하객', message: '기존 축하 메시지\n두  번째 줄', createdAt: new Date(0), pageSlug: 'sample' }] : [], hasMore, nextCursor: hasMore ? 'next' : null } : undefined });
  const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(GuestbookThemed, props)));
  client.clear();
  return html;
}
assert.match(render('pending'), /방명록을 불러오는 중/);
assert.doesNotMatch(render('pending'), /첫 축하 메시지/);
assert.match(render('error'), /방명록을 불러오지 못했습니다/);
assert.match(render('error'), /다시 시도/);
assert.doesNotMatch(render('error'), /첫 축하 메시지/);
assert.match(render('success'), /첫 축하 메시지/);
assert.match(render('error', true), /기존 축하 메시지/);
assert.match(render('error', true), /방명록을 불러오지 못했습니다/);
assert.doesNotMatch(render('success', false, true), /첫 축하 메시지/);
assert.match(render('success', false, true), /다음 페이지를 확인/);

// Exercise the form's change/submit handlers before the asynchronous write settles.
const slots: unknown[] = [];
let cursor = 0;
const controls = {} as {
  input: React.InputHTMLAttributes<HTMLInputElement>;
  textarea: React.TextareaHTMLAttributes<HTMLTextAreaElement>;
  form: { onSubmit: (event: { preventDefault(): void }) => Promise<void> };
};
function jsx(type: string, attributes: object) {
  if (type === 'input' || type === 'textarea' || type === 'form') Object.assign(controls, { [type]: attributes });
}
const writes: { author: string; message: string }[] = [];
const screen = {} as { default: typeof GuestbookThemed };
const source = ts.transpileModule(readFileSync('src/components/sections/Guestbook/GuestbookThemed.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
runInNewContext(source, { exports: screen, require(id: string) {
  if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
  if (id === 'react') return {
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: unknown) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useEffect() {}, useId: () => 'test', useMemo: (create: () => unknown) => create(),
  };
  if (id === '@/lib/appQuery') return require('../src/lib/appQuery.ts');
  if (id === '@/components/icons') return {};
  if (id === '@tanstack/react-query') return { useQuery: () => ({}), useQueryClient: () => ({ invalidateQueries() {} }) };
  if (id === '@/services/commentService') return { addComment: async (input: typeof writes[number]) => {
    writes.push(input);
    if (writes.length === 1) throw new Error('offline');
  } };
  throw new Error('Unexpected module: ' + id);
} });
function renderForm() { cursor = 0; screen.default(props); }
const submit = () => controls.form.onSubmit({ preventDefault() {} });
renderForm();
controls.input.onChange!({ target: { value: '하객' } } as React.ChangeEvent<HTMLInputElement>);
controls.textarea.onChange!({ target: { value: '축하합니다.\n행복하세요.' } } as React.ChangeEvent<HTMLTextAreaElement>);
renderForm();
const pending = submit();
renderForm();
assert.equal(controls.input.disabled, true, 'The author cannot change during a write');
assert.equal(controls.textarea.disabled, true, 'A pending write must not discard a newly typed message');
await submit();
assert.equal(writes.length, 1, 'Repeated submit events must not publish twice');
await pending;
renderForm();
assert.equal(controls.input.disabled, false);
assert.equal(controls.textarea.disabled, false);
assert.equal(controls.input.value, '하객');
assert.equal(controls.textarea.value, '축하합니다.\n행복하세요.', 'A failed write keeps the draft');
await submit();
renderForm();
assert.equal(writes[1].message, '축하합니다.\n행복하세요.');
assert.equal(controls.input.value, '');
assert.equal(controls.textarea.value, '');
assert.match(render('success', true), /<p[^>]*white-space:pre-wrap[^>]*>기존 축하 메시지\n두  번째 줄<\/p>/);
console.log('guestbook query state tests passed');
