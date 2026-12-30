import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { rebaseEditorDraft, resolveEditorSavePolicy } from '../apps/mobile/src/features/manage/editorSavePolicy';
import { MobileApiError } from '../apps/mobile/src/lib/apiErrors';
import * as naverMapLink from '../src/contracts/naverMapLink';
import * as editorReadiness from '../apps/mobile/src/features/manage/editorReadiness';
import { readEditorRows, validateEditorRows } from '../apps/mobile/src/features/manage/editorDelimitedRows';
import { parseInvitationIntroChoice } from '../apps/mobile/src/lib/invitationIntroCatalog';
import { getWeddingDateTimeInputError, readWeddingDateTimeInputs } from '../apps/mobile/src/features/manage/editorWeddingDateTime';
import type { useGuestbook } from '../apps/mobile/src/features/manage/hooks/useGuestbook';
import type { useMusicLibrary } from '../apps/mobile/src/features/manage/hooks/useMusicLibrary';

function mountManageHook<T>(name: string, api: object = {}) {
  const state: unknown[] = [];
  let index = 0;
  const effects: (() => void)[] = [];
  const effect = (run: () => void, deps: unknown[]) => {
    const slot = index++;
    const prior = state[slot] as unknown[] | undefined;
    if (!prior || deps.some((dep, i) => !Object.is(dep, prior[i]))) effects.push(run);
    state[slot] = deps;
  };
  const hookExports: Record<string, (props: object) => T> = {};
  const file = readFileSync(`apps/mobile/src/features/manage/hooks/${name}.ts`, 'utf8');
  runInNewContext(ts.transpileModule(file, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: hookExports, require(id: string) {
    if (id === 'react') return {
      useState(initial: unknown) {
        const slot = index++;
        if (!(slot in state)) state[slot] = initial;
        return [state[slot], (next: unknown) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }];
      },
      useCallback: (fn: unknown) => fn, useMemo: (fn: () => unknown) => fn(),
      useEffect: effect, useLayoutEffect: effect,
    };
    if (id === '../../../lib/api') return api;
    if (id === '../shared') return { GUESTBOOK_PAGE_SIZE: 10, getCommentTimestamp: () => 0 };
    if (id === 'react-native') return {};
    throw new Error(id);
  } });
  return (props: object) => {
    index = 0;
    const result = hookExports[name](props);
    for (const run of effects.splice(0)) run();
    return result;
  };
}

{
  const renderGuestbook = mountManageHook<ReturnType<typeof useGuestbook>>('useGuestbook');
  const show = (slug: string) => renderGuestbook({ scope: slug, comments: [
    { author: slug, message: '축하합니다', status: 'public' },
    { author: '비공개', message: '숨김', status: 'hidden' },
  ] });
  show('first').setGuestbookSearchQuery('first');
  assert.equal(show('first').guestbookPageComments.length, 1);
  show('first').setGuestbookSearchQuery('');
  show('first').setFilter('hidden');
  assert.equal(show('first').guestbookPageComments[0]?.author, '비공개');
  show('first').setGuestbookSearchQuery('비공개');
  show('second');
  const next = show('second');
  assert.equal(next.filter, 'all');
  assert.equal(next.guestbookSearchQuery, '', 'A different invitation must not inherit a guest search');
  assert.equal(next.guestbookPageComments[0]?.author, 'second');
}

{
  const categories = [
    { id: 'piano', tracks: [{ id: 'one', storagePath: 'one.mp3' }, { id: 'two', storagePath: 'two.mp3' }] },
    { id: 'strings', tracks: [{ id: 'three', storagePath: 'three.mp3' }] },
  ];
  const renderMusic = mountManageHook<ReturnType<typeof useMusicLibrary>>('useMusicLibrary', {
    fetchMobileInvitationMusicLibrary: async () => ({ categories }),
  });
  let form = { musicEnabled: true, musicCategoryId: 'piano', musicTrackId: 'two', musicStoragePath: 'two.mp3' };
  let writes = 0;
  const options = {
    supportsMusicFeature: true, setNotice() {},
    setForm(update: (current: typeof form) => typeof form) { writes++; form = update(form); },
  };
  const music = () => renderMusic({ ...options, form });
  music();
  await new Promise(resolve => setImmediate(resolve));
  music().setOpenMusicDropdown('category');
  music().handleSelectMusicCategory('piano');
  assert.equal(form.musicTrackId, 'two', 'Reselecting an existing category must preserve the chosen track');
  assert.equal(form.musicStoragePath, 'two.mp3');
  assert.equal(writes, 0, 'Reselecting a category must not mark the form dirty');
  assert.equal(music().openMusicDropdown, null);
  music().handleSelectMusicCategory('strings');
  assert.equal(form.musicTrackId, 'three');
  assert.equal(form.musicStoragePath, 'three.mp3');
}

