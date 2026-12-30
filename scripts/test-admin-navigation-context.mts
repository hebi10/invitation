import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

import { buildAppRoutes } from '../src/lib/demoExperienceRoutes.ts';
import {
  getAdminWizardReturnHref,
  withAdminWizardReturnTo,
} from '../src/lib/adminWizardNavigation.ts';
import AdminEventDetailPanel from '../src/app/admin/_components/AdminEventDetailPanel.tsx';
import AdminEventList from '../src/app/admin/_components/AdminEventList.tsx';
import type { InvitationPageSummary } from '../src/services/invitationPageService.ts';

// Match the component tree's CommonJS graph under Node 20/tsx so the provider
// and its consumers share one React context instead of separate ESM/CJS copies.
const require = createRequire(import.meta.url);
const { AdminWorkGuardProvider } = require('../src/app/admin/_components/AdminWorkGuard.tsx') as typeof import('../src/app/admin/_components/AdminWorkGuard.tsx');
const { AdminOverlayProvider } = require('../src/app/admin/_components/AdminOverlayProvider.tsx') as typeof import('../src/app/admin/_components/AdminOverlayProvider.tsx');

Object.assign(globalThis, { React });
function resolveComponent<T>(component: T): T {
  return (component as T & { default?: T }).default ?? component;
}

const production = buildAppRoutes('production');
const experience = buildAppRoutes('experience');

for (const [eventType, theme, expected] of [
  ['birthday', 'birthday-minimal', '/birthday-minseo-picnic/birthday-minimal'],
  ['birthday', 'birthday-floral', '/birthday-minseo-picnic/birthday-floral'],
  ['first-birthday', 'first-birthday-mint', '/birthday-minseo-picnic/first-birthday-mint'],
  ['opening', 'opening-modern', '/birthday-minseo-picnic/opening-modern'],
  ['general-event', 'general-event-vivid', '/birthday-minseo-picnic/general-event-vivid'],
  ['wedding', 'simple', '/birthday-minseo-picnic/simple'],
] as const) {
  assert.equal(production.preview('birthday-minseo-picnic', theme, eventType), expected);
}
assert.equal(production.preview('sample', 'hanji'), '/sample/hanji');
assert.equal(production.preview('sample', 'romantic'), '/sample/simple', '관리자 미리보기에서 이전 디자인을 새 링크로 생성하지 않아야 합니다.');
assert.equal(
  experience.preview('daily-experience-wedding', 'simple', 'wedding'),
  '/experience/preview/daily-experience-wedding/simple'
);

const adminContext = '/admin?section=events&tab=pages&pageQ=test&page=3&pageSize=20&pageSort=name&published=private&review=stale&event=birthday-minseo-picnic&detail=overview';
const contextualRoutes = withAdminWizardReturnTo(production, adminContext);
const editUrl = new URL(contextualRoutes.wizardEdit('birthday-minseo-picnic'), 'https://invitation.test');
assert.equal(editUrl.pathname, '/page-wizard/birthday-minseo-picnic');
assert.equal(editUrl.searchParams.get('returnTo'), adminContext);
assert.equal(getAdminWizardReturnHref(editUrl.searchParams.get('returnTo'), production), adminContext);
assert.equal(contextualRoutes.customerDashboard(), '/my-invitations');
const resultUrl = new URL(contextualRoutes.wizardResult('birthday-minseo-picnic'), 'https://invitation.test');
assert.equal(resultUrl.pathname, '/page-wizard/birthday-minseo-picnic/result');
assert.equal(resultUrl.searchParams.get('returnTo'), adminContext);

