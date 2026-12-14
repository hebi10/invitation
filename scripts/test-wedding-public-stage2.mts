import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wedding = readFileSync('src/app/_components/public-invitations/wedding/WeddingBase.tsx', 'utf8');
const css = readFileSync('src/app/_components/public-invitations/wedding/WeddingBase.module.css', 'utf8');
const gallery = readFileSync('src/app/_components/public-invitations/wedding/WeddingGallery.tsx', 'utf8');
const guestbook = readFileSync('src/components/sections/Guestbook/GuestbookThemed.tsx', 'utf8');
const closing = readFileSync('src/app/_components/WeddingClosing.tsx', 'utf8');

const header = wedding.match(/<nav className=\{styles\.quickLinks\}[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
const footer = wedding.match(/<nav className=\{styles\.returnLinks\}[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
const hrefs = (value: string) => [...value.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(hrefs(header), ['wedding-info', 'wedding-location', 'wedding-gallery']);
assert.deepEqual(hrefs(footer).slice(0, 2), ['wedding-info', 'wedding-location']);
assert.match(header, /state\.galleryImageUrls\.length > 0/);
for (const id of new Set([...hrefs(header), ...hrefs(footer)])) {
  assert.match(wedding, new RegExp('id="' + id + '"'), 'Missing wedding section for ' + id);
}
assert.match(wedding, /<WeddingCalendarDownload/);
assert.match(wedding, /<LocationMap/);
assert.match(wedding, /<GiftInfoThemed/);
assert.match(wedding, /<GuestbookThemed/);
assert.match(wedding, /<WeddingGallery/);
assert.ok(wedding.includes('href: `tel:${venuePhone}`'));
assert.match(guestbook, /const commentsPerPage = 5;/);
assert.match(guestbook, /onSubmit=\{handleSubmit\}/);
assert.match(guestbook, /const handleSubmit = async/);
assert.match(closing, /data-wedding-closing/);

assert.match(css, /\.page \.returnLinks a \{\s*min-height: 44px;/);
assert.match(css, /\.quickLinks a \{[^}]*min-height: 44px;/);
assert.match(css, /\.contactSection \.disclosureSummary/);
assert.match(gallery, /layout=\{overview \? 'grid' : 'carousel'\}/);
assert.match(gallery, /swiperVariant=\{overview \? undefined : 'simple'\}/);

console.log('Stage 2 wedding reading order, preserved features and spacing checks passed');
