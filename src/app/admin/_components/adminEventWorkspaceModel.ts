import { daysBetween, DUE_SOON_DAYS } from './adminPageUtils';
import { getEventPreviewLinks } from '@/lib/eventPreviewLinks';
import type { AppRoutes } from '@/lib/demoExperienceRoutes';
import { getInvitationPublicAccessState } from '@/lib/invitationPublicAccess';
import { isEventDeletionBlockingAccess } from '@/server/eventDeletionPolicy';
import {
  getEventTypeDisplayLabel,
  listEnabledEventTypes,
  type EventTypeKey,
} from '@/lib/eventTypes';
import type { InvitationPageSummary } from '@/services/invitationPageService';
import type { InvitationThemeKey } from '@/types/invitationPage';

export type AdminEventPublishedFilter = 'all' | 'published' | 'private';
export const ADMIN_EVENT_VISIBILITY_LABELS = {
  live: '노출 중',
  'due-soon': '7일 내 종료',
  scheduled: '공개 예약',
  expired: '노출 종료',
  'period-error': '기간 확인 필요',
  held: '이용 보류',
  deleting: '삭제 처리 중',
  private: '비공개',
} as const;
export const ADMIN_EVENT_REVIEW_LABELS = {
  pending: '검토 대기',
  stale: '검토 요청 후 수정됨',
} as const;
type AdminEventVisibilityFilter = 'all' | keyof typeof ADMIN_EVENT_VISIBILITY_LABELS;
type AdminEventReviewFilter = 'all' | keyof typeof ADMIN_EVENT_REVIEW_LABELS;
export type AdminEnabledEventTypeKey = Exclude<EventTypeKey, 'seventieth' | 'etc'>;
export type AdminEventTypeFilter = 'all' | AdminEnabledEventTypeKey;
export type AdminEventOwnershipFilter =
  | 'all' | 'unlinked'
  | InvitationPageSummary['ownershipKind'];
export type AdminEventSort = 'updated' | 'event-date' | 'name';
export type AdminEventCapabilityKey =
  | 'edit'
  | 'preview'
  | 'publish'
  | 'themes'
  | 'images'
  | 'memory'
  | 'comments'
  | 'period'
  | 'ownership';
export type AdminEventDetailTabKey =
  | 'overview'
  | 'design'
  | 'period'
  | 'ownership'
  | 'memory'
  | 'images'
  | 'comments';

export interface AdminEventDetailTab {
  key: AdminEventDetailTabKey;
  label: string;
}

export interface AdminEventFilters {
  query: string;
  eventType: AdminEventTypeFilter;
  published: AdminEventPublishedFilter;
  ownership: AdminEventOwnershipFilter;
  sort: AdminEventSort;
  visibility?: AdminEventVisibilityFilter;
  review?: AdminEventReviewFilter;
}

export const DEFAULT_ADMIN_EVENT_FILTERS: AdminEventFilters = {
  query: '',
  eventType: 'all',
  published: 'all',
  ownership: 'all',
  sort: 'updated',
};

export const ADMIN_EVENT_TYPE_OPTIONS = listEnabledEventTypes();
export const ADMIN_EVENT_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
export type AdminEventPageSize = (typeof ADMIN_EVENT_PAGE_SIZE_OPTIONS)[number];
export const ADMIN_EVENTS_PER_PAGE: AdminEventPageSize = ADMIN_EVENT_PAGE_SIZE_OPTIONS[0];
export type AdminEventCountFilter = 'all' | 'published' | 'private' | 'unassigned' | 'unlinked' |
  Exclude<AdminEventVisibilityFilter, 'all' | 'private'> | Exclude<AdminEventReviewFilter, 'all'>;

function isAdminEnabledEventType(value: string): value is AdminEnabledEventTypeKey {
  return ADMIN_EVENT_TYPE_OPTIONS.includes(value as EventTypeKey);
}

export function parseAdminEventType(value: string | null): AdminEventTypeFilter {
  return value && isAdminEnabledEventType(value) ? value : 'all';
}

export function parseAdminEventPublished(value: string | null) {
  return value === 'published' || value === 'private' ? value : 'all';
}

export function parseAdminEventVisibility(value: string | null): AdminEventVisibilityFilter {
  const filters = Object.keys(ADMIN_EVENT_VISIBILITY_LABELS) as (keyof typeof ADMIN_EVENT_VISIBILITY_LABELS)[];
  return filters.find((filter) => filter === value) ?? 'all';
}

export function parseAdminEventReview(value: string | null): AdminEventReviewFilter {
  return value === 'pending' || value === 'stale' ? value : 'all';
}

