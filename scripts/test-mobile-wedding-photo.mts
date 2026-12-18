import assert from 'node:assert/strict';
import { getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import { buildServerTrustedMobileInvitationPageConfigForSave as trust } from '../src/server/invitationContentSavePolicy.ts';
import {
  normalizePhotoLayout, resolvePhotoCrop, photoStyle, PHOTO_ASPECTS, withPhotoAspect, getPhotoAspectRatio,
} from '../src/contracts/weddingPhoto.ts';

const original = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
const common = { x: 40, y: 60, zoom: 1.2, fit: 'cover' } as const;
const top = { x: 0, y: 15, zoom: 2, fit: 'cover' } as const;
const setting = { common, byDesign: { magazine: top } };
const layout = { cover: setting, gallery: [null, setting] };
assert.deepEqual(normalizePhotoLayout(layout), layout);
assert.deepEqual(resolvePhotoCrop(setting, 'magazine'), top);
assert.deepEqual(resolvePhotoCrop(setting, 'hanji'), common);
assert.deepEqual(resolvePhotoCrop(null, 'garden', top), top);
assert.deepEqual(normalizePhotoLayout({cover: {common:{x:-99,y:160,zoom:99,fit:'cover',url:'untrusted'}}}),
  {cover:{common:{x:0,y:100,zoom:3,fit:'cover'}}});
assert.deepEqual(normalizePhotoLayout({cover:{byDesign:{unknown:common, simple:{x:NaN}}}, random:true}), {});
assert.deepEqual(normalizePhotoLayout({cover:{common:{...top,fit:'contain'}}}),
  {cover:{common:{x:50,y:50,zoom:1,fit:'contain'}}});
assert.equal(photoStyle(top).transformOrigin, '0% 15%');
assert.equal(photoStyle(top).transform, 'scale(2)');
const base = { ...original, pageData: { ...original.pageData, galleryImages:['first','second'], weddingCover: {focusX:22,focusY:33,textPosition:'top' as const} } };
const saved = trust({...base, pageData:{...base.pageData, photoLayout:layout, weddingCover:undefined}}, base);
assert.deepEqual(saved.pageData?.weddingCover, base.pageData.weddingCover);
assert.deepEqual(saved.pageData?.photoLayout, layout);
assert.deepEqual(mergeInvitationPageSeed(null,saved)?.pageData?.photoLayout, layout);
assert.deepEqual(trust(base,saved).pageData?.photoLayout,layout);
assert.deepEqual(trust({...base,pageData:{...base.pageData,photoLayout:{}}},saved).pageData?.photoLayout,{});
assert.deepEqual(PHOTO_ASPECTS, ['original', '1:1', '3:4', '4:5', '9:16', '4:3', '16:9']);
assert.equal(getPhotoAspectRatio(common), undefined, 'Old crops inherit the design and position');
for (const aspect of PHOTO_ASPECTS) {
  const ratio = aspect === 'original' ? 4032 / 3024 : aspect.split(':').map(Number).reduce((a, b) => a / b);
  const framed = withPhotoAspect(common, aspect, 4032 / 3024);
  const full = withPhotoAspect({ x: 50, y: 50, fit: 'contain', zoom: 1 }, aspect, 4032 / 3024);
  assert.equal(getPhotoAspectRatio(framed), ratio);
  assert.equal(framed.originalRatio, aspect === 'original' ? ratio : undefined);
  assert.deepEqual(withPhotoAspect(framed, undefined), common);
  const next = { cover: { common: framed, byDesign: { magazine: top } }, gallery: [null, { common: full }] };
  const request = { ...base, pageData: { ...base.pageData, photoLayout: next } };
  const persisted = mergeInvitationPageSeed(null, trust(request, base))?.pageData?.photoLayout;
  assert.deepEqual(persisted, next, aspect);
  assert.deepEqual(resolvePhotoCrop(persisted?.cover, 'magazine'), top);
  assert.equal(getPhotoAspectRatio(resolvePhotoCrop(persisted?.gallery?.[1], 'swiss')), ratio);
}
for (const invalid of [0, -1, NaN, Infinity, 1e-60, 1e90, '3:4', undefined]) {
  const invalidCrop = { ...common, aspect: 'original', originalRatio: invalid };
  assert.deepEqual(normalizePhotoLayout({ cover: { common: invalidCrop } }), { cover: { common } });
}
assert.deepEqual(normalizePhotoLayout({ cover: { common: { ...common, aspect: '12:5', originalRatio: 2 } } }),
  { cover: { common } });
console.log('모바일 사진 위치, 배율, 권한 경계, 저장 호환성 확인');
