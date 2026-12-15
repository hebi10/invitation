import assert from 'node:assert/strict';
import { getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import { buildServerTrustedMobileInvitationPageConfigForSave as trust } from '../src/server/invitationContentSavePolicy.ts';
import { normalizePhotoLayout, resolvePhotoCrop, photoStyle } from '../src/contracts/weddingPhoto.ts';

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
console.log('모바일 사진 위치, 배율, 권한 경계, 저장 호환성 확인');