export function parseAdminEventOwnership(value: string | null) {
  return value === 'customer' || value === 'admin' || value === 'unassigned' || value === 'unlinked'
    ? value
    : 'all';
}

export function parseAdminEventSort(value: string | null) {
  return value === 'event-date' || value === 'name' ? value : 'updated';
}

export function parseAdminEventPageSize(value: string | null): AdminEventPageSize {
  const parsed = Number(value);
  return (
    ADMIN_EVENT_PAGE_SIZE_OPTIONS.find((option) => option === parsed) ??
    ADMIN_EVENTS_PER_PAGE
  );
}

export function getAdminEventFilterResetQuery(): Record<string, string | null> {
  return {
    visibility: null, review: null, pageQ: null, pageType: null, published: null,
    ownership: null, pageSort: null, event: null, detail: null,
    pageCategory: null, page: '1', pageSize: null,
  };
}

export function resolveAdminEventDetailTab(
  value: string | null,
  tabs: ReadonlyArray<{ key: AdminEventDetailTabKey }>
): AdminEventDetailTabKey {
  return tabs.find((tab) => tab.key === value)?.key ?? 'overview';
}

export function getAdminEventKeyboardTab(
  key: string,
  active: AdminEventDetailTabKey,
  tabs: ReadonlyArray<{ key: AdminEventDetailTabKey }>,
  orientation: 'horizontal' | 'vertical'
): AdminEventDetailTabKey | null {
  if (!tabs.length) return null;
  const index = Math.max(0, tabs.findIndex((tab) => tab.key === active));
  if (key === 'Home') return tabs[0].key;
  if (key === 'End') return tabs[tabs.length - 1].key;
  const nextKey = orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
  const previousKey = orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
  if (key === nextKey) return tabs[(index + 1) % tabs.length].key;
  if (key === previousKey) return tabs[(index - 1 + tabs.length) % tabs.length].key;
  return null;
}

export function filterAdminEvents(
  pages: InvitationPageSummary[],
  filters: AdminEventFilters,
  now = new Date()
) {
  const query = filters.query.trim().toLocaleLowerCase('ko-KR');

  return [...pages]
    .filter((page) => {
      const searchable = `${page.displayName} /${page.slug} ${page.description} ${page.venue} ${getEventTypeDisplayLabel(page.eventType)} ${page.ownerDisplayName ?? ''} ${page.ownerEmail ?? ''}`
        .toLocaleLowerCase('ko-KR');
      return (
        ADMIN_EVENT_TYPE_OPTIONS.includes(page.eventType) &&
        (!query || searchable.includes(query)) &&
        (filters.eventType === 'all' || page.eventType === filters.eventType) &&
        (filters.published === 'all' ||
          page.published === (filters.published === 'published')) &&
        (filters.ownership === 'all' || page.ownershipKind === filters.ownership ||
          (filters.ownership === 'unlinked' && page.ownershipKind !== 'customer')) &&
        (!filters.review || filters.review === 'all' || getAdminEventReviewStatus(page) === filters.review) &&
        (!filters.visibility || filters.visibility === 'all' || matchesAdminEventVisibility(page, filters.visibility, now))
      );
    })
    .sort((left, right) => {
      if (filters.sort === 'name') {
        return left.displayName.localeCompare(right.displayName, 'ko');
      }
      if (filters.sort === 'event-date') {
        return left.date.localeCompare(right.date);
      }
      return (right.updatedAt?.getTime() ?? 0) - (left.updatedAt?.getTime() ?? 0);
    });
}

export function getAdminEventCounts(pages: InvitationPageSummary[], now = new Date()) {
  const enabledPages = pages.filter((page) => ADMIN_EVENT_TYPE_OPTIONS.includes(page.eventType));
  const visibility = { live: 0, 'due-soon': 0, scheduled: 0, expired: 0, 'period-error': 0, held: 0, deleting: 0, private: 0 };
  const review = { pending: 0, stale: 0 };
  for (const page of enabledPages) {
    const currentVisibility = getAdminEventVisibility(page, now);
    visibility[currentVisibility.key]++;
    if (currentVisibility.dueSoon) visibility['due-soon']++;
    const reviewStatus = getAdminEventReviewStatus(page);
    if (reviewStatus) review[reviewStatus]++;
  }

  return {
    total: enabledPages.length,
    published: enabledPages.filter((page) => page.published).length,
    private: enabledPages.filter((page) => !page.published).length,
    unlinked: enabledPages.filter((page) => page.ownershipKind !== 'customer').length,
    unassigned: enabledPages.filter((page) => page.ownershipKind === 'unassigned').length,
    visibility,
    review,
  };
}