const experienceContext = '/experience/admin?pageQ=sample&page=2&pageSort=event-date&event=daily-experience-wedding';
const experienceEditUrl = new URL(withAdminWizardReturnTo(experience, experienceContext).wizardEdit('daily-experience-wedding'), 'https://invitation.test');
assert.equal(experienceEditUrl.pathname, '/experience/page-wizard/daily-experience-wedding');
assert.equal(getAdminWizardReturnHref(experienceEditUrl.searchParams.get('returnTo'), experience), experienceContext);
assert.equal(getAdminWizardReturnHref(adminContext, experience), '/experience/admin');
assert.equal(getAdminWizardReturnHref(experienceContext, production), '/admin');
assert.equal(getAdminWizardReturnHref(null, production), '/admin');
assert.equal(getAdminWizardReturnHref('/admin/?pageQ=test&page=3&pageSort=name&event=sample', production), '/admin?pageQ=test&page=3&pageSort=name&event=sample');
assert.equal(getAdminWizardReturnHref('/experience/admin/?pageQ=sample&page=2&event=daily-experience-wedding', experience), '/experience/admin?pageQ=sample&page=2&event=daily-experience-wedding');
assert.equal(getAdminWizardReturnHref('/admin/', experience), '/experience/admin');
assert.equal(getAdminWizardReturnHref('/experience/admin/', production), '/admin');
const trailingSlashEdit = new URL(withAdminWizardReturnTo(production, '/admin/?pageQ=test&page=3').wizardEdit('sample'), 'https://invitation.test');
assert.equal(trailingSlashEdit.searchParams.get('returnTo'), '/admin?pageQ=test&page=3');
assert.equal(getAdminWizardReturnHref('/admin?pageQ=%ED%95%B4%EB%B9%84+%EC%B4%88%EB%8C%80', production), '/admin?pageQ=%ED%95%B4%EB%B9%84+%EC%B4%88%EB%8C%80');

for (const unsafePath of [
  'https://evil.example/admin?pageQ=test',
  '//evil.example/admin',
  '/\\evil.example/admin',
  'javascript:alert(1)',
  '/admin.example?pageQ=test',
  '/admin/elsewhere?pageQ=test',
  '/admin//?pageQ=test',
  '/admin/%2f?pageQ=test',
  '/admin/../my-invitations',
  '/admin%2f..%2fmy-invitations',
  '/my-invitations?pageQ=test',
  '\n/admin?pageQ=test',
]) {
  assert.equal(getAdminWizardReturnHref(unsafePath, production), '/admin', unsafePath);
}
assert.equal(
  getAdminWizardReturnHref('/admin?pageQ=test&next=%2F%2Fevil.example&returnTo=%2F%2Fevil.example#https://evil.example', production),
  '/admin?pageQ=test',
  'only administrator screen state is restored; redirect instructions are discarded'
);

