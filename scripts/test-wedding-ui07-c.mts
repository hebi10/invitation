import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';

const read = (path: string) => readFileSync(path, 'utf8');
const wedding = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const weddingCSS = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const exportButton = read('src/app/_components/public-invitations/wedding/WeddingCalendarDownload.tsx');
const exportCSS = read('src/app/_components/public-invitations/wedding/WeddingCalendarDownload.module.css');
const calendar = read('src/app/_components/public-invitations/shared/PublicInvitationDateFeature.tsx');
const calendarCSS = read('src/app/_components/public-invitations/shared/PublicInvitationDateFeature.module.css');

assert.match(wedding, /contacts\.map\(\(contact, index\) =>/);
assert.match(wedding, /data-contact-group-start=\{index === 0 \|\| contacts\[index - 1\]\?\.side !== contact\.side/);
assert.match(wedding, /<span className=\{styles\.contactSide\}>\{contact\.side\}<\/span>/);
assert.match(wedding, /const contactSummary = \[\.\.\.new Set\(contacts\.map\(\(contact\) => contact\.side\)\)\]\.join\('·'\)/);
assert.match(wedding, /\{contacts\.length > 0 \? \(/);
assert.match(wedding, /<details[\s\S]*?data-wedding-section="contact"/);
assert.match(wedding, /href=\{`tel:\$\{contact\.phone\}`\}/);
assert.match(wedding, /href=\{`sms:\$\{contact\.phone\}`\}/);
assert.match(wedding, /aria-label=\{`\$\{contact\.label\}에게 전화하기`\}/);
assert.match(wedding, /aria-label=\{`\$\{contact\.label\}에게 문자 보내기`\}/);
assert.match(wedding, /className=\{styles\.familyOrder\}/);
assert.match(wedding, /className=\{styles\.contactRole\}/);
for (const icon of ['phone', 'message-circle']) {
  const path = `/images/wedding-concepts/contact/${icon}.svg`;
  assert.ok(weddingCSS.includes(path));
  assert.match(read('public' + path), /<svg\s/);
}
assert.doesNotMatch(weddingCSS, /\[data-family-summary\][^{}]*\.summaryText\s*\{[^}]*clip-path/);

assert.match(exportButton, /useId\(\)/);
assert.match(exportButton, /aria-label="캘린더에 저장"/);
assert.match(exportButton, /aria-describedby=\{hintId\}/);
assert.match(exportButton, /일정 파일\(\.ics\) 다운로드/);
assert.match(exportButton, /buildWeddingCalendar\(props\)/);
assert.match(exportButton, /link\.download = 'wedding\.ics'/);
assert.match(wedding, /<WeddingCalendarDownload/);
for (const theme of themes) {
  const html = await renderWeddingSample(theme);
  const calendarSection = html.slice(html.indexOf('id="wedding-info"'), html.indexOf('id="wedding-location"'));
  assert.match(calendarSection, /data-public-invitation-feature="calendar-countdown"/);
  assert.match(calendarSection, /aria-current="date">17<\/span>/);
  assert.match(calendarSection, /aria-label="캘린더에 저장"/);
  assert.doesNotMatch(calendarSection, /<details/);
  assert.equal((html.match(/data-contact-group-start="true"/g) ?? []).length, 2);
  assert.equal((html.match(/href="tel:000-?0000-?0000"/g) ?? []).length, 3);
  assert.equal((html.match(/href="sms:000-?0000-?0000"/g) ?? []).length, 3);
  if (theme === 'hanji') {
    assert.ok(html.includes('혼주에게 전화하기'));
    assert.ok(html.indexOf('이정호에게 전화하기') < html.indexOf('이서준에게 전화하기'));
  }
}
assert.match(calendar, /mode = 'countdown'/);
assert.match(calendar, /model\.mode === 'calendar-countdown'/);
const postcardHeart = calendarCSS.match(/\.card\[data-calendar-design='postcard'\] \.eventDay::after\s*\{([^}]*)\}/)?.[1] ?? '';
const heartTop = Number(postcardHeart.match(/\btop:\s*([\d.]+)%/)?.[1]);
assert.ok(heartTop > 50 && heartTop < 60, '빈티지 엽서 하트가 두 자리 날짜 하단과 겹치거나 다음 주로 내려가지 않아야 합니다.');

for (const token of ['contactSide', 'contactActions a', 'min-height: 48px', 'data-contact-group-start',
  "data-wedding-section='ceremony'", 'min-height: 72px', 'baseCalendar',
  ':focus-visible', "data-design='simple'"]) {
  assert.ok(weddingCSS.includes(token), 'UI-07-C visual contract missing: ' + token);
}
assert.match(exportCSS, /\.buttonHint/);
assert.match(exportCSS, /\.buttonTitle/);
assert.doesNotMatch(exportButton, /\b(?:setDoc|updateDoc|deleteDoc|addDoc)\(/);

console.log('UI-07-C: family contact grouping, native disclosure, ICS/export semantics and six wedding calendars verified');
