import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { InvitationPageSeed } from '../src/types/invitationPage';

// Fail before loading any application module unless BOTH services are isolated.
const projectId = 'demo-invitation-rules';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(getApps().length, 0);
function loopback(value: string | undefined) {
  assert.ok(value && /^(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(value), 'A local emulator is required');
  const port = Number(value.split(':')[1]);
  assert.ok(port > 0 && port <= 65535);
  return value;
}
const storeHost = loopback(process.env.FIRESTORE_EMULATOR_HOST);
const authHost = loopback(process.env.FIREBASE_AUTH_EMULATOR_HOST);
process.env.NEXT_PUBLIC_USE_FIREBASE = 'true';
process.env.FIREBASE_PROJECT_ID = projectId;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId });

const run = randomUUID();
const app = initializeApp({ projectId }, 'sale-' + run);
const auth = getAuth(app);
const db = getFirestore(app);
const order = { channel: '크몽', orderNumber: 'TEST-' + run };

async function account(action: 'signUp' | 'update' | 'signInWithPassword', body: object) {
  const endpoint = 'http://' + authHost + '/identitytoolkit.googleapis.com/v1/accounts:' + action;
  const response = await fetch(endpoint + '?key=local-emulator', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200, 'Emulator account operation failed: ' + action);
  return response.json();
}

async function register(role: string) {
  const email = role + '-' + run + '@example.test';
  const credentials = { email, password: randomUUID(), returnSecureToken: true };
  const initial = await account('signUp', credentials);
  assert.ok(initial.localId && initial.idToken);
  const login = async (): Promise<string> => {
    const result = await account('signInWithPassword', credentials);
    assert.equal(result.localId, initial.localId);
    assert.ok(result.idToken);
    return result.idToken;
  };
  const verifyAndLogin = async () => {
    // Emulated email action stays in memory. Do not print, send or follow the link.
    const link = await auth.generateEmailVerificationLink(email);
    const oobCode = new URL(link).searchParams.get('oobCode');
    assert.ok(oobCode);
    await account('update', { oobCode });
    assert.equal((await auth.getUser(initial.localId)).emailVerified, true);
    return login();
  };
  return { uid: initial.localId as string, unverified: initial.idToken as string, verifyAndLogin, login };
}

