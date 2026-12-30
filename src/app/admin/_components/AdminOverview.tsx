import type { Comment } from '@/services/commentService';
import type { InvitationPageSummary } from '@/services/invitationPageService';
import {
  ADMIN_EVENT_REVIEW_LABELS,
  getAdminEventCountQuery,
  getAdminEventCounts,
  getAdminEventVisibility,
  type AdminEventCountFilter,
} from './adminEventWorkspaceModel';
import { formatDateTime } from './adminPageUtils';
import AdminQueryState from './AdminQueryState';
import AdminRefundReview from './AdminRefundReview';
import styles from './AdminOverview.module.css';

interface AdminOverviewProps {
  pages: InvitationPageSummary[];
  comments: Comment[];
  pagesLoading: boolean;
  commentsLoading: boolean;
  pagesError: Error | null;
  commentsError: Error | null;
  onRetryPages: () => void;
  onRetryComments: () => void;
  onRefundAccessChanged: () => Promise<void>;
  onNavigate: (query: Record<string, string | null>) => void;
  createHref: string;
  refundReviewAccountKey?: string;
}

const EVENT_QUERY = {
  ...getAdminEventCountQuery('all'),
  view: null, section: 'events', tab: 'pages',
};

export default function AdminOverview({
  pages, comments, pagesLoading, commentsLoading, pagesError, commentsError,
  onRetryPages, onRetryComments, onRefundAccessChanged, onNavigate, createHref, refundReviewAccountKey,
}: AdminOverviewProps) {
  const now = new Date();
  const counts = getAdminEventCounts(pages, now);
  const recentPages = [...pages]
    .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))
    .slice(0, 5);
  const recentComments = [...comments]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 5);
  const pageNames = new Map(pages.map((page) => [page.slug, page.displayName]));
  const reviewItems = [
    { label: ADMIN_EVENT_REVIEW_LABELS.pending, count: counts.review.pending, filter: 'pending' },
    { label: ADMIN_EVENT_REVIEW_LABELS.stale, count: counts.review.stale, filter: 'stale' },
  ] as const;
  const attentionItems = [
    { label: '고객 미연결', count: counts.unassigned, filter: 'unassigned' },
    { label: '7일 내 종료', count: counts.visibility['due-soon'], filter: 'due-soon' },
    { label: '기간 확인 필요', count: counts.visibility['period-error'], filter: 'period-error' },
    { label: '이용 보류', count: counts.visibility.held, filter: 'held' },
  ] as const;
  const summaryItems = [
    { label: '전체 이벤트', value: counts.total, filter: 'all' },
    { label: '공개 설정', value: counts.published, filter: 'published' },
    { label: '하객에게 노출 중', value: counts.visibility.live, filter: 'live' },
    { label: '비공개 설정', value: counts.private, filter: 'private' },
    { label: '노출 종료', value: counts.visibility.expired, filter: 'expired' },
  ] as const;
  const openEvents = (filter: AdminEventCountFilter) => onNavigate({
    ...EVENT_QUERY, ...getAdminEventCountQuery(filter),
  });
  const openComments = (slug?: string) => onNavigate({
    view: null, section: 'events', tab: 'comments', event: null,
    commentPageSlug: slug ?? 'all', commentPage: '1', commentQ: null,
    commentAge: null, pageCategory: null, pageType: null,
  });

  return (
    <div className={styles.overview}>
      <header className={styles.header}>
        <h1>운영 홈</h1>
        <a className="admin-button admin-button-primary" href={createHref} target="_blank" rel="noopener noreferrer">새 이벤트</a>
      </header>
      {!pagesLoading && !pagesError ? (
        <section className={styles.reviews} aria-labelledby="review-queue-title">
          <h2 id="review-queue-title">공개 검토 요청</h2>
          <div className={`${styles.summary} ${styles.reviewCounts}`}>
            {reviewItems.map((item) => (
              <button key={item.filter} type="button" onClick={() => openEvents(item.filter)}>
                <span>{item.label}</span><strong>{item.count}<small>건</small></strong>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section aria-label="이벤트 운영 현황">
        <AdminQueryState loading={pagesLoading} error={pagesError} empty={false}
          emptyTitle="" emptyDescription="" onRetry={onRetryPages} />
        {!pagesLoading && !pagesError && (
          <div className={styles.summary}>
            {summaryItems.map((item) => (
              <button key={item.filter} type="button" onClick={() => openEvents(item.filter)}>
                <span>{item.label}</span><strong>{item.value}<small>건</small></strong>
              </button>
            ))}
          </div>
        )}
      </section>
      {!pagesLoading && !pagesError ? <section className={styles.attention} aria-label="확인이 필요한 작업">
        <h2>확인이 필요한 작업</h2>
        <div>{attentionItems.map((item) => <button key={item.filter} type="button" onClick={() => openEvents(item.filter)}>
          {item.label} {item.count}건 보기
        </button>)}</div>
      </section> : null}
      {refundReviewAccountKey ? <AdminRefundReview key={refundReviewAccountKey}
        onAccessChanged={onRefundAccessChanged} /> : null}
      <div className={styles.columns}>
        <section aria-labelledby="recent-events-title">
          <div className={styles.sectionHeading}>
            <h2 id="recent-events-title">최근 수정 이벤트</h2>
            <button type="button" onClick={() => onNavigate(EVENT_QUERY)}>이벤트 전체 보기</button>
          </div>
          <AdminQueryState loading={pagesLoading} error={pagesError} empty={pages.length === 0}
            emptyTitle="아직 이벤트가 없습니다" emptyDescription="새 이벤트를 만들어 운영을 시작하세요."
            onRetry={onRetryPages} compact />
          {!pagesLoading && !pagesError && (
            <ul className={styles.list}>
              {recentPages.map((page) => (
                <li key={page.slug}>
                  <button className={styles.eventButton} type="button"
                    onClick={() => onNavigate({ ...EVENT_QUERY, event: page.slug })}>
                    <span className={styles.eventText}><strong>{page.displayName}</strong>
                      <span>{page.date}{page.venue ? ` · ${page.venue}` : ''}</span>
                      <small>{page.updatedAt ? `${formatDateTime(page.updatedAt)} 수정` : '수정일 정보 없음'}</small>
                    </span>
                    <span className={styles.state}>{getAdminEventVisibility(page, now).label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="recent-comments-title">
          <div className={styles.sectionHeading}>
            <h2 id="recent-comments-title">최근 방명록</h2>
            <button type="button" onClick={() => openComments()}>방명록 전체 보기</button>
          </div>
          <AdminQueryState loading={commentsLoading} error={commentsError} empty={comments.length === 0}
            emptyTitle="아직 방명록이 없습니다" emptyDescription="새로 작성된 축하 메시지가 여기에 표시됩니다."
            loadingMessage="방명록을 불러오는 중입니다." errorTitle="방명록을 불러오지 못했습니다."
            onRetry={onRetryComments} compact />
          {!commentsLoading && !commentsError && (
            <ul className={styles.list}>
              {recentComments.map((comment) => (
                <li key={`${comment.pageSlug}-${comment.id}`}>
                  <button type="button" className={styles.commentButton} onClick={() => openComments(comment.pageSlug)}>
                    <span className={styles.commentHeading}><strong>{comment.author || '작성자 미상'}{comment.status === 'hidden' ? ' · 숨김' : ''}</strong>
                      <small>{formatDateTime(comment.createdAt)}</small></span>
                    <span className={styles.message}>{comment.message}</span>
                    <small>{pageNames.get(comment.pageSlug) ?? comment.pageSlug}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
