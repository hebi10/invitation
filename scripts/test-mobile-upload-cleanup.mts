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
const interrupted = new Set<number>();
let offline = false;
let changesSession = false;
let unmount = () => {};
const uploadedNames = [];
let form = { galleryImages: [], galleryImageThumbnailUrls: [] };
const gallery = Array.from({ length: 18 }, (_, i) => ({
  uri: 'file:///fixture-' + i + '.webp', width: 640, height: 480, fileSize: 4096, mimeType: 'image/webp',
}));
let selection = gallery;
let notice = '';
let launchError = '';
let permissionQueries = 0;
let documentCalls = 0;
let documentOptions;
let documentError = false;
let cancelDocument = false;
let expireOn = '';
const nativeModules = {
  'react-native': {
    Platform: { OS: 'android' },
    Image: { getSize: async uri => {
      assert.match(uri, /^file:\/\/\//);
      return { width: 640, height: 480 };
    } },
  },
  'expo-image-picker': {
    launchImageLibraryAsync: async () => {
      if (expireOn === 'launch') unmount();
      if (launchError) throw new Error(launchError);
      return { canceled: !selection.length, assets: selection };
    },
    getMediaLibraryPermissionsAsync: async () => {
      permissionQueries++;
      return { granted: true };
    },
  },
  'expo-document-picker': {
    getDocumentAsync: async options => {
      documentCalls++;
      documentOptions = options;
      if (expireOn === 'document') unmount();
      if (documentError) throw new Error('java.lang.ActivityNotFoundException');
      if (cancelDocument) return { canceled: true, assets: null };
      return { canceled: false, assets: selection.map(({ uri, mimeType, fileSize: size }) =>
        ({ uri, mimeType, size, name: uri.split('/').pop() })) };
    },
  },
};
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports: hook, FormData, Error,
  require(id) {
    if (id === 'react') return {
      useRef: value => ({ current: value }), useCallback: fn => fn, useState: value => [value, () => {}],
      useLayoutEffect: effect => { unmount = effect(); },
    };
    if (id in nativeModules) return nativeModules[id];
    if (id === '../pickEditorImages') {
      const picker = {};
      runInNewContext(ts.transpileModule(
        readFileSync('apps/mobile/src/features/manage/pickEditorImages.ts', 'utf8'),
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
      ).outputText, { exports: picker, Error, require: key => nativeModules[key] });
      return picker;
    }
    if (id === 'expo-image-manipulator') return {
      SaveFormat: { WEBP: 'webp' },
      manipulateAsync: async (uri, _, options) => {
        assert.equal(options.format, 'webp');
        return { uri: uri + '.webp', width: 640, height: 480 };
      },
    };
    if (id === 'expo-file-system/legacy') return { getInfoAsync: async () => ({ exists: true, size: 4096 }) };
    if (id.endsWith('/shared')) return {
      buildUploadFileName: () => 'fixture.webp',
      moveArrayItem: (items, from, to) => {
        const copy = [...items];
        copy.splice(to, 0, ...copy.splice(from, 1));
        return copy;
      },
    };
    if (id.endsWith('/id')) return { createRandomSuffix: () => 'fixture' };
    if (id.endsWith('/weddingPhoto')) return { CENTER_CROP: { x: 50, y: 50, zoom: 1, fit: 'cover' } };
    if (id.endsWith('/nativeEditorMedia')) return { selectNativeUploadPreviewReference: image => image.previewUrl };
    if (id.endsWith('/api')) return {
      async uploadMobileInvitationImage() {
        const n = ++uploadedCount;
        if (n === interruptAt || interrupted.has(n)) throw new Error('interrupted');
        if (changesSession) unmount();
        const group = getMobileUploadVariantPaths(slug, prefix + 'gallery-' + n + '-abc.webp', 'original')!;
        uploadedNames.push(group[1]);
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
  session: { pageSlug: slug }, galleryPreviewItems: [], setForm: update => { form = update(form); }, setNotice(value) { notice = value; },
});
await editor.handleUploadImage('gallery');
assert.equal(form.galleryImages.length, 18);
assert.equal(form.photoLayout, undefined, 'Other events keep their existing photo data');
assert.equal(staged.size, 54);
offline = true;
assert.equal(await editor.discardTrackedUploads(), false);
assert.equal(staged.size, 15, 'Only the interrupted second batch should remain');
offline = false;
assert.equal(await editor.discardTrackedUploads(), true);
assert.equal(staged.size, 0, 'Retry must accept already removed variants');
form = { galleryImages: [], galleryImageThumbnailUrls: [], photoLayout: { gallery: [] } };
interruptAt = uploadedCount + 16;
await editor.handleUploadImage('gallery');
assert.equal(staged.size, 51, 'Keep staged photos on a partial failure so only failed selections need retry');
assert.equal(form.galleryImages.length, 17);
const successful = [...form.galleryImages];
const beforeRetry = uploadedCount;
await editor.handleRetryUpload('gallery');
assert.equal(uploadedCount, beforeRetry + 1);
assert.deepEqual([...form.galleryImages], [...successful.slice(0, 15), uploadedNames.at(-1), ...successful.slice(15)]);
assert.equal(form.galleryImages.length, 18);
assert.equal(form.photoLayout.gallery.length, 18);
assert.equal(new Set(form.galleryImages).size, 18, 'Retry must not duplicate gallery items');
const setting = { common: { x: 33, y: 65, fit: 'cover', zoom: 2 } };
const thumb = form.galleryImageThumbnailUrls[15];
form.photoLayout.gallery[15] = setting;
editor.handleReorderGallery(15, 2);
assert.equal(form.photoLayout.gallery[2], setting);
assert.equal(form.galleryImageThumbnailUrls[2], thumb);
editor.handleMoveGalleryImage(2, 'down');
assert.equal(form.photoLayout.gallery[3], setting);
editor.handleRemoveGalleryImage(3);
assert.equal(form.photoLayout.gallery.length, 17);
assert.ok(!form.photoLayout.gallery.includes(setting));
assert.ok(!form.galleryImageThumbnailUrls.includes(thumb));
const retained = form.galleryImages[0];
assert.equal(await editor.finalizeTrackedUploads({
  coverImageUrl: '', sharePreviewImageUrl: '', kakaoCardImageUrl: '', galleryImages: [retained],
}), true);
assert.equal(staged.size, 3);
assert.ok(staged.has(retained), 'A saved image and both related variants must remain');
assert.ok(batches.every(count => count > 0 && count <= 40 && count % 3 === 0));
form = { galleryImages: [], galleryImageThumbnailUrls: [], photoLayout: { cover: setting } };
await editor.handleUploadImage('cover');
assert.deepEqual(form.photoLayout.cover.common, { x: 50, y: 50, zoom: 1, fit: 'cover' },
  'A replacement photo starts centered even with a legacy focus point');
editor.handleRemoveSingleImage('cover');
assert.equal(form.photoLayout.cover, undefined, 'Removing a photo clears its settings');
assert.equal(await editor.discardTrackedUploads(), true);
assert.equal(staged.size, 3);
selection = gallery.slice(0, 6);
const initial = uploadedCount;
for (const offset of [1, 2, 4, 7]) interrupted.add(initial + offset);
await editor.handleUploadImage('gallery');
const savedPhotos = [...form.galleryImages];
assert.equal(savedPhotos.length, 3);
assert.equal(await editor.finalizeTrackedUploads({ ...form, sharePreviewImageUrl: '', kakaoCardImageUrl: '' }), true);
await editor.handleRetryUpload('gallery');
assert.equal(uploadedCount, initial + 9);
assert.equal(form.galleryImages.length, 5);
await editor.handleRetryUpload('gallery');
const [second, fourth, first] = uploadedNames.slice(-3);
assert.deepEqual([...form.galleryImages], [first, second, savedPhotos[0], fourth, ...savedPhotos.slice(1)],
  'Adjacent failures retain order after saving a partial draft and retrying twice');
assert.equal(await editor.discardTrackedUploads(), true);
assert.equal(staged.size, 12, 'Only saved photos remain');
form = { galleryImages: [], galleryImageThumbnailUrls: [] };
interruptAt = uploadedCount + 1;
await editor.handleUploadImage('cover');
editor.handleDismissUpload('cover');
await editor.handleRetryUpload('cover');
assert.equal(uploadedCount, interruptAt, 'Dismissed failures cannot be retried');
changesSession = true;
await editor.handleUploadImage('gallery');
assert.equal(form.galleryImages.length, 0, 'A delayed upload must not edit a different invitation');
assert.equal(staged.size, 12, 'An obsolete upload is cleaned up with the original editor session');
console.log('18-photo discard, selective retry, frame order and interrupted cleanup checks passed');

changesSession = false;
selection = [];
const baseline = uploadedCount;
await editor.handleUploadImage('cover');
assert.equal(documentCalls, 0, 'Canceling the photo picker never opens another picker');
assert.equal(uploadedCount, baseline);
launchError = "Call to function 'ExponentImagePicker.launchImageLibraryAsync' has been rejected. " +
  'Caused by: java.lang.IllegalStateException: Attempting to launch an unregistered ActivityResultLauncher';
selection = [{ ...gallery[0], uri: 'file:///photo.jpg', mimeType: 'image/jpeg' }];
await editor.handleUploadImage('cover');
assert.equal(documentCalls, 1, 'An unregistered launcher must use a separate Android picker');
assert.equal(permissionQueries, 0);
assert.deepEqual({ ...documentOptions }, { type: 'image/*', multiple: false, copyToCacheDirectory: true });
assert.equal(uploadedCount, baseline + 1);
assert.equal(form.coverImageUrl, uploadedNames.at(-1));
const lastCover = form.coverImageUrl;
documentError = true;
await editor.handleUploadImage('cover');
assert.match(notice, /파일 앱/);
assert.doesNotMatch(notice, /Exception|launch|java|Expo/);
documentError = false;
cancelDocument = true;
await editor.handleUploadImage('cover');
assert.equal(notice, '');
assert.equal(form.coverImageUrl, lastCover);
cancelDocument = false;
selection = [...gallery, gallery[0]];
await editor.handleUploadImage('gallery');
assert.match(notice, /18장/);
assert.equal(uploadedCount, baseline + 1);
selection = gallery.slice(0, 2);
await editor.handleUploadImage('gallery');
assert.equal(documentOptions.multiple, true);
assert.equal(uploadedCount, baseline + 3);
assert.equal(form.galleryImages.length, 2);
selection = [{ ...gallery[0], mimeType: 'text/plain' }];
await editor.handleUploadImage('cover');
assert.match(notice, /사진/);
selection = gallery.slice(0, 1);
const beforeExpiry = documentCalls;
const registeredError = launchError;
launchError = 'java.lang.RuntimeException: could not start picker';
await editor.handleUploadImage('cover');
assert.match(notice, /사진/);
assert.doesNotMatch(notice, /Exception|launch|java|Expo/);
assert.equal(documentCalls, beforeExpiry, 'Unrelated failures must not open another picker');
launchError = registeredError;
expireOn = 'launch';
await editor.handleUploadImage('cover');
assert.equal(documentCalls, beforeExpiry);
expireOn = 'document';
await editor.handleUploadImage('cover');
assert.equal(documentCalls, beforeExpiry + 1);
assert.equal(uploadedCount, baseline + 3);
assert.equal(form.coverImageUrl, lastCover);
console.log('Android photo recovery, cancellation, validation and session change checks passed');
