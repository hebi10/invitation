import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'postcss';
import { WEDDING_INVITATION_THEME_KEYS } from '../src/lib/invitationThemes.ts';

const css = readFileSync('src/app/_components/public-invitations/wedding/WeddingBase.module.css', 'utf8');
const component = readFileSync('src/components/sections/Guestbook/GuestbookThemed.tsx', 'utf8');
const sheet = parse(css);
const cards: string[] = [];
sheet.walkRules(rule => {
  if (rule.selector.includes("[data-wedding-section='guestbook']") &&
      /\.(?:commentsGrid|commentItem|commentMessage|authorName|commentDate)\b/.test(rule.selector)) {
    cards.push(rule.toString());
  }
});
const styles = cards.join('\n');
for (const name of ['commentsGrid', 'commentItem', 'commentMessage']) {
  assert.ok(styles.includes(`.page [data-wedding-section='guestbook'] .${name}`), name);
}
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const palette = new Set<string>();
  sheet.walkRules(`.page[data-design='${theme}']`, rule => {
    rule.walkDecls(declaration => { palette.add(declaration.prop); });
  });
  for (const token of ['--paper', '--paper-soft', '--ink', '--muted', '--line']) {
    assert.ok(palette.has(token), `${theme} guestbook color: ${token}`);
  }
}
for (const role of ['--paper', '--paper-soft', '--ink', '--muted', '--accent', '--line']) {
  assert.ok(css.includes(role), 'Must inherit existing wedding palette token: ' + role);
}
assert.ok(styles.includes('background: var(--paper)'), 'neutral card surfaces');
assert.ok(styles.includes('background: var(--paper-soft)'), 'warm card surfaces');
assert.ok(styles.includes('border: 1px solid var(--line)'), 'palette borders');
assert.ok(styles.includes('color: var(--ink)'), 'message color');
assert.ok(styles.includes('color: var(--muted)'), 'timestamp color');
assert.ok(!/box-shadow\s*:|linear-gradient\s*\(|radial-gradient\s*\(/.test(styles),
  'Do not introduce shadows or gradients to message cards');
assert.match(css, /@media \(max-width: 359px\)\s*\{\s*\.page \[data-wedding-section='guestbook'\] \.commentItem/);
assert.match(component, /getCommentsPage\(/, 'Keep existing pagination fetch');
assert.match(component, /addComment\(/, 'Keep existing guestbook submission');
assert.match(component, /formatDate\(comment\.createdAt\)/);
console.log('UI-09-02: six token-driven guestbook cards and data flow verified');
