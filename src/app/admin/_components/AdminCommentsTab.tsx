import type { Comment } from '@/services/commentService';

import { AdminQueryState, EmptyState, FilterToolbar, Pagination } from '.';
import {
  COMMENT_AGE_LABELS,
  COMMENTS_PER_PAGE,
  formatDateTime,
  type CommentAgeFilter,
} from './adminPageUtils';
import styles from '../page.module.css';
import workspace from './AdminPeopleWorkspace.module.css';
import AdminStaleQueryNotice from './AdminStaleQueryNotice';

interface AdminCommentsTabProps {
  commentsLoading: boolean;
  commentsRefreshing: boolean;
  commentsError: Error | null;
  comments: Comment[];
  commentStatus?: 'all' | 'public' | 'hidden';
  scopedComments?: Comment[];
  filteredComments: Comment[];
  currentComments: Comment[];
  currentPage: number;
  totalPages: number;
  commentSearch: string;
  selectedPageSlug: string;
  commentAgeFilter: CommentAgeFilter;
  isEventFilterActive: boolean;
  chips: Array<{ id: string; label: string; onRemove: () => void }>;
  commentPageOptions: Array<{ value: string; label: string }>;
  onRefresh: () => void;
  onRetryComments: () => void;
  onQueryChange: (updates: Record<string, string | null>) => void;
  onDeleteComment: (comment: Comment) => void;
  deletingCommentToken: string | null;
  updatingCommentToken?: string | null;
  onSetCommentHidden?: (comment: Comment) => Promise<void>;
  eventDetailHref?: (slug: string) => string;
  mobileReadOnly: boolean;
  eventScopeLoading?: boolean;
  eventScopeError?: Error | null;
  hasPreviousEventScope?: boolean;
  onRetryEventScope?: () => void;
}

function resetCommentFilters(
  onQueryChange: (updates: Record<string, string | null>) => void
) {
  onQueryChange({
    event: null,
    commentQ: null,
    commentPageSlug: 'all',
    commentAge: null,
    commentStatus: null,
    commentPage: '1',
  });
}

