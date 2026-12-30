import { NextResponse } from 'next/server';
import { isGuestbookCommentAction } from '@/lib/guestbookComments';
import { normalizeInvitationPageSlugInput } from '@/lib/invitationPagePersistence';
import { moderateAdminEventComment } from '@/server/repositories/eventCommentRepository';

import { AdminApiAuthError, verifyAdminRequest } from '@/server/adminApiAuth';
import { toSafeHttpErrorResponse } from '@/server/apiErrorResponse';
import { listAdminComments } from '@/server/adminCommentsService';

export async function GET(request: Request) {
  try {
    await verifyAdminRequest(request);
    const comments = await listAdminComments(new URL(request.url).searchParams.get('includeHidden') === '1');

    return NextResponse.json({
      success: true,
      comments,
    });
  } catch (error) {
    if (error instanceof AdminApiAuthError) {
      return toSafeHttpErrorResponse(error);
    }

    console.error('[api/admin/comments] failed to list comments', error);
    return NextResponse.json(
      { error: '방명록 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    await verifyAdminRequest(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const pageSlug = normalizeInvitationPageSlugInput(typeof body?.pageSlug === 'string' ? body.pageSlug : '');
    if (!pageSlug || pageSlug.includes('/') || typeof body?.id !== 'string' ||
        !body.id.trim() || body.id.trim() !== body.id || body.id.includes('/') || body.id === '.' || body.id === '..' ||
        typeof body.collectionName !== 'string' || !isGuestbookCommentAction(body.action)) {
      return NextResponse.json({ error: '변경할 방명록과 작업을 확인해 주세요.' }, { status: 400 });
    }
    await moderateAdminEventComment(pageSlug, body.collectionName, body.id, body.action);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AdminApiAuthError) return toSafeHttpErrorResponse(error);
    if (error instanceof Error && 'status' in error && error.status === 409) {
      return NextResponse.json({ error: '상태가 변경되었습니다. 방명록을 새로고침해 주세요.' }, { status: 409 });
    }
    return NextResponse.json({ error: '방명록을 변경하지 못했습니다.' }, { status: 500 });
  }
}