// Invoke route handlers directly, never fetch the website or any live API.
function request(path: string, bearer?: string, body?: object, method = body ? 'POST' : 'GET') {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (bearer) headers.set('Authorization', 'Bearer ' + bearer);
  return new Request('https://sales.example.test/api/' + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
}

async function read(response: Response, operation: string) {
  assert.ok(response.ok, operation + ' failed with HTTP ' + response.status);
  const result = await response.json();
  assert.equal(result.success, true, operation);
  return result;
}

try {
  const sales = await import('@/app/api/admin/sales/route');
  const inspection = await import('@/app/api/connect/events/[slug]/ownership-invite-status/route');
  const connection = await import('@/app/api/customer/events/[slug]/ownership-invite/route');
  const direct = await import('@/app/api/customer/events/[slug]/ownership/route');
  const editor = await import('@/app/api/customer/events/[slug]/editable/route');
  const dashboard = await import('@/app/api/customer/events/route');
  const publication = await import('@/app/api/admin/events/[slug]/route');
  const adminPages = await import('@/app/api/admin/pages/route');
  const customers = await import('@/app/api/admin/customers/accounts/route');
  const preview = await import('@/app/api/customer/events/[slug]/preview/route');
  const { normalizeFormConfig } = await import('@/app/page-wizard/pageWizardEditorUtils');
  const { createWizardFormActions } = await import('@/app/page-wizard/pageWizardFormActions');
  const guestbook = await import('@/app/api/guestbook/comments/route');
  const management = await import('@/app/api/customer/events/[slug]/comments/route');
  const moderation = await import('@/app/api/customer/events/[slug]/comments/[commentId]/route');
  const { getServerInvitationPageBySlug } = await import('@/server/invitationPageServerService');
  const { getInvitationDisplayPeriodEnd } = await import('@/lib/invitationProductPolicy');
  const { WEDDING_INVITATION_THEME_KEYS } = await import('@/lib/invitationThemes');
  const { buildReviewSummary, CUSTOMER_WIZARD_STEPS, prepareWizardConfigForSave } =
    await import('@/app/page-wizard/pageWizardData');

  const admin = await register('admin');
  const adminLogin = await admin.verifyAndLogin();
  await db.collection('admin-users').doc(admin.uid).create({ enabled: true });
  const other = await register('other');
  const otherLogin = await other.verifyAndLogin();

  // The unrelated invitation is also synthetic. Its data and write times must not change.
  const existing = db.collection('events').doc('unrelated-' + run);
  const original = existing.collection('content').doc('current');
  await existing.create({ eventId: existing.id, slug: existing.id, ownerUid: other.uid,
    eventType: 'wedding', visibility: { published: false }, title: '보존 확인' });
  await original.create({ version: 3, content: { slug: existing.id, displayName: '수정 금지' } });
  const before = await db.getAll(existing, original);

  const issue = (session?: string) => sales.POST(request('admin/sales', session, order));
  assert.equal((await issue()).status, 401);
  assert.equal((await issue(otherLogin)).status, 403);
  assert.equal((await sales.GET(request('admin/sales', otherLogin))).status, 403);
  // Simulate two operators submitting the same confirmed payment at once.
  const attempts = await Promise.all([issue(adminLogin), issue(adminLogin)]);
  assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
  const sale = await read(attempts.find(result => result.ok)!, 'issue');
  const slug = sale.slug as string;
  assert.ok(slug && !slug.includes(order.orderNumber));
  assert.ok(Date.parse(sale.expiresAt) > Date.now());
  assert.equal((await issue(adminLogin)).status, 409);
  const context = { params: Promise.resolve({ slug }) };
  const checkOrder = async (status: string) => {
    const result = await read(await sales.GET(request('admin/sales', adminLogin)), 'orders');
    const matches = result.orders.filter((item: { orderNumber: string }) => item.orderNumber === order.orderNumber);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].channel, order.channel);
    assert.equal(matches[0].slug, slug);
    assert.equal(matches[0].status, status);
    assert.ok(!JSON.stringify(matches[0]).includes('#token='));
  };
  await checkOrder('waiting');

  const eventId = (await db.collection('eventSlugIndex').doc(slug).get()).get('eventId');
  assert.ok(eventId && eventId !== existing.id);
  const event = db.collection('events').doc(eventId);
  const draft = await event.get();
  assert.ok(!draft.get('ownerUid'));
  assert.equal(draft.get('visibility.published'), false);
  assert.equal(draft.get('displayPeriod.isActive'), true);
  const issuedAt = draft.get('displayPeriod.startDate').toDate();
  assert.equal(Date.parse(sale.expiresAt) - issuedAt.getTime(), 7 * 24 * 60 * 60 * 1000);
  assert.equal(draft.get('displayPeriod.endDate').toMillis(), getInvitationDisplayPeriodEnd(issuedAt, 6).getTime());
  assert.equal(await getServerInvitationPageBySlug(slug), null);
  assert.ok(typeof sale.url === 'string' && URL.canParse(sale.url));
  const link = new URL(sale.url);
  assert.ok(link.pathname.replace(/\/$/, '') === '/connect/' + slug && !link.search);
  const token = new URLSearchParams(link.hash.slice(1)).get('token');
  assert.ok(token);
  const inspect = (value: string) => inspection.POST(
    request('connect/events/' + slug + '/ownership-invite-status', undefined, { token: value }), context
  ).then(response => read(response, 'inspect'));
  const invalid = await inspect(randomUUID());
  assert.equal(invalid.status, 'invalid');
  assert.equal(invalid.salesIssued, undefined);
  const valid = await inspect(token);
  assert.equal(valid.status, 'valid');
  assert.equal(valid.salesIssued, true);
  assert.ok(!JSON.stringify(valid).includes(order.orderNumber));
  const path = 'customer/events/' + slug;
  const connect = (session: string) => connection.POST(request(path + '/ownership-invite', session, { token }), context);
  const customer = await register('buyer');
  assert.equal((await connect(customer.unverified)).status, 403);
  assert.equal((await connect(adminLogin)).status, 403);
  assert.equal((await direct.POST(request(path + '/ownership', otherLogin, {}))).status, 403);
  const customerLogin = await customer.verifyAndLogin();
  assert.equal((await read(await connect(customerLogin), 'connect')).slug, slug);
  assert.equal((await event.get()).get('ownerUid'), customer.uid);
  assert.equal((await inspect(token)).status, 'consumed');
  const salesPath = '/v1/projects/' + projectId + '/databases/(default)/documents/invitationSales';
  const privateOrders = await fetch('http://' + storeHost + salesPath, {
    redirect: 'error', headers: { Authorization: 'Bearer ' + customerLogin },
  });
  assert.equal(privateOrders.status, 403, 'Customer cannot read the order collection via Firestore');
  const storedEvent = (await event.get()).data();
  assert.ok(!JSON.stringify(storedEvent).includes(order.orderNumber));
  assert.ok(!JSON.stringify(storedEvent).includes(token));
  assert.equal((await connect(otherLogin)).status, 409);
  await checkOrder('editing');
  console.log('Sales: verified signup, private issuance, duplicate protection and one-time connection passed');

  const dashboardEntry = async (session: string) => {
    const result = await read(await dashboard.GET(request('customer/events', session)), 'customer dashboard');
    assert.ok(!JSON.stringify(result).includes(order.orderNumber));
    return result.events.find((row: { slug: string }) => row.slug === slug);
  };
  assert.equal(await dashboardEntry(otherLogin), undefined);
  assert.equal((await dashboardEntry(customerLogin)).publicAccess.isPublic, false);
  const open = async (session: string) => read(await editor.GET(request(path + '/editable', session), context), 'editor');
  assert.equal((await open(otherLogin)).config, null);
  const start = await open(customerLogin);
  assert.equal(start.status, 'ready');
  const fresh = start.config;
  const empty: InvitationPageSeed = fresh.config;
  assert.equal(fresh.dataSource, 'firestore');
  assert.equal(fresh.published, false);
  assert.equal(empty.productTier, 'premium');
  assert.equal(empty.weddingDesignAccess, 'six-designs');
  assert.equal(WEDDING_INVITATION_THEME_KEYS.length, 6);
  for (const theme of WEDDING_INVITATION_THEME_KEYS) assert.equal(empty.variants[theme]?.available, true);
  for (const person of [empty.couple.groom, empty.couple.bride]) {
    assert.equal(person.name, '');
    assert.ok(!person.phone && !person.father?.name && !person.mother?.name);
  }
  assert.ok(!empty.venue && !empty.pageData?.ceremonyAddress && !empty.metadata.images.wedding);
  assert.equal(empty.pageData?.galleryImages?.length ?? 0, 0);
  assert.equal(empty.pageData?.giftInfo?.groomAccounts?.length ?? 0, 0);
  assert.equal(empty.pageData?.giftInfo?.brideAccounts?.length ?? 0, 0);

  const input = normalizeFormConfig(empty);
  assert.equal(input.pageData?.greetingAuthor, '');
  const form = createWizardFormActions({ eventType: 'wedding', updateForm: update => update(input) });
  form.handlePersonFieldChange('groom', 'name', '테스트신랑');
  form.handlePersonFieldChange('bride', 'name', '테스트신부');
  assert.equal(input.pageData?.greetingAuthor, '', '선택 입력인 서명은 이름을 입력해도 비워 둡니다.');
  assert.ok(input.displayName.includes('테스트신랑') && input.displayName.includes('테스트신부'));
  form.handleDateInputChange(String(new Date().getFullYear() + 1) + '-02-10');
  form.handleTimeInputChange('14:30');
  input.venue = '테스트 예식장';
  input.pageData = {
    ...input.pageData, venueName: input.venue, greetingMessage: '감사합니다.',
    ceremonyAddress: '서울 송파구 올림픽로 지하 265',
    kakaoMap: { latitude: 37.513859, longitude: 127.101857, level: 3, markerTitle: input.venue },
  };
  const config = prepareWizardConfigForSave(input, slug, empty);
  assert.ok(!JSON.stringify(config).includes(order.orderNumber));
  const review = buildReviewSummary(CUSTOMER_WIZARD_STEPS, fresh.defaultTheme, config, {
    slugInput: slug, persistedSlug: slug, groomKoreanName: input.couple.groom.name,
    brideKoreanName: input.couple.bride.name, groomEnglishName: '', brideEnglishName: '',
  });
  assert.deepEqual(review.flatMap(row => row.validation.messages), []);
  const save = (version: number, submit: boolean) => editor.POST(request(path + '/editable', customerLogin, {
    config, expectedVersion: version, published: true, requestPublicationReview: submit,
  }), context);
  const approve = (session: string, expectedVersion: number, expectedReviewRequestedAt?: string) =>
    publication.PATCH(request('admin/events/' + slug, session, {
      published: true, expectedVersion, expectedReviewRequestedAt,
    }, 'PATCH'), context);

  const earlyRequest = await editor.POST(request(path + '/editable', customerLogin, {
    config: empty, expectedVersion: fresh.version, requestPublicationReview: true,
  }), context);
  assert.ok(earlyRequest.status >= 400 && earlyRequest.status < 500, 'Blank draft cannot request review');
  const saved = (await read(await save(fresh.version, false), 'save private draft')).config;
  assert.equal(saved.published, false);
  assert.equal(saved.version, fresh.version + 1);
  assert.equal((await open(customerLogin)).config.config.venue, input.venue);
  assert.equal((await approve(adminLogin, saved.version)).status, 409, 'Sale needs an owner review request');
  assert.equal((await preview.GET(request(path + '/preview', otherLogin), context)).status, 403);
  const previewResponse = await preview.GET(request(path + '/preview', customerLogin), context);
  assert.equal(previewResponse.status, 200);
  const previewPage = (await previewResponse.json()).page;
  assert.equal(previewPage.venue, input.venue);
  assert.equal(previewPage.features.shareMode, 'none');
  assert.equal(previewPage.features.showGuestbook, false);
  assert.equal(await getServerInvitationPageBySlug(slug), null);
  const pending = (await read(await save(saved.version, true), 'request review')).config;
  assert.equal(pending.publicationReview?.status, 'pending');
  await checkOrder('review');
  const outdated = (await read(await save(pending.version, false), 'revise after review')).config;
  assert.equal((await approve(adminLogin, outdated.version, pending.publicationReview.requestedAt)).status, 409);
  const latest = (await read(await save(outdated.version, true), 'request latest review')).config;
  const requestedAt = latest.publicationReview.requestedAt;
  assert.equal((await approve(adminLogin, latest.version)).status, 409);
  assert.ok(requestedAt);
  assert.equal((await approve(customerLogin, latest.version, requestedAt)).status, 403);
  assert.equal(await getServerInvitationPageBySlug(slug), null);
  const guestbookPath = 'guestbook/comments?pageSlug=' + encodeURIComponent(slug);
  assert.equal((await guestbook.GET(request(guestbookPath))).status, 403);
  // Approve from the same summary and combined settings form used by the PC console.
  const { pages } = await read(await adminPages.GET(request('admin/pages', adminLogin)), 'admin events');
  const reviewPage = pages.find((row: { slug: string }) => row.slug === slug);
  assert.equal(reviewPage.salesIssued, true);
  assert.equal(reviewPage.ownershipKind, 'customer');
  assert.equal(reviewPage.contentVersion, latest.version);
  assert.equal(reviewPage.publicationReview.requestedAt, requestedAt);
  assert.equal(reviewPage.publicationReview.status, 'pending');
  const beforeApproval = { published: reviewPage.published, enabled: reviewPage.displayPeriodEnabled,
    startAt: Date.parse(reviewPage.displayPeriodStart), endAt: Date.parse(reviewPage.displayPeriodEnd) };
  await read(await publication.PATCH(request('admin/events/' + slug, adminLogin, {
    published: true, expectedVersion: reviewPage.contentVersion,
    expectedReviewRequestedAt: reviewPage.publicationReview.requestedAt,
    settings: { expected: beforeApproval, period: null },
  }, 'PATCH'), context), 'approve latest review');
  await checkOrder('published');
  const page = await getServerInvitationPageBySlug(slug);
  assert.ok(page?.published && page.venue === input.venue);
  assert.equal(page.couple.bride.name, input.couple.bride.name);
  assert.ok(!JSON.stringify(page).includes(order.orderNumber));
  console.log('Sales: empty six-design draft, wizard save, stale review rejection and approval passed');

  const { accounts, unassignedEvents } = await read(
    await customers.GET(request('admin/customers/accounts', adminLogin)), 'admin customer accounts'
  );
  const buyer = accounts.find((row: { uid: string }) => row.uid === customer.uid);
  assert.equal(buyer.emailVerified, true);
  assert.equal(buyer.linkedEvents.length, 1);
  assert.equal(buyer.linkedEvents[0].slug, slug);
  assert.equal(buyer.linkedEvents[0].published, true);
  assert.ok(!unassignedEvents.some((row: { slug: string }) => row.slug === slug));
  assert.equal((await customers.GET(request('admin/customers/accounts', customerLogin))).status, 403);
  console.log('Sales: private preview and admin customer account linkage passed');
  const returning = await customer.login();
  const current = await dashboardEntry(returning);
  assert.equal(current.publicAccess.isPublic, true);
  assert.equal(current.availableThemes.length, 6);
  const reopened = (await open(returning)).config;
  assert.equal(reopened.published, true);
  assert.equal(reopened.config.pageData.greetingAuthor ?? '', '', '공개 후 다시 열어도 빈 서명은 유지됩니다.');
  const revised = structuredClone(reopened.config);
  revised.pageData.greetingAuthor = '두 사람이 감사의 마음을 담아';
  revised.pageData.greetingMessage = '수정한 감사 인사입니다.';
  const updated = await read(await editor.POST(request(path + '/editable', returning, {
    config: revised, expectedVersion: reopened.version,
  }), context), 'edit after approval');
  assert.equal(updated.config.published, true);
  assert.equal((await getServerInvitationPageBySlug(slug))?.pageData?.greetingMessage, revised.pageData.greetingMessage);
  assert.equal((await open(returning)).config.config.pageData.greetingAuthor, revised.pageData.greetingAuthor);
  const { commentId } = await read(await guestbook.POST(request('guestbook/comments', undefined, {
    pageSlug: slug, author: '테스트 하객', message: '결혼을 축하합니다.',
  })), 'post guestbook message');
  const commentsPath = path + '/comments';
  assert.equal((await management.GET(request(commentsPath, otherLogin), context)).status, 403);
  const managed = await read(await management.GET(request(commentsPath, returning), context), 'owner guestbook');
  assert.equal(managed.comments[0]?.id, commentId);
  for (const action of ['hide', 'restore']) {
    await read(await moderation.PATCH(request(commentsPath + '/' + commentId, returning, { action }, 'PATCH'),
      { params: Promise.resolve({ slug, commentId }) }), action);
    const visible = await read(await guestbook.GET(request(guestbookPath)), 'public guestbook');
    assert.equal(visible.comments.length, action === 'hide' ? 0 : 1);
  }

  // Exercise the actual admin period controls only for the sale created above.
  const expected = { published: true, enabled: true, startAt: issuedAt.getTime(),
    endAt: draft.get('displayPeriod.endDate').toMillis() };
  const period = { enabled: true, startAt: Date.now() - 172800000, endAt: Date.now() - 86400000 };
  await read(await publication.PATCH(request('admin/events/' + slug, adminLogin, {
    published: true, expectedVersion: updated.config.version, settings: { expected, period },
  }, 'PATCH'), context), 'expire isolated sale');
  await checkOrder('ended');
  assert.equal(await getServerInvitationPageBySlug(slug), null);
  assert.equal((await dashboardEntry(returning)).publicAccess.isPublic, false);
  const after = await db.getAll(existing, original);
  after.forEach((snapshot, index) => {
    assert.deepEqual(snapshot.data(), before[index].data());
    assert.ok(snapshot.updateTime?.isEqual(before[index].updateTime!));
  });
  console.log('Sales: returning owner, dashboard, guestbook, expiry and untouched neighboring data passed');
} finally {
  await db.terminate();
  await deleteApp(app);
}
