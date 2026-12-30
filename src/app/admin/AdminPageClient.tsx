'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import FirebaseAuthLoginCard from '@/app/_components/FirebaseAuthLoginCard';
import { DisplayPeriodManager, ImageManager, MemoryPageManager } from '@/components/admin';
import { useAdmin } from '@/contexts';
import { buildAppRoutes, type AppRoutes } from '@/lib/demoExperienceRoutes';
import { withAdminWizardReturnTo } from '@/lib/adminWizardNavigation';
import type { AdminOwnershipInviteResult } from '@/services/eventOwnershipInviteService';

import {
  AdminCommentsTab,
  AdminCustomerAccountsTab,
  AdminOwnershipInviteDialog,
  AdminEventWorkspace,
  AdminShell,
  useAdminOverlay,
} from './_components';
import {
  COMMENTS_PER_PAGE,
  RECENT_COMMENT_DAYS,
  getDefaultTabForSection,
  getPageCategoryEventTypeFilter,
  getSectionForTab,
  getTabsForSection,
  isRecentComment,
  numberFromParam,
  parseAdminPrimaryView,
  parseCommentAge,
  parsePageCategory,
  parsePeriodFilter,
  parseSection,
  parseTab,
  resolveLegacyEventTypeFilter,
} from './_components/adminPageUtils';
import {
  parseAdminEventOwnership,
  parseAdminEventPageSize,
  parseAdminEventPublished,
  parseAdminEventReview,
  parseAdminEventSort,
  parseAdminEventType,
  parseAdminEventVisibility,
  shouldIncludeAdminComment,
  type AdminEventFilters,
} from './_components/adminEventWorkspaceModel';
import { useAdminData } from './_hooks/useAdminData';
import {
  demoExperienceAdminDataGateway,
  productionAdminDataGateway,
  type AdminDataGateway,
} from './_hooks/adminDataGateway';
import styles from './page.module.css';
import AdminOverview from './_components/AdminOverview';
import { AdminWorkGuardProvider } from './_components/AdminWorkGuard';
import { shouldNormalizeAdminPageQuery } from './_components/adminQueryRecovery';

const PRIMARY_VIEW_QUERY = {
  events: { section: 'events', tab: 'pages' },
  comments: { section: 'events', tab: 'comments' },
  customers: { section: 'customers', tab: 'accounts' },
} as const;

interface AdminPageClientProps {
  gateway?: AdminDataGateway;
  routes?: AppRoutes;
  experience?: boolean;
}

