import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { buildConnectReturnTo } from '@/lib/customerAuthReturn';
import { PUBLIC_SITE_ORIGIN } from '@/lib/invitationMetadata';
import { createOwnershipInviteToken, hashOwnershipInviteToken, OWNERSHIP_INVITE_TTL_MS } from './eventOwnershipInvitePolicy';
import { buildEmptySaleInvitation } from './invitationPageServerService';
import { createInvitationSale } from './repositories/salesInvitationRepository';

export { listInvitationSales } from './repositories/salesInvitationRepository';

export function parseSalesOrder(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => key !== 'channel' && key !== 'orderNumber')) {
    throw Object.assign(new Error('판매처와 주문번호만 입력해 주세요.'), { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const channel = typeof input.channel === 'string' ? input.channel.normalize('NFKC').trim().replace(/ +/g, ' ') : '';
  const orderNumber = typeof input.orderNumber === 'string' ? input.orderNumber.normalize('NFKC').trim() : '';
  if (!/^[가-힣A-Za-z0-9 _-]{1,30}$/.test(channel) || !/[가-힣A-Za-z0-9]/.test(channel) ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(orderNumber) || !/[A-Za-z0-9]/.test(orderNumber)) {
    throw Object.assign(new Error('판매처와 주문번호를 확인해 주세요. 주문번호는 영문, 숫자, 하이픈, 밑줄을 사용할 수 있습니다.'), { status: 400 });
  }
  return { channel, orderNumber };
}

export function getSalesOrderKey({ channel, orderNumber }: ReturnType<typeof parseSalesOrder>) {
  return createHash('sha256').update(JSON.stringify([channel.toLowerCase(), orderNumber.toLowerCase()])).digest('hex');
}

export async function issueSalesInvitation(body: unknown, adminUid: string) {
  const order = parseSalesOrder(body);
  const slug = 'wedding-' + randomBytes(10).toString('hex');
  const token = createOwnershipInviteToken();
  const path = buildConnectReturnTo(slug, token);
  if (!path) throw new Error('Invalid customer connection path.');
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + OWNERSHIP_INVITE_TTL_MS);
  await createInvitationSale({
    key: getSalesOrderKey(order), order, config: buildEmptySaleInvitation(slug),
    issuedAt, expiresAt, createdByUid: adminUid, tokenHash: hashOwnershipInviteToken(token),
  });
  return {
    slug, url: `${PUBLIC_SITE_ORIGIN}${path}`,
    expiresAt: expiresAt.toISOString(),
  };
}
