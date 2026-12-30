'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdminOwnershipInviteResult } from '@/services/eventOwnershipInviteService';
import AdminSalesPanel from './AdminSalesPanel';

import type { InvitationPageSummary } from '@/services/invitationPageService';
import type { AdminEventSettings } from '@/lib/adminEventSettings';
import { getEventTypeDisplayLabel } from '@/lib/eventTypes';
import type { AppRoutes } from '@/lib/demoExperienceRoutes';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import type { InvitationProductTier } from '@/types/invitationPage';
import type { Comment } from '@/services/commentService';
import type { AdminCustomerAccountSummary } from '@/services/adminCustomerService';

import {
  filterAdminEvents,
  ADMIN_EVENT_TYPE_OPTIONS,
  getAdminEventPage,
  getAdminEventCounts,
  getAdminEventCountQuery,
  getAdminEventFilterResetQuery,
  shouldClearMissingAdminEvent,
  type AdminEventPageSize,
  type AdminEventCountFilter,
  type AdminEventFilters as AdminEventFiltersState,
} from './adminEventWorkspaceModel';
import AdminEventFilters from './AdminEventFilters';
import AdminEventDetailPanel from './AdminEventDetailPanel';
import AdminEventList from './AdminEventList';
import AdminEventMobileList from './AdminEventMobileList';
import AdminQueryState from './AdminQueryState';
import EmptyState from './EmptyState';
import Pagination from './Pagination';
import { shouldNormalizeAdminPageQuery } from './adminQueryRecovery';
import styles from '../page.module.css';

interface AdminEventWorkspaceProps {
  pages: InvitationPageSummary[];
  loading: boolean;
  refreshing: boolean;
  error: Error | null;
  filters: AdminEventFiltersState;
  selectedSlug: string | null;
  selectedDetailTab: string | null;
  mobileReadOnly: boolean;
  salesAdminUid?: string;
  onSaleIssued?: (invite: AdminOwnershipInviteResult) => void;
  currentPage: number;
  pageSize: AdminEventPageSize;
  updatingPublishedSlug: string | null;
  updatingVariantToken: string | null;
  updatingTierSlug: string | null;
  deletingSlug: string | null;
  issuingInviteSlug: string | null;
  comments: Comment[];
  commentsLoading: boolean;
  commentsRefreshing: boolean;
  commentsError: Error | null;
  customerAccounts: AdminCustomerAccountSummary[];
  accountsLoading: boolean;
  accountsError: Error | null;
  ownershipActionToken: string | null;
  onQueryChange: (updates: Record<string, string | null>) => void;
  onNavigate: (updates: Record<string, string | null>) => void;
  onRefresh: () => void | Promise<void>;
  onRetry: () => void;
  onTogglePublished: (page: InvitationPageSummary, next: boolean, settings?: AdminEventSettings) => Promise<boolean>;
  onSetCommentHidden?: (comment: Comment) => Promise<void>;
  onChangeTier: (page: InvitationPageSummary, next: InvitationProductTier) => void;
  onEnableVariant: (page: InvitationPageSummary, variantKey: InvitationThemeKey) => void;
  onDisableVariant: (page: InvitationPageSummary, variantKey: InvitationThemeKey) => void;
  onIssueOwnershipInvite: (slug: string) => void;
  onRefreshComments: () => void;
  onRefreshAccounts: () => void;
  onDeleteComment: (comment: Comment) => Promise<void>;
  onAssignCustomerOwnership: (uid: string, pageSlug: string) => void;
  onClearCustomerOwnership: (pageSlug: string) => void;
  onDelete: (page: InvitationPageSummary) => void;
  routes: AppRoutes;
  experience: boolean;
}