export function getAdminEventCountQuery(
  filter: AdminEventCountFilter
): Record<string, string | null> {
  const reset = getAdminEventFilterResetQuery();
  if (filter === 'all') return reset;
  if (filter === 'unassigned' || filter === 'unlinked') return { ...reset, ownership: filter };
  if (filter === 'published' || filter === 'private') return { ...reset, published: filter };
  if (filter === 'pending' || filter === 'stale') return { ...reset, review: filter };
  return { ...reset, visibility: filter };
}

export function isAdminEventDetailCloseKey(key: string) {
  return key === 'Escape';
}

export function getAdminEventPage(
  pages: InvitationPageSummary[],
  requestedPage: number,
  pageSize = ADMIN_EVENTS_PER_PAGE
) {
  const safePageSize = Math.max(1, Math.trunc(pageSize));
  const totalPages = Math.max(1, Math.ceil(pages.length / safePageSize));
  const currentPage = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), totalPages);
  const startIndex = (currentPage - 1) * safePageSize;

  return {
    items: pages.slice(startIndex, startIndex + safePageSize),
    currentPage,
    totalPages,
  };
}

export function shouldIncludeAdminComment({
  commentPageSlug,
  selectedPageSlug,
  categoryPageSlugs,
  hasLegacyPageCategory,
}: {
  commentPageSlug: string;
  selectedPageSlug: string;
  categoryPageSlugs: ReadonlySet<string>;
  hasLegacyPageCategory: boolean;
}) {
  if (selectedPageSlug !== 'all') {
    return commentPageSlug === selectedPageSlug;
  }

  return !hasLegacyPageCategory || categoryPageSlugs.has(commentPageSlug);
}

export function filterAdminEventComments<T extends { pageSlug: string }>(
  comments: T[],
  pageSlug: string
) {
  return comments.filter((comment) => comment.pageSlug === pageSlug);
}

export function validateAdminEventPeriodInput({
  enabled,
  startDate,
  endDate,
}: {
  enabled: boolean;
  startDate: string;
  endDate: string;
}) {
  if (!enabled) return null;
  if (!startDate || !endDate) return '시작일과 종료일을 모두 입력해 주세요.';

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '올바른 날짜를 입력해 주세요.';
  }
  if (start > end) return '종료일은 시작일과 같거나 뒤여야 합니다.';

  return null;
}

export function shouldClearMissingAdminEvent({
  selectedSlug,
  loading,
  error,
  hasSelectedPage,
}: {
  selectedSlug: string | null;
  loading: boolean;
  error: Error | null;
  hasSelectedPage: boolean;
}) {
  return Boolean(selectedSlug && !loading && !error && !hasSelectedPage);
}

export function getAdminEventCapabilities(page: InvitationPageSummary) {
  const capabilities: AdminEventCapabilityKey[] = [
    'edit',
    'preview',
    'publish',
    'period',
    'ownership',
  ];
  if (page.eventType === 'wedding') capabilities.push('themes', 'memory');
  if (page.features.maxGalleryImages > 0) capabilities.push('images');
  if (page.features.showGuestbook) capabilities.push('comments');
  return capabilities;
}

export function getAdminEventDetailTabs(page: InvitationPageSummary): AdminEventDetailTab[] {
  const capabilities = getAdminEventCapabilities(page);
  const tabs: AdminEventDetailTab[] = [
    { key: 'overview', label: '기본 정보' },
    ...(capabilities.includes('themes') ? [{ key: 'design' as const, label: '디자인' }] : []),
    { key: 'period', label: '공개·노출' },
    { key: 'ownership', label: '고객 연결' },
  ];

  if (capabilities.includes('memory')) tabs.push({ key: 'memory', label: '추억 페이지' });
  if (capabilities.includes('images')) tabs.push({ key: 'images', label: '이미지' });
  if (capabilities.includes('comments')) tabs.push({ key: 'comments', label: '방명록' });

  return tabs;
}

export function getAdminEventPreviewLinks(page: InvitationPageSummary) {
  const availableThemes = Object.entries(page.variants ?? {})
    .filter(([, variant]) => variant?.available)
    .map(([theme]) => theme as InvitationThemeKey);

  return getEventPreviewLinks({
    slug: page.slug,
    eventType: page.eventType,
    availableThemes,
    defaultTheme: page.defaultTheme,
    weddingDesignAccess: page.weddingDesignAccess,
    labelMode: 'admin',
  });
}

