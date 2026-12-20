import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  framePhoto, movePhoto, resolveLoadedPhotoSize, updatePhotoSettings, gridTarget, photoWithFit,
} from '../apps/mobile/src/features/manage/photoControls';
import { fitPhotoWidth, getPhotoGuides, resolvePhotoGuide } from '../apps/mobile/src/features/manage/photoGuides';
import { PHOTO_ASPECTS, resolvePhotoCrop, withPhotoAspect } from '../src/contracts/weddingPhoto.ts';

// Reproduce the alternating Android decoder sizes from the 320dp magazine thumbnail.
const portrait = { uri: 'cover-a', width: 225, height: 337 };
const rounded = { width: 225, height: 338 };
assert.deepEqual(resolveLoadedPhotoSize(null, portrait.uri, portrait), portrait);
assert.equal(resolveLoadedPhotoSize(portrait, portrait.uri, rounded), portrait);
assert.equal(resolveLoadedPhotoSize({ ...rounded, uri: portrait.uri }, portrait.uri, portrait)?.height, 338);
assert.deepEqual(resolveLoadedPhotoSize(portrait, 'cover-b', rounded), { ...rounded, uri: 'cover-b' });
const landscape = { width: 338, height: 225 };
assert.deepEqual(resolveLoadedPhotoSize(portrait, portrait.uri, landscape), { ...landscape, uri: portrait.uri });
assert.equal(resolveLoadedPhotoSize(portrait, portrait.uri, { width: 0, height: 0 }), portrait);

const square = { width: 800, height: 800 };
const frame = { width: 250, height: 400 };
const centered = { x: 50, y: 50, fit: 'cover', zoom: 1 } as const;
const full = { ...centered, fit: 'contain' } as const;
const start = { x: 125, y: 200, distance: 0 };
assert.deepEqual(framePhoto(square, frame, centered), { width: 400, height: 400, left: -75, top: 0 });
assert.deepEqual(framePhoto(square, frame, full), { width: 250, height: 250, left: 0, top: 75 });
const arch = framePhoto(square, frame, full, 'top');
const reversed = framePhoto(square, frame, full, 'bottom');
assert.equal(arch.width, 225);
assert.equal(arch.top + reversed.top + arch.height, frame.height);
assert.ok(arch.top > reversed.top);
const right = movePhoto(square, frame, centered, start, { ...start, x: 300 });
assert.equal(right.x, 0);
assert.equal(right.y, 50);
const pinch = movePhoto(square, frame, centered, { ...start, distance: 20 }, { ...start, distance: 40 });
assert.deepEqual(pinch, { ...centered, zoom: 2 });
const original = { ...centered, aspect: 'original', originalRatio: 1.6 } as const;
const reframed = movePhoto(square, frame, original, { ...start, distance: 20 }, { ...start, distance: 40 });
assert.deepEqual(reframed, { ...original, zoom: 2 }, 'Pinching must keep the original image ratio');
assert.deepEqual(photoWithFit(reframed, 'contain'), { ...original, fit: 'contain' });
assert.deepEqual(photoWithFit(reframed, 'cover'), reframed, 'Filling again restores the previous zoom');
const maxZoom = movePhoto(square, frame, centered, { ...start, distance: 20 }, { ...start, distance: 400 });
assert.equal(maxZoom.zoom, 3);
assert.deepEqual(movePhoto(square, frame, full, start, { ...start, x: 300 }), full);
const edge = framePhoto(square, frame, { ...centered, zoom: 2, x: 100, y: 100 });
assert.equal(edge.left + edge.width, frame.width);
assert.equal(edge.top + edge.height, frame.height);
const saved = { common: centered, byDesign: { simple: full, magazine: right } };
const edited = updatePhotoSettings(saved, 'magazine', false, pinch);
assert.deepEqual(edited, { common: centered, byDesign: { simple: full, magazine: pinch } });
assert.deepEqual(updatePhotoSettings(saved, 'magazine', true, pinch), {
  common: pinch, byDesign: { simple: full },
});
assert.equal(saved.byDesign.magazine, right);
assert.equal(gridTarget(0, 201, 102, 100, 3, 6), 5);
assert.equal(gridTarget(3, -1000, 2000, 100, 3, 5), 3);
assert.equal(gridTarget(5, 0, -100, 100, 3, 6), 2);
const folder = 'apps/mobile/src/features/manage/components/steps/';
const step = readFileSync(folder + 'ImagesEditorStep.tsx', 'utf8');
assert.match(step, /delayLongPress=\{500\}/);
assert.match(step, /onLongPress=/);
assert.match(step, /사진 맞추기/);
assert.match(step, /onRetryUpload/);
assert.match(step, /onReorderGallery/);
const dialog = readFileSync(folder + 'PhotoAdjustDialog.tsx', 'utf8');
const photoFrame = readFileSync(folder + 'PhotoFrame.tsx', 'utf8');
assert.match(dialog, /guide\.label/, 'Show the current image position and ratio while fitting a photo');
assert.match(dialog, /<Disclosure[^>]+title="위치 미세 조정"/, 'Keep directional buttons tucked away on open');
assert.match(dialog, /<Disclosure[^>]+inlineActions/, 'Expanding directions must not resize the photo or move Apply');
assert.match(dialog, /accessibilityLabel="크기와 위치 초기화"/);
assert.ok(dialog.indexOf('공통 적용') > dialog.indexOf('</ScrollView>'),
  'Keep Apply outside scrolling controls on short displays');