export default function AdminEventWorkspace({
  pages,
  loading,
  refreshing,
  error,
  filters,
  selectedSlug,
  selectedDetailTab,
  mobileReadOnly,
  salesAdminUid,
  onSaleIssued,
  currentPage,
  pageSize,
  updatingPublishedSlug,
  updatingVariantToken,
  updatingTierSlug,
  deletingSlug,
  issuingInviteSlug,
  comments,
  commentsLoading,
  commentsRefreshing,
  commentsError,
  customerAccounts,
  accountsLoading,
  accountsError,
  ownershipActionToken,
  onQueryChange,
  onNavigate,
  onRefresh,
  onRetry,
  onTogglePublished,
  onChangeTier,
  onEnableVariant,
  onDisableVariant,
  onIssueOwnershipInvite,
  onRefreshComments,
  onRefreshAccounts,
  onDeleteComment,
  onSetCommentHidden,
  onAssignCustomerOwnership,
  onClearCustomerOwnership,
  onDelete,
  routes,
  experience,
}: AdminEventWorkspaceProps) {
  const [salesOpen, setSalesOpen] = useState(false);
  const canIssueSales = !experience && !mobileReadOnly;
  const now = new Date();
  const counts = getAdminEventCounts(pages, now);
  const summaryFilters: [AdminEventCountFilter, string, number, boolean][] = [
    ['all', '전체', counts.total, !filters.query && filters.eventType === 'all' &&
      filters.published === 'all' && filters.ownership === 'all' &&
      (!filters.visibility || filters.visibility === 'all') && (!filters.review || filters.review === 'all')],
    ['published', '공개 설정', counts.published, filters.published === 'published'],
    ['live', '노출 중', counts.visibility.live, filters.visibility === 'live'],
    ['scheduled', '공개 예약', counts.visibility.scheduled, filters.visibility === 'scheduled'],
    ['private', '비공개 설정', counts.private, filters.published === 'private'],
    ['unlinked', '고객 미연결', counts.unlinked, filters.ownership === 'unlinked'],
  ];
  const filteredPages = filterAdminEvents(pages, filters, now);
  const eventPage = getAdminEventPage(filteredPages, currentPage, pageSize);
  const selectedPage = selectedSlug ? pages.find((page) => page.slug === selectedSlug) : null;
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const lastSelectedSlug = useRef<string | null>(null);
  const pendingFocusSlug = useRef<string | null>(null);
  const listScroll = useRef(0);

  useEffect(() => {
    if (
      shouldClearMissingAdminEvent({
        selectedSlug,
        loading,
        error,
        hasSelectedPage: Boolean(selectedPage),
      })
    ) {
      onQueryChange({ event: null, detail: null });
    }
  }, [error, loading, onQueryChange, selectedPage, selectedSlug]);

  useEffect(() => {
    if (shouldNormalizeAdminPageQuery({
      requestedPage: currentPage,
      normalizedPage: eventPage.currentPage,
      active: selectedSlug === null,
      loading,
      refreshing,
      error,
    })) {
      onQueryChange({ page: String(eventPage.currentPage) });
    }
  }, [currentPage, error, eventPage.currentPage, loading, onQueryChange, refreshing, selectedSlug]);

  useEffect(() => {
    if (selectedPage) {
      lastSelectedSlug.current = selectedPage.slug;
    }
  }, [selectedPage]);

  useEffect(() => {
    if (selectedSlug !== null || !lastSelectedSlug.current) return;

    const slugToFocus = pendingFocusSlug.current ?? lastSelectedSlug.current;
    pendingFocusSlug.current = null;
    const focusFrame = window.requestAnimationFrame(() => {
      const selectedRow = [...document.querySelectorAll<HTMLButtonElement>('[data-event-slug]')]
        .find(
          (button) =>
            button.dataset.eventSlug === slugToFocus && button.offsetParent !== null
        );
      if (selectedRow) {
        selectedRow.focus({ preventScroll: true });
        window.scrollTo({ top: listScroll.current, behavior: 'instant' });
      } else {
        listHeadingRef.current?.focus();
      }
    });

    return () => window.cancelAnimationFrame(focusFrame);
  }, [selectedSlug]);

  const closeDetail = () => {
    pendingFocusSlug.current = lastSelectedSlug.current;
    onQueryChange({ event: null, detail: null });
  };
  const openDetail = (slug: string) => {
    listScroll.current = window.scrollY;
    onNavigate({ event: slug, detail: null });
  };

  if (!selectedPage && salesOpen && canIssueSales && salesAdminUid && onSaleIssued) {
    return <AdminSalesPanel
      key={salesAdminUid}
      adminUid={salesAdminUid}
      eventSlugs={new Set(pages.map(page => page.slug))}
      onIssued={onSaleIssued}
      onRefresh={onRefresh}
      onClose={() => {
        setSalesOpen(false);
        window.requestAnimationFrame(() => listHeadingRef.current?.focus());
      }}
      onOpen={(slug, detail) => {
        listScroll.current = window.scrollY;
        onNavigate({ event: slug, detail });
      }}
    />;
  }

  return (
    <div className={styles.eventWorkspace}>
      {!selectedPage ? <>
      <header className={styles.eventWorkspaceHeader}>
        <div>
          <h1 ref={listHeadingRef} tabIndex={-1} className={styles.eventWorkspaceTitle}>이벤트 관리</h1>
          <p className={styles.eventWorkspaceDescription}>
            {experience
              ? '예시와 모두가 함께 수정하는 금일 체험 청첩장을 확인하세요.'
              : '이벤트를 찾아 상태를 확인하고 편집 화면으로 이동하세요.'}
          </p>
        </div>
        <div className={styles.eventWorkspaceActions}>
          <button
            type="button"
            className={styles.eventRefreshButton}
            onClick={onRefresh}
            disabled={refreshing}
          >
            {refreshing ? '새로고침 중' : '새로고침'}
          </button>
          {canIssueSales && salesAdminUid && onSaleIssued ? (
            <button type="button" className="admin-button admin-button-secondary" onClick={() => setSalesOpen(true)}>
              판매용 청첩장 발급
            </button>
          ) : null}
          <details className={styles.eventCreateMenu}>
            <summary className="admin-button admin-button-primary">
              {experience ? '오늘의 청첩장 편집' : '새 이벤트 만들기'}
            </summary>
            <div className={styles.eventCreateMenuList}>
              {(experience ? (['wedding'] as const) : ADMIN_EVENT_TYPE_OPTIONS).map((eventType) => (
                <a key={eventType} href={routes.wizardCreate(eventType)} target="_blank" rel="noopener noreferrer">
                  {getEventTypeDisplayLabel(eventType)}
                </a>
              ))}
            </div>
          </details>
        </div>
      </header>

      <div className={styles.eventCounts} role="group" aria-label="이벤트 현황">
        {summaryFilters.map(([key, label, count, active]) => (
          <button key={key} type="button" aria-pressed={active}
            onClick={() => onQueryChange(getAdminEventCountQuery(key))}>
            {label} <strong>{!pages.length && (loading || error) ? '…' : count}</strong>
          </button>
        ))}
      </div>

      <AdminEventFilters
        filters={filters}
        pageSize={pageSize}
        onQueryChange={onQueryChange}
      />
      {!loading && !error ? (
        <p className={styles.eventWorkspaceDescription} role="status">검색 결과 {filteredPages.length}건</p>
      ) : null}

      </> : null}
      <div className={styles.eventWorkspaceContent}>
        {!selectedPage ? <div className={styles.eventWorkspaceList}>
          <AdminQueryState
            loading={loading && pages.length === 0}
            error={error && pages.length === 0 ? error : null}
            empty={!loading && !error && pages.length === 0}
            emptyTitle="등록된 이벤트가 없습니다"
            emptyDescription="새 이벤트를 만들면 여기에서 공개 상태와 고객 연결을 관리할 수 있습니다."
            onRetry={onRetry}
          />
          {error && pages.length > 0 ? (
            <AdminQueryState
              loading={false}
              error={error}
              empty={false}
              emptyTitle=""
              emptyDescription=""
              onRetry={onRetry}
              compact
            />
          ) : null}
          {pages.length > 0 && filteredPages.length === 0 ? (
            <EmptyState
              title="현재 조건에 맞는 이벤트가 없습니다."
              description="검색어나 유형, 공개 상태, 고객 연결 필터를 다시 확인해 주세요."
              actionLabel="필터 초기화"
              onAction={() =>
                onQueryChange(getAdminEventFilterResetQuery())
              }
            />
          ) : null}
          {eventPage.items.length > 0 ? (
            <>
              <AdminEventList
                pages={eventPage.items}
                now={now}
                selectedSlug={selectedSlug}
                onSelect={openDetail}
                routes={routes}
                experience={experience}
              />
              <AdminEventMobileList
                pages={eventPage.items}
                now={now}
                selectedSlug={selectedSlug}
                onSelect={openDetail}
                routes={routes}
                experience={experience}
              />
              <Pagination
                currentPage={eventPage.currentPage}
                totalPages={eventPage.totalPages}
                totalItems={filteredPages.length}
                pageSize={pageSize}
                onPageChange={(page) => onQueryChange({ page: String(page), event: null })}
              />
            </>
          ) : null}
        </div> : null}
        {selectedPage ? (
          <AdminEventDetailPanel
            page={selectedPage}
            eventError={error}
            eventRefreshing={refreshing}
            selectedDetailTab={selectedDetailTab}
            mobileReadOnly={mobileReadOnly}
            onDetailTabChange={(detail) => onQueryChange({ detail })}
            onNavigate={onNavigate}
            updatingPublished={updatingPublishedSlug === selectedPage.slug}
            updatingTier={updatingTierSlug === selectedPage.slug}
            updatingVariantToken={updatingVariantToken}
            deleting={deletingSlug === selectedPage.slug}
            issuingInvite={issuingInviteSlug === selectedPage.slug}
            comments={comments}
            commentsLoading={commentsLoading}
            commentsRefreshing={commentsRefreshing}
            commentsError={commentsError}
            customerAccounts={customerAccounts}
            accountsLoading={accountsLoading}
            accountsError={accountsError}
            ownershipActionToken={ownershipActionToken}
            onClose={closeDetail}
            onTogglePublished={onTogglePublished}
            onChangeTier={onChangeTier}
            onEnableVariant={onEnableVariant}
            onDisableVariant={onDisableVariant}
            onRefreshEvent={onRefresh}
            onRefreshComments={onRefreshComments}
            onRefreshAccounts={onRefreshAccounts}
            onDeleteComment={onDeleteComment}
            onSetCommentHidden={onSetCommentHidden}
            onAssignCustomerOwnership={onAssignCustomerOwnership}
            onClearCustomerOwnership={onClearCustomerOwnership}
            onIssueOwnershipInvite={onIssueOwnershipInvite}
            onDelete={onDelete}
            routes={routes}
            experience={experience}
          />
        ) : null}
      </div>
    </div>
  );
}
