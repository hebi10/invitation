import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';

const read = (path: string) => readFileSync(path, 'utf8');
const { default: WeddingGallery } = await import('../src/app/_components/public-invitations/wedding/WeddingGallery.tsx');
const shared = read('src/components/sections/Gallery/GalleryGridShared.tsx');
const swiper = read('src/components/sections/Gallery/WeddingGallerySwiper.tsx');
const styles = read('src/components/sections/Gallery/WeddingGallerySwiper.module.css');
const base = read('src/app/_components/public-invitations/wedding/WeddingBase.tsx');

const overviewSizes = { hanji: 4, swiss: 6, magazine: 3, garden: 4, postcard: 4 };
for (const theme of themes) {
  const images = Array.from({ length: 8 }, (_, index) => `/original-${index}.jpg`);
  const previewImages = images.map(src => src.replace('original', 'thumb'));
  const html = renderToStaticMarkup(React.createElement(WeddingGallery, {
    theme, images, previewImages, imageAltPrefix: '예식', styles: {},
  }));
  if (theme === 'simple') {
    assert.match(html, /aria-label="갤러리 사진 선택"/);
    assert.match(html, /aria-label="이전 사진"/);
    assert.match(html, /aria-label="다음 사진"/);
    assert.match(html, /aria-label="8장 중 1번째 사진"/);
  } else {
    assert.ok(html.includes(`data-photo-count="${overviewSizes[theme]}"`), theme);
    assert.equal((html.match(/번째 사진 크게 보기"/g) ?? []).length, overviewSizes[theme], theme);
    assert.match(html, /aria-label="전체 사진 8장 보기"/);
  }
  assert.ok(html.includes('thumb-0.jpg'), theme + ' should load the supplied thumbnail');
  for (const count of [0, 1, 2, 3, 4, 6, 18]) {
    const sample = await renderWeddingSample(theme, { qaR08GalleryCount: String(count) });
    const visible = theme === 'simple' ? count : Math.min(overviewSizes[theme], count);
    assert.equal((sample.match(/번째 사진 크게 보기"/g) ?? []).length, visible, `${theme} with ${count} photos`);
    assert.equal(sample.includes('data-wedding-section="gallery"'), count > 0);
    if (count < 2) assert.doesNotMatch(sample, /aria-label="(이전|다음) 사진"/);
    if (count > 1) {
      const label = theme === 'simple' ? `${count}장 중 1번째 사진` : `전체 사진 ${count}장 보기`;
      assert.ok(sample.includes(`aria-label="${label}"`), `${theme} exposes all ${count} images`);
    }
  }
}
assert.match(shared, /failedThumbnailImages\.has\(previewImage\) \? image : previewImage/);
assert.match(base, /images=\{state\.galleryImageUrls\}/);
assert.match(base, /previewImages=\{state\.galleryPreviewImageUrls\}/);
assert.match(shared, /<WeddingGallerySwiper/);
assert.match(shared, /useDialogLayer/);
assert.match(shared, /triggerRef\.current\.focus\(\)/);
assert.match(swiper, /allowTouchMove=\{count > 1\}/);
assert.match(swiper, /event\.key === 'ArrowRight'/);
assert.match(swiper, /onOpen\(imageIndex, event\.currentTarget\)/);
assert.match(swiper, /onSlideChange=\{\(swiper\) => setIndex\(swiper\.activeIndex\)\}/);
assert.match(shared, /prefers-reduced-motion: reduce/);
assert.match(shared, /reducedMotion=\{prefersReducedMotion\}/);
assert.match(swiper, /speed=\{reducedMotion \? 0/);
assert.match(swiper, /aria-live="polite"/);
assert.match(swiper, /onError=\{\(\) => setFailedImages/);
for (const kind of ['calendar', 'pin', 'photo']) {
  assert.ok(base.includes('<WeddingActionIcon kind="' + kind + '" />'), 'Quick link icon missing: ' + kind);
}
assert.match(base, /state\.galleryImageUrls\.length > 0 \? <a href="#wedding-gallery">/);
assert.match(swiper, /className=\{styles\.primary\}/);
assert.match(swiper, /data-gallery-navigation/);
assert.match(swiper, /aria-label="이전 사진"/);
assert.match(swiper, /aria-label="다음 사진"/);
assert.match(swiper, /role="status" aria-live="polite"/);
assert.match(styles, /\.gallery \.primary \.controls\s*\{/);
assert.match(styles, /\.gallery \.primary \.controls button\s*\{/);
assert.match(styles, /pointer-events: none;/);

console.log('UI-08-03: six gallery layouts, originals, preview fallback, modal and accessibility contracts verified');
