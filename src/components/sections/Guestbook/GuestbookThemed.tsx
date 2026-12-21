'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';

import {
  appQueryKeys,
  GUESTBOOK_GC_TIME_MS,
  GUESTBOOK_STALE_TIME_MS,
} from '@/lib/appQuery';
import {
  addComment,
  getCommentsPage,
  type Comment,
} from '@/services/commentService';
import { HeartIcon, HeartIconSimple } from '@/components/icons';

interface GuestbookThemedProps {
  pageSlug: string;
  styles: Record<string, string>;
  title: ReactNode;
  subtitle: string;
  statusColors: {
    success: string;
    error: string;
  };
  emptyIcon?: ReactNode;
  collapsibleForm?: boolean;
  /** Open the writer and message list together from a single invitation button. */
  bookAction?: string;
  demoComments?: Comment[];
  readOnly?: boolean;
}

type StatusTone = 'success' | 'error';

function formatDate(date: Date) {
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function cx(...classNames: Array<string | undefined | null | false>) {
  return classNames.filter(Boolean).join(' ');
}

function hasClass(styles: Record<string, string>, className: string) {
  return Boolean(styles[className]);
}

function getGuestbookSubmitErrorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return '메시지 등록에 실패했습니다.';
}

export default function GuestbookThemed({
  pageSlug,
  styles,
  title,
  subtitle,
  statusColors,
  emptyIcon,
  collapsibleForm = false,
  bookAction,
  demoComments,
  readOnly = false,
}: GuestbookThemedProps) {
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusTone, setStatusTone] = useState<StatusTone>('success');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageCursors, setPageCursors] = useState<Array<string | null>>([null]);
  const [isMobile, setIsMobile] = useState(false);
  const [localComments, setLocalComments] = useState<Comment[]>([]);
  const isDemo = demoComments !== undefined || readOnly;
  const nameInputId = useId();
  const messageInputId = useId();
  const commentsQuery = useQuery({
    queryKey: isDemo
      ? [...appQueryKeys.guestbookComments(pageSlug), 'demo']
      : [...appQueryKeys.guestbookComments(pageSlug), 'page', pageCursors[currentPage - 1] ?? null],
    enabled: !isDemo && Boolean(pageSlug),
    queryFn: async () => getCommentsPage(pageSlug, pageCursors[currentPage - 1] ?? null),
    staleTime: GUESTBOOK_STALE_TIME_MS,
    gcTime: GUESTBOOK_GC_TIME_MS,
    refetchOnWindowFocus: false,
  });
  const comments = isDemo
    ? [...(readOnly ? [] : localComments), ...(demoComments ?? [])]
    : commentsQuery.data?.comments ?? [];

  const commentsPerPage = 5;
  const totalPages = Math.max(1, Math.ceil(comments.length / commentsPerPage));
  const currentComments = isDemo ? comments.slice(
    (currentPage - 1) * commentsPerPage,
    currentPage * commentsPerPage
  ) : comments;

  const commentsSectionClassName = styles.commentsSection;
  const commentsListClassName = styles.commentsList;
  const commentsGridClassName = styles.commentsGrid;
  const commentsCountClassName = styles.commentsCount ?? styles.commentCount;
  const formShellClassName = cx(styles.formContainer, styles.formCard);
  const authorIconClassName = styles.authorIcon ?? styles.commentAuthorIcon;
  const authorNameClassName = styles.authorName ?? styles.commentName ?? styles.commentAuthor;
  const pageNumberClassName = styles.pageNumber ?? styles.pageButton;
  const activePageClassName = styles.active ?? styles.pageButtonActive;
  const resolvedEmptyIcon =
    emptyIcon ?? (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: 0,
        }}
      >
        <HeartIconSimple width={14} height={12} />
      </span>
    );

  const showStatus = (messageText: string, tone: StatusTone) => {
    setStatusTone(tone);
    setStatusMessage(messageText);
  };

  useEffect(() => {
    if (!statusMessage) {
      return;
    }

    const timer = window.setTimeout(() => setStatusMessage(''), 2400);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (isDemo && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages, isDemo]);

  useEffect(() => {
    setCurrentPage(1);
    setPageCursors([null]);
  }, [pageSlug]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (readOnly || isSubmitting) return;

    if (!name.trim() || !message.trim()) {
      showStatus('이름과 메시지를 입력해 주세요.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isDemo) {
        setLocalComments((current) => [{
          id: `demo-${crypto.randomUUID()}`,
          pageSlug,
          author: name.trim(),
          message: message.trim(),
          createdAt: new Date(),
        }, ...current]);
        setName('');
        setMessage('');
        setCurrentPage(1);
        showStatus('샘플 글을 추가했습니다. 작성한 글은 저장되지 않습니다.', 'success');
        return;
      }
      await addComment({
        pageSlug,
        author: name.trim(),
        message: message.trim(),
      });
      setName('');
      setMessage('');
      setCurrentPage(1);
      setPageCursors([null]);
      await queryClient.invalidateQueries({
        queryKey: appQueryKeys.guestbookComments(pageSlug),
      });
      showStatus('메시지가 등록되었습니다.', 'success');
    } catch (error) {
      console.error('Failed to add comment', error);
      showStatus(getGuestbookSubmitErrorMessage(error), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pageNumbers = useMemo(() => {
    const maxPages = isMobile ? 3 : 5;
    if (totalPages <= maxPages) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const sidePages = Math.floor((maxPages - 1) / 2);
    if (currentPage <= sidePages + 1) {
      return Array.from({ length: maxPages }, (_, index) => index + 1);
    }

    if (currentPage >= totalPages - sidePages) {
      return Array.from(
        { length: maxPages },
        (_, index) => totalPages - maxPages + index + 1
      );
    }

    return Array.from({ length: maxPages }, (_, index) => currentPage - sidePages + index);
  }, [currentPage, isMobile, totalPages]);

  const renderStatus = () => {
    if (!statusMessage) {
      return null;
    }

    if (statusTone === 'error' && styles.errorMessage) {
      return (
        <p className={styles.errorMessage} role="alert" aria-atomic="true">
          {statusMessage}
        </p>
      );
    }

    const statusStyle = {
      margin: '0 0 1rem',
      textAlign: 'center' as const,
      color: statusTone === 'error' ? statusColors.error : statusColors.success,
      fontSize: '0.92rem',
      fontWeight: 600,
    };

    if (statusTone === 'error') {
      return (
        <p role="alert" aria-atomic="true" style={statusStyle}>
          {statusMessage}
        </p>
      );
    }

    return (
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={statusStyle}
      >
        {statusMessage}
      </p>
    );
  };

  const description = (
    <>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      {isDemo ? <p className={styles.subtitle}>샘플 방명록 · 작성한 글은 저장되지 않습니다</p> : null}
    </>
  );

  const renderHeader = () => {
    const titleContent = <h2 className={styles.title}>{title}</h2>;

    const content = (
      <>
        {hasClass(styles, 'lemonDecoration') ? (
          <div className={styles.lemonDecoration}>🍋</div>
        ) : null}
        <div className={styles.titleSection}>
          {titleContent}
        </div>
        {readOnly ? (
          <p className={styles.subtitle} role="status">예시 청첩장에서는 방명록을 작성할 수 없습니다.</p>
        ) : !bookAction && description}
      </>
    );

    return styles.header ? <div className={styles.header}>{content}</div> : content;
  };

  const renderForm = () => {
    const content = (
      <>
        {hasClass(styles, 'cardGlow') ? <div className={styles.cardGlow} /> : null}
        {hasClass(styles, 'formHeader') ? (
          <div className={styles.formHeader}>
            {hasClass(styles, 'formIcon') ? <span className={styles.formIcon}>♡</span> : null}
            {hasClass(styles, 'formTitle') ? (
              <p className={styles.formTitle}>따뜻한 축하의 마음을 남겨 주세요.</p>
            ) : null}
          </div>
        ) : null}

        <form className={styles.form} onSubmit={handleSubmit} aria-busy={isSubmitting}>
          <div className={cx(styles.formRow, styles.inputGroup)}>
            {hasClass(styles, 'label') ? (
              <label className={styles.label} htmlFor={nameInputId}>
                {hasClass(styles, 'labelIcon') ? (
                  <span className={styles.labelIcon} aria-hidden="true">♡</span>
                ) : null}
                이름
              </label>
            ) : null}
            <input
              id={nameInputId}
              type="text"
              className={styles.input}
              placeholder="이름"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={isSubmitting}
              maxLength={20}
              required
            />
          </div>

          <div className={cx(styles.formRow, styles.inputGroup)}>
            {hasClass(styles, 'label') ? (
              <label className={styles.label} htmlFor={messageInputId}>
                {hasClass(styles, 'labelIcon') ? (
                  <span className={styles.labelIcon} aria-hidden="true">♡</span>
                ) : null}
                메시지
              </label>
            ) : null}
            <textarea
              id={messageInputId}
              className={styles.textarea}
              placeholder="축하 메시지를 남겨 주세요."
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              disabled={isSubmitting}
              maxLength={500}
              rows={4}
              required
            />
          </div>

          {hasClass(styles, 'guideText') ? (
            <div className={styles.guideText}>
              <p className={styles.guideMessage}>
                {hasClass(styles, 'guideIcon') ? (
                  <span className={styles.guideIcon}>♡</span>
                ) : null}
                진심을 담은 한마디를 적어 주세요.
              </p>
              <p className={styles.limitMessage}>
                {hasClass(styles, 'limitIcon') ? (
                  <span className={styles.limitIcon}>♡</span>
                ) : null}
                최대 500자까지 작성할 수 있습니다.
              </p>
            </div>
          ) : null}

          <button type="submit" className={styles.submitButton} disabled={isSubmitting} aria-busy={isSubmitting}>
            {hasClass(styles, 'buttonIcon') ? (
              <HeartIcon className={styles.pointHeart} />
            ) : null}
            {hasClass(styles, 'buttonText') ? (
              <span className={styles.buttonText}>
                {isSubmitting ? '등록 중...' : '메시지 남기기'}
              </span>
            ) : isSubmitting ? (
              '등록 중...'
            ) : (
              '메시지 남기기'
            )}
          </button>
        </form>
      </>
    );

    return formShellClassName ? <div className={formShellClassName}>{content}</div> : content;
  };

  const renderCommentsHeader = () => (
    <div className={styles.commentsHeader}>
      {hasClass(styles, 'commentsCountSection') ? (
        <div className={styles.commentsCountSection}>
          {hasClass(styles, 'commentsIcon') ? (
            <span className={styles.commentsIcon}>{resolvedEmptyIcon}</span>
          ) : null}
          <span className={commentsCountClassName}>
            {isDemo ? <>총 <strong>{comments.length}</strong>개의 메시지</> : '축하 메시지'}
          </span>
        </div>
      ) : (
        <span className={commentsCountClassName}>
          {isDemo ? <>총 <strong>{comments.length}</strong>개의 메시지</> : '축하 메시지'}
        </span>
      )}

      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.55rem',
          marginLeft: 'auto',
        }}
      >
        {styles.pageInfo && isDemo && totalPages > 1 ? (
          <span className={styles.pageInfo}>
            {currentPage} / {totalPages}
          </span>
        ) : null}
        {!isDemo ? <button
          type="button"
          className={styles.refreshButton}
          onClick={() => {
            void commentsQuery.refetch();
          }}
          disabled={commentsQuery.isFetching}
          aria-busy={commentsQuery.isFetching}
          aria-label={commentsQuery.isFetching ? '축하 메시지 새로고침 중' : '축하 메시지 새로고침'}
        >
          {commentsQuery.isFetching ? '새로고침 중' : '새로고침'}
        </button> : null}
      </div>
    </div>
  );

  const renderCommentContent = (comment: Comment) => {
    const messageContent = (
      <p className={styles.commentMessage} style={{ whiteSpace: 'pre-wrap' }}>{comment.message}</p>
    );
    const body = hasClass(styles, 'commentContent') ? (
      <div className={styles.commentContent}>
        {hasClass(styles, 'commentQuote') ? (
          <span className={styles.commentQuote}>"</span>
        ) : null}
        {messageContent}
        {hasClass(styles, 'commentQuote') ? (
          <span className={styles.commentQuote}>"</span>
        ) : null}
      </div>
    ) : messageContent;

    const header = (
      <div className={styles.commentHeader}>
        {hasClass(styles, 'commentAuthorSection') ? (
          <div className={styles.commentAuthorSection}>
            {authorIconClassName ? (
              <span className={authorIconClassName}>{resolvedEmptyIcon}</span>
            ) : null}
            <span className={authorNameClassName}>{comment.author}</span>
          </div>
        ) : (
          <div className={styles.commentAuthor}>
            {authorIconClassName ? (
              <span className={authorIconClassName}>{resolvedEmptyIcon}</span>
            ) : null}
            <span className={authorNameClassName}>{comment.author}</span>
          </div>
        )}

        <div className={styles.commentActions}>
          {hasClass(styles, 'commentDateSection') ? (
            <div className={styles.commentDateSection}>
              <span className={styles.commentDate}>{formatDate(comment.createdAt)}</span>
            </div>
          ) : (
            <span className={styles.commentDate}>{formatDate(comment.createdAt)}</span>
          )}

        </div>
      </div>
    );

    const content = (
      <>
        {header}
        {body}
      </>
    );

    if (styles.commentCard) {
      return (
        <div
          key={`${comment.collectionName ?? 'comments'}:${comment.id}`}
          className={styles.commentItem}
        >
          <article className={styles.commentCard}>{content}</article>
        </div>
      );
    }

    return (
      <article
        key={`${comment.collectionName ?? 'comments'}:${comment.id}`}
        className={styles.commentItem}
      >
        {content}
      </article>
    );
  };

  const renderEmptyState = () => (
    <div className={styles.emptyState}>
      {hasClass(styles, 'emptyIcon') ? (
        <span className={styles.emptyIcon}>{resolvedEmptyIcon}</span>
      ) : null}
      {hasClass(styles, 'emptyMessage') ? (
        <p className={styles.emptyMessage}>첫 축하 메시지를 남겨 주세요.</p>
      ) : null}
      {hasClass(styles, 'emptySubMessage') ? (
        <p className={styles.emptySubMessage}>여러분의 마음을 기다리고 있습니다.</p>
      ) : null}
      {!hasClass(styles, 'emptyMessage') ? (
        <p className={styles.emptyText}>첫 축하 메시지를 남겨 주세요.</p>
      ) : null}
    </div>
  );

  const renderCommentsBody = () => {
    if (!isDemo && commentsQuery.isPending) {
      return <p role="status" aria-live="polite">방명록을 불러오는 중입니다.</p>;
    }
    if (!isDemo && commentsQuery.isError && !commentsQuery.data) return null;
    if (currentComments.length === 0) {
      if (readOnly) return null;
      if (!isDemo && (currentPage > 1 || commentsQuery.data?.hasMore)) {
        return <p>이 페이지에 표시할 메시지가 없습니다.{commentsQuery.data?.hasMore ? ' 다음 페이지를 확인해 주세요.' : ''}</p>;
      }
      return renderEmptyState();
    }

    const items = currentComments.map((comment) => renderCommentContent(comment));
    return commentsGridClassName ? <div className={commentsGridClassName}>{items}</div> : items;
  };

  const renderPagination = () => {
    if (!isDemo) {
      if (currentPage === 1 && !commentsQuery.data?.hasMore) return null;
      return <nav className={styles.pagination} aria-label="방명록 페이지">
        <button type="button" className={styles.pageButton} disabled={currentPage === 1 || commentsQuery.isFetching}
          aria-label="이전 축하 메시지 페이지"
          onClick={() => setCurrentPage(page => Math.max(1, page - 1))}>이전</button>
        <span className={styles.pageInfo} aria-live="polite" aria-atomic="true" aria-current="page">{currentPage}페이지</span>
        <button type="button" className={styles.pageButton} disabled={!commentsQuery.data?.hasMore || !commentsQuery.data?.nextCursor || commentsQuery.isFetching || commentsQuery.isError}
          aria-label="다음 축하 메시지 페이지"
          onClick={() => {
            const nextCursor = commentsQuery.data?.nextCursor;
            if (!nextCursor || commentsQuery.isFetching) return;
            setPageCursors(cursors => [...cursors.slice(0, currentPage), nextCursor]);
            setCurrentPage(page => page + 1);
          }}>다음</button>
      </nav>;
    }
    if (totalPages <= 1) {
      return null;
    }

    return (
      <nav className={styles.pagination} aria-label="방명록 페이지">
        <button
          className={cx(styles.pageButton, currentPage === 1 && styles.disabled)}
          onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
          disabled={currentPage === 1}
          type="button"
        >
          {hasClass(styles, 'pageButtonIcon') ? (
            <span className={styles.pageButtonIcon}>‹</span>
          ) : null}
          {hasClass(styles, 'pageButtonText') ? (
            <span className={styles.pageButtonText}>이전</span>
          ) : (
            '이전'
          )}
        </button>

        <div className={styles.pageNumbers}>
          {pageNumbers.map((page) => (
            <button
              key={page}
              className={cx(pageNumberClassName, currentPage === page && activePageClassName)}
              onClick={() => setCurrentPage(page)}
              type="button"
              aria-label={`${page}페이지`}
              aria-current={currentPage === page ? 'page' : undefined}
            >
              {page}
            </button>
          ))}
        </div>

        <button
          className={cx(styles.pageButton, currentPage === totalPages && styles.disabled)}
          onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
          disabled={currentPage === totalPages}
          type="button"
        >
          {hasClass(styles, 'pageButtonText') ? (
            <span className={styles.pageButtonText}>다음</span>
          ) : (
            '다음'
          )}
          {hasClass(styles, 'pageButtonIcon') ? (
            <span className={styles.pageButtonIcon}>›</span>
          ) : null}
        </button>
      </nav>
    );
  };

  const commentsBlock = (
    <div className={commentsListClassName}>
      {renderCommentsHeader()}
      {!isDemo && commentsQuery.isError ? <div role="alert">
        <p>방명록을 불러오지 못했습니다.{commentsQuery.data ? ' 이전에 불러온 메시지를 표시합니다.' : ''}</p>
        <button type="button" className={styles.refreshButton} disabled={commentsQuery.isFetching}
          onClick={() => void commentsQuery.refetch()}>다시 시도</button>
      </div> : null}
      {renderCommentsBody()}
    </div>
  );

  const messages = (
    <>
      {commentsSectionClassName ? (
        <div className={commentsSectionClassName}>{commentsBlock}</div>
      ) : (
        commentsBlock
      )}
      {renderPagination()}
    </>
  );

  if (readOnly) {
    return (
      <section className={styles.container}>
        {renderHeader()}
        {messages}
      </section>
    );
  }

  if (bookAction) {
    return (
      <section className={styles.container}>
        {renderHeader()}
        <details className={styles.formDisclosure}>
          <summary className={styles.formSummary}>{bookAction}</summary>
          {description}
          {renderStatus()}
          {renderForm()}
          {messages}
        </details>
      </section>
    );
  }

  return (
    <section className={styles.container}>
      {hasClass(styles, 'spaceBackground') ? (
        <div className={styles.spaceBackground}>
          {hasClass(styles, 'stars') ? <div className={styles.stars} /> : null}
        </div>
      ) : null}

      {hasClass(styles, 'decorations') ? (
        <div className={styles.decorations}>
          {hasClass(styles, 'floatingPlanet1') ? <div className={styles.floatingPlanet1} /> : null}
          {hasClass(styles, 'floatingPlanet2') ? <div className={styles.floatingPlanet2} /> : null}
        </div>
      ) : null}

      {hasClass(styles, 'topDecoration') ? (
        <svg
          className={styles.topDecoration}
          viewBox="0 0 100 10"
          aria-hidden="true"
          style={{ color: 'var(--accent)' }}
        >
          <path d="M 0 5 Q 25 2, 50 5 T 100 5" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>
      ) : null}

      {renderHeader()}
      {renderStatus()}
      {collapsibleForm ? (
        <details className={styles.formDisclosure}>
          <summary className={styles.formSummary}>축하 글 남기기</summary>
          {renderForm()}
        </details>
      ) : (
        renderForm()
      )}
      {messages}

      {hasClass(styles, 'bottomDecoration') ? (
        <svg
          className={styles.bottomDecoration}
          viewBox="0 0 100 10"
          aria-hidden="true"
          style={{ color: 'var(--accent)' }}
        >
          <path d="M 0 5 Q 25 8, 50 5 T 100 5" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>
      ) : null}
    </section>
  );
}
