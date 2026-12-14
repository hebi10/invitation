import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';

const source = (path: string) => readFileSync(path, 'utf8');
const route = source('src/app/sample-invitation/page.tsx');
const sample = source('src/app/sample-invitation/SampleInvitation.tsx');
const base = source('src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const css = source('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const qa = source('scripts/qa-invitation-ui07-a07.py');
const workflow = source('.github/workflows/invitation-ui07-a07-qa.yml');

assert.match(route, /process\.env\.NODE_ENV !== 'production' && query\.qaUI07 === '1'/);
assert.match(route, /const qaUI07Case = qaUI07 &&/);
assert.match(route, /qaUI07Case=\{qaUI07Case\}/);

for (const variant of ['full', 'groom', 'bride', 'empty', 'long']) {
  assert.ok(sample.includes("'" + variant + "'"), 'Missing A-07 synthetic variant ' + variant);
  assert.ok(qa.includes('"' + variant + '"'), 'QA variant not exercised: ' + variant);
}
for (const theme of themes) {
  const empty = await renderWeddingSample(theme, { qaUI07Case: 'empty' });
  assert.doesNotMatch(empty, /data-wedding-section="(contact|gallery|transport|gift|guestbook)"/);
  assert.doesNotMatch(empty, /href="#wedding-(contact|gallery|accounts|guestbook)"/);
  assert.doesNotMatch(empty, /data-public-invitation-feature="calendar-countdown"/);
  assert.ok(empty.includes('aria-label="캘린더에 저장"'));
  const long = await renderWeddingSample(theme, { qaUI07Case: 'long' });
  assert.ok(long.includes('가상의 긴 예식장 이름과 복합문화공간 안내 구역'));
  for (const side of ['groom', 'bride']) {
    const single = await renderWeddingSample(theme, { qaUI07Case: side });
    assert.equal(single.includes('샘플 신랑 계좌번호 복사'), side === 'groom');
    assert.equal(single.includes('샘플 신부 계좌번호 복사'), side === 'bride');
    assert.equal((single.match(/data-contact-group-start="true"/g) ?? []).length, 1);
  }
}
assert.match(sample, /function withoutPhone\(/);
assert.match(sample, /function makeQAUI07State\(/);
assert.match(sample, /showCountdown: false/);
assert.match(sample, /showGuestbook: false/);
assert.match(sample, /galleryImageUrls: \[\]/);
assert.match(sample, /hasGiftAccounts: false/);
assert.match(sample, /giftInfo: undefined/);
assert.match(sample, /greetingMessage: longText/);
assert.doesNotMatch(sample, /(?:setDoc|updateDoc|deleteDoc|addDoc)\(/);

for (const section of ['invitation', 'contact', 'gallery', 'ceremony', 'schedule', 'transport', 'gift', 'guestbook']) {
  assert.ok(base.includes('data-wedding-section="' + section + '"'), 'Missing section ' + section);
}
assert.match(base, /<WeddingCalendarDownload/);
assert.match(base, /<LocationMap/);
assert.match(base, /<WeddingGallery/);
assert.match(base, /<GiftInfoThemed/);
assert.match(base, /<GuestbookThemed/);

assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
assert.match(css, /:focus-visible/);
assert.match(qa, /keyboard/);
assert.match(qa, /contrast/);
assert.match(qa, /zoom/);
assert.match(qa, /gallery/);
assert.match(qa, /horizontal_overflow/);
assert.match(workflow, /pull_request:/);
assert.match(workflow, /npm ci/);
assert.match(workflow, /playwright==1\.56\.0/);
assert.match(workflow, /upload-artifact@v4/);
assert.doesNotMatch(workflow, /firebase deploy|npm run deploy|eas submit/);

console.log('UI-07-A-07 development-only fixture, edge-case, a11y and CI contracts passed.');
