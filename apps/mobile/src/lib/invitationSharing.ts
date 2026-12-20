import { getInvitationVisibility } from '../features/manage/invitationVisibility';
import { describeServerInterruption, MobileApiError } from './apiErrors';
import type { MobileSessionResponse } from './apiTypes';
import type { LinkedInvitationCard } from './linkedInvitationCards';
import { buildInvitationShareLinks } from './invitationShareLinks';
import { isWeddingInvitationThemeKey } from './invitationThemes';

type ShareCard = Pick<LinkedInvitationCard, 'slug' | 'published' | 'displayPeriod'>;
export type MobileShareAction = { kind: 'base' } | { kind: 'copy' | 'kakao'; theme: string };

const unavailable = { url: null, notice: '공개 상태를 확인하지 못했습니다. 로그인과 네트워크 연결을 확인해 주세요.' };

function getShareBlockNotice(card: ShareCard, now: number) {
  const visibility = getInvitationVisibility(card.published, card.displayPeriod, now);
  return visibility.isPublic ? '' : `${visibility.label} 상태입니다. 공개 상태와 노출 기간을 확인한 뒤 공유해 주세요.`;
}

export function getMobilePublicLinkTarget(
  origin: string,
  card: ShareCard & Pick<LinkedInvitationCard, 'publicUrl'>,
  now = Date.now()
) {
  const notice = getShareBlockNotice(card, now);
  if (notice) return { url: null, notice };

  // The dashboard supplies a bare /slug link. Never copy a session URL or a slug alone.
  const address = card.publicUrl?.trim();
  try {
    const site = new URL(origin);
    if (address && /^https?:$/.test(site.protocol) && !site.username && !site.password
      && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(card.slug)
      && address.replace(/\/$/, '') === `${site.origin}/${card.slug}`) {
      return { url: address, notice: '' };
    }
  } catch {
    // An invalid origin cannot be used to check a cached invitation.
  }
  return { url: null, notice: '하객용 공개 주소를 확인할 수 없습니다. 청첩장을 다시 열어 주세요.' };
}

function buildMobileDesignTarget(
  origin: string,
  card: ShareCard,
  action: Extract<MobileShareAction, { theme: string }>,
  now = Date.now()
) {
  const notice = getShareBlockNotice(card, now);
  if (notice) return { url: null, notice };
  const links = buildInvitationShareLinks(origin, card.slug, action.theme);
  return links
    ? { url: action.kind === 'copy' ? links.publicUrl : links.kakaoShareUrl, notice: '' }
    : { url: null, notice: '공유할 청첩장 주소와 디자인을 확인하지 못했습니다.' };
}

export function buildMobileKakaoShareTarget(origin: string, card: ShareCard, theme: string, now = Date.now()) {
  return buildMobileDesignTarget(origin, card, { kind: 'kakao', theme }, now);
}

// The linked card can be stale. Only an authenticated, freshly read page can authorize sharing.
export async function getVerifiedMobileShareTarget(
  origin: string,
  { slug, session }: Pick<LinkedInvitationCard, 'slug' | 'session'>,
  action: MobileShareAction,
  validateSession: (origin: string, slug: string, token: string) => Promise<MobileSessionResponse>,
  now?: number
) {
  if (session?.pageSlug !== slug || !session.token.trim()) return unavailable;
  try {
    const { authenticated, pageSlug, page, links, dashboardPage } = await validateSession(origin, slug, session.token);
    if (authenticated !== true || pageSlug !== slug || !page || page.slug !== slug ||
        typeof page.published !== 'boolean' || typeof page.displayPeriod?.enabled !== 'boolean') {
      return unavailable;
    }
    if (page.features?.shareMode === 'none') {
      return { url: null, notice: '현재 공유가 제한된 청첩장입니다. 이용 상태를 확인해 주세요.' };
    }
    if (page.publicAccess?.isPublic !== true) {
      return page.publicAccess?.isPublic === false
        ? { url: null, notice: '현재 하객에게 공개되지 않은 청첩장입니다. 공개 상태와 이용 기간을 확인해 주세요.' }
        : unavailable;
    }
    if (action.kind === 'base') {
      return getMobilePublicLinkTarget(origin, { ...page, publicUrl: links?.publicUrl ?? null }, now);
    }
    if ((dashboardPage?.config.eventType ?? 'wedding') !== 'wedding' ||
        !isWeddingInvitationThemeKey(page.defaultTheme)) return unavailable;
    return buildMobileDesignTarget(origin, page, action, now);
  } catch (error) {
    const interruption = error instanceof MobileApiError && describeServerInterruption(error.status, error.code);
    return interruption ? { url: null, notice: interruption } : unavailable;
  }
}
