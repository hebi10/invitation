import assert from 'node:assert/strict';

import { initializeApp, deleteApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-invitation-rules';
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

if (!EMULATOR_HOST) {
  throw new Error('FIRESTORE_EMULATOR_HOST is required. Run through firebase emulators:exec.');
}

function base64UrlEncode(value: unknown) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function createAuthToken(uid: string) {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64UrlEncode({ alg: 'none', typ: 'JWT' }),
    base64UrlEncode({
      aud: PROJECT_ID,
      auth_time: now,
      exp: now + 3600,
      firebase: {
        identities: {},
        sign_in_provider: 'password',
      },
      iat: now,
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      sub: uid,
      user_id: uid,
    }),
    '',
  ].join('.');
}

function documentUrl(path: string) {
  return `http://${EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
}

function authHeaders(uid?: string) {
  return uid
    ? {
        Authorization: `Bearer ${createAuthToken(uid)}`,
        'Content-Type': 'application/json',
      }
    : {
        'Content-Type': 'application/json',
      };
}

async function restGet(path: string, uid?: string) {
  return fetch(documentUrl(path), {
    headers: authHeaders(uid),
  });
}

async function restPatch(path: string, fields: Record<string, unknown>, uid?: string) {
  const updateMask = Object.keys(fields)
    .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
    .join('&');

  return fetch(`${documentUrl(path)}?${updateMask}`, {
    body: JSON.stringify({ fields: toFirestoreFields(fields) }),
    headers: authHeaders(uid),
    method: 'PATCH',
  });
}

async function restDelete(path: string, uid?: string) {
  return fetch(documentUrl(path), {
    headers: authHeaders(uid),
    method: 'DELETE',
  });
}

function toFirestoreFields(values: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, toFirestoreValue(value)])
  );
}

function toFirestoreValue(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    return { stringValue: value };
  }

  if (typeof value === 'boolean') {
    return { booleanValue: value };
  }

  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }

  if (value === null) {
    return { nullValue: null };
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return {
      mapValue: {
        fields: toFirestoreFields(value as Record<string, unknown>),
      },
    };
  }

  throw new Error(`Unsupported Firestore REST value: ${String(value)}`);
}

async function expectAllowed(response: Response, label: string) {
  if (!response.ok) {
    const body = await response.text();
    assert.fail(`${label} expected allow, got ${response.status}: ${body}`);
  }
}

async function expectDenied(response: Response, label: string) {
  assert.equal(response.ok, false, `${label} should be denied`);
  assert.equal(response.status, 403, `${label} should return 403`);
}

const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);

await db.recursiveDelete(db.collection('events'));
await db.recursiveDelete(db.collection('eventSlugIndex'));
await db.recursiveDelete(db.collection('admin-users'));
await db.recursiveDelete(db.collection('eventSecrets'));
await db.recursiveDelete(db.collection('billingFulfillments'));
await db.recursiveDelete(db.collection('settings'));
await db.recursiveDelete(db.collection('demoExperiences'));

await db.collection('admin-users').doc('admin-1').set({ enabled: true });
await db.collection('admin-users').doc('admin-disabled').set({ enabled: false });
await db.collection('events').doc('event-1').set({
  eventId: 'event-1',
  slug: 'public-event',
  ownerUid: 'owner-1',
  ownerEmail: 'customer@example.test',
  displayName: 'Public Event',
  productTier: 'standard',
  featureFlags: {},
  ticketBalance: 1,
  ticketCount: 1,
  stats: {
    ticketBalance: 1,
    ticketCount: 1,
  },
  visibility: {
    published: true,
  },
});
await db.collection('events').doc('event-2').set({
  eventId: 'event-2',
  slug: 'private-event',
  ownerUid: 'owner-1',
  displayName: 'Private Event',
  visibility: {
    published: false,
  },
});
await db.collection('events').doc('event-1').collection('content').doc('current').set({
  schemaVersion: 1,
  eventType: 'wedding',
  slug: 'public-event',
  productTier: 'standard',
  featureFlags: {},
  content: {
    productTier: 'standard',
    features: {},
    displayName: 'Public Event',
  },
});

const now = Timestamp.now();
const minute = 60_000;
const before = Timestamp.fromMillis(now.toMillis() - minute);
const after = Timestamp.fromMillis(now.toMillis() + minute);

const periodEvents = [
  {
    id: 'event-active-window',
    slug: 'active-window',
    displayPeriod: {
      isActive: true,
      startDate: before,
      endDate: after,
    },
  },
  {
    id: 'event-scheduled',
    slug: 'scheduled',
    displayPeriod: {
      isActive: true,
      startDate: after,
      endDate: Timestamp.fromMillis(after.toMillis() + minute),
    },
  },
  {
    id: 'event-expired',
    slug: 'expired',
    displayPeriod: {
      isActive: true,
      startDate: Timestamp.fromMillis(before.toMillis() - minute),
      endDate: before,
    },
  },
  {
    id: 'event-incomplete',
    slug: 'incomplete',
    displayPeriod: {
      isActive: true,
      startDate: before,
    },
  },
  {
    id: 'event-disabled-period',
    slug: 'disabled-period',
    displayPeriod: {
      isActive: false,
    },
    visibilityDates: {
      displayStartAt: Timestamp.fromMillis(before.toMillis() - minute),
      displayEndAt: before,
    },
  },
] as const;

for (const event of periodEvents) {
  await db.collection('events').doc(event.id).set({
    eventId: event.id,
    slug: event.slug,
    ownerUid: 'owner-1',
    displayName: event.slug,
    visibility: {
      published: true,
      ...('visibilityDates' in event ? event.visibilityDates : {}),
    },
    displayPeriod: event.displayPeriod,
  });
  await db.collection('events').doc(event.id).collection('content').doc('current').set({
    slug: event.slug,
    content: { displayName: event.slug },
  });
}
await db.collection('eventSlugIndex').doc('public-event').set({
  eventId: 'event-1',
  slug: 'public-event',
  status: 'active',
});
await db.collection('eventSlugIndex').doc('private-event').set({
  eventId: 'event-2',
  slug: 'private-event',
  status: 'active',
});
await db.collection('events').doc('event-1').collection('comments').doc('comment-1').set({
  author: 'Guest',
  message: 'Congratulations',
  pageSlug: 'public-event',
  status: 'visible',
});
await db.collection('events').doc('event-1').collection('linkTokens').doc('token-1').set({
  status: 'active',
});
await db
  .collection('events')
  .doc('event-1')
  .collection('ownershipInvites')
  .doc('current')
  .set({
    tokenHash: 'hash-only',
    status: 'active',
    createdAt: now,
    expiresAt: after,
  });
await db.collection('eventSecrets').doc('event-1').set({ passwordHash: 'hash' });
await db.collection('billingFulfillments').doc('transaction-1').set({
  status: 'processing',
});
await db.collection('settings').doc('app').set({ enabled: true });
await db.collection('demoExperiences').doc('2026-08-03').set({
  dateKey: '2026-08-03',
});

await expectDenied(await restGet('events/event-1'), 'public event root contains private customer fields');
await expectDenied(await restGet('events/event-1', 'other-1'), 'unrelated customer cannot read root account fields');
await expectAllowed(await restGet('events/event-1', 'admin-1'), 'admin retains event root access');
await expectAllowed(await restGet('events/event-1/content/current'), 'public content remains readable');
const toggleContent = db.collection('events').doc('event-1').collection('content').doc('current');
for (const field of ['showGroomFamily', 'showBrideFamily', 'showAccounts', 'showWreathGuide']) {
  await toggleContent.update({ 'content.pageData': { [field]: false } });
  await expectDenied(await restGet('events/event-1/content/current'), field + ' hidden in raw content');
  await expectAllowed(await restGet('events/event-1/content/current', 'owner-1'), field + ' retained for owner');
  await expectAllowed(await restGet('events/event-1/content/current', 'admin-1'), field + ' retained for admin');
  await toggleContent.update({ 'content.pageData': { [field]: true } });
  await expectAllowed(await restGet('events/event-1/content/current'), field + ' visible again');
}
const flatContent = toggleContent.parent.doc('legacy-flat');
await flatContent.set({ pageData: { showAccounts: false } });
await expectDenied(await restGet('events/event-1/content/legacy-flat'), 'hidden flat legacy account');
await expectAllowed(await restGet('events/event-1/content/legacy-flat', 'owner-1'), 'owner of flat content');
await flatContent.update({ 'pageData.showAccounts': true });
await expectAllowed(await restGet('events/event-1/content/legacy-flat'), 'visible flat legacy account');
await expectDenied(await restGet('events/event-2'), 'private event read by visitor');
await expectAllowed(
  await restGet('events/event-active-window/content/current'),
  'active display period'
);
await expectDenied(
  await restGet('events/event-scheduled/content/current'),
  'scheduled display period'
);
await expectDenied(
  await restGet('events/event-expired/content/current'),
  'expired display period'
);
await expectDenied(
  await restGet('events/event-incomplete/content/current'),
  'incomplete active display period'
);
await expectAllowed(
  await restGet('events/event-disabled-period/content/current'),
  'disabled period ignores stale visibility dates'
);

for (const status of ['pending', 'running', 'failed']) {
  await db.collection('events').doc('event-1').update({ deletion: { status } });
  await expectDenied(
    await restGet('events/event-1/content/current'),
    `public content blocked during ${status} deletion`
  );
}
await db.collection('events').doc('event-1').update({ deletion: null });
await db.collection('events').doc('event-1').update({ billingAccessHold: 'play_test_fixture' });
await expectDenied(await restGet('events/event-1/content/current'), 'held event public content read');
await expectAllowed(await restGet('events/event-1/content/current', 'owner-1'), 'held event owner can retain content');
await expectDenied(await restPatch('events/event-1', { billingAccessHold: null }, 'admin-1'), 'admin client cannot bypass server review');
await expectDenied(await restPatch('events/event-1', { billingAccessHold: null }, 'owner-1'), 'owner cannot bypass refund review');
await db.collection('events').doc('event-1').update({ billingAccessHold: null });
await expectAllowed(await restGet('events/event-1', 'owner-1'), 'owned event read by owner');
await expectAllowed(
  await restPatch('events/event-1', { displayName: 'Updated Public Event' }, 'owner-1'),
  'owned event summary update by owner'
);
for (const [field, value] of [
  ['ownerUid', 'owner-2'],
  ['productTier', 'premium'],
  ['ticketBalance', 99],
  ['slug', 'changed-slug'],
  ['displayPeriod', { isActive: false }],
  ['visibility', { published: true, displayEndAt: '2099-01-01' }],
  ['ownerEmail', 'different@example.test'],
  ['security', { hasPassword: false }],
  ['deletion', { status: 'active' }],
] as const) {
  await expectDenied(
    await restPatch(`events/event-1`, { [field]: value }, 'owner-1'),
    `owned event protected field ${field}`
  );
}
await expectDenied(
  await restPatch(
    'events/event-1/content/current',
    {
      content: {
        productTier: 'premium',
        features: {},
        displayName: 'Public Event',
      },
    },
    'owner-1'
  ),
  'owned event content product tier'
);
const guestbookPath = 'events/event-1/comments/comment-1';
const guestbookRef = db.doc(guestbookPath);
// These historical shapes are read in place, without filling missing moderation fields.
await expectAllowed(await restGet(guestbookPath), 'legacy visible status');
const legacyEntry = { author: 'Guest', message: 'Congratulations' };
const priorEntry = { ...legacyEntry, pageSlug: 'public-event', status: 'public', deleted: false };
const expired = Timestamp.fromMillis(Date.now() - 86400000);
const future = Timestamp.fromMillis(Date.now() + 86400000);
const guestbookCases = [
  ['no-flags', legacyEntry, true],
  ['no-status', { ...legacyEntry, deleted: false }, true],
  ['no-deleted', { ...legacyEntry, status: 'public' }, true],
  ['no-deadline', priorEntry, true],
  ['future-deadline', { ...priorEntry, scheduledDeleteAt: future }, true],
  ['expired', { ...priorEntry, scheduledDeleteAt: expired }, false],
  ['hidden', { ...legacyEntry, status: 'hidden' }, false],
  ['pending', { ...legacyEntry, status: 'pending_delete', scheduledDeleteAt: future }, false],
  ['deleted', { ...legacyEntry, deleted: true }, false],
  ['deleted-wins', { ...priorEntry, deleted: true }, false],
  ['hidden-marker', { ...legacyEntry, hiddenAt: expired }, false],
  ['deleted-marker', { ...legacyEntry, deletedAt: expired }, false],
  ['unknown-status', { ...priorEntry, status: 'unknown', scheduledDeleteAt: null }, false],
  ['invalid-flag', { ...priorEntry, deleted: 'false', scheduledDeleteAt: null }, false],
  ['invalid-deadline', { ...priorEntry, scheduledDeleteAt: 'invalid' }, false],
  ['wrong-event', { ...legacyEntry, eventId: 'event-2' }, false],
  ['wrong-slug', { ...priorEntry, slug: 'private-event' }, false],
  ['wrong-page', { ...legacyEntry, pageSlug: 'private-event' }, false],
  ['unknown-field', { ...legacyEntry, privateNote: 'internal' }, false],
  ['no-message', { author: 'Guest' }, false],
] as const;
for (const [label, data, visible] of guestbookCases) {
  const ref = guestbookRef.parent.doc(label);
  await ref.create(data);
  const check = visible ? expectAllowed : expectDenied;
  await check(await restGet(ref.path), 'guestbook ' + label);
}
await expectDenied(await restGet(guestbookRef.parent.path), 'unfiltered guestbook collection');
const privateComment = db.doc('events/event-2/comments/legacy');
await privateComment.create(legacyEntry);
await expectDenied(await restGet(privateComment.path), 'private event legacy entry');
await guestbookRef.update({ status: 'public', deleted: false, scheduledDeleteAt: null });
await expectAllowed(await restGet(guestbookPath), 'public guestbook entry');
await db.doc('events/event-1').update({ 'featureFlags.showGuestbook': false });
await expectDenied(await restGet(guestbookPath), 'disabled guestbook');
await expectDenied(await restGet(guestbookRef.parent.doc('no-flags').path), 'disabled legacy guestbook');
await db.doc('events/event-1').update({ 'featureFlags.showGuestbook': true });
for (const status of ['hidden', 'pending_delete']) {
  await guestbookRef.update({ status });
  await expectDenied(await restGet(guestbookPath), 'non-public entry');
  await expectDenied(await restGet(guestbookPath, 'owner-1'), 'owner must use the verified guestbook API');
  await expectAllowed(await restGet(guestbookPath, 'admin-1'), 'admin moderation');
}
await expectDenied(
  await restPatch('events/event-1/comments/comment-1', { status: 'hidden' }, 'owner-1'),
  'owned comment direct update by owner'
);
await expectDenied(
  await restDelete('events/event-1/comments/comment-1', 'owner-1'),
  'owned comment direct delete by owner'
);
await expectDenied(
  await restPatch('events/event-1/comments/comment-1', { status: 'hidden' }, 'other-1'),
  'foreign comment direct update by another customer'
);
await db.collection('events').doc('event-1').collection('comments').doc('comment-1').set({
  author: 'Guest',
  message: 'Congratulations',
  pageSlug: 'public-event',
  status: 'visible',
});
await expectAllowed(
  await restPatch('events/event-1/comments/comment-1', { status: 'hidden' }, 'admin-1'),
  'comment update by admin'
);
await expectDenied(
  await restPatch('events/event-1/comments/comment-1', { status: 'hidden' }, 'admin-disabled'),
  'comment update by disabled admin'
);
await expectDenied(
  await restPatch('events/event-1/comments/comment-public-create', {
    author: 'Guest',
    message: 'Hello',
    pageSlug: 'public-event',
  }),
  'public comment direct create'
);
await expectDenied(
  await restPatch('eventSlugIndex/public-event', { eventId: 'event-2' }, 'owner-1'),
  'owned slug index event id change'
);
await expectDenied(
  await restPatch('eventSlugIndex/public-event', { slug: 'changed-slug' }, 'owner-1'),
  'owned slug index slug change'
);
await expectDenied(
  await restPatch('eventSlugIndex/public-event', { status: 'redirect' }, 'other-1'),
  'foreign slug index update'
);
await expectDenied(
  await restGet('eventSecrets/event-1', 'owner-1'),
  'server-only secret read by owner'
);
await expectDenied(
  await restPatch('eventSecrets/event-1', { passwordHash: 'hash' }, 'owner-1'),
  'server-only secret write by owner'
);
await expectDenied(
  await restGet('billingFulfillments/transaction-1', 'owner-1'),
  'billing fulfillment read by owner'
);
await expectDenied(
  await restGet('settings/app', 'owner-1'),
  'settings read by owner'
);
await expectDenied(
  await restGet('events/event-1/linkTokens/token-1', 'owner-1'),
  'link token read by owner'
);
await expectDenied(
  await restPatch(
    'events/event-1/linkTokens/token-1',
    { status: 'revoked' },
    'owner-1'
  ),
  'link token write by owner'
);

for (const identity of [
  { uid: undefined, label: 'anonymous visitor' },
  { uid: 'owner-1', label: 'event owner' },
  { uid: 'admin-1', label: 'administrator' },
]) {
  await expectDenied(
    await restGet('demoExperiences/2026-08-03', identity.uid),
    `demo experience read by ${identity.label}`
  );
  await expectDenied(
    await restPatch(
      'demoExperiences/2026-08-03',
      { dateKey: '2026-08-03' },
      identity.uid
    ),
    `demo experience write by ${identity.label}`
  );
  await expectDenied(
    await restGet('events/event-1/ownershipInvites/current', identity.uid),
    `ownership invite read by ${identity.label}`
  );
  await expectDenied(
    await restPatch(
      'events/event-1/ownershipInvites/current',
      { status: 'consumed' },
      identity.uid
    ),
    `ownership invite update by ${identity.label}`
  );
  await expectDenied(
    await restPatch(
      'events/event-1/ownershipInvites/new-invite',
      { status: 'active' },
      identity.uid
    ),
    `ownership invite create by ${identity.label}`
  );
  await expectDenied(
    await restDelete('events/event-1/ownershipInvites/current', identity.uid),
    `ownership invite delete by ${identity.label}`
  );
}

await deleteApp(app);
console.log('firestore rules emulator checks passed');
