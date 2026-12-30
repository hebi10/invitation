import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Panel from '../src/app/admin/_components/AdminSalesPanel.tsx';
import { AdminOverlayProvider } from '../src/app/admin/_components/AdminOverlayProvider.tsx';
import { AdminWorkGuardProvider } from '../src/app/admin/_components/AdminWorkGuard.tsx';

const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query');
Object.assign(globalThis, { React });
const client = new QueryClient();
const adminUid = 'sales-test';
const orders = ['waiting', 'editing', 'review', 'published', 'ended'].map((status, index) => ({
  status, slug: 'wedding-order-' + index, channel: '크몽', orderNumber: 'TEST-' + index,
  inviteExpired: index === 0, issuedAt: '2026-12-30T00:00:00Z',
}));
client.setQueryData(['admin-sales', adminUid], { pages: [{ orders, nextCursor: null }], pageParams: [null] });
const h = React.createElement;
const noop = () => {};
const render = (uid: string) => renderToStaticMarkup(h(QueryClientProvider, { client },
  h(AdminOverlayProvider, null, h(AdminWorkGuardProvider, null,
    h((Panel as typeof Panel & { default?: typeof Panel }).default ?? Panel, {
      adminUid: uid, eventSlugs: new Set(orders.map(order => order.slug)),
      onOpen: noop, onClose: noop, onIssued: noop, onRefresh: noop,
    })))));
const html = render(adminUid);
for (const text of ['판매용 청첩장 발급', '판매처', '주문번호', '고객 전용 링크 생성', '발급일부터 6개월',
  '7일간 한 번만', '연결 대기', '작성 중', '검토 요청', '공개 중', '이용 종료', '링크 만료',
  '크몽 TEST-0 고객 연결', '크몽 TEST-2 공개 검토', '크몽 TEST-3 상세 보기']) {
  assert.ok(html.includes(text), 'Missing sales control or state ' + text);
}
assert.ok(!html.includes('#token='));
assert.ok(!render('another-admin').includes('TEST-0'));
client.clear();
console.log('Sales: admin issuance form, actions, status table and account isolation rendered');