const noAction = () => {};
const birthdayPage: InvitationPageSummary = {
  slug: 'birthday-minseo-picnic', eventType: 'birthday', displayName: '민서 생일',
  description: '', date: '2026-10-25', venue: '서울', createdAt: null, updatedAt: null,
  published: false, defaultTheme: 'birthday-minimal', productTier: 'standard',
  features: { maxGalleryImages: 10, shareMode: 'link', showMusic: false, showCountdown: true, showGuestbook: true },
  displayPeriodEnabled: false, displayPeriodStart: null, displayPeriodEnd: null,
  variants: {}, dataSource: 'firestore', hasCustomConfig: true, ownershipKind: 'unassigned',
};
function renderEventDetail(page: InvitationPageSummary, selectedDetailTab: 'overview' | 'period' = 'overview') {
  return renderToStaticMarkup(React.createElement(resolveComponent(AdminOverlayProvider), null,
  React.createElement(resolveComponent(AdminWorkGuardProvider), null,
  React.createElement(resolveComponent(AdminEventDetailPanel), {
    page, eventError: null, eventRefreshing: false, selectedDetailTab, mobileReadOnly: false,
    onDetailTabChange: noAction, onNavigate: noAction, updatingPublished: false, updatingTier: false,
    updatingVariantToken: null, deleting: false, issuingInvite: false, comments: [], commentsLoading: false,
    commentsRefreshing: false, commentsError: null, customerAccounts: [], accountsLoading: false, accountsError: null,
    ownershipActionToken: null, onClose: noAction, onTogglePublished: async () => true, onChangeTier: noAction,
    onEnableVariant: noAction, onDisableVariant: noAction, onRefreshEvent: noAction, onRefreshComments: noAction,
    onRefreshAccounts: noAction, onDeleteComment: noAction, onAssignCustomerOwnership: noAction,
    onClearCustomerOwnership: noAction, onIssueOwnershipInvite: noAction, onDelete: noAction,
    routes: contextualRoutes, experience: false,
  }))));
}
const detailMarkup = renderEventDetail(birthdayPage);
const legacyWedding: InvitationPageSummary = {
  ...birthdayPage, eventType: 'wedding', slug: 'previous-wedding', defaultTheme: 'simple', hasLegacyWeddingDefault: true,
};
const legacyList = renderToStaticMarkup(React.createElement(resolveComponent(AdminEventList), {
  now: new Date(),
  pages: [legacyWedding], selectedSlug: legacyWedding.slug, onSelect: noAction, routes: contextualRoutes, experience: false,
}));
for (const markup of [legacyList, renderEventDetail(legacyWedding)]) {
  assert.match(markup, /href="\/previous-wedding"/, '이전 개별 내용이 있는 청첩장의 관리자 대표 미리보기는 기본 주소를 열어야 합니다.');
}
const renderedPreviewPaths = [...detailMarkup.matchAll(/<a[^>]+href="([^"]+)"[^>]*>\s*하객 화면 보기\s*<\/a>/g)].map((match) => match[1]);
assert.deepEqual(renderedPreviewPaths, [
  '/birthday-minseo-picnic/birthday-minimal',
], 'one detail preview action uses the event type');
const reviewMarkup = renderEventDetail({
  ...birthdayPage,
  publicationReview: { status: 'pending', requestedContentVersion: 3, requestedAt: '2026-12-10T00:00:00Z' },
});
assert.ok(reviewMarkup.indexOf('최신 미리보기 열기') < reviewMarkup.indexOf('공개 설정 열기'));
assert.match(reviewMarkup, /<button[^>]+disabled=""[^>]*>공개 설정 열기<\/button>/);
const heldPage = { ...birthdayPage, billingAccessHeld: true };
assert.match(renderEventDetail(heldPage), /환불 검토로 공개 이용이 보류되었습니다/);
const heldPeriodMarkup = renderEventDetail(heldPage, 'period');
assert.match(heldPeriodMarkup, /<input[^>]+type="radio"[^>]*disabled=""/);
assert.match(heldPeriodMarkup, /민서 생일 공개 설정/);
const periodMarkup = renderEventDetail({ ...birthdayPage, ownershipKind: 'customer', ownerEmail: 'owner@example.test' }, 'period');
for (const label of ['행사일', '/birthday-minseo-picnic', 'owner@example.test', '하객 화면 보기', '편집하기', '공개 및 노출 기간 설정', '현재 하객 접근 상태', '1. 공개 상태', '2. 노출 기간', '설정 저장', '되돌리기']) {
  assert.ok(periodMarkup.includes(label), label);
}
assert.equal((periodMarkup.match(/type="radio"/g) ?? []).length, 2);
assert.doesNotMatch(periodMarkup, /<select/);
const scheduledSettings = renderEventDetail({
  ...birthdayPage, displayPeriodEnabled: true,
  displayPeriodStart: new Date('2027-02-28T15:00:00Z'),
  displayPeriodEnd: new Date('2027-03-02T14:59:59Z'),
}, 'period');
assert.match(scheduledSettings, /type="date"[^>]*value="2027-03-01"/);
assert.match(scheduledSettings, /type="date"[^>]*value="2027-03-02"/);
assert.match(scheduledSettings, /type="submit"[^>]*disabled=""[^>]*>설정 저장/);
assert.match(heldPeriodMarkup, /href="\/admin\?view=home"/);
assert.doesNotMatch(heldPeriodMarkup, /최신 내용을 미리 본 뒤 공개/);
const listMarkup = renderToStaticMarkup(React.createElement(resolveComponent(AdminEventList), {
  now: new Date(),
  pages: [birthdayPage], selectedSlug: birthdayPage.slug, onSelect: noAction, routes: contextualRoutes, experience: false,
}));
for (const markup of [detailMarkup, listMarkup]) {
  const editHref = markup.match(/<a[^>]+href="([^"]+)"[^>]*>\s*편집(?:하기)?\s*<\/a>/)?.[1];
  assert.ok(editHref, 'the administrator edit action must be available');
  const renderedEditUrl = new URL(editHref.replaceAll('&amp;', '&'), 'https://invitation.test');
  assert.equal(renderedEditUrl.searchParams.get('returnTo'), adminContext);
}

