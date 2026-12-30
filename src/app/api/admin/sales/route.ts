import { NextResponse } from 'next/server';

import { AdminApiAuthError, verifyAdminRequest } from '@/server/adminApiAuth';
import { GENERIC_SERVER_ERROR_MESSAGE, getSafeHttpErrorMessage } from '@/server/apiErrorResponse';
import { applyScopedRateLimit, buildRateLimitHeaders } from '@/server/requestRateLimit';
import { issueSalesInvitation, listInvitationSales } from '@/server/salesInvitationService';

const headers = { 'Cache-Control': 'private, no-store' };

function failure(error: unknown) {
  if (error instanceof AdminApiAuthError) {
    return NextResponse.json({ error: getSafeHttpErrorMessage(error) }, { status: error.status, headers });
  }
  if (error instanceof Error && 'status' in error && (error.status === 400 || error.status === 409)) {
    const message = getSafeHttpErrorMessage(error as Error & { status: number });
    return NextResponse.json({ error: message }, { status: error.status, headers });
  }
  return NextResponse.json({ error: GENERIC_SERVER_ERROR_MESSAGE }, { status: 500, headers });
}

export async function GET(request: Request) {
  try {
    await verifyAdminRequest(request);
    const page = await listInvitationSales(new URL(request.url).searchParams.get('cursor'));
    return NextResponse.json({ success: true, ...page }, { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await verifyAdminRequest(request);
    const limit = await applyScopedRateLimit({
      request, scope: 'admin-invitation-sales', keyParts: [admin.uid], limit: 30, windowMs: 10 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: '발급 요청이 많습니다. 잠시 후 다시 시도해 주세요.' },
        { status: 429, headers: { ...buildRateLimitHeaders(limit), ...headers } });
    }
    const sale = await issueSalesInvitation(await request.json().catch(() => null), admin.uid);
    return NextResponse.json({ success: true, ...sale }, { status: 201, headers });
  } catch (error) {
    return failure(error);
  }
}
