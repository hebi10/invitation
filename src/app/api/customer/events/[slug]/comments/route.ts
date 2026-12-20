import { NextResponse } from 'next/server';

import {
  GENERIC_SERVER_ERROR_MESSAGE,
  getInternalErrorReason,
  toSafeHttpErrorResponse,
} from '@/server/apiErrorResponse';
import {
  CustomerApiAuthError,
  verifyCustomerUid,
} from '@/server/customerApiAuth';
import { listCustomerEventGuestbookComments } from '@/server/customerEventsService';
import { CustomerEventClaimError } from '@/server/customerEventClaimPolicy';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ownerUid = await verifyCustomerUid(request, { requireVerified: true });
    const { slug } = await context.params;
    const comments = await listCustomerEventGuestbookComments(ownerUid, slug);

    return NextResponse.json({
      success: true,
      comments,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof CustomerApiAuthError || error instanceof CustomerEventClaimError) {
      return toSafeHttpErrorResponse(error);
    }

    const message = getInternalErrorReason(error);
    const status =
      message === '로그인한 계정에 연결된 청첩장만 관리할 수 있습니다.' ? 403 : 500;
    const responseMessage = status >= 500 ? GENERIC_SERVER_ERROR_MESSAGE : message;

    return NextResponse.json({ error: responseMessage }, { status });
  }
}
