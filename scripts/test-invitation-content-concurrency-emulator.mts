import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInThisContext } from 'node:vm';
import { deleteApp as deleteAdminApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import ts from 'typescript';

const projectId = process.env.GCLOUD_PROJECT;
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? '';
assert.equal(projectId, 'demo-invitation-rules', 'Use only the isolated demo-invitation-rules project.');
assert.match(emulatorHost, /^(?:127\.0\.0\.1|localhost):\d+$/, 'A local Firestore emulator is required.');
const [hostname, portText] = emulatorHost.split(':');
const port = Number(portText);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, 'Use a valid local emulator port.');
assert.equal(getApps().length, 0, 'This isolated test must not reuse another Admin app.');

process.env.NEXT_PUBLIC_USE_FIREBASE = 'true';
process.env.FIREBASE_PROJECT_ID = projectId;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId });

const runId = randomUUID();
const slug = `content-race-${runId}`;
const eventId = `evt_${slug}`;
const ownerUid = `owner-${runId}`;
const adminUid = `admin-${runId}`;
const adminApp = initializeApp({ projectId }, `content-concurrency-${runId}`);
const db = getFirestore(adminApp);
const eventRef = db.collection('events').doc(eventId);
const contentRef = eventRef.collection('content').doc('current');
const indexRef = db.collection('eventSlugIndex').doc(slug);

const nativeRequire = createRequire(import.meta.url);
const clientApps = nativeRequire('firebase/app') as typeof import('firebase/app');
const clientSdk = nativeRequire('firebase/firestore') as typeof import('firebase/firestore');
const clientApp = clientApps.initializeApp({ projectId, apiKey: 'local-emulator-only' }, `content-client-${runId}`);
const clientDb = clientSdk.getFirestore(clientApp);
clientSdk.connectFirestoreEmulator(clientDb, hostname, port, { mockUserToken: { sub: adminUid } });