// React Native is not available in Node. Keep state/ref slots across renders;
// exercise the provider's real asynchronous callbacks with controlled API I/O.
const slots: unknown[] = [];
let cursor = 0;
let value: Record<string, unknown>;
let authError: string | null = null;
const publicationProofs: (string | undefined)[] = [];
let canVerify = false;
let auth = { session: { pageSlug: 'page-a', token: 'token-a' }, initialDashboardSeed: null,
  getPublicationToken: async (slug: string) => {
    if (!canVerify) throw new Error('다시 로그인해 주세요.');
    return 'proof-' + slug;
  },
  consumeInitialDashboardSeed() {}, reportAuthError(message: string) { authError = message; },
  clearAuthError() { authError = null; }, getHighRiskToken: () => null };
const finishRequests: Record<string, (dashboard: unknown) => void> = {};
let finishSave: (() => void) | null = null;
let saves = 0;
let saveError: MobileApiError | null = null;
const exports: Record<string, unknown> = {};
const source = ts.transpileModule(readFileSync('apps/mobile/src/contexts/InvitationOpsContext.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
runInNewContext(source, { exports, Error, require(id: string) {
  if (id === 'react') return {
    createContext: () => ({ Provider: 'provider' }),
    useState(initial: unknown) { const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next: unknown) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; },
    useRef(initial: unknown) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useCallback: (fn: unknown) => fn, useMemo: (fn: () => unknown) => fn(), useEffect() {},
  };
  if (id === 'react/jsx-runtime') return { jsx: (_type: unknown, props: { value: typeof value }) => { value = props.value; return props; } };
  if (id === './AuthContext') return { useAuth: () => auth };
  if (id === './PreferencesContext') return { usePreferences: () => ({ apiBaseUrl: 'https://example.test' }) };
  if (id === '../lib/apiErrors') return { MobileApiError };
  if (id === '../lib/api') return {
    fetchMobileInvitationDashboard: (_base: string, slug: string) => new Promise(resolve => { finishRequests[slug] = resolve; }),
    setMobileInvitationPublishedState: async (_url: string, _slug: string, _editor: string, _published: boolean, _theme: string, proof?: string) => {
      publicationProofs.push(proof);
    },
    saveMobileInvitationPageConfig: async (_url: string, _slug: string, _editor: string, payload: { published?: boolean }, proof?: string) => {
      saves += 1;
      if (payload.published !== undefined) {
        publicationProofs.push(proof);
        return { success: true, version: 2 };
      }
      await new Promise<void>(resolve => { finishSave = resolve; });
      if (saveError) throw saveError;
      return { success: true, version: 1 };
    },
  };
  throw new Error(`Unexpected module ${id}`);
} });
function render() { cursor = 0; (exports.InvitationOpsProvider as (props: object) => unknown)({}); }
render();
const refresh = value!.refreshDashboard as () => Promise<boolean>;
const pendingA = refresh();
auth = { ...auth, session: { pageSlug: 'page-b', token: 'token-b' } };
render();
const pendingB = (value!.refreshDashboard as () => Promise<boolean>)();
assert.equal(typeof finishRequests['page-b'], 'function', 'An unfinished A query must not block the new B query');
finishRequests['page-b']({ page: { slug: 'page-b', config: { slug: 'page-b', displayName: 'B' } }, ticketCount: 2 });
assert.equal(await pendingB, true);
finishRequests['page-a']({ page: { slug: 'page-a', config: { displayName: 'A' } }, ticketCount: 1 });
assert.equal(await pendingA, false, 'A response must be discarded after switching the active invitation to B');
render();
assert.equal((value!.dashboard as { page: { slug: string } }).page.slug, 'page-b', 'An obsolete response must not populate B with A data');
type SaveResult = { version: number } | 'conflict' | null;
const save = value!.saveCurrentPageConfig as (config: object, options?: { expectedVersion: number }) => Promise<SaveResult>;
assert.equal(await save({ slug: 'page-a', displayName: 'A' }), null, 'A form cannot be rewritten to B by replacing its slug');
assert.equal(saves, 0, 'Mismatched form data must never reach the save API');
const savingB = save({ slug: 'page-b', displayName: 'Edited B' }, { expectedVersion: 0 });
auth = { ...auth, session: { pageSlug: 'page-c', token: 'token-c' } };
render();
assert.equal(value!.dashboard, null, 'A newly selected page must hide another page even before effects run');
assert.ok(finishSave);
(finishSave as () => void)();
assert.equal(await savingB, null, 'An obsolete save completion must not update the newly selected invitation');

const saveC = value!.saveCurrentPageConfig as typeof save;
saveError = new MobileApiError('Another device saved first.', 409);
const conflicting = saveC({ slug: 'page-c' }, { expectedVersion: 0 });
(finishSave as () => void)();
assert.equal(await conflicting, 'conflict');
saveError = new MobileApiError('Network failure.', 503);
const networkFailure = saveC({ slug: 'page-c' }, { expectedVersion: 0 });
(finishSave as () => void)();
assert.equal(await networkFailure, null);
assert.equal(authError, 'Network failure.');
saveError = null;
const successfulRetry = saveC({ slug: 'page-c' }, { expectedVersion: 0 });
(finishSave as () => void)();
assert.equal((await successfulRetry as { version: number }).version, 1);
assert.equal(authError, null, 'Successful retry clears the previous failure notice.');
const reloadC = (value!.refreshDashboard as () => Promise<boolean>)();
finishRequests['page-c']({ page: { slug: 'page-c', published: false, defaultToPublic: true, config: { slug: 'page-c' } },
  permissions: { canManagePublication: true } });
await reloadC;
render();
const publishC = () => (value!.saveCurrentPageConfig as (config: object, options: object) => Promise<SaveResult>)(
  { slug: 'page-c' }, { expectedVersion: 1, published: true });
const toggle = (publish: boolean) => (value!.setPublishedState as (published: boolean) => Promise<boolean>)(publish);
assert.equal(await publishC(), null);
assert.equal(await toggle(true), false);
assert.deepEqual(publicationProofs, [], 'Failed verification must not submit either mutation.');
canVerify = true;
assert.equal((await publishC() as { version: number }).version, 2);
render();
assert.notEqual((value!.dashboard as { page: { defaultToPublic?: boolean } }).page.defaultToPublic, true);
canVerify = false;
assert.equal(await toggle(false), true, 'Going private never needs additional verification.');
render();
canVerify = true;
assert.equal(await toggle(true), true);
assert.deepEqual(publicationProofs, ['proof-page-c', undefined, 'proof-page-c']);
// Keep an A form open while the active dashboard changes to B.
{
  const formSlots: unknown[] = [];
  let index = 0;
  const effects: (() => void)[] = [];
  let saved = 0;
  let saveResult: SaveResult = null;
  const publishedAttempts: (boolean | undefined)[] = [];
  const attemptedVersions: number[] = [];
  const form = { published: false, displayName: 'Original title', greetingMessage: 'Original greeting', groom: { name: 'Groom A' }, bride: { name: 'Bride A' }, galleryImages: [],
    galleryImageThumbnailUrls: [], coverImageThumbnailUrl: '', coverImageUrl: '', kakaoMarkerTitle: '', venue: '', ceremonyAddress: '',
    groomAccounts: [], brideAccounts: [], venueGuide: [], wreathGuide: [] };
  const formExports: Record<string, unknown> = {};
  const formSource = ts.transpileModule(readFileSync('apps/mobile/src/features/manage/hooks/useInvitationForm.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(formSource, { exports: formExports, setTimeout: (fn: () => void) => fn(), require(id: string) {
    if (id === 'react') return {
      useState(initial: unknown) { const slot = index++; if (!(slot in formSlots)) formSlots[slot] = initial;
        return [formSlots[slot], (next: unknown) => { formSlots[slot] = typeof next === 'function' ? next(formSlots[slot]) : next; }]; },
      useRef(initial: unknown) { const slot = index++; return formSlots[slot] ??= { current: initial }; },
      useCallback: (fn: unknown) => fn, useMemo: (fn: () => unknown) => fn(), useEffect: (fn: () => void) => effects.push(fn),
    };
    if (id === '@react-navigation/native') return { useIsFocused: () => false };
    if (id === '../../../lib/invitationIntroCatalog') return { parseInvitationIntroChoice };
    if (id === '../editorSavePolicy') return { rebaseEditorDraft, resolveEditorSavePolicy };
    if (id.endsWith('/src/contracts/naverMapLink')) return naverMapLink;
    if (id === '../editorReadiness') return editorReadiness;
    if (id === '../editorDelimitedRows') return { readEditorRows, validateEditorRows };
    if (id === '../editorWeddingDateTime') return { getWeddingDateTimeInputError, readWeddingDateTimeInputs };
    if (id === '../buildConfigFromForm') return { buildConfigFromForm: ({ dashboard }: { dashboard: { page: { slug: string } } }) => ({ ...form, slug: dashboard.page.slug }) };
    if (id === '../shared') return { EMPTY_FORM: form, EDITOR_STEPS: ['basic'], ONBOARDING_STEPS: ['basic'],
      getOnboardingValidationMessage: () => '', parseOptionalNumber: () => null, hasValidCoordinates: () => false,
      buildManageFormFromDashboard: (input: { page: { config: object; published: boolean } }) => ({ ...form, ...input.page.config, published: input.page.published }) };
    throw new Error(`Unexpected module ${id}`);
  } });
  const pageConfig: { date: string; greetingMessage?: string } = { date: '' };
  let dashboard = {
    page: { slug: 'page-a', published: false, version: 7, config: pageConfig, defaultToPublic: undefined as boolean | undefined },
    permissions: { canEditInvitation: false, canManagePublication: true },
  };
  function renderForm() {
    index = 0;
    const result = (formExports.useInvitationForm as (options: object) => {
      openEditorModal: () => Promise<void>; closeEditorModal: () => void; editorModalVisible: boolean; persistForm: (options: object) => Promise<boolean>;
      setPublished: (value: boolean) => void; isFormDirty: boolean; isContentDirty: boolean;
      savedPublished: boolean; saveFailed: boolean; form: typeof form; hasSaveConflict: boolean;
      updateField: (field: string, value: string | { title: string; content: string }[]) => void;
      rowError?: { field: string; row: number; column: number };
      reviewSaveConflict: () => Promise<void>; applySaveConflict: () => void;
    })({
      dashboard, pendingManageOnboarding: null, dashboardLoading: false, clearAuthError() {}, clearPendingManageOnboarding() {},
      refreshDashboard: async (options?: { onLoaded?: (latest: typeof dashboard) => void }) => {
        options?.onLoaded?.(dashboard);
        return true;
      },
      saveCurrentPageConfig: async (_config: unknown, options: { expectedVersion: number; published?: boolean }) => {
        saved++; attemptedVersions.push(options.expectedVersion); publishedAttempts.push(options.published); return saveResult;
      },
      setPublishedState: async () => true, setNotice() {},
    });
    for (const effect of effects.splice(0)) effect();
    return result;
  }
  await renderForm().openEditorModal();
  assert.equal(renderForm().editorModalVisible, false, 'Viewing an invitation cannot grant edit access.');
  dashboard = { ...dashboard, permissions: { canEditInvitation: true, canManagePublication: true } };
  await renderForm().openEditorModal();
  assert.equal(renderForm().form.published, false, 'Existing private invitations stay private.');
  renderForm().updateField('wreathGuide', [{ title: '', content: '확인이 필요한 임시본' }]);
  assert.equal(await renderForm().persistForm({}), false);
  assert.equal(attemptedVersions.length, 0, 'An incomplete guide must not overwrite saved content.');
  assert.equal(renderForm().rowError?.field, 'wreathGuide');
  assert.equal(renderForm().rowError?.column, 0);
  renderForm().updateField('wreathGuide', [{ title: '접수', content: '1층\n안내 데스크 | 로비' }]);
  assert.equal(renderForm().rowError, undefined);
  dashboard = { ...dashboard, page: { ...dashboard.page, version: 8 } };
  assert.equal(await renderForm().persistForm({}), false);
  assert.deepEqual(attemptedVersions, [7], 'A background dashboard refresh must not replace the version of the open draft.');
  assert.equal(await renderForm().persistForm({}), false);
  assert.deepEqual(attemptedVersions, [7, 7], 'A failed save must retain the original edit version.');
  saved = 0;
  dashboard = { ...dashboard, page: { ...dashboard.page, slug: 'page-b', version: 1 } };
  assert.equal(await renderForm().persistForm({}), false, 'An open A form must not save against the newly selected B dashboard');
  assert.equal(saved, 0);
  dashboard = { ...dashboard, page: { ...dashboard.page, slug: 'page-a', version: 8 } };
  saveResult = { version: 8 };
  renderForm().setPublished(true);
  assert.equal(await renderForm().persistForm({ applyPublicationChange: false }), true);
  assert.equal(publishedAttempts.at(-1), undefined, 'An intermediate save must not write visibility.');
  assert.equal(renderForm().savedPublished, false);
  assert.equal(renderForm().isFormDirty, true, 'The pending publication change must remain unsaved.');
  assert.equal(renderForm().isContentDirty, false, 'The pending publication change does not block preview of saved content.');
  saveResult = { version: 9 };
  assert.equal(await renderForm().persistForm({ applyPublicationChange: true }), true);
  assert.equal(publishedAttempts.at(-1), true);
  assert.equal(attemptedVersions.at(-1), 8, 'A successful intermediate save must advance the expected version.');
  assert.equal(renderForm().savedPublished, true);
  assert.equal(renderForm().isFormDirty, false);

  renderForm().updateField('displayName', 'Local draft title');
  assert.equal(renderForm().isContentDirty, true);
  saveResult = 'conflict';
  assert.equal(await renderForm().persistForm({}), false);
  assert.equal(renderForm().hasSaveConflict, true);
  assert.equal(renderForm().form.displayName, 'Local draft title');
  const attemptedBeforeReview = attemptedVersions.length;
  assert.equal(await renderForm().persistForm({}), false);
  assert.equal(attemptedVersions.length, attemptedBeforeReview, 'Conflict cannot retry silently against a stale version.');
  dashboard = { ...dashboard, page: { ...dashboard.page, published: true, version: 10, config: { ...pageConfig, greetingMessage: 'New server greeting' } } };
  await renderForm().reviewSaveConflict();
  assert.equal(renderForm().form.greetingMessage, 'Original greeting', 'Review must keep the user draft until they apply it.');
  renderForm().applySaveConflict();
  assert.equal(renderForm().form.displayName, 'Local draft title');
  assert.equal(renderForm().form.greetingMessage, 'New server greeting');
  saveResult = { version: 11 };
  assert.equal(await renderForm().persistForm({}), true);
  assert.equal(attemptedVersions.at(-1), 10, 'An explicit re-application saves against the reviewed server version.');

  renderForm().closeEditorModal();
  dashboard = { ...dashboard, page: { ...dashboard.page, slug: 'fresh', published: false, defaultToPublic: true } };
  await renderForm().openEditorModal();
  assert.equal(renderForm().form.published, true, 'New drafts should preselect public in the editor.');
  assert.equal(renderForm().savedPublished, false);
  assert.equal(renderForm().isFormDirty, false, 'Opening a new draft is not an edit.');
  assert.equal(await renderForm().persistForm({ applyPublicationChange: false }), true);
  assert.equal(publishedAttempts.at(-1), undefined);
  assert.equal(renderForm().form.published, true);
  assert.equal(renderForm().isFormDirty, false);
  saveResult = 'conflict';
  assert.equal(await renderForm().persistForm({ applyPublicationChange: false }), false);
  dashboard = { ...dashboard, page: { ...dashboard.page, version: 12 } };
  await renderForm().reviewSaveConflict();
  renderForm().applySaveConflict();
  assert.equal(renderForm().form.published, true, 'Another intermediate edit should not reset the initial choice.');
  assert.equal(renderForm().savedPublished, false, 'Reviewing a conflict must not grant guest access.');
  saveResult = { version: 13 };
  assert.equal(await renderForm().persistForm({ applyPublicationChange: true }), true);
  assert.equal(publishedAttempts.at(-1), true, 'A new invitation defaults to publishing on final save.');
  renderForm().closeEditorModal();
  dashboard = { ...dashboard, page: { ...dashboard.page, slug: 'another-fresh' } };
  await renderForm().openEditorModal();
  renderForm().setPublished(false);
  assert.equal(renderForm().isFormDirty, true);
  assert.equal(await renderForm().persistForm({ applyPublicationChange: true }), true);
  assert.equal(publishedAttempts.at(-1), false, 'Explicit private overrides the first selection.');
  assert.equal(renderForm().isFormDirty, false);
  renderForm().closeEditorModal();
  dashboard = { ...dashboard, permissions: { canEditInvitation: true, canManagePublication: false } };
  await renderForm().openEditorModal();
  assert.equal(renderForm().form.published, false, 'An editor without permission must not default to public.');
}
console.log('mobile async session isolation checks passed');
