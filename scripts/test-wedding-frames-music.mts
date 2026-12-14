import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const cover = read('src/app/_components/public-invitations/wedding/WeddingCover.module.css');
const base = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const musicCss = read('src/components/media/BackgroundMusic.module.css');
const music = read('src/components/media/BackgroundMusic.tsx');
const wedding = read('src/app/_components/EventInvitationPage.tsx');
const sample = read('src/app/sample-invitation/SampleInvitation.tsx');
const sampleRoute = read('src/app/sample-invitation/page.tsx');

assert.match(cover, /\.hanji \.photoFrame\s*\{\s*aspect-ratio:\s*1.5;/);
assert.match(cover, /\.stamp \.photoFrame[^{]*\{[^}]*mask:/);
assert.match(base, /\.page\[data-design='hanji'\] \.opening::before\s*\{[^}]*border:\s*4px double/);
assert.match(base, /\.page\[data-design='postcard'\] \.imageWrapper\s*\{[^}]*transform: rotate/);
assert.match(musicCss, /@media \(min-width:\s*769px\)\s*\{\s*\.musicPlayer\.invitationAligned\s*\{[^}]*right:\s*max\(12px,\s*calc\(50vw - 228px\)\);/s);
assert.match(music, /alignToInvitation\?: boolean/);
assert.match(music, /alignToInvitation = false/);
assert.match(wedding, /<BackgroundMusic\s+alignToInvitation\s+autoPlay/s);
for (const path of [
  'src/app/_components/birthday/BirthdayInvitationPage.tsx',
  'src/app/_components/firstBirthday/FirstBirthdayInvitationPage.tsx',
]) {
  assert.doesNotMatch(read(path), /alignToInvitation/);
}
assert.match(sample, /theme = 'simple'/);
assert.match(sampleRoute, /isWeddingInvitationThemeKey\(selection\)/);
assert.match(sample, /demoComments=\{sampleWeddingComments\}/);
assert.doesNotMatch(sampleRoute, /firestore|\.setDoc\(|\.updateDoc\(/i);

console.log('P1 photo gallery, classic frame, and desktop wedding music static contracts passed.');
