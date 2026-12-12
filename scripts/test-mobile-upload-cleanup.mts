import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanupMobileStagedImages } from '../src/server/mobileUploadCleanupService';
import { getMobileUploadVariantPaths, hashMobileUploadEditorSession } from '../src/server/mobileUploadCleanupPolicy';
import { normalizeEventSummaryRecord } from '../src/server/repositories/eventReadThroughDtos';

const slug = 'cleanup-fixture';
const eventId = 'event-cleanup';
const ownerUid = 'owner-fixture';
const sessionId = 'mobile-session-fixture';
const prefix = 'wedding-images/cleanup-fixture/';
const name = 'gallery-photo-1760000000000-abc123.webp';
const paths = [prefix + name, prefix + 'content-' + name, prefix + 'thumb-' + name];
assert.deepEqual(getMobileUploadVariantPaths(slug, paths[1], 'content'), paths);
assert.equal(getMobileUploadVariantPaths(slug, prefix + '../photo.webp', 'original'), null);
assert.equal(getMobileUploadVariantPaths(slug, prefix + 'foreign.webp', 'original'), null);
assert.notEqual(hashMobileUploadEditorSession(sessionId), sessionId);
const summary = normalizeEventSummaryRecord(eventId, { slug, ownerUid, status: 'active' });
const input = { slug, eventId, ownerUid, sessionId, paths };
const records = paths.map((path, index) => ({
  path, generation: String(index + 100), pageSlug: slug,
  variant: ['original', 'content', 'thumbnail'][index],
  mobileEditorSessionHash: hashMobileUploadEditorSession(sessionId)!,
  uploadSessionId: 'upload-fixture',
}));
let content: unknown = { content: { metadata: { images: { wedding: '' } } } };
let memory: unknown = null;
let deleted: Array<[string, string]> = [];
let reads = 0;
let referencedOnSecondRead = false;
let owner = ownerUid;
const deps = {
  readRecord: async () => {
    reads++;
    return { summary: { ...summary, ownerUid: owner }, content: referencedOnSecondRead && reads % 2 === 0
      ? { content: { pageData: { galleryImages: ['/api/public/media/cleanup-fixture/content-' + name + '/'] } } }
      : content, blocked: false };
  },
  readMemory: async () => memory as Record<string, unknown> | null,
  inspect: async (path: string) => records.find(object => object.path === path) ?? null,
  remove: async (path: string, generation: string) => { deleted.push([path, generation]); },
};
const denied = (error: { status?: number }) => error.status === 409;
await assert.rejects(cleanupMobileStagedImages({ ...input, sessionId: '' }, deps), denied);
await assert.rejects(cleanupMobileStagedImages({ ...input, sessionId: 'other' }, deps), denied);
await assert.rejects(cleanupMobileStagedImages({ ...input, paths: [paths[0]] }, deps), denied);
await assert.rejects(cleanupMobileStagedImages({ ...input, paths: ['wedding-images/other/photo.webp'] }, deps), (error: { status?: number }) => error.status === 400);
for (const value of [
  paths[0],
  '/api/public/media/cleanup-fixture/content-' + name + '/',
  'https://firebasestorage.googleapis.com/v0/b/fixture/o/' + encodeURIComponent(paths[2]) + '?alt=media&token=fixture',
]) {
  content = { content: { metadata: { images: { wedding: value } } } };
  await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
}
content = { content: {} };
memory = { heroImage: { path: paths[2] } };
await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
memory = null;
owner = 'other-owner';
await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
owner = ownerUid;
records[0].mobileEditorSessionHash = '';
await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
records[0].mobileEditorSessionHash = hashMobileUploadEditorSession(sessionId)!;
records[1].uploadSessionId = 'legacy-mobile-upload';
await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
records[1].uploadSessionId = 'upload-fixture';
reads = 0;
referencedOnSecondRead = true;
await assert.rejects(cleanupMobileStagedImages(input, deps), denied);
referencedOnSecondRead = false;
await assert.rejects(cleanupMobileStagedImages(input, { ...deps, readMemory: async () => { throw new Error('offline'); } }));
assert.deepEqual(deleted, [], 'No denied or failed check may delete any object');
const result = await cleanupMobileStagedImages(input, deps);
assert.deepEqual(result.deletedPaths, paths);
assert.deepEqual(deleted, paths.map((path, index) => [path, String(index + 100)]));
deleted = [];
const retry = await cleanupMobileStagedImages(input, { ...deps, inspect: async () => null });
assert.deepEqual(retry.deletedPaths, []);
assert.deepEqual(retry.absentPaths, paths);
assert.deepEqual(deleted, []);
const route = readFileSync('src/app/api/mobile/client-editor/pages/[slug]/images/route.ts', 'utf8');
assert.match(route, /mobileEditorSessionId: access.mobileSession\?\.sessionId/);
assert.match(route, /await cleanupMobileStagedImages\(/);
assert.doesNotMatch(route, /bucket.file\(path\).delete/);
const upload = readFileSync('src/server/editableImageUploadService.ts', 'utf8');
assert.equal((upload.match(/\.\.\.\(mobileEditorSessionHash \? \{ mobileEditorSessionHash \} : \{\}\)/g) ?? []).length, 3);
console.log('Mobile staged upload session binding, reference guards and generation-pinned cleanup checks passed');

// Exercise the native hook against the cleanup service without a device or live bucket.
const { default: ts } = await import('typescript');
const { runInNewContext } = await import('node:vm');
const hook = {};
const source = readFileSync('apps/mobile/src/features/manage/hooks/useImageUpload.ts', 'utf8');
const staged = new Map();
const batches: number[] = [];
let uploadedCount = 0;
let interruptAt = 0;
let offline = false;
let form = { galleryImages: [], galleryImageThumbnailUrls: [] };
const gallery = Array.from({ length: 18 }, (_, i) => ({
  uri: 'file:///fixture-' + i + '.webp', width: 640, height: 480, fileSize: 4096, mimeType: 'image/webp',
}));
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports: hook, FormData,
  require(id) {
    if (id === 'react') return {
      useRef: value => ({ current: value }), useCallback: fn => fn, useState: value => [value, () => {}],
    };
    if (id === 'expo-image-picker') return { launchImageLibraryAsync: async () => ({ assets: gallery }) };
    if (id === 'expo-file-system/legacy') return {};
    if (id.endsWith('/shared')) return { buildUploadFileName: () => 'fixture.webp' };
    if (id.endsWith('/id')) return { createRandomSuffix: () => 'fixture' };
    if (id.endsWith('/nativeEditorMedia')) return { selectNativeUploadPreviewReference: image => image.previewUrl };
    if (id.endsWith('/api')) return {
      async uploadMobileInvitationImage() {
        const n = ++uploadedCount;
        if (n === interruptAt) throw new Error('interrupted');
        const group = getMobileUploadVariantPaths(slug, prefix + 'gallery-' + n + '-abc.webp', 'original')!;
        group.forEach((path, i) => staged.set(path, { ...records[i], path }));
        return { originalPath: group[0], path: group[1], thumbnailPath: group[2], url: group[1], thumbnailUrl: group[2] };
      },
      async deleteMobileInvitationImages(_base, _slug, _token, request) {
        batches.push(request.paths.length);
        if (offline && batches.length === 2) throw new Error('offline');
        await cleanupMobileStagedImages({ ...input, paths: request.paths }, {
          ...deps, inspect: async path => staged.get(path) ?? null, remove: async path => { staged.delete(path); },
        });
      },
    };
    throw new Error(id);
  },
});
const editor = hook.useImageUpload({
  dashboard: { page: { slug, features: { maxGalleryImages: gallery.length } } },
  session: { pageSlug: slug }, galleryPreviewItems: [], setForm: update => { form = update(form); }, setNotice() {},
});
await editor.handleUploadImage('gallery');
assert.equal(form.galleryImages.length, 18);
assert.equal(staged.size, 54);
offline = true;
assert.equal(await editor.discardTrackedUploads(), false);
assert.equal(staged.size, 15, 'Only the interrupted second batch should remain');
offline = false;
assert.equal(await editor.discardTrackedUploads(), true);
assert.equal(staged.size, 0, 'Retry must accept already removed variants');
form = { galleryImages: [], galleryImageThumbnailUrls: [] };
interruptAt = uploadedCount + 16;
await editor.handleUploadImage('gallery');
assert.equal(staged.size, 0, 'A failed upload must clean up the first 15 complete photos');
assert.equal(form.galleryImages.length, 0);
await editor.handleUploadImage('gallery');
assert.equal(form.galleryImages.length, 18);
assert.equal(new Set(form.galleryImages).size, 18, 'Retry must not duplicate gallery items');
const retained = form.galleryImages[0];
assert.equal(await editor.finalizeTrackedUploads({
  coverImageUrl: '', sharePreviewImageUrl: '', kakaoCardImageUrl: '', galleryImages: [retained],
}), true);
assert.equal(staged.size, 3);
assert.ok(staged.has(retained), 'A saved image and both related variants must remain');
assert.ok(batches.every(count => count > 0 && count <= 40 && count % 3 === 0));
console.log('18-photo discard, interrupted cleanup retry and partial upload rollback passed');
