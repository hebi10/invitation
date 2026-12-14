import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';

const read = (file: string) => readFileSync(file, 'utf8');
const wedding = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const css = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const gift = read('src/components/sections/GiftInfo/GiftInfoThemed.tsx');
const guestbook = read('src/components/sections/Guestbook/GuestbookThemed.tsx');
const route = read('src/app/sample-invitation/page.tsx');
const sample = read('src/app/sample-invitation/SampleInvitation.tsx');

for (const token of [
  '--ui07-section-gap', '--ui07-summary-min-height', '--ui07-details-content-gap',
  '--ui07-action-gap', '--ui07-panel-padding-inline', '--ui07-panel-border',
]) {
  assert.ok(css.includes(token), token + ' must be defined in the public wedding stylesheet');
}

assert.match(wedding, /const contactSummary = \[\.\.\.new Set\(contacts\.map\(\(contact\) => contact\.side\)\)\]\.join\('·'\)/);
assert.match(wedding, /<details[\s\S]*?data-wedding-section="contact"[\s\S]*?<summary className=\{styles\.disclosureSummary\}>[\s\S]*?styles\.summaryDescription\}>\{contactSummary\}/);
const actions = {
  simple: '축하 글 남기기', hanji: '축하 글 남기기', swiss: '축하 메시지 작성',
  magazine: '축하 메시지 남기기', garden: '축하 마음 남기기', postcard: '축하 편지 남기기',
};
for (const theme of themes) {
  const html = await renderWeddingSample(theme);
  const sections = Array.from(html.matchAll(/data-wedding-section="([^"]+)"/g), match => match[1]);
  assert.deepEqual(sections, ['invitation', 'contact', 'gallery', 'ceremony', 'schedule', 'transport', 'gift', 'guestbook'], theme);
  const travel = html.slice(html.indexOf('data-wedding-section="transport"'), html.indexOf('data-wedding-section="gift"'));
  assert.ok(travel.includes('건물 내 지하 주차장 2시간 무료'), theme);
  assert.equal(travel.includes('교통·방문 상세 내용 보기'), theme === 'simple');
  if (theme === 'simple') assert.match(travel, /지하철 · 주차 안내[\s\S]*?<details[^>]*><summary[^>]*>교통·방문 상세 내용 보기/);
  if (theme === 'hanji') assert.doesNotMatch(travel, /<details/);
  assert.match(html, /<details[^>]*><summary[^>]*>신랑측 마음 전하실 곳/);
  const book = html.slice(html.indexOf('id="wedding-guestbook"'));
  assert.ok(book.includes('>' + actions[theme] + '</summary>'), theme + ' guestbook action');
  const closed = book.slice(book.indexOf('<details'), book.indexOf('</details>'));
  assert.ok(closed.includes('<form'), theme + ' guestbook writer');
  assert.equal(closed.includes('<article'), theme !== 'simple', theme + ' guestbook reader');
  if (theme === 'postcard') {
    assert.equal((html.match(/data-postmark=/g) ?? []).length, 2);
    assert.equal((html.match(/ADMIT ONE/g) ?? []).length, 2);
  }
  if (theme === 'magazine') {
    assert.ok(html.includes('EDITORIAL CAPTURE'));
    assert.ok(html.includes('SATURDAY'));
  }
  assert.equal((html.match(/계좌번호 복사"/g) ?? []).length, 2);
}
assert.match(wedding, /<WeddingCalendarDownload/);
assert.match(wedding, /<LocationMap/);
assert.match(wedding, /<GiftInfoThemed/);
assert.match(wedding, /<GuestbookThemed/);

assert.match(css, /\.page \[data-wedding-section='transport'\] \.guideDisclosure \{[\s\S]*?background: var\(--paper-soft\)/);
assert.match(css, /\.page \[data-wedding-section='gift'\] \.accountsContainer \{[\s\S]*?border: var\(--ui07-panel-border\)/);
assert.match(css, /\.page\[data-design='simple'\] \[data-wedding-section='gift'\] \.accountsContainer/);
assert.match(css, /\.page \[data-wedding-section='transport'\] \.guideDisclosure\[open\] \.storedSection \{[\s\S]*?var\(--ui07-details-content-gap\)/);
assert.match(css, /\.page \.summaryDescription \{[\s\S]*?font-size: 14px;/);
assert.match(css, /\.page \[data-wedding-section='contact'\] > \.disclosureSummary::after/);
assert.match(css, /@media \(max-width: 359px\)[\s\S]*?--ui07-panel-padding-inline: 16px/);

assert.match(gift, /<details className=\{styles\.accountSection\}>/);
assert.match(gift, /<summary className=\{styles\.accountSummary\}>/);
assert.match(gift, /const handleCopy = async/);
assert.match(guestbook, /<details className=\{styles\.formDisclosure\}>/);
assert.match(guestbook, /<summary className=\{styles\.formSummary\}>축하 글 남기기<\/summary>/);
assert.match(guestbook, /<form className=\{styles\.form\} onSubmit=\{handleSubmit\}/);

assert.match(route, /process\.env\.NODE_ENV !== 'production' && query\.qaUI07 === '1'/);
assert.match(sample, /qaUI07 \? (?:qaState|makeQAUI07State\(qaUI07Case\)) : sampleState/);
assert.match(sample, /accountNumber: '000-000-000000'/);
assert.doesNotMatch(sample, /(?:setDoc|updateDoc|deleteDoc|addDoc)\(/);

console.log('Invitation UI-07-A-06 public section, data, native disclosure and QA fixture contracts passed.');