// Keep production repositories, mappers and SDK transactions intact. Only the
// browser-only Firebase bootstrap is supplied with this real emulator connection.
const loadedModules = new Map<string, { exports: unknown }>();
function loadClientModule(file: string): unknown {
  let absolute = path.resolve(file);
  if (!existsSync(absolute)) absolute += '.ts';
  if (loadedModules.has(absolute)) return loadedModules.get(absolute)!.exports;
  const loadedModule = { exports: {} as unknown };
  loadedModules.set(absolute, loadedModule);
  const source = ts.transpileModule(readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const execute = runInThisContext(`(function(require, module, exports) {\n${source}\n})`, { filename: absolute }) as (
    requireModule: (id: string) => unknown, module: { exports: unknown }, exports: unknown
  ) => void;
  execute((id) => {
    if (id === '@/lib/firebase') return {
      USE_FIREBASE: true,
      ensureFirebaseInit: async () => ({ db: clientDb, auth: { currentUser: { uid: adminUid } } }),
    };
    if (id === 'firebase/firestore') return clientSdk;
    if (id.startsWith('@/')) return loadClientModule(path.resolve('src', id.slice(2)));
    if (id.startsWith('.')) return loadClientModule(path.resolve(path.dirname(absolute), id));
    return nativeRequire(id);
  }, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

function assertConflict(error: unknown, version: number) {
  assert.ok(error && typeof error === 'object');
  assert.equal((error as { status: number }).status, 409);
  assert.equal((error as { code: string }).code, 'VERSION_CONFLICT');
  assert.equal((error as { currentVersion: number }).currentVersion, version);
  return true;
}

try {
  const [{ firestoreEventRepository }, { getAllWeddingPageSeeds }] = await Promise.all([
    import('@/server/repositories/eventRepository'),
    import('@/config/weddingPages'),
  ]);
  const config = JSON.parse(JSON.stringify({
    ...getAllWeddingPageSeeds()[0], slug, displayName: 'Initial fixture', description: 'Local test content',
  })) as import('../src/types/invitationPage').InvitationPageSeed;
  const now = new Date('2026-10-01T00:00:00Z');
  // UUID-scoped create calls only: no database reset, cleanup or existing-data overwrite.
  await db.collection('admin-users').doc(adminUid).create({ enabled: true });
  await eventRef.create({
    eventId, slug, eventType: 'wedding', ownerUid, published: false, defaultTheme: 'simple',
    title: config.displayName, displayName: config.displayName, summary: config.description,
    supportedVariants: Object.keys(config.variants ?? {}), featureFlags: config.features ?? {},
    visibility: { published: false }, stats: { ticketBalance: 5, ticketCount: 5, commentCount: 3 },
    hasCustomContent: true, hasCustomConfig: true, createdAt: now, updatedAt: now, version: 10,
  });
  await contentRef.create({
    schemaVersion: 1, eventType: 'wedding', slug, content: config,
    productTier: config.productTier ?? null, featureFlags: config.features ?? {},
    createdAt: now, updatedAt: now,
  });
  await indexRef.create({ slug, eventId, eventType: 'wedding', status: 'active', createdAt: now, updatedAt: now });

  const attempts = [
    { config: { ...config, displayName: 'Server edit A' }, published: true, defaultTheme: 'swiss' as const },
    { config: { ...config, displayName: 'Server edit B' }, published: false, defaultTheme: 'simple' as const },
  ];
  const saves = await Promise.allSettled(attempts.map((input) =>
    firestoreEventRepository.saveContentBySlug({ slug, expectedVersion: 0, ...input })));
  assert.equal(saves.filter((result) => result.status === 'fulfilled').length, 1, 'Only one version-0 snapshot can commit.');
  const winnerIndex = saves.findIndex((result) => result.status === 'fulfilled');
  const loser = saves.find((result) => result.status === 'rejected') as PromiseRejectedResult;
  assertConflict(loser.reason, 1);

  async function assertStored(version: number, expected: typeof attempts[number]) {
    const [eventSnapshot, contentSnapshot] = await Promise.all([eventRef.get(), contentRef.get()]);
    const event = eventSnapshot.data()!;
    const content = contentSnapshot.data()!;
    assert.equal(content.version, version);
    assert.equal(content.content.displayName, expected.config.displayName);
    assert.equal(content.themeState.defaultTheme, expected.defaultTheme);
    assert.equal(event.title, expected.config.displayName);
    assert.equal(event.published, expected.published);
    assert.equal(event.visibility.published, expected.published);
    assert.equal(event.defaultTheme, expected.defaultTheme);
    assert.equal(event.ownerUid, ownerUid);
    assert.equal(event.stats.ticketBalance, 5);
    assert.equal(event.stats.ticketCount, 5);
    assert.equal(event.stats.commentCount, 3);
  }
  await assertStored(1, attempts[winnerIndex]);
  const beforeStale = await Promise.all([eventRef.get(), contentRef.get(), indexRef.get()]);
  await assert.rejects(firestoreEventRepository.saveContentBySlug({
    slug, expectedVersion: 0, ...attempts[1 - winnerIndex],
  }), (error) => assertConflict(error, 1));
  const afterStale = await Promise.all([eventRef.get(), contentRef.get(), indexRef.get()]);
  assert.deepEqual(afterStale.map((snapshot) => snapshot.data()), beforeStale.map((snapshot) => snapshot.data()),
    'Stale save must not partially write content, publication, theme or slug metadata.');

  const next = { ...attempts[0], config: { ...config, displayName: 'Server next edit' } };
  assert.equal(await firestoreEventRepository.saveContentBySlug({ slug, expectedVersion: 1, ...next }), 2);
  await assertStored(2, next);
  console.log('real Firestore server content concurrency, conflict atomicity and subsequent save passed');

  const clientRepository = loadClientModule('src/services/repositories/clientEventRepositoryCore.ts') as
    typeof import('../src/services/repositories/clientEventRepositoryCore');
  const crossAttempts = [
    { ...attempts[0], config: { ...config, displayName: 'Server cross edit' } },
    { ...attempts[1], config: { ...config, displayName: 'Client cross edit' } },
  ];
  const crossSaves = await Promise.allSettled([
    firestoreEventRepository.saveContentBySlug({ slug, expectedVersion: 2, ...crossAttempts[0] }),
    clientRepository.saveClientEventContentBySlug({ slug, expectedVersion: 2, ...crossAttempts[1] }),
  ]);
  assert.equal(crossSaves.filter((result) => result.status === 'fulfilled').length, 1,
    'Admin SDK and authenticated client SDK must share the same content version boundary.');
  const crossWinner = crossSaves.findIndex((result) => result.status === 'fulfilled');
  const crossLoser = crossSaves.find((result) => result.status === 'rejected') as PromiseRejectedResult;
  assertConflict(crossLoser.reason, 3);
  await assertStored(3, crossAttempts[crossWinner]);
  await assert.rejects(clientRepository.saveClientEventContentBySlug({
    slug, expectedVersion: 2, ...crossAttempts[1],
  }), (error) => assertConflict(error, 3));
  await assertStored(3, crossAttempts[crossWinner]);

  const clientNext = { ...attempts[1], config: { ...config, displayName: 'Client next edit' } };
  assert.equal(await clientRepository.saveClientEventContentBySlug({ slug, expectedVersion: 3, ...clientNext }), 4);
  await assert.rejects(firestoreEventRepository.saveContentBySlug({
    slug, expectedVersion: 3, ...crossAttempts[0],
  }), (error) => assertConflict(error, 4));
  await assertStored(4, clientNext);
  console.log('real Firestore Admin/client SDK conflict and authorized client follow-up save passed');

  const incomplete = {
    ...config,
    venue: '',
    pageData: { ...config.pageData, venueName: '', ceremonyAddress: '' },
  };
  assert.equal(await firestoreEventRepository.saveContentBySlug({
    slug, config: incomplete, expectedVersion: 4, customerOwnerUid: ownerUid,
  }), 5);
  assert.equal((await eventRef.get()).data()?.publicationReview ?? null, null,
    'Saving a draft does not request publication review.');

  const assertIncomplete = (error: { status?: number; code?: string }) =>
    error.status === 422 && error.code === 'INVITATION_PUBLICATION_INCOMPLETE';
  const { saveServerInvitationPageConfig } = await import('@/server/invitationPageServerService');
  const withoutNames = {
    ...config,
    groomName: '',
    brideName: '',
    couple: {
      groom: { ...config.couple.groom, name: '' },
      bride: { ...config.couple.bride, name: '' },
    },
  };
  await assert.rejects(saveServerInvitationPageConfig(withoutNames, {
    published: true, expectedVersion: 5,
  }), assertIncomplete);
  await assert.rejects(firestoreEventRepository.saveContentBySlug({
    slug, config: incomplete, expectedVersion: 5, published: true,
  }), assertIncomplete);
  await assert.rejects(firestoreEventRepository.setPublicationBySlug(slug, {
    published: true, expectedVersion: 5,
  }), assertIncomplete);
  await assert.rejects(clientRepository.saveClientEventContentBySlug({
    slug, config: incomplete, expectedVersion: 5, published: true,
  }), { code: 'permission-denied' });
  assert.equal((await eventRef.get()).data()?.visibility.published, false);
  assert.equal((await contentRef.get()).data()?.version, 5);

  assert.equal(await firestoreEventRepository.saveContentBySlug({
    slug, config, expectedVersion: 5, customerOwnerUid: ownerUid,
    requestPublicationReview: true,
  }), 6);
  const review = (await eventRef.get()).data()?.publicationReview;
  assert.equal(review?.requestedContentVersion, 6);
  assert.equal(review?.requestedByUid, ownerUid);
  assert.ok(review?.requestedAt?.toDate() instanceof Date);
  assert.equal((await eventRef.get()).data()?.visibility.published, false);

  const browserContentRef = clientSdk.doc(clientDb, 'events', eventId, 'content', 'current');
  await assert.rejects(clientSdk.setDoc(browserContentRef, {
    content: { displayName: 'Edited without advancing content version' },
  }, { merge: true }), { code: 'permission-denied' });
  await assert.rejects(firestoreEventRepository.setPublicationBySlug(slug, {
    published: true, expectedVersion: 6, requireReviewMatch: true,
  }), { status: 409 });
  await assert.rejects(saveServerInvitationPageConfig(config, {
    published: true, expectedVersion: 6, requireSeparatePublicationReview: true,
  }), { status: 409 });

  assert.equal(await firestoreEventRepository.saveContentBySlug({
    slug, config: { ...config, displayName: 'Edited after review request' },
    expectedVersion: 6, customerOwnerUid: ownerUid,
  }), 7);
  await assert.rejects(firestoreEventRepository.setPublicationBySlug(slug, {
    published: true, expectedVersion: 6,
  }), (error) => assertConflict(error, 7));
  assert.equal((await eventRef.get()).data()?.publicationReview?.requestedContentVersion, 6);
  assert.equal((await eventRef.get()).data()?.visibility.published, false);

  await assert.rejects(firestoreEventRepository.setPublicationBySlug(slug, {
    published: true, expectedVersion: 7, requireReviewMatch: true,
  }), { status: 409 });
  await firestoreEventRepository.setPublicationBySlug(slug, {
    published: true, expectedVersion: 7, requireReviewMatch: true,
    expectedReviewRequestedAt: review.requestedAt.toDate().toISOString(),
  });
  assert.equal((await eventRef.get()).data()?.visibility.published, true);
  assert.equal((await eventRef.get()).data()?.publicationReview, null);
  assert.equal((await contentRef.get()).data()?.version, 7);
  await firestoreEventRepository.setPublicationBySlug(slug, { published: false });
  await contentRef.set({ ...config, version: 7 });
  await firestoreEventRepository.setPublicationBySlug(slug, { published: true, expectedVersion: 7 });
  assert.equal((await eventRef.get()).data()?.visibility.published, true,
    'A complete legacy flat content snapshot can still be published.');
  console.log('real Firestore publication readiness, review version and direct write rules passed');

  // A published six-design invitation without per-theme settings, as edited in the web wizard.
  const { initializeDraftIntro } = await import('@/lib/invitationIntroSavePolicy');
  const { prepareWizardConfigForSave } = await import('@/app/page-wizard/pageWizardData');
  const { productionWizardPersistenceGateway: wizard } = loadClientModule(
    'src/app/page-wizard/wizardPersistenceGateway.ts'
  ) as typeof import('../src/app/page-wizard/wizardPersistenceGateway');
  const original = structuredClone(config);
  initializeDraftIntro(original);
  original.weddingDesignAccess = 'six-designs';
  original.pageData = {
    ...original.pageData, venueName: '잠실', ceremonyAddress: '잠실역', galleryImages: [],
    kakaoMap: { latitude: 0, longitude: 0, level: 3, markerTitle: '잠실' },
  };
  delete original.pageData.weddingCover;
  delete original.pageData.themeOverrides;
  await contentRef.set({
    schemaVersion: 1, eventType: 'wedding', slug, version: 8, content: original,
    productTier: original.productTier ?? null, featureFlags: original.features ?? {},
    createdAt: now, updatedAt: now,
  });

  const editable = await wizard.loadEditable(slug, true);
  assert.equal(editable.published, true);
  assert.equal(editable.version, 8);
  assert.equal(editable.config.pageData?.ceremonyAddress, '잠실역');
  const ceremonyAddress = '서울 송파구 올림픽로 지하 265';
  const mapUrl = `https://map.kakao.com/link/search/${encodeURIComponent(ceremonyAddress)}`;
  const kakaoMap = { latitude: 37.513859279255, longitude: 127.101857941447, level: 3, markerTitle: '잠실' };
  const edited = structuredClone(editable.config);
  edited.pageData = { ...edited.pageData, ceremonyAddress, mapUrl, kakaoMap };
  const request = {
    slug, isAdmin: true, published: editable.published, defaultTheme: editable.defaultTheme,
    expectedVersion: editable.version, config: prepareWizardConfigForSave(edited, slug, editable.config),
  };
  const saved = await wizard.save(request);
  assert.equal(saved.version, 9);
  await assert.rejects(wizard.save(request), (error) => assertConflict(error, 9));
  const reloaded = await wizard.loadEditable(slug, true);
  assert.equal(reloaded.version, saved.version);
  assert.equal(reloaded.config.pageData?.ceremonyAddress, ceremonyAddress);
  assert.equal(reloaded.config.pageData?.mapUrl, mapUrl);
  assert.deepEqual(reloaded.config.pageData?.kakaoMap, kakaoMap);
  assert.equal(reloaded.defaultTheme, editable.defaultTheme);
  assert.equal(reloaded.published, true);
  const stored = (await contentRef.get()).data()!.content;
  assert.equal(Object.hasOwn(stored.pageData, 'themeOverrides'), false);
  assert.deepEqual(stored.weddingIntro, original.weddingIntro);
  assert.equal(stored.weddingDesignAccess, original.weddingDesignAccess);
  assert.deepEqual(stored.pageData.galleryImages, []);
  assert.equal((await eventRef.get()).data()?.ownerUid, ownerUid);
  console.log('real Firestore web wizard admin address edit, reload and stale save protection passed');

  // Only the isolated wedding above is used. Reading mixed generations must never backfill old rows.
  const { firestoreEventCommentRepository, moderateAdminEventComment } =
    await import('@/server/repositories/eventCommentRepository');
  const comments = eventRef.collection('comments');
  const legacyComment = { author: 'Guest', message: 'Congratulations' };
  const earlierComment = { ...legacyComment, pageSlug: slug, status: 'public', deleted: false, createdAt: now };
  for (const [id, data] of [
    ['legacy', legacyComment],
    ['visible', { ...legacyComment, status: 'visible' }],
    ['no-status', { ...legacyComment, deleted: false }],
    ['no-deleted', { ...legacyComment, status: 'public' }],
    ['prior', earlierComment],
    ['hidden', { ...legacyComment, status: 'hidden' }],
    ['pending', { ...legacyComment, status: 'pending_delete' }],
    ['deleted', { ...earlierComment, deleted: true }],
  ] as const) {
    await comments.doc(id).create(data);
  }
  const before = await comments.get();
  const created = await firestoreEventCommentRepository.createByPageSlug(slug, legacyComment);
  const savedComment = await comments.doc(created.id).get();
  assert.equal(savedComment.get('status'), 'public');
  assert.equal(savedComment.get('deleted'), false);
  assert.equal(savedComment.get('scheduledDeleteAt'), null);
  const firstPage = await firestoreEventCommentRepository.listPublicPageBySlug(slug, { limit: 5, cursor: null });
  assert.equal(firstPage.comments.length, 5);
  assert.ok(firstPage.hasMore && firstPage.nextCursor);
  const secondPage = await firestoreEventCommentRepository.listPublicPageBySlug(slug, {
    limit: 5, cursor: firstPage.nextCursor,
  });
  assert.equal(secondPage.hasMore, false);
  assert.deepEqual([...firstPage.comments, ...secondPage.comments].map(row => row.id).sort(),
    ['legacy', 'visible', 'no-status', 'no-deleted', 'prior', created.id].sort());
  const after = await comments.get();
  assert.equal(after.size, before.size + 1);
  for (const originalComment of before.docs) {
    const unchangedComment = after.docs.find(row => row.id === originalComment.id);
    assert.deepEqual(unchangedComment?.data(), originalComment.data());
    assert.ok(unchangedComment?.updateTime.isEqual(originalComment.updateTime));
  }
  console.log('Firestore guestbook creation, mixed pagination and unchanged legacy documents passed');

  // Same synthetic event, independently versioned content and admin settings.
  const expected = { published: true, enabled: false, startAt: null, endAt: null };
  const period = {
    enabled: true,
    startAt: Date.parse('2027-03-01T00:00:00+09:00'),
    endAt: Date.parse('2027-03-02T23:59:59+09:00'),
  };
  const apply = firestoreEventRepository.setPublicationBySlug.bind(firestoreEventRepository, slug);
  await apply({ published: false, expectedVersion: 9, settings: { expected, period } });
  const savedSettings = (await eventRef.get()).data()!;
  assert.equal(savedSettings.published, false);
  assert.equal(savedSettings.visibility.published, false);
  assert.equal(savedSettings.visibility.displayStartAt.toMillis(), period.startAt);
  assert.equal(savedSettings.displayPeriod.endDate.toMillis(), period.endAt);
  assert.equal(savedSettings.ownerUid, ownerUid);
  assert.equal(savedSettings.defaultTheme, editable.defaultTheme);
  const stale = { ...period, published: false, startAt: period.startAt + 1 };
  await assert.rejects(apply({ published: true, expectedVersion: 9, settings: {
    expected: stale, period: { enabled: false, startAt: null, endAt: null },
  } }), { status: 409 });
  const unchanged = (await eventRef.get()).data()!;
  assert.equal(unchanged.visibility.published, false);
  assert.equal(unchanged.displayPeriod.isActive, true);
  assert.equal(unchanged.displayPeriod.startDate.toMillis(), period.startAt);
  assert.equal((await contentRef.get()).data()?.version, 9);

  const synthetic = eventRef.collection('comments').doc(randomUUID());
  await synthetic.create({ pageSlug: slug, eventId, status: 'public', deleted: false });
  const moderate = (action: 'hide' | 'restore' | 'scheduleDelete') =>
    moderateAdminEventComment(slug, synthetic.parent.path, synthetic.id, action);
  await moderate('hide');
  assert.equal((await synthetic.get()).data()?.status, 'hidden');
  await moderate('restore');
  assert.equal((await synthetic.get()).data()?.status, 'public');
  await moderate('scheduleDelete');
  await assert.rejects(moderate('restore'), { status: 409 });
  assert.equal((await synthetic.get()).data()?.status, 'pending_delete');
  console.log('Firestore combined publication, stale settings and moderation checks passed');
} finally {
  await clientSdk.terminate(clientDb);
  await clientApps.deleteApp(clientApp);
  await db.terminate();
  await deleteAdminApp(adminApp);
}
