import { getCurrentFirebaseIdToken } from './adminAuth';
import type { AdminOwnershipInviteResult } from './eventOwnershipInviteService';

export interface AdminSale {
  channel: string;
  orderNumber: string;
  slug: string;
  issuedAt: string;
  status: 'waiting' | 'editing' | 'review' | 'published' | 'ended';
  inviteExpired: boolean;
}

type Order = Pick<AdminSale, 'channel' | 'orderNumber'>;

async function headersFor(expectedUid: string) {
  const idToken = await getCurrentFirebaseIdToken({ expectedUid });
  if (!idToken) throw new Error('관리자 계정으로 다시 로그인해 주세요.');
  return { Authorization: `Bearer ${idToken}` };
}

export async function getAdminSales(expectedUid: string, cursor: string | null, signal: AbortSignal) {
  const url = cursor ? `/api/admin/sales/?cursor=${encodeURIComponent(cursor)}` : '/api/admin/sales/';
  const response = await fetch(url, { headers: await headersFor(expectedUid), cache: 'no-store', signal });
  const data = await response.json().catch(() => null) as {
    success?: boolean; error?: string; orders?: AdminSale[]; nextCursor?: string | null;
  } | null;
  if (!response.ok || data?.success !== true || !Array.isArray(data.orders) ||
      data.orders.some(row => !row?.slug || typeof row.orderNumber !== 'string' ||
        typeof row.channel !== 'string' || !Number.isFinite(Date.parse(row.issuedAt)) ||
        !['waiting', 'editing', 'review', 'published', 'ended'].includes(row.status)) ||
      (data.nextCursor != null && typeof data.nextCursor !== 'string')) {
    throw new Error(data?.error || '판매 내역을 확인하지 못했습니다. 새로고침해 주세요.');
  }
  const orders = data.orders.map(({ channel, orderNumber, slug, issuedAt, status, inviteExpired }) =>
    ({ channel, orderNumber, slug, issuedAt, status, inviteExpired }));
  return { orders, nextCursor: data.nextCursor || null };
}

export async function issueAdminSale(
  expectedUid: string,
  { channel, orderNumber }: Order
): Promise<AdminOwnershipInviteResult> {
  const response = await fetch('/api/admin/sales/', {
    method: 'POST',
    headers: { ...await headersFor(expectedUid), 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ channel, orderNumber }),
  });
  if (response.status === 409) {
    throw new Error('이미 발급한 주문입니다. 판매 내역에서 해당 주문의 고객 연결을 확인해 주세요.');
  }
  const data = await response.json().catch(() => null) as {
    success?: boolean; error?: string; slug?: string; url?: string; expiresAt?: string;
  } | null;
  const expiresAt = new Date(data?.expiresAt ?? '');
  if (!response.ok || data?.success !== true || !data.slug || !data.url || Number.isNaN(expiresAt.getTime())) {
    throw new Error(data?.error || '발급 결과를 확인하지 못했습니다. 판매 내역에서 주문번호를 확인해 주세요.');
  }
  return { slug: data.slug, url: data.url, expiresAt };
}
