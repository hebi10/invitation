import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';

const css = readFileSync('src/app/_components/public-invitations/wedding/WeddingBase.module.css', 'utf8');
const component = readFileSync('src/components/sections/Guestbook/GuestbookThemed.tsx', 'utf8');
const section = css.slice(css.indexOf(".page [data-wedding-section='guestbook'] .commentsGrid"));
for (const theme of themes) {
  const html = await renderWeddingSample(theme);
  const guestbook = html.slice(html.indexOf('id="wedding-guestbook"'));
  assert.match(guestbook, /샘플 방명록 · 작성한 글은 저장되지 않습니다/);
  assert.match(guestbook, /<article[^>]*>[\s\S]*?수민[\s\S]*?2026년 9월 9일[\s\S]*?함께 있을 때 가장 행복해 보이는 두 사람!/);
  assert.match(guestbook, /<p[^>]*white-space:pre-wrap[^>]*>함께 있을 때 가장 행복해 보이는 두 사람!/);
  assert.equal((guestbook.match(/<article/g) ?? []).length, 3, theme);
}

for (const selector of ['.commentsGrid', '.commentItem', '.commentHeader', '.commentAuthor', '.authorName', '.commentDate', '.commentMessage']) {
  assert.ok(section.includes("[data-wedding-section='guestbook'] " + selector), 'Missing scoped guestbook structure: ' + selector);
}
assert.match(section, /\.commentHeader\s*\{[^}]*display: flex;[^}]*justify-content: space-between;/s);
assert.match(section, /\.commentItem\s*\{[^}]*display: block;[^}]*background: var\(--paper-soft\);[^}]*border: 1px solid var\(--line\);/s);
assert.match(section, /\.commentMessage\s*\{[^}]*white-space: pre-line;[^}]*overflow-wrap: anywhere;/s);
assert.match(section, /\.commentDate\s*\{[^}]*font-variant-numeric: tabular-nums;/s);
assert.match(component, /<div className=\{styles\.commentHeader\}>/);
assert.match(component, /<span className=\{authorNameClassName\}>\{comment\.author\}<\/span>/);
assert.match(component, /\{formatDate\(comment\.createdAt\)\}/);
assert.match(component, /<p className=\{styles\.commentMessage\}[^>]*>\{comment\.message\}<\/p>/);
assert.match(component, /key=\{\x60\$\{comment\.collectionName/);
assert.match(component, /getCommentsPage\(/);
assert.match(component, /addComment\(/);
console.log('UI-09-01: guestbook information grouping and original data flow verified');
