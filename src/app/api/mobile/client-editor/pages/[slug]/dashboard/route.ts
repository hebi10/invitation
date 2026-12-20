import { NextResponse } from 'next/server';

import { DEFAULT_INVITATION_THEME } from '@/lib/invitationThemes';
import {
  authorizeMobileClientEditorRequest,
  buildMissingMobileClientEditorPermissionError,
  buildMobileInvitationLinks,
  hasMobileClientEditorPermission,
} from '@/server/clientEditorMobileApi';
import {
  getServerEditableInvitationPageConfig,
  getServerInvitationPageDisplayPeriodSummary,
} from '@/server/invitationPageServerService';
import { getServerPageTicketCount } from '@/server/pageTicketServerService';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const pageSlug = slug.trim();
  const { searchParams } = new URL(request.url);
  const includeComments = searchParams.get('includeComments') === 'true';

  const session = await authorizeMobileClientEditorRequest(request, pageSlug);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  if (includeComments || !hasMobileClientEditorPermission(session.permissions, 'canViewDashboard')) {
    return NextResponse.json(
      { error: buildMissingMobileClientEditorPermissionError(includeComments ? 'canManageGuestbook' : 'canViewDashboard') },
      { status: 403 }
    );
  }

  const page = await getServerEditableInvitationPageConfig(pageSlug);
  if (!page) {
    return NextResponse.json({ error: 'Invitation page was not found.' }, { status: 404 });
  }

  const [displayPeriod, ticketCount] = await Promise.all([
    getServerInvitationPageDisplayPeriodSummary(pageSlug),
    getServerPageTicketCount(pageSlug),
  ]);

  return NextResponse.json({
    page,
    // Keep the editor response shape compatible without consulting guestbook data.
    comments: [],
    commentCount: 0,
    commentsIncluded: false,
    permissions: session.permissions,
    links: buildMobileInvitationLinks(
      new URL(request.url).origin,
      pageSlug,
      page.defaultTheme ?? DEFAULT_INVITATION_THEME
    ),
    ticketCount,
    displayPeriod: {
      enabled: displayPeriod.enabled,
      startDate: displayPeriod.startDate?.toISOString() ?? null,
      endDate: displayPeriod.endDate?.toISOString() ?? null,
    },
  });
}