export default function AdminPageClient({
  gateway: gatewayOverride,
  routes: routesOverride,
  experience = false,
}: AdminPageClientProps) {
  const gateway = gatewayOverride ??
    (experience ? demoExperienceAdminDataGateway : productionAdminDataGateway);
  const baseRoutes = routesOverride ?? buildAppRoutes(experience ? 'experience' : 'production');
  const { adminUser, isAdminLoggedIn, isAdminLoading, logout } = useAdmin();
  const router = useRouter();
  const pathname = usePathname();
  const safePathname = pathname ?? '/admin';
  const searchParams = useSearchParams();
  const safeSearchParams = useMemo(
    () => searchParams ?? new URLSearchParams(),
    [searchParams]
  );
  const routes = withAdminWizardReturnTo(baseRoutes, `${baseRoutes.admin()}?${safeSearchParams}`);
  const returnPath = (() => {
    const value = safeSearchParams.get('next');
    if (!value || !value.startsWith('/') || value.startsWith('//')) {
      return null;
    }

    return value;
  })();
  const { confirm, showToast } = useAdminOverlay();
  const [ownershipInvite, setOwnershipInvite] =
    useState<AdminOwnershipInviteResult | null>(null);
  const [mobileViewportState, setMobileViewportState] = useState<
    'unknown' | 'mobile' | 'desktop'
  >('unknown');

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const syncViewport = () =>
      setMobileViewportState(mediaQuery.matches ? 'mobile' : 'desktop');

    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);
    return () => mediaQuery.removeEventListener('change', syncViewport);
  }, []);

  /* ── URL query ── */

  const isHomeView = safeSearchParams.get('view') === 'home';
  const requestedTabParam = safeSearchParams.get('tab');
  const requestedSectionParam = safeSearchParams.get('section');
  const requestedPageCategoryParam = safeSearchParams.get('pageCategory');
  const requestedTab = parseTab(requestedTabParam);
  const requestedSection = requestedSectionParam;
  const activePageCategory = parsePageCategory(requestedPageCategoryParam);
  const activeSection = requestedSection
    ? parseSection(requestedSection)
    : getSectionForTab(requestedTab);
  const sectionTabs = getTabsForSection(activeSection, activePageCategory);
  const activeTab = sectionTabs.some((tab) => tab.key === requestedTab)
    ? requestedTab
    : getDefaultTabForSection(activeSection, activePageCategory);
  const renderedActiveTab =
    isHomeView || (experience && (activeTab === 'memory' || activeTab === 'images' || activeTab === 'periods'))
      ? 'pages'
      : activeTab;
  const activePrimaryView = isHomeView ? 'home' : parseAdminPrimaryView(activeTab);
  const pageSearch = safeSearchParams.get('pageQ') ?? '';
  const requestedPageTypeParam = safeSearchParams.get('pageType');
  const eventFilters: AdminEventFilters = {
    query: pageSearch,
    eventType: parseAdminEventType(
      requestedPageTypeParam !== null || requestedPageCategoryParam !== null
        ? resolveLegacyEventTypeFilter(
            requestedPageTypeParam,
            requestedPageCategoryParam
          )
        : null
    ),
    published: parseAdminEventPublished(safeSearchParams.get('published')),
    ownership: parseAdminEventOwnership(safeSearchParams.get('ownership')),
    sort: parseAdminEventSort(safeSearchParams.get('pageSort')),
    visibility: parseAdminEventVisibility(safeSearchParams.get('visibility')),
    review: parseAdminEventReview(safeSearchParams.get('review')),
  };
  const selectedEventSlug = safeSearchParams.get('event');
  const commentSearch = safeSearchParams.get('commentQ') ?? '';
  const requestedCommentPageSlug = safeSearchParams.get('commentPageSlug');
  const selectedPageSlug =
    requestedCommentPageSlug ?? selectedEventSlug ?? 'all';
  const isEventCommentFilterActive = selectedPageSlug !== 'all';
  const commentAgeFilter = parseCommentAge(safeSearchParams.get('commentAge'));
  const statusParam = safeSearchParams.get('commentStatus');
  const commentStatus = statusParam === 'hidden' || statusParam === 'public' ? statusParam : 'all';
  const currentPage = numberFromParam(safeSearchParams.get('commentPage'), 1);
  const currentEventPage = numberFromParam(safeSearchParams.get('page'), 1);
  const currentEventPageSize = parseAdminEventPageSize(
    safeSearchParams.get('pageSize')
  );
  const periodStatusFilter = parsePeriodFilter(safeSearchParams.get('periodStatus'));
  const activePageCategoryEventType = getPageCategoryEventTypeFilter(activePageCategory);
  const requestedRelatedEventType = parseAdminEventType(requestedPageTypeParam);
  const relatedManagerEventTypeFilter =
    requestedRelatedEventType === 'all'
      ? activePageCategoryEventType
      : requestedRelatedEventType;

  const updateQuery = useCallback((updates: Record<string, string | null>, navigation: 'replace' | 'push' = 'replace') => {
    const nextParams = new URLSearchParams(safeSearchParams.toString());

    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === null ||
        value === '' ||
        (value === 'all' && key !== 'commentPageSlug')
      ) {
        nextParams.delete(key);
      } else {
        nextParams.set(key, value);
      }
    });

    router[navigation](
      `${safePathname}${nextParams.toString() ? `?${nextParams.toString()}` : ''}`,
      { scroll: false }
    );
  }, [router, safePathname, safeSearchParams]);
  const navigateQuery = useCallback((updates: Record<string, string | null>) => {
    updateQuery(updates, 'push');
  }, [updateQuery]);

  /* ── Data layer ── */

  const {
    pages,
    comments,
    customerAccounts,
    unassignedCustomerEvents,
    pagesLoading,
    pagesRefreshing,
    updatingPublishedPageSlug,
    updatingVariantToken,
    updatingTierPageSlug,
    deletingPageSlug,
    deletingCommentToken,
    updatingCommentToken,
    commentsLoading,
    commentsRefreshing,
    accountsLoading,
    accountsRefreshing,
    pagesError,
    commentsError,
    accountsError,
    deletingCustomerUid,
    ownershipActionToken,
    issuingOwnershipInviteSlug,
    walletGrantActionToken,
    refreshPages,
    retryPages,
    retryComments,
    retryAccounts,
    fetchComments,
    fetchCustomerAccounts,
    fetchSummarySources,
    handleDeleteComment,
    handleSetCommentHidden,
    handleDeletePage,
    handleAssignCustomerOwnership,
    handleClearCustomerOwnership,
    handleIssueOwnershipInvite,
    handleTogglePublished,
    handleChangeTier,
    handleEnableVariant,
    handleDisableVariant,
    handleDeleteCustomerAccount,
    handleLogout: dataLogout,
  } = useAdminData({
    isAdminLoggedIn,
    activeTab: isHomeView ? 'comments' : renderedActiveTab,
    selectedEventSlug,
    selectedEventDetailTab: safeSearchParams.get('detail'),
    showToast,
    confirm,
    gateway,
  });

  /* ── Handlers ── */

  const handleLogout = async () => {
    await logout();
    dataLogout();
    router.replace(safePathname, { scroll: false });
  };

  const issueOwnershipInviteAndOpen = async (pageSlug: string) => {
    const result = await handleIssueOwnershipInvite(pageSlug);
    if (result) {
      setOwnershipInvite(result);
    }
  };

  const requestOwnershipInviteForDetail = async (pageSlug: string) => {
    const approved = await confirm({
      title: '고객 연결 링크를 발급할까요?',
      description: '기존에 발급한 고객 연결 링크가 있다면 새 링크를 발급한 뒤 사용할 수 없게 됩니다.',
      confirmLabel: '링크 발급',
      cancelLabel: '취소',
    });
    if (!approved) {
      return;
    }

    await issueOwnershipInviteAndOpen(pageSlug);
  };

  const reissueOwnershipInvite = async () => {
    if (!ownershipInvite) {
      return;
    }

    const approved = await confirm({
      title: '고객 연결 링크를 다시 만들까요?',
      description: '기존 링크는 즉시 사용할 수 없게 되고 새로 만든 링크만 유효합니다.',
      confirmLabel: '재발급',
      cancelLabel: '취소',
    });
    if (!approved) {
      return;
    }

    const result = await handleIssueOwnershipInvite(ownershipInvite.slug);
    if (result) {
      setOwnershipInvite(result);
    }
  };

  useEffect(() => {
    if (isAdminLoggedIn && returnPath) {
      router.replace(returnPath, { scroll: false });
    }
  }, [isAdminLoggedIn, returnPath, router]);

  useEffect(() => {
    const needsCanonicalSection = requestedSectionParam !== activeSection;
    const needsCanonicalTab = requestedTabParam !== activeTab;
    const needsCanonicalPageCategory =
      activeSection === 'events' &&
      requestedPageCategoryParam !== null &&
      requestedPageCategoryParam !== activePageCategory;

    if (!needsCanonicalSection && !needsCanonicalTab && !needsCanonicalPageCategory) {
      return;
    }

    const nextParams = new URLSearchParams(safeSearchParams.toString());
    nextParams.set('section', activeSection);
    nextParams.set('tab', activeTab);
    if (activeSection === 'events' && requestedPageCategoryParam !== null) {
      nextParams.set('pageCategory', activePageCategory);
    }

    router.replace(
      `${safePathname}${nextParams.toString() ? `?${nextParams.toString()}` : ''}`,
      { scroll: false }
    );
  }, [
    activePageCategory,
    activeSection,
    activeTab,
    requestedPageCategoryParam,
    requestedSectionParam,
    requestedTabParam,
    router,
    safePathname,
    safeSearchParams,
  ]);

  const categoryPages = useMemo(() => {
    if (requestedPageCategoryParam === null || !activePageCategoryEventType) {
      return pages;
    }

    return pages.filter((page) => page.eventType === activePageCategoryEventType);
  }, [activePageCategoryEventType, pages, requestedPageCategoryParam]);

  const categoryPageSlugs = useMemo(
    () => new Set(categoryPages.map((page) => page.slug)),
    [categoryPages]
  );

  const scopedComments = useMemo(() => {
    return comments.filter((comment) => {
      const matchesScope = shouldIncludeAdminComment({
        commentPageSlug: comment.pageSlug,
        selectedPageSlug,
        categoryPageSlugs,
        hasLegacyPageCategory: requestedPageCategoryParam !== null,
      });
      const matchesSearch = `${comment.author} ${comment.message} ${comment.pageSlug}`
        .toLowerCase()
        .includes(commentSearch.trim().toLowerCase());
      const matchesAge =
        commentAgeFilter === 'all' || isRecentComment(comment.createdAt);
      return matchesScope && matchesSearch && matchesAge;
    });
  }, [
    categoryPageSlugs,
    commentAgeFilter,
    commentSearch,
    comments,
    requestedPageCategoryParam,
    selectedPageSlug,
  ]);

  const filteredComments = commentStatus === 'all' ? scopedComments : scopedComments.filter(
    (comment) => commentStatus === 'hidden' ? comment.status === 'hidden' : comment.status !== 'hidden'
  );
  const totalCommentPages = Math.max(
    1,
    Math.ceil(filteredComments.length / COMMENTS_PER_PAGE)
  );
  const normalizedCurrentPage = Math.min(currentPage, totalCommentPages);
  const currentComments = filteredComments.slice(
    (normalizedCurrentPage - 1) * COMMENTS_PER_PAGE,
    normalizedCurrentPage * COMMENTS_PER_PAGE
  );

  const pageNameMap = useMemo(
    () => new Map(pages.map((page) => [page.slug, page.displayName])),
    [pages]
  );

  const commentPageOptions = useMemo(() => {
    const categoryCommentPageSlugs = comments
      .map((comment) => comment.pageSlug)
      .filter(
        (pageSlug) =>
          requestedPageCategoryParam === null ||
          categoryPageSlugs.has(pageSlug) ||
          pageSlug === selectedPageSlug
      );

    const selectedPage = pages.find((page) => page.slug === selectedPageSlug);

    return [
      ...new Set([
        ...categoryPages.map((page) => page.slug),
        ...(selectedPage ? [selectedPage.slug] : []),
        ...categoryCommentPageSlugs,
      ]),
    ]
      .sort((left, right) =>
        (pageNameMap.get(left) ?? left).localeCompare(
          pageNameMap.get(right) ?? right,
          'ko'
        )
      )
      .map((slug) => ({
        value: slug,
        label: pageNameMap.get(slug) ? `${pageNameMap.get(slug)} (${slug})` : slug,
      }));
  }, [
    categoryPageSlugs,
    categoryPages,
    comments,
    pageNameMap,
    pages,
    requestedPageCategoryParam,
    selectedPageSlug,
  ]);

  const commentScopeDependsOnPages = requestedPageCategoryParam !== null && selectedPageSlug === 'all';
  useEffect(() => {
    if (shouldNormalizeAdminPageQuery({
      requestedPage: currentPage,
      normalizedPage: normalizedCurrentPage,
      active: !isHomeView && renderedActiveTab === 'comments',
      loading: commentsLoading || (commentScopeDependsOnPages && pagesLoading),
      refreshing: commentsRefreshing || (commentScopeDependsOnPages && pagesRefreshing),
      error: commentsError ?? (commentScopeDependsOnPages ? pagesError : null),
    })) {
      updateQuery({ commentPage: String(normalizedCurrentPage) });
    }
  }, [commentScopeDependsOnPages, commentsError, commentsLoading, commentsRefreshing, currentPage, isHomeView, normalizedCurrentPage, pagesError, pagesLoading, pagesRefreshing, renderedActiveTab, updateQuery]);

  const commentFilterChips = [
    commentSearch
      ? {
          id: 'comment-search',
          label: `검색: ${commentSearch}`,
          onRemove: () => updateQuery({ commentQ: null, commentPage: '1' }),
        }
      : null,
    selectedPageSlug !== 'all'
      ? {
          id: 'comment-page',
          label: `페이지: ${selectedPageSlug}`,
          onRemove: () =>
            updateQuery({
              event: null,
              commentPageSlug: 'all',
              commentPage: '1',
            }),
        }
      : null,
    commentAgeFilter !== 'all'
      ? {
          id: 'comment-age',
          label: `기간: 최근 ${RECENT_COMMENT_DAYS}일`,
          onRemove: () => updateQuery({ commentAge: null, commentPage: '1' }),
        }
      : null,
  ].filter(Boolean) as Array<{ id: string; label: string; onRemove: () => void }>;

  /* ── Render ── */

  if (isAdminLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loginShell}>
          <div className={styles.loadingState}>
            <div className={styles.loadingSpinner}></div>
            <p className={styles.loadingText}>관리자 인증을 확인하고 있습니다.</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdminLoggedIn) {
    return (
      <div className={styles.container}>
        <div className={styles.loginShell}>
          <div className={styles.headerActions}>
            <a className="admin-button admin-button-ghost" href={routes.home()}>
              메인으로 돌아가기
            </a>
            <a
              className="admin-button admin-button-secondary"
              href={routes.customerDashboard()}
              target="_blank"
              rel="noreferrer"
            >
              사용자 페이지
            </a>
          </div>
          <div className={styles.loginCard}>
            <FirebaseAuthLoginCard
              title="관리자 로그인"
              description="관리자 계정으로 로그인해 이벤트와 고객을 관리하세요."
              helperText="이메일 또는 Google 계정으로 로그인할 수 있습니다."
              requireAdmin
              allowSignUp={false}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminWorkGuardProvider blocked={Boolean(
      updatingPublishedPageSlug || updatingVariantToken || updatingTierPageSlug ||
      deletingPageSlug || deletingCommentToken || updatingCommentToken || deletingCustomerUid || ownershipActionToken ||
      issuingOwnershipInviteSlug || walletGrantActionToken
    )}>
    <div className={styles.container}>
      <AdminShell
        activeView={activePrimaryView}
        adminEmail={adminUser?.email ?? '관리자'}
        onNavigate={(view) => navigateQuery(view === 'home'
          ? { view: 'home', section: 'events', tab: 'pages', event: null, detail: null, customer: null, customerDetail: null }
          : { ...PRIMARY_VIEW_QUERY[view], view: null, event: null, detail: null, customer: null, customerDetail: null })}
        onLogout={() => void handleLogout()}
        brandHref={routes.admin()}
        customerPageHref={routes.customerDashboard()}
      >
        <section className={styles.panel}>
          {isHomeView ? (
            <AdminOverview
              pages={pages}
              comments={comments}
              pagesLoading={pagesLoading}
              commentsLoading={commentsLoading}
              pagesError={pagesError}
              commentsError={commentsError}
              onRetryPages={() => void retryPages()}
              onRetryComments={() => void retryComments()}
              onRefundAccessChanged={refreshPages}
              onNavigate={navigateQuery}
              createHref={routes.wizardCreate('wedding')}
              refundReviewAccountKey={!experience ? adminUser?.uid : undefined}
            />
          ) : renderedActiveTab === 'pages' ? (
            <AdminEventWorkspace
              pages={pages}
              loading={pagesLoading}
              refreshing={pagesRefreshing}
              error={pagesError}
              filters={eventFilters}
              selectedSlug={selectedEventSlug}
              selectedDetailTab={safeSearchParams.get('detail')}
              mobileReadOnly={mobileViewportState !== 'desktop'}
              salesAdminUid={!experience ? adminUser?.uid : undefined}
              onSaleIssued={setOwnershipInvite}
              currentPage={currentEventPage}
              pageSize={currentEventPageSize}
              updatingPublishedSlug={updatingPublishedPageSlug}
              updatingVariantToken={updatingVariantToken}
              updatingTierSlug={updatingTierPageSlug}
              deletingSlug={deletingPageSlug}
              issuingInviteSlug={issuingOwnershipInviteSlug}
              comments={comments}
              commentsLoading={commentsLoading}
              commentsRefreshing={commentsRefreshing}
              commentsError={commentsError}
              customerAccounts={customerAccounts}
              accountsLoading={accountsLoading}
              accountsError={accountsError}
              ownershipActionToken={ownershipActionToken}
              onQueryChange={updateQuery}
              onNavigate={navigateQuery}
              onRefresh={() => refreshPages()}
              onRetry={() => void retryPages()}
              onTogglePublished={handleTogglePublished}
              onChangeTier={(page, next) => void handleChangeTier(page, next)}
              onEnableVariant={(page, theme) => void handleEnableVariant(page, theme)}
              onDisableVariant={(page, theme) => void handleDisableVariant(page, theme)}
              onIssueOwnershipInvite={(slug) => void requestOwnershipInviteForDetail(slug)}
              onRefreshComments={() => void fetchComments()}
              onRefreshAccounts={() => void fetchCustomerAccounts()}
              onDeleteComment={(comment) => handleDeleteComment(comment)}
              onSetCommentHidden={gateway.setCommentHidden ? handleSetCommentHidden : undefined}
              onAssignCustomerOwnership={(uid, slug) =>
                void handleAssignCustomerOwnership(uid, slug)
              }
              onClearCustomerOwnership={(slug) =>
                void handleClearCustomerOwnership(slug)
              }
              onDelete={(page) => void handleDeletePage(page)}
              routes={routes}
              experience={experience}
            />
          ) : null}

          {!experience && renderedActiveTab === 'memory' ? (
            mobileViewportState !== 'desktop' ? <p className={styles.mobileReadOnlyNotice}>기록 사진과 내용 편집은 PC 관리자 화면을 이용해 주세요.</p> : <MemoryPageManager initialPageSlug={selectedEventSlug ?? undefined} />
          ) : null}
          {!experience && renderedActiveTab === 'images' ? (
            mobileViewportState !== 'desktop' ? <p className={styles.mobileReadOnlyNotice}>이미지 업로드와 삭제는 PC 관리자 화면을 이용해 주세요.</p> : <ImageManager
              eventTypeFilter={relatedManagerEventTypeFilter}
              initialPageSlug={selectedEventSlug ?? undefined}
            />
          ) : null}

          {renderedActiveTab === 'comments' ? (
            <AdminCommentsTab
              deletingCommentToken={deletingCommentToken}
              updatingCommentToken={updatingCommentToken}
              eventDetailHref={(slug) => {
                const next = new URLSearchParams(safeSearchParams.toString());
                next.set('section', 'events');
                next.set('tab', 'pages');
                next.set('event', slug);
                next.set('detail', 'comments');
                next.delete('view');
                return `${routes.admin()}?${next}`;
              }}
              eventScopeLoading={commentScopeDependsOnPages && (pagesLoading || pagesRefreshing)}
              eventScopeError={commentScopeDependsOnPages ? pagesError : null}
              hasPreviousEventScope={pages.length > 0}
              onRetryEventScope={() => void retryPages()}
              commentsLoading={commentsLoading}
              commentsRefreshing={commentsRefreshing}
              commentsError={commentsError}
              comments={comments}
              commentStatus={commentStatus}
              scopedComments={scopedComments}
              filteredComments={filteredComments}
              currentComments={currentComments}
              currentPage={normalizedCurrentPage}
              totalPages={totalCommentPages}
              commentSearch={commentSearch}
              selectedPageSlug={selectedPageSlug}
              commentAgeFilter={commentAgeFilter}
              isEventFilterActive={isEventCommentFilterActive}
              chips={commentFilterChips}
              commentPageOptions={commentPageOptions}
              onRefresh={() => void fetchComments()}
              onRetryComments={() => void retryComments()}
              onQueryChange={updateQuery}
              onDeleteComment={(comment) => handleDeleteComment(comment)}
              onSetCommentHidden={gateway.setCommentHidden ? handleSetCommentHidden : undefined}
              mobileReadOnly={mobileViewportState !== 'desktop'}
            />
          ) : null}

          {renderedActiveTab === 'accounts' ? (
            <AdminCustomerAccountsTab
              loading={accountsLoading}
              refreshing={accountsRefreshing}
              error={accountsError}
              accounts={customerAccounts}
              unassignedEvents={unassignedCustomerEvents}
              ownershipActionToken={ownershipActionToken}
              issuingOwnershipInviteSlug={issuingOwnershipInviteSlug}
              deletingCustomerUid={deletingCustomerUid}
              selectedEventSlug={selectedEventSlug}
              mobileReadOnly={mobileViewportState !== 'desktop'}
              onRefresh={() => void fetchCustomerAccounts()}
              onRetry={() => void retryAccounts()}
              onAssign={(uid, pageSlug) =>
                void handleAssignCustomerOwnership(uid, pageSlug)
              }
              onClear={(pageSlug) => void handleClearCustomerOwnership(pageSlug)}
              onIssueOwnershipInvite={(pageSlug) =>
                void issueOwnershipInviteAndOpen(pageSlug)
              }
              onDeleteAccount={(uid) => void handleDeleteCustomerAccount(uid)}
              routes={routes}
              experience={experience}
            />
          ) : null}

          {!experience && renderedActiveTab === 'periods' ? (
            <DisplayPeriodManager
              isVisible={true}
              statusFilter={periodStatusFilter}
              eventTypeFilter={relatedManagerEventTypeFilter}
              initialPageSlug={selectedEventSlug ?? undefined}
              onDataChanged={() => void fetchSummarySources()}
            />
          ) : null}
        </section>
      </AdminShell>
      <AdminOwnershipInviteDialog
        invite={ownershipInvite}
        isReissuing={issuingOwnershipInviteSlug === ownershipInvite?.slug}
        onClose={() => setOwnershipInvite(null)}
        onReissue={reissueOwnershipInvite}
      />
    </div>
    </AdminWorkGuardProvider>
  );
}
