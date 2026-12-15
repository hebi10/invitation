import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const cover = read('src/app/_components/public-invitations/wedding/WeddingCover.module.css');
const page = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const coverComponent = read('src/app/_components/public-invitations/wedding/WeddingCover.tsx');
const galleryComponent = read('src/app/_components/public-invitations/wedding/WeddingGallery.tsx');
const pageComponent = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');


assert.match(cover, /\.magazine \.photo \{ filter: grayscale\(1\)/);
assert.match(cover, /\.garden \.photoFrame \{[^}]*border-radius: 50%/);
assert.match(cover, /\.postmark \{[^}]*position: absolute/);
assert.match(cover, /\.hanji \.photoFrame \{ aspect-ratio: 1.5/);
assert.match(coverComponent, /resolvePhotoCrop\([\s\S]+x: cover\.focusX, y: cover\.focusY/);
assert.match(coverComponent, /style=\{photoStyle\(framing/);
assert.match(coverComponent, /loading="eager"/);
assert.match(galleryComponent, /<GalleryGridShared/);
assert.match(galleryComponent, /overviewIndices=\{overview\}/);
assert.match(galleryComponent, /getPostcardPhotoSequence/);
for (const feature of ['WeddingCalendarDownload', 'LocationMap', 'GiftInfoThemed', 'GuestbookThemed', 'WeddingGallery', 'WeddingCover']) {
  assert.match(pageComponent, new RegExp('<' + feature), feature + ' must remain available');
}
for (const design of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']) {
  assert.ok(page.includes("data-design='" + design + "'"));
}
console.log('Shared features and photo framing for all wedding designs passed');
