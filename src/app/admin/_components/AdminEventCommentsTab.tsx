'use client';

import { useRef, useState } from 'react';
import type { Comment } from '@/services/commentService';

import { filterAdminEventComments } from './adminEventWorkspaceModel';
import { useAdminWorkGuard } from './AdminWorkGuard';
import AdminStaleQueryNotice from './AdminStaleQueryNotice';
import styles from '../page.module.css';
import workspace from './AdminPeopleWorkspace.module.css';

interface AdminEventCommentsTabProps {
  pageSlug: string;
  comments: Comment[];
  loading: boolean;
  refreshing: boolean;
  error: Error | null;
  readOnly?: boolean;
  onRefresh: () => void;
  onDelete: (comment: Comment) => void | Promise<void>;
  onSetCommentHidden?: (comment: Comment) => Promise<void>;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function AdminEventCommentsTab({
  pageSlug,
  comments,
  loading,
  refreshing,
  error,
  readOnly = false,
  onRefresh,
  onDelete,
  onSetCommentHidden,
}: AdminEventCommentsTabProps) {
  const eventComments = filterAdminEventComments(comments, pageSlug);
  const [pending, setPending] = useState<{ id: string; action: 'visibility' | 'delete' } | null>(null);
  const [actionError, setActionError] = useState('');
  const mutationInProgress = useRef(false);
  useAdminWorkGuard({ dirty: false, busy: pending !== null });

  const handleAction = async (comment: Comment, action: 'visibility' | 'delete') => {
    if (readOnly || mutationInProgress.current) return;
    mutationInProgress.current = true;
    setPending({ id: comment.id, action });
    setActionError('');
    try {
      if (action === 'delete') await onDelete(comment);
      else await onSetCommentHidden?.(comment);
    } catch {
      setActionError('방명록을 변경하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      mutationInProgress.current = false;
      setPending(null);
    }
  };

  return (
    <div className={styles.eventManagementStack}>
      <div className={styles.eventManagementHeading}>
        <div>
          <h3>/{pageSlug} 방명록</h3>
          <p>이 이벤트에 등록된 메시지 {eventComments.length}개</p>
        </div>
        <button
          type="button"
          className="admin-button admin-button-secondary"
          disabled={refreshing || pending !== null}
          onClick={onRefresh}
        >
          {refreshing ? '새로고침 중' : '새로고침'}
        </button>
      </div>
      {readOnly ? <p className={styles.mobileReadOnlyNotice}>조회 전용입니다. 공개 여부 변경과 삭제는 PC 관리자 화면을 이용해 주세요.</p> : null}

      {loading && comments.length === 0 ? (
        <p className={styles.eventManagementState}>방명록을 불러오는 중입니다.</p>
      ) : null}
      <AdminStaleQueryNotice error={error} sourceLabel="방명록" hasPreviousData={comments.length > 0} onRetry={onRefresh} />
      {actionError ? <p className={styles.eventManagementError} role="alert">{actionError}</p> : null}
      {!loading && !error && eventComments.length === 0 ? (
        <p className={styles.eventManagementState}>등록된 방명록 메시지가 없습니다.</p>
      ) : null}

      {eventComments.length > 0 ? (
        <ul className={styles.eventCommentList}>
          {eventComments.map((comment) => (
            <li key={`${comment.collectionName ?? 'comments'}:${comment.id}`}>
              <div>
                <strong>{comment.author}</strong>
                <span>{formatDate(comment.createdAt)} · {comment.status === 'hidden' ? '숨김' : '공개'}</span>
                <p>{comment.message}</p>
              </div>
              {!readOnly ? <div className={workspace.inlineActions}>
                {onSetCommentHidden ? <button
                  type="button"
                  className="admin-button admin-button-secondary"
                  onClick={() => void handleAction(comment, 'visibility')}
                  disabled={pending !== null}
                  aria-label={`${comment.author} 방명록 ${comment.status === 'hidden' ? '공개로 전환' : '숨김'}`}
                >
                  {pending?.id === comment.id && pending.action === 'visibility' ? '변경 중' :
                    comment.status === 'hidden' ? '공개로 전환' : '숨김'}
                </button> : null}
                <button type="button" className="admin-button admin-button-danger"
                  onClick={() => void handleAction(comment, 'delete')}
                  disabled={pending !== null} aria-label={`${comment.author}의 방명록 삭제`}>
                  {pending?.id === comment.id && pending.action === 'delete' ? '삭제 중' : '삭제'}
                </button>
              </div> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