// Execute the real click handler to cover its administrator/customer branch without mocking the editor.
const wizardSource = ts.createSourceFile('PageWizardClient.tsx', readFileSync('src/app/page-wizard/PageWizardClient.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let returnHandler: ts.Expression | undefined;
let completionHandler: ts.Expression | undefined;
function findReturnHandler(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(wizardSource) === 'handleReturnToList') returnHandler = node.initializer;
  if (ts.isPropertyAssignment(node) && node.name.getText(wizardSource) === 'onComplete') completionHandler = node.initializer;
  ts.forEachChild(node, findReturnHandler);
}
findReturnHandler(wizardSource);
assert.ok(returnHandler);
function returnFromWizard(isAdminLoggedIn: boolean, routes = production, returnTo = adminContext) {
  const destinations: string[] = [];
  const handler = runInNewContext(`(${returnHandler!.getText(wizardSource)})`, {
    isSaving: false, uploadingField: null, isConnectingCustomer: false,
    reloadInFlightRef: { current: false }, hasUnsavedChanges: false, isAdminLoggedIn,
    router: { push: (destination: string) => destinations.push(destination) },
    searchParams: new URLSearchParams({ returnTo }), routes, getAdminWizardReturnHref,
  });
  handler();
  return destinations;
}
assert.deepEqual(returnFromWizard(true), [adminContext]);
assert.deepEqual(returnFromWizard(false), ['/my-invitations']);
assert.deepEqual(returnFromWizard(true, experience, experienceContext), [experienceContext]);
assert.deepEqual(returnFromWizard(false, experience, experienceContext), ['/experience/my-invitations']);
assert.deepEqual(returnFromWizard(true, production, '//evil.example'), ['/admin']);
assert.ok(completionHandler);
function completeWizard(isAdminLoggedIn: boolean, routes = production, returnTo = adminContext) {
  const destinations: string[] = [];
  const emitted = ts.transpileModule(`const complete = ${completionHandler!.getText(wizardSource)}; complete;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const complete = runInNewContext(emitted, {
    router: { push: (destination: string) => destinations.push(destination) },
    searchParams: new URLSearchParams({ returnTo }), isAdminLoggedIn, routes, withAdminWizardReturnTo,
  });
  complete('birthday-minseo-picnic');
  return destinations;
}
const savedResultUrl = new URL(completeWizard(true)[0], 'https://invitation.test');
assert.equal(savedResultUrl.pathname, '/page-wizard/birthday-minseo-picnic/result');
assert.equal(savedResultUrl.searchParams.get('returnTo'), adminContext, 'successful save completion must carry the administrator context to the result');
assert.deepEqual(completeWizard(false), ['/page-wizard/birthday-minseo-picnic/result']);
const experienceResultUrl = new URL(completeWizard(true, experience, experienceContext)[0], 'https://invitation.test');
assert.equal(experienceResultUrl.pathname, '/experience/page-wizard/birthday-minseo-picnic/result');
assert.equal(experienceResultUrl.searchParams.get('returnTo'), experienceContext);

console.log('admin navigation context checks passed');