export function getAdminEventDefaultPreviewHref(page: InvitationPageSummary, routes: AppRoutes, experience: boolean) {
  // Older default URLs can show different saved content than the explicit /simple link.
  if (!experience && page.eventType === 'wedding' && page.hasLegacyWeddingDefault) {
    return `/${encodeURIComponent(page.slug)}`;
  }
  const links = getAdminEventPreviewLinks(page);
  const preview = links.find(link => link.isDefault) ?? links[0];
  return routes.preview(page.slug, preview?.theme ?? page.defaultTheme, page.eventType);
}

export function getAdminEventRelatedQuery(
  page: InvitationPageSummary,
  capability: Extract<
    AdminEventCapabilityKey,
    'images' | 'memory' | 'comments' | 'period' | 'ownership'
  >
): Record<string, string> {
  const base = { event: page.slug, pageType: page.eventType };
  if (capability === 'ownership') {
    return { section: 'customers', tab: 'accounts', customer: '', customerQ: '', customerConnection: '', customerPage: '', customerDetail: '', ...base };
  }
  if (capability === 'comments') {
    return {
      section: 'events',
      tab: 'comments',
      ...base,
      commentPageSlug: page.slug,
    };
  }
  const tab = capability === 'period' ? 'periods' : capability;
  return { section: 'events', tab, ...base };
}

function getAdminEventReviewStatus(page: Pick<InvitationPageSummary, 'published' | 'publicationReview' | 'billingAccessHeld' | 'deletion'>) {
  if (page.published || page.billingAccessHeld || isEventDeletionBlockingAccess(page.deletion)) return null;
  return page.publicationReview?.status ?? null;
}

export function getAdminEventReviewLabel(page: Parameters<typeof getAdminEventReviewStatus>[0]) {
  const status = getAdminEventReviewStatus(page);
  return status && ADMIN_EVENT_REVIEW_LABELS[status];
}

export function getAdminEventPublicationPage(
  page: InvitationPageSummary,
  previewedPage: InvitationPageSummary | null
): InvitationPageSummary | null {
  if (page.billingAccessHeld || isEventDeletionBlockingAccess(page.deletion)) return null;
  const review = page.publicationReview;
  const previewedReview = previewedPage?.slug === page.slug ? previewedPage.publicationReview : undefined;
  if (page.published || (!review && !previewedReview)) return page;

  if (
    !previewedPage || previewedPage.slug !== page.slug ||
    (previewedPage.contentVersion ?? 0) !== (page.contentVersion ?? 0) ||
    previewedReview?.status !== review?.status ||
    previewedReview?.requestedContentVersion !== review?.requestedContentVersion ||
    previewedReview?.requestedAt !== review?.requestedAt
  ) {
    return null;
  }

  return previewedPage;
}

export function getAdminCustomerLabel(page: InvitationPageSummary) {
  if (page.ownershipKind === 'admin') return '미연결 (관리자 소유)';
  if (page.ownershipKind === 'unassigned') return '고객 미연결';
  return page.ownerEmail?.trim() || page.ownerDisplayName?.trim() || '고객 연결됨 · 이메일 미등록';
}

export function getAdminEventVisibility(
  page: Pick<InvitationPageSummary, 'published' | 'displayPeriodEnabled' | 'displayPeriodStart' | 'displayPeriodEnd' | 'billingAccessHeld' | 'deletion'>,
  now = new Date()
): { key: Exclude<AdminEventVisibilityFilter, 'all' | 'due-soon'>; label: string; description: string | null; dueSoon: boolean } {
  const access = getInvitationPublicAccessState(page, now);
  if (access.reason !== 'deleting' && page.billingAccessHeld) {
    return { key: 'held', label: ADMIN_EVENT_VISIBILITY_LABELS.held, description: '환불 검토로 공개 이용이 보류되었습니다.', dueSoon: false };
  }

  const key = access.reason === 'public' ? 'live' : access.reason === 'period-incomplete' ? 'period-error' : access.reason;
  const dueSoon = key === 'live' && page.displayPeriodEnabled && page.displayPeriodEnd !== null &&
    daysBetween(now, page.displayPeriodEnd) <= DUE_SOON_DAYS;
  return {
    key,
    label: dueSoon ? '곧 종료' : ADMIN_EVENT_VISIBILITY_LABELS[key],
    description: dueSoon ? `${DUE_SOON_DAYS}일 이내 종료 예정입니다.` : access.adminDescription,
    dueSoon,
  };
}

function matchesAdminEventVisibility(page: InvitationPageSummary, filter: Exclude<AdminEventVisibilityFilter, 'all'>, now: Date) {
  const status = getAdminEventVisibility(page, now);
  return filter === 'due-soon' ? status.dueSoon : status.key === filter;
}