assert.match(dialog, /disabled=\{!ready\}/, 'Wait until the original image dimensions are available');
assert.match(photoFrame, /interactive && <FramingGrid/, 'Only draw guides while cropping');
assert.match(step, /guide=\{guides\?\.gallery\[index\]\}/);
assert.match(dialog, /PHOTO_ASPECTS/);
assert.match(dialog, /onReady=\{setOriginalRatio\}/);
assert.match(dialog, /resolvePhotoGuide\(designGuide, crop\)/);
assert.match(dialog, /사진 비율/);
assert.match(photoFrame, /getPhotoAspectRatio\(crop\)/);
assert.match(step, /resolvePhotoGuide\(guides\.cover, coverCrop\)/);

const photos = (count: number) => ({
  galleryImages: Array.from({ length: count }, (_, i) => 'image-' + i),
  galleryImageThumbnailUrls: [] as string[], coverImageUrl: 'cover',
});
const covers = { simple: 4 / 5, hanji: 3 / 2, swiss: 4 / 3, magazine: 5 / 8, garden: .81, postcard: 1.02 };
const customRatios = { original: 1.6, '1:1': 1, '3:4': .75, '4:5': .8, '9:16': 9 / 16, '4:3': 4 / 3, '16:9': 16 / 9 };
assert.deepEqual(PHOTO_ASPECTS, Object.keys(customRatios));
for (const design of Object.keys(covers) as (keyof typeof covers)[]) {
  const guides = getPhotoGuides(design, photos(8), 390);
  for (const base of [guides.cover, guides.gallery[0], guides.gallery[7]]) {
    for (const aspect of PHOTO_ASPECTS) {
      const crop = withPhotoAspect(pinch, aspect, 1.6);
      const preview = resolvePhotoGuide(base, crop);
      assert.equal(preview.ratio, customRatios[aspect]);
      assert.ok(preview.label.includes(aspect === 'original' ? '원본' : aspect));
      assert.equal(preview.arch, false);
      assert.equal(crop.zoom, pinch.zoom);
      const settings = updatePhotoSettings({ common: centered }, design, false, crop);
      assert.deepEqual(resolvePhotoGuide(base, resolvePhotoCrop(settings, design)), preview);
      const shared = updatePhotoSettings(settings, design, true, photoWithFit(crop, 'contain'));
      assert.deepEqual(resolvePhotoGuide(base, resolvePhotoCrop(shared, design)), preview);
      assert.equal(shared.common?.fit, 'contain');
      assert.equal(shared.byDesign, undefined);
      assert.deepEqual(resolvePhotoGuide(base, withPhotoAspect(crop, undefined)), base);
      const w = fitPhotoWidth({ width: 280, height: 145 }, preview.ratio);
      assert.ok(w > 0 && w <= 280 && w / preview.ratio <= 145.01);
    }
  }
  for (const width of [320, 390, 430, 768]) {
    const { cover, gallery } = getPhotoGuides(design, photos(18), width);
    assert.equal(cover.ratio, covers[design]);
    assert.equal(gallery.length, 18);
    for (const guide of [cover, ...gallery]) {
      assert.match(guide.label, /\d+:\d+/);
      for (const available of [{ width: 285, height: 145 }, { width: 768, height: 910 }]) {
        const w = fitPhotoWidth(available, guide.ratio);
        assert.ok(w > 0 && w <= Math.min(available.width, 430));
        assert.ok(w / guide.ratio <= Math.min(available.height, 320) + .01);
      }
    }
  }
}
const ratios = (design: keyof typeof covers, n: number) =>
  getPhotoGuides(design, photos(n), 390).gallery.map(guide => guide.ratio);
assert.deepEqual(ratios('simple', 3), [.8, .8, .8]);
// At 430px the hanji grid leaves 22px gutters and 4px margins on both sides.
assert.equal(getPhotoGuides('hanji', photos(1), 430).gallery[0].ratio, 374 / (378 / 1.25 - 4));
assert.equal(getPhotoGuides('hanji', photos(2), 430).gallery[0].ratio, 179 / (183 / .955 - 4));
assert.deepEqual(ratios('magazine', 2), [1, 1]);
assert.deepEqual(ratios('magazine', 4), [1.45, 1, 1, 1]);
assert.deepEqual(ratios('garden', 2), [1, 1]);
assert.deepEqual(ratios('garden', 3), [1.13, 1, 1]);
assert.equal(getPhotoGuides('garden', photos(3), 390).gallery[0].arch, true);
assert.deepEqual(ratios('swiss', 1), [1.5]);
assert.deepEqual(ratios('swiss', 2), [1.55, 1.55]);
const swiss = ratios('swiss', 4);
assert.ok(swiss[0] > .64 && swiss[0] < .66);
assert.deepEqual(swiss.slice(1), [1.06, 1.83, 2.5]);
assert.deepEqual(ratios('swiss', 7).slice(3), [1, 1, 1, 1]);
const postcard = getPhotoGuides('postcard', {
  ...photos(6), galleryImages: ['cover', 'a', 'b', 'b', 'c', 'd'],
}, 390).gallery;
assert.equal(postcard[0].ratio, 1);
assert.ok(postcard[1].ratio > 1.3 && postcard[1].ratio < 1.5);
assert.ok(postcard[2].ratio < 1);
assert.equal(postcard[3].ratio, 1);
assert.match(postcard[3].label, /전체 사진/);
assert.ok(ratios('postcard', 2).every(ratio => ratio < 1));
assert.equal(fitPhotoWidth({ width: 0, height: 0 }, 1), 0);
for (const original of [{ width: 8000, height: 1200 }, { width: 1600, height: 9600 }]) {
  const fitted = framePhoto(original, frame, full);
  assert.ok(fitted.width <= frame.width && fitted.height <= frame.height);
}
console.log('Mobile cover framing, gesture limits, scope and gallery placement passed');
