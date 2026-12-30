import assert from 'node:assert/strict';

import { buildEmptySaleInvitation } from '@/server/invitationPageServerService';
import { parseSalesOrder, getSalesOrderKey } from '@/server/salesInvitationService';
import { getSalesStatus } from '@/server/repositories/salesInvitationRepository';
import { buildInvitationPageConfigRecordFromEventContent, normalizeEventSummaryRecord } from '@/server/repositories/eventReadThroughDtos';
import { assertInvitationReadyForPublication } from '@/lib/invitationPublication';
import { mergeInvitationPageSeed } from '@/lib/invitationPagePersistence';
import { getWeddingPreviewThemeKeys } from '@/lib/eventPreviewLinks';

const order = parseSalesOrder({ channel: ' 크몽 ', orderNumber: ' 0001-a ' });
assert.deepEqual(order, { channel: '크몽', orderNumber: '0001-a' });
assert.equal(getSalesOrderKey(order), getSalesOrderKey({ ...order, orderNumber: '0001-A' }));
assert.notEqual(getSalesOrderKey(order), getSalesOrderKey({ ...order, channel: '다른 판매처' }));
for (const invalid of [
  null, {}, { ...order, orderNumber: 1 }, { ...order, channel: ' ' },
  { ...order, orderNumber: 'a/b' }, { ...order, orderNumber: 'a'.repeat(65) },
  { ...order, published: true }, { ...order, ownerUid: 'forbidden' }, { ...order, slug: 'existing' },
]) assert.throws(() => parseSalesOrder(invalid), { status: 400 });

const slug = 'wedding-fixture-sale';
const blank = buildEmptySaleInvitation(slug);
assert.equal(blank.productTier, 'premium');
assert.equal(blank.weddingDesignAccess, 'six-designs');
assert.deepEqual(Object.keys(blank.variants).sort(), [...getWeddingPreviewThemeKeys()].sort());
for (const design of getWeddingPreviewThemeKeys()) assert.ok(blank.variants[design]?.available);
assert.equal(blank.couple.groom.name, '');
assert.equal(blank.couple.bride.name, '');
assert.equal(blank.metadata.images.wedding, '');
assert.equal(blank.venue, '');
assert.deepEqual(blank.pageData?.galleryImages, []);
assert.deepEqual(blank.pageData?.giftInfo?.groomAccounts, []);
assert.deepEqual(blank.pageData?.giftInfo?.brideAccounts, []);
assert.equal(blank.pageData?.themeOverrides, undefined);
assert.throws(() => assertInvitationReadyForPublication(blank));
assert.equal(mergeInvitationPageSeed(undefined, { ...blank }, slug), null);

const now = new Date('2026-12-30T00:00:00.000Z');
const summary = normalizeEventSummaryRecord('fixture', {
  slug, eventType: 'wedding', salesIssued: true, published: false, visibility: { published: false },
})!;
const stored = { version: 1, content: blank, slug, eventType: 'wedding' };
assert.equal(buildInvitationPageConfigRecordFromEventContent(summary, stored)?.config.couple.groom.name, '');
assert.equal(buildInvitationPageConfigRecordFromEventContent({ ...summary, salesIssued: undefined }, stored), null);
assert.equal(buildInvitationPageConfigRecordFromEventContent({ ...summary, published: true }, stored), null);
assert.equal(buildInvitationPageConfigRecordFromEventContent(summary, { ...stored, version: 2 }), null);

assert.equal(getSalesStatus(summary, 1, now), 'waiting');
const linked = { ...summary, ownerUid: 'buyer' };
assert.equal(getSalesStatus(linked, 1, now), 'editing');
const review = { ...linked, publicationReview: { requestedByUid: 'buyer', requestedContentVersion: 2, requestedAt: now } };
assert.equal(getSalesStatus(review, 2, now), 'review');
assert.equal(getSalesStatus(review, 3, now), 'editing');
assert.equal(getSalesStatus({ ...review, ownerUid: 'another' }, 2, now), 'editing');
assert.equal(getSalesStatus({ ...linked, published: true, visibility: null }, 3, now), 'published');
assert.equal(getSalesStatus({ ...linked, displayPeriod: {
  isActive: true, startDate: new Date(0), endDate: new Date(1),
} }, 3, now), 'ended');
console.log('Sales order validation, blank drafts, six themes and lifecycle checks passed');
