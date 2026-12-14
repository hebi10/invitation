import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const read = (relativePath: string) =>
  readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

const sharedGallery = read('src/components/sections/Gallery/GalleryGridShared.tsx');
const weddingGallery = read('src/app/_components/public-invitations/wedding/WeddingGallery.tsx');
const registry = read('src/app/_components/themeRenderers/registry.ts');
const revealHook = read(
  'src/app/_components/public-invitations/wedding/useImmediateWeddingPageReveal.ts'
);
const samples = read('src/config/sampleInvitationDefaults.ts');
const activePages = [read('src/app/_components/public-invitations/wedding/WeddingBase.tsx')];
const cover = read('src/app/_components/public-invitations/wedding/WeddingCover.tsx');

assert.match(sharedGallery, /loading=["']lazy["']/);
assert.doesNotMatch(sharedGallery, /onLoadingComplete/);
assert.match(weddingGallery, /<GalleryGridShared/);
assert.doesNotMatch(weddingGallery, /preloadAllImages/);
assert.match(registry, /WEDDING_INVITATION_THEME_KEYS\.map/);
assert.match(registry, /createElement\(WeddingBase/);
for (const asset of ['hanji-knot', 'knot-divider', 'garden-eucalyptus', 'garden-canopy', 'rose-seal', 'sample-map']) {
  assert.ok(statSync('public/images/wedding-concepts/' + asset + '.webp').size < 300000, asset);
}

for (const page of activePages) {
  assert.match(cover, /loading="eager"/);
  assert.doesNotMatch(page, /minLoadTime|setTimeout|<WeddingLoader|<IntroScreen/);
  assert.match(page, /<WeddingGallery/);

  assert.match(page, /useImmediateWeddingPageReveal\(state\);/);
}

assert.match(revealHook, /setIsLoading\(false\);/);
assert.match(revealHook, /window\.requestAnimationFrame\(releasePageOverflow\)/);
assert.match(revealHook, /window\.cancelAnimationFrame\(frame\);/);
assert.doesNotMatch(revealHook, /setTimeout|minLoadTime/);
assert.match(samples, /\.webp/);
assert.ok(
  statSync(path.resolve(process.cwd(), 'public/images/sample-wedding-romantic.webp')).size <
    statSync(path.resolve(process.cwd(), 'public/images/sample-wedding-romantic.png')).size
);
assert.ok(
  statSync(path.resolve(process.cwd(), 'public/images/intro_romantic.webp')).size <
    statSync(path.resolve(process.cwd(), 'public/images/intro_romantic.png')).size
);

console.log('웨딩 테마 성능 계약 검증 통과');
