import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  framePhoto, movePhoto, updatePhotoSettings, gridTarget,
} from '../apps/mobile/src/features/manage/photoControls';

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
console.log('Mobile cover framing, gesture limits, scope and gallery placement passed');