export default function AdminCommentsTab({
  commentsLoading,
  commentsRefreshing,
  commentsError,
  comments,
  filteredComments,
  scopedComments = filteredComments,
  commentStatus = 'all',
  currentComments,
  currentPage,
  totalPages,
  commentSearch,
  selectedPageSlug,
  commentAgeFilter,
  isEventFilterActive,
  chips,
  commentPageOptions,
  onRefresh,
  onRetryComments,
  onQueryChange,
  onDeleteComment,
  deletingCommentToken,
  updatingCommentToken,
  onSetCommentHidden,
  eventDetailHref,
  mobileReadOnly,
  eventScopeLoading = false,
  eventScopeError = null,
  hasPreviousEventScope = false,
  onRetryEventScope = onRetryComments,
}: AdminCommentsTabProps) {
  const eventLabel = (slug: string) => {
    const label = commentPageOptions.find((option) => option.value === slug)?.label;
    return label?.endsWith(` (${slug})`) ? label.slice(0, -(` (${slug})`.length)) : label || slug;
  };
  const selectedEventLabel = eventLabel(selectedPageSlug);
  const hiddenCount = scopedComments.filter((comment) => comment.status === 'hidden').length;
  const filters = [
    ['all', '전체', scopedComments.length],
    ['public', '공개', scopedComments.length - hiddenCount],
    ['hidden', '숨김', hiddenCount],
  ] as const;
  const hasCachedComments = comments.length > 0;
  const scopeUnavailable = (eventScopeLoading || Boolean(eventScopeError)) && !hasPreviousEventScope;
  const pending = Boolean(deletingCommentToken || updatingCommentToken);
  const eventLink = (slug: string) => (
    <a className={workspace.eventName} href={eventDetailHref?.(slug)} aria-disabled={pending || undefined}
      onClick={(event) => { if (pending) event.preventDefault(); }}>
      {eventLabel(slug)}<span>/{slug}</span>
    </a>
  );
  const commentActions = (comment: Comment) => {
    const token = `${comment.collectionName ?? 'comments'}:${comment.id}`;
    const action = comment.status === 'hidden' ? '공개로 전환' : '숨김';
    return (
      <div className={workspace.inlineActions}>
        {onSetCommentHidden ? (
          <button type="button" className="admin-button admin-button-secondary" disabled={pending}
            aria-label={`${comment.author} 방명록 ${action}`} onClick={() => void onSetCommentHidden(comment)}>
            {updatingCommentToken === token ? '변경 중' : action}
          </button>
        ) : null}
        <button type="button" className="admin-button admin-button-danger" disabled={pending}
          aria-label={`${comment.author} 방명록 삭제`} onClick={() => onDeleteComment(comment)}>
          {deletingCommentToken === token ? '삭제 중' : '삭제'}
        </button>
      </div>
    );
  };

  return (
    <div className={styles.panelStack}>
      <div className={styles.sectionHeader}>
        <div>
          <h1 className={styles.sectionTitle}>방명록 관리</h1>
          <p className={workspace.description}>전체 이벤트의 방명록을 한곳에서 모니터링합니다. 이벤트명이나 주소를 누르면 해당 이벤트로 이동합니다.</p>
        </div>
        <p className={styles.sectionMeta}>{scopeUnavailable ? eventScopeLoading ? '결과 조회 중' : '결과 확인 필요' : `결과 ${filteredComments.length}개`}</p>
      </div>

      {mobileReadOnly ? (
        <p className={styles.mobileReadOnlyNotice}>
          모바일에서는 방명록 조회만 지원합니다. 공개 여부 변경과 삭제는 PC 관리자 화면을 이용해 주세요.
        </p>
      ) : null}

      {isEventFilterActive ? (
        <div className={styles.selectionContext}>
          <p className={styles.sectionMeta}>
            선택 이벤트 · {selectedEventLabel ?? selectedPageSlug}
          </p>
          <button
            type="button"
            className="admin-button admin-button-ghost"
            onClick={() =>
              onQueryChange({
                event: null,
                commentPageSlug: 'all',
                commentPage: '1',
              })
            }
          >
            전체 방명록 보기
          </button>
        </div>
      ) : null}

      <div role="group" aria-label="방명록 공개 상태" className={workspace.statusFilters}>
        {filters.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={commentStatus === key}
            className={`admin-button ${commentStatus === key ? 'admin-button-primary' : 'admin-button-secondary'}`}
            disabled={pending || scopeUnavailable}
            onClick={() => onQueryChange({ commentStatus: key, commentPage: '1' })}>
            {label}<span>{scopeUnavailable || (commentsLoading && !hasCachedComments) ? '–' : count}</span>
          </button>
        ))}
      </div>

      <FilterToolbar
        fields={
          <>
            <label className="admin-field">
              <span className="admin-field-label">검색</span>
              <input
                className="admin-input"
                type="search"
                placeholder="작성자 또는 메시지 검색"
                value={commentSearch}
                onChange={(event) =>
                  onQueryChange({
                    commentQ: event.target.value || null,
                    commentPage: '1',
                  })
                }
              />
            </label>

            <label className="admin-field">
              <span className="admin-field-label">이벤트</span>
              <select
                className="admin-select"
                value={selectedPageSlug}
                onChange={(event) =>
                  onQueryChange({
                    commentPageSlug: event.target.value,
                    commentPage: '1',
                  })
                }
              >
                <option value="all">전체 이벤트</option>
                {commentPageOptions.map((pageOption) => (
                  <option key={pageOption.value} value={pageOption.value}>
                    {eventLabel(pageOption.value)}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-field">
              <span className="admin-field-label">등록 기간</span>
              <select
                className="admin-select"
                value={commentAgeFilter}
                onChange={(event) =>
                  onQueryChange({
                    commentAge: event.target.value,
                    commentPage: '1',
                  })
                }
              >
                {Object.entries(COMMENT_AGE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        actions={
          <>
            <button
              type="button"
              className="admin-button admin-button-secondary"
              onClick={onRefresh}
              disabled={commentsLoading || commentsRefreshing || pending}
            >
              {commentsRefreshing
                ? '새로고침 중'
                : commentsLoading
                  ? '불러오는 중'
                  : '새로고침'}
            </button>
            <button
              type="button"
              className="admin-button admin-button-ghost"
              onClick={() => resetCommentFilters(onQueryChange)}
            >
              필터 초기화
            </button>
          </>
        }
        chips={chips}
      />

      <AdminStaleQueryNotice error={eventScopeError} sourceLabel="이벤트 유형" hasPreviousData={hasPreviousEventScope} onRetry={onRetryEventScope} />

      {commentsError && hasCachedComments ? (
        <AdminQueryState
          loading={false}
          error={commentsError}
          empty={false}
          emptyTitle=""
          emptyDescription=""
          onRetry={onRetryComments}
          compact={true}
          errorTitle="방명록 최신 정보를 불러오지 못했습니다."
        />
      ) : null}

      {scopeUnavailable ? eventScopeLoading ? (
        <AdminQueryState loading error={null} empty={false} emptyTitle="" emptyDescription=""
          onRetry={onRetryEventScope} loadingMessage="이벤트 유형 정보를 불러오는 중입니다." />
      ) : null : commentsLoading && !hasCachedComments ? (
        <AdminQueryState
          loading={true}
          error={null}
          empty={false}
          emptyTitle=""
          emptyDescription=""
          onRetry={onRetryComments}
          loadingMessage="방명록을 불러오는 중입니다."
        />
      ) : commentsError && !hasCachedComments ? (
        <AdminQueryState
          loading={false}
          error={commentsError}
          empty={false}
          emptyTitle=""
          emptyDescription=""
          onRetry={onRetryComments}
          errorTitle="방명록을 불러오지 못했습니다."
        />
      ) : currentComments.length > 0 ? (
        <>
          {!mobileReadOnly ? <div className={styles.tableCard}>
            <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="방명록 테이블">
              <table className={`${styles.dataTable} ${workspace.commentsTable}`}>
                <thead>
                  <tr>
                    <th>이벤트</th>
                    <th>작성자</th>
                    <th>메시지</th>
                    <th>등록일</th>
                    <th>상태</th>
                    <th>작업</th>
                  </tr>
                </thead>
                <tbody>
                  {currentComments.map((comment) => (
                    <tr
                      key={`${comment.collectionName ?? 'comments'}:${comment.id}`}
                      className={styles.tableRowInteractive}
                    >
                      <td>{eventLink(comment.pageSlug)}</td>
                      <td><span className={styles.tableTitle}>{comment.author}</span></td>
                      <td>
                        <details className={workspace.messageDetails}>
                          <summary>{comment.message}</summary>
                          <p>{comment.message}</p>
                        </details>
                      </td>
                      <td>
                        <span className={styles.tableSubtext}>
                          {formatDateTime(comment.createdAt)}
                        </span>
                      </td>
                      <td>
                        <span className={workspace.commentStatus} data-hidden={comment.status === 'hidden'}>
                          {comment.status === 'hidden' ? '숨김' : '공개'}
                        </span>
                      </td>
                      <td>
                        {commentActions(comment)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div> : null}

          <div className={mobileReadOnly ? workspace.mobileComments : styles.mobileList}>
            {currentComments.map((comment) => (
              <article
                key={`${comment.collectionName ?? 'comments'}:${comment.id}`}
                className={styles.mobileCard}
              >
                <div className={styles.mobileCardHead}>
                  <div>
                    <h3 className={styles.mobileCardTitle}>{comment.author}</h3>
                    <span className={workspace.commentStatus} data-hidden={comment.status === 'hidden'}>
                      {comment.status === 'hidden' ? '숨김' : '공개'}
                    </span>
                  </div>
                  {eventLink(comment.pageSlug)}
                </div>

                <p className={styles.mobileCommentMessage}>{comment.message}</p>
                <p className={styles.mobileCardMetaLine}>
                  {formatDateTime(comment.createdAt)}
                </p>

                {!mobileReadOnly ? <div className={styles.mobileCardActions}>
                  {commentActions(comment)}
                </div> : null}
              </article>
            ))}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredComments.length}
            pageSize={COMMENTS_PER_PAGE}
            onPageChange={(page) => onQueryChange({ commentPage: String(page) })}
          />
        </>
      ) : (
        <EmptyState
          title={
            comments.length === 0
              ? '아직 등록된 방명록이 없습니다.'
              : '현재 조건에 맞는 방명록이 없습니다.'
          }
          description={
            comments.length === 0
              ? '방명록이 등록되면 여기에서 전체 이벤트의 메시지를 확인할 수 있습니다.'
              : '공개 상태, 검색어, 이벤트 또는 등록 기간 필터가 너무 좁게 잡혀 있을 수 있습니다.'
          }
          actionLabel={comments.length === 0 ? '새로고침' : '필터 초기화'}
          onAction={
            comments.length === 0
              ? onRefresh
              : () => resetCommentFilters(onQueryChange)
          }
          secondaryActionLabel={comments.length === 0 ? undefined : '현재 조건 새로고침'}
          onSecondaryAction={comments.length === 0 ? undefined : onRefresh}
        />
      )}
    </div>
  );
}
