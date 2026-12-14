'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useDialogLayer } from '@/hooks/useDialogLayer';

import { useAdmin } from '@/contexts';
import {
  MOBILE_INVITATION_DELETE_REQUEST_PATH,
  MOBILE_INVITATION_PRIVACY_POLICY_PATH,
} from '@/app/privacy/mobile-invitation/content';
import {
  appQueryKeys,
  FIFTEEN_MINUTES_MS,
  GUESTBOOK_GC_TIME_MS,
  GUESTBOOK_STALE_TIME_MS,
  THIRTY_MINUTES_MS,
} from '@/lib/appQuery';
import { getEventTypeDisplayLabel } from '@/lib/eventTypes';
import { PUBLIC_SITE_ORIGIN } from '@/lib/invitationMetadata';
import { SAMPLE_INVITATION_PATH } from '@/config/homeWeddingSample';
import { BASE_WEDDING_THEME, getInvitationThemePreviewDescription, type InvitationThemeKey } from '@/lib/invitationThemes';
import { buildInvitationShareLinks } from '@/lib/invitationShareLinks';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
import { getEventPreviewLinks } from '@/lib/eventPreviewLinks';
import { buildAppRoutes, type AppRoutes } from '@/lib/demoExperienceRoutes';
import { buildCustomerInvitationPreviewPath, getCustomerGuestLinkMessage, getCustomerInvitationStatus } from '@/lib/customerInvitationWorkspace';
import {
  type CustomerEventGuestbookComment,
  type CustomerOwnedEventSummary,
} from '@/services/customerEventService';

import styles from './page.module.css';
import {
  demoExperienceCustomerDataGateway,
  productionCustomerDataGateway,
  type CustomerDataGateway,
} from './customerDataGateway';

function formatDate(date: Date | null | undefined) {
  if (!date) {
    return '기록 없음';
  }

  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function getCommentStatusLabel(status: CustomerEventGuestbookComment['status']) {
  switch (status) {
    case 'hidden':
      return '숨김';
    case 'pending_delete':
      return '삭제 예정';
    default:
      return '공개';
  }
}

const GUESTBOOK_MODAL_PAGE_SIZE = 10;

function LegalFooter() {
  return (
    <footer className={styles.legalFooter} aria-label="서비스 정책 안내">
      <p className={styles.legalFooterLabel}>모바일 앱과 고객 데이터 안내</p>
      <div className={styles.legalFooterLinks}>
        <Link className={styles.legalFooterLink} href={MOBILE_INVITATION_PRIVACY_POLICY_PATH}>
          개인정보처리방침
        </Link>
        <Link className={styles.legalFooterLink} href={MOBILE_INVITATION_DELETE_REQUEST_PATH}>
          계정 및 데이터 삭제 요청
        </Link>
      </div>
    </footer>
  );
}

function getPaginationPageNumbers(currentPage: number, totalPages: number) {
  const maxVisiblePages = 5;
  if (totalPages <= maxVisiblePages) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const firstPage = Math.min(
    Math.max(currentPage - Math.floor(maxVisiblePages / 2), 1),
    totalPages - maxVisiblePages + 1
  );

  return Array.from({ length: maxVisiblePages }, (_, index) => firstPage + index);
}

function EventCover({ src, title }: { src?: string | null; title: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const hasImage = Boolean(src && src !== failedSource);

  return (
    <div className={styles.cover}>
      {hasImage && src ? (
        <Image
          className={styles.coverImage}
          src={src}
          alt={`${title} 대표사진`}
          width={1000}
          height={600}
          unoptimized
          loading="lazy"
          decoding="async"
          onError={() => setFailedSource(src)}
        />
      ) : (
        <div className={styles.coverPlaceholder}>
          <p>{src ? '대표사진을 불러오지 못했습니다' : '대표사진을 추가해 주세요'}</p>
          <span>수정하기에서 대표사진을 {src ? '확인' : '등록'}할 수 있습니다.</span>
        </div>
      )}
    </div>
  );
}

interface OwnedEventCardProps {
  authUid: string | null;
  event: CustomerOwnedEventSummary;
  gateway: CustomerDataGateway;
  routes: AppRoutes;
  experience: boolean;
}

function OwnedEventCard({
  authUid,
  event,
  gateway,
  routes,
  experience,
}: OwnedEventCardProps) {
  const queryClient = useQueryClient();
  const [guestbookOpen, setGuestbookOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<InvitationThemeKey>(BASE_WEDDING_THEME);
  const [shareNotice, setShareNotice] = useState<{ message: string; url?: string } | null>(null);
  const [isCopyingLink, setIsCopyingLink] = useState(false);
  const copyRequest = useRef<symbol | null>(null);
  const previewDialogRef = useRef<HTMLElement | null>(null);
  const guestbookDialogRef = useRef<HTMLElement | null>(null);
  const [guestbookPage, setGuestbookPage] = useState(1);
  const [commentFilter, setCommentFilter] = useState<'all' | 'public' | 'hidden' | 'pending_delete'>('all');
  const [commentNotice, setCommentNotice] = useState('');
  const [deletingCommentId, setDeletingCommentId] = useState('');
  const wizardHref = routes.wizardEdit(event.slug);
  const previewLinks = getEventPreviewLinks({
    slug: event.slug,
    eventType: event.eventType,
    availableThemes: event.availableThemes,
    defaultTheme: event.defaultTheme,
  }).map((preview) => ({
    ...preview,
    href: experience ? routes.preview(event.slug, preview.theme) : buildCustomerInvitationPreviewPath(event.slug, preview.theme),
  }));
  const singlePreviewLink = previewLinks.length === 1 ? previewLinks[0] : null;
  const isWedding = event.eventType === 'wedding';
  const selectedPreview = isWedding ? previewLinks.find(link => link.theme === previewTheme) ?? previewLinks[0] : null;
  const guestbookQueryKey = appQueryKeys.customerEventGuestbookComments(
    event.slug,
    authUid
  );
  const commentsQuery = useQuery<CustomerEventGuestbookComment[]>({
    queryKey: guestbookQueryKey,
    enabled: guestbookOpen && Boolean(authUid),
    queryFn: async () => gateway.listComments(event.slug),
    staleTime: GUESTBOOK_STALE_TIME_MS,
    gcTime: GUESTBOOK_GC_TIME_MS,
    refetchOnWindowFocus: false,
  });
  const deleteMutation = useMutation({
    mutationFn: async (commentId: string) =>
      gateway.deleteComment(event.slug, commentId),
    onSuccess: async () => {
      setCommentNotice(experience ? '체험 방명록을 삭제했습니다.' : '삭제 예정으로 변경했습니다. 30일이 지나기 전까지 복구할 수 있습니다.');
      await queryClient.invalidateQueries({
        queryKey: guestbookQueryKey,
      });
    },
    onSettled: () => setDeletingCommentId(''),
  });
  const statusMutation = useMutation({
    mutationFn: async ({ commentId, action }: { commentId: string; action: 'hide' | 'restore' }) => {
      if (!gateway.updateComment) throw new Error('현재 화면에서는 상태를 변경할 수 없습니다.');
      await gateway.updateComment(event.slug, commentId, action);
    },
    onSuccess: async (_, variables) => {
      setCommentNotice(variables.action === 'hide' ? '공개 화면에서 숨겼습니다.' : '방명록을 복구했습니다.');
      await queryClient.invalidateQueries({ queryKey: guestbookQueryKey });
    },
  });
  const commentBusy = deleteMutation.isPending || statusMutation.isPending;
  const allComments = commentsQuery.data ?? [];
  const comments = allComments.filter((comment) => commentFilter === 'all' || comment.status === commentFilter);
  const guestbookTotalPages = Math.max(
    1,
    Math.ceil(comments.length / GUESTBOOK_MODAL_PAGE_SIZE)
  );
  const currentGuestbookPage = Math.min(guestbookPage, guestbookTotalPages);
  const paginatedComments = comments.slice(
    (currentGuestbookPage - 1) * GUESTBOOK_MODAL_PAGE_SIZE,
    currentGuestbookPage * GUESTBOOK_MODAL_PAGE_SIZE
  );
  const guestbookPageStart =
    comments.length === 0
      ? 0
      : (currentGuestbookPage - 1) * GUESTBOOK_MODAL_PAGE_SIZE + 1;
  const guestbookPageEnd = Math.min(
    currentGuestbookPage * GUESTBOOK_MODAL_PAGE_SIZE,
    comments.length
  );
  const guestbookPageNumbers = getPaginationPageNumbers(
    currentGuestbookPage,
    guestbookTotalPages
  );
  const eventTitle = event.displayName || event.title || event.slug;
  const visibility = getCustomerInvitationStatus(event.published, event.publicAccess);
  const guestLinkStatusId = `customer-guest-link-${encodeURIComponent(event.slug)}`;
  useEffect(() => () => { copyRequest.current = null; }, [authUid, event.eventId, event.slug]);
  const copyGuestLink = async (theme?: InvitationThemeKey) => {
    if (experience || !visibility.isPublic || !authUid || !gateway.getOwnership || copyRequest.current) return;
    const request = Symbol();
    copyRequest.current = request;
    setShareNotice(null);
    setIsCopyingLink(true);
    try {
      // The list can stay cached after ownership, publication or display dates change.
      const { status, summary } = await gateway.getOwnership(event.slug, authUid);
      if (copyRequest.current !== request) return;
      if (status !== 'owner' || summary.eventId !== event.eventId || summary.slug !== event.slug ||
          summary.eventType !== event.eventType || !summary.published || !summary.publicAccess?.isPublic ||
          summary.publicAccess.reason !== 'public') {
        setShareNotice({ message: '현재 공유할 수 없습니다. 목록을 새로고침해 공개 상태와 노출 기간을 확인해 주세요.' });
        return;
      }
      const url = theme
        ? buildInvitationShareLinks(PUBLIC_SITE_ORIGIN, event.slug, theme)?.publicUrl
        : `${PUBLIC_SITE_ORIGIN}/${encodeURIComponent(event.slug)}`;
      if (!url) {
        setShareNotice({ message: '디자인 주소를 확인할 수 없습니다. 목록을 새로고침해 주세요.' });
        return;
      }
      const copied = await copyTextToClipboard(url).catch(() => false);
      if (copyRequest.current === request) {
        setShareNotice({
          message: copied ? '하객용 링크를 복사했습니다.' : '링크를 복사하지 못했습니다. 아래 주소를 길게 누르거나 선택해 복사해 주세요.',
          url,
        });
      }
    } catch {
      if (copyRequest.current === request) {
        setShareNotice({ message: '공개 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
      }
    } finally {
      if (copyRequest.current === request) {
        copyRequest.current = null;
        setIsCopyingLink(false);
      }
    }
  };
  const shareFeedback = visibility.isPublic && shareNotice ? (
    <div className={styles.sharingHelp} role="status">
      <p className={styles.cardMeta}>{shareNotice.message}</p>
      {shareNotice.url ? <a className={styles.guestUrl} href={shareNotice.url} target="_blank" rel="noopener noreferrer">{shareNotice.url}</a> : null}
    </div>
  ) : null;
  const guestbookErrorMessage =
    commentsQuery.error instanceof Error
      ? commentsQuery.error.message
      : deleteMutation.error instanceof Error
        ? deleteMutation.error.message
        : statusMutation.error instanceof Error
          ? statusMutation.error.message
        : '';

  const handleDeleteComment = (comment: CustomerEventGuestbookComment) => {
    if (
      !window.confirm(
        experience ? '선택한 체험 방명록을 삭제할까요? 체험에서는 삭제한 메시지를 복구할 수 없습니다.'
          : '선택한 방명록을 삭제 예정으로 변경할까요? 공개 화면에서 숨겨지며 30일 이내에는 복구할 수 있습니다.'
      )
    ) {
      return;
    }

    setDeletingCommentId(comment.id);
    deleteMutation.mutate(comment.id);
  };

  const closePreview = () => {
    copyRequest.current = null;
    setIsCopyingLink(false);
    setShareNotice(null);
    setPreviewOpen(false);
  };
  const closeGuestbook = () => { if (!commentBusy) setGuestbookOpen(false); };
  useDialogLayer(previewDialogRef, { open: previewOpen, onClose: closePreview });
  useDialogLayer(guestbookDialogRef, { open: guestbookOpen, onClose: closeGuestbook, blocked: commentBusy });

  useEffect(() => {
    if (!guestbookOpen || guestbookPage <= guestbookTotalPages) {
      return;
    }

    setGuestbookPage(guestbookTotalPages);
  }, [guestbookOpen, guestbookPage, guestbookTotalPages]);

  return (
    <>
      <article className={styles.card}>
        <EventCover src={event.coverImageUrl} title={eventTitle} />
        <div className={styles.cardBody}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTopline}>
              <p className={styles.eventTypeLabel}>{getEventTypeDisplayLabel(event.eventType)}</p>
              <span className={`${styles.publicationStatus} ${visibility.isPublic ? styles.publicationEnabled : ''}`}>
                실제 노출 · {visibility.label}
              </span>
            </div>
            <h3 className={styles.cardTitle}>{eventTitle}</h3>
            {!experience ? <p className={styles.cardMeta} id={guestLinkStatusId}>{getCustomerGuestLinkMessage(event.published, event.publicAccess)}</p> : null}
            <p className={styles.eventDate}>
              <span>행사일</span>
              {event.eventDateLabel || '아직 입력되지 않았습니다'}
            </p>
            {experience ? <p className={styles.cardMeta}>오늘의 공용 체험 데이터</p> : null}
            <dl className={styles.cardMetaList}>
              <div className={styles.cardMetaRow}>
                <dt>주소</dt>
                <dd>/{event.slug}</dd>
              </div>
              <div className={styles.cardMetaRow}>
                <dt>마지막 수정</dt>
                <dd>{formatDate(event.updatedAt)}</dd>
              </div>
            </dl>
          </div>

          <div className={styles.actions}>
            <Link
              className={styles.primaryButton}
              href={wizardHref}
              target={experience ? undefined : '_blank'}
              rel="noopener noreferrer"
            >
              {experience ? '내용 수정' : '수정하기'}
            </Link>
            {singlePreviewLink ? (
              <Link
                className={styles.secondaryButton}
                href={singlePreviewLink.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                미리보기
              </Link>
            ) : (
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={isCopyingLink}
                onClick={() => { setShareNotice(null); setPreviewOpen(true); }}
              >
                {isWedding ? '디자인 미리보기' : '미리보기'}
              </button>
            )}
            {!experience ? <button className={`${styles.secondaryButton} ${styles.shareButton}`} type="button" disabled={!visibility.isPublic || isCopyingLink}
              aria-describedby={guestLinkStatusId}
              onClick={() => void copyGuestLink()}>{isCopyingLink ? '복사 중' : isWedding ? '기본 주소 복사' : '하객용 링크 복사'}</button> : null}
            <button
              className={styles.guestbookButton}
              type="button"
              onClick={() => {
                setGuestbookPage(1);
                setCommentFilter('all');
                setCommentNotice('');
                setGuestbookOpen(true);
              }}
            >
              방명록 확인
            </button>
          </div>
          {!experience ? <div className={styles.sharingHelp}>
            <p className={styles.cardMeta}>미리보기는 로그인한 소유자만 확인할 수 있습니다. {isWedding ? '기본 주소는 대표 디자인으로 열립니다. 다른 디자인을 보내려면 ‘디자인 미리보기’를 눌러 주세요.' : '하객에게는 하객용 링크를 전달해 주세요.'}</p>
            {!previewOpen ? shareFeedback : null}
          </div> : null}
        </div>
      </article>

      {previewOpen ? (
        <div
          className={styles.modalOverlay}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closePreview();
            }
          }}
        >
          <section
            ref={previewDialogRef}
            className={styles.modalDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`preview-title-${event.eventId}`}
          >
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleStack}>
                <h3
                  className={styles.modalTitle}
                  id={`preview-title-${event.eventId}`}
                >
                  미리볼 디자인 선택
                </h3>
                <p className={styles.modalDescription}>
                  {eventTitle}에 마지막으로 저장한 내용이 표시됩니다. 저장 전 변경사항은 보이지 않습니다.
                </p>
              </div>
              <button
                className={styles.modalCloseButton}
                type="button"
                onClick={closePreview}
                aria-label="미리보기 선택 팝업 닫기"
              >
                닫기
              </button>
            </div>

            <div className={styles.modalBody}>
              {selectedPreview ? <>
                <div className={styles.designChoices} role="radiogroup" aria-label="청첩장 디자인">
                  {previewLinks.map(preview => (
                    <label key={preview.theme} className={styles.designChoice}>
                      <input
                        type="radio"
                        name={`design-${event.eventId}`}
                        value={preview.theme}
                        checked={preview.theme === selectedPreview.theme}
                        disabled={isCopyingLink}
                        onChange={() => { setPreviewTheme(preview.theme); setShareNotice(null); }}
                      />
                      <span className={styles.previewChoiceText}>
                        <strong>{preview.label}{preview.isDefault ? <span className={styles.previewChoiceBadge}> · 기본 주소</span> : null}</strong>
                        <span>{getInvitationThemePreviewDescription(preview.theme)}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className={styles.designActions}>
                  <Link className={styles.primaryButton} href={selectedPreview.href} target="_blank" rel="noopener noreferrer">
                    내 청첩장 미리보기
                  </Link>
                  {!experience ? <button className={styles.secondaryButton} type="button"
                    disabled={!visibility.isPublic || isCopyingLink}
                    onClick={() => void copyGuestLink(selectedPreview.theme)}>
                    {isCopyingLink ? '복사 중' : '이 디자인 링크 복사'}
                  </button> : null}
                  <Link className={styles.secondaryButton} href={`${SAMPLE_INVITATION_PATH}?theme=${selectedPreview.theme}`} target="_blank" rel="noopener noreferrer">
                    샘플 보기
                  </Link>
                </div>
                {!experience ? <p className={styles.cardMeta}>{visibility.isPublic
                  ? '하객에게는 이 디자인 링크를 보내세요. 미리보기 주소는 로그인한 소유자만 열 수 있습니다.'
                  : getCustomerGuestLinkMessage(event.published, event.publicAccess)}</p> : null}
                {shareFeedback}
              </> : <div className={styles.previewChoiceList}>
                {previewLinks.map((preview) => (
                  <Link
                    className={styles.previewChoiceLink}
                    href={preview.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    key={preview.theme}
                    onClick={() => setPreviewOpen(false)}
                  >
                    <span className={styles.previewChoiceText}>
                      <strong>{preview.label}</strong>
                      <span>{preview.href}</span>
                    </span>
                    {preview.isDefault ? (
                      <span className={styles.previewChoiceBadge}>기본</span>
                    ) : null}
                  </Link>
                ))}
              </div>}
            </div>
          </section>
        </div>
      ) : null}

      {guestbookOpen ? (
        <div
          className={styles.modalOverlay}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeGuestbook();
            }
          }}
        >
          <section
            ref={guestbookDialogRef}
            className={styles.modalDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`guestbook-title-${event.eventId}`}
          >
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleStack}>
                <h3
                  className={styles.modalTitle}
                  id={`guestbook-title-${event.eventId}`}
                >
                  {eventTitle} 방명록
                </h3>
                <p className={styles.modalDescription}>
                  {experience ? '체험 청첩장에 남겨진 예시 메시지를 확인할 수 있습니다.' : '축하 메시지를 숨기거나 복구할 수 있습니다. 삭제 예정 메시지는 30일 이내에 복구해 주세요.'}
                </p>
              </div>
              <button
                className={styles.modalCloseButton}
                type="button"
                onClick={closeGuestbook}
                disabled={commentBusy}
                aria-label="방명록 팝업 닫기"
              >
                닫기
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.guestbookPanel}>
                <div className={styles.guestbookHeader}>
                  <h4 className={styles.guestbookTitle}>방명록 메시지</h4>
                  <button
                    className={styles.textButton}
                    type="button"
                    onClick={() => void commentsQuery.refetch()}
                    disabled={commentsQuery.isFetching}
                  >
                    {commentsQuery.isFetching ? '새로고침 중' : '새로고침'}
                  </button>
                </div>

                {guestbookErrorMessage ? (
                  <p className={styles.error} role="alert">{guestbookErrorMessage}</p>
                ) : null}
                {commentNotice ? <p className={styles.cardMeta} role="status">{commentNotice}</p> : null}
                {!experience ? <label className={styles.cardMeta}>
                  방명록 상태
                  <select className={styles.secondaryButton} value={commentFilter} disabled={commentBusy}
                    onChange={(e) => { setCommentFilter(e.target.value as typeof commentFilter); setGuestbookPage(1); }}>
                    <option value="all">전체</option><option value="public">공개</option>
                    <option value="hidden">숨김</option><option value="pending_delete">삭제 예정</option>
                  </select>
                </label> : null}

                {commentsQuery.isFetching && !commentsQuery.data ? (
                  <p className={styles.cardMeta}>방명록을 불러오는 중입니다.</p>
                ) : null}

                {!commentsQuery.isFetching && comments.length === 0 ? (
                  <p className={styles.cardMeta}>{allComments.length ? '선택한 상태의 방명록이 없습니다.' : '아직 등록된 방명록이 없습니다.'}</p>
                ) : null}

                {comments.length > 0 ? (
                  <>
                    <div className={styles.guestbookList}>
                      {paginatedComments.map((comment) => (
                        <div className={styles.guestbookItem} key={comment.id}>
                          <div className={styles.guestbookItemHeader}>
                            <div>
                              <strong>{comment.author}</strong>
                              <p className={styles.guestbookMeta}>
                                {formatDate(comment.createdAt)} ·{' '}
                                {getCommentStatusLabel(comment.status)}
                              </p>
                            </div>
                            <div className={styles.guestbookActions}>
                            {!experience && gateway.updateComment ? <button type="button" className={styles.secondaryButton}
                              disabled={commentBusy} onClick={() => { setCommentNotice(''); statusMutation.mutate({ commentId: comment.id, action: comment.status === 'public' ? 'hide' : 'restore' }); }}>
                              {statusMutation.isPending && statusMutation.variables?.commentId === comment.id ? '변경 중' : comment.status === 'public' ? '숨김' : '복구'}
                            </button> : null}
                            <button
                              className={styles.dangerButton}
                              type="button"
                              onClick={() => handleDeleteComment(comment)}
                              disabled={
                                commentBusy ||
                                comment.status === 'pending_delete'
                              }
                            >
                              {deletingCommentId === comment.id ? '처리 중' : experience ? '삭제' : '삭제 예정'}
                            </button>
                            </div>
                          </div>
                          <p className={styles.guestbookMessage}>{comment.message}</p>
                        </div>
                      ))}
                    </div>

                    {guestbookTotalPages > 1 ? (
                      <div
                        className={styles.guestbookPagination}
                        aria-label="방명록 페이지 이동"
                      >
                        <p className={styles.guestbookPageSummary}>
                          {guestbookPageStart}-{guestbookPageEnd} / {comments.length}개
                        </p>
                        <div className={styles.guestbookPageControls}>
                          <button
                            className={styles.guestbookPageButton}
                            type="button"
                            onClick={() =>
                              setGuestbookPage((page) => Math.max(1, page - 1))
                            }
                            disabled={currentGuestbookPage === 1}
                          >
                            이전
                          </button>
                          {guestbookPageNumbers.map((page) => (
                            <button
                              className={
                                page === currentGuestbookPage
                                  ? `${styles.guestbookPageButton} ${styles.guestbookPageButtonActive}`
                                  : styles.guestbookPageButton
                              }
                              type="button"
                              key={page}
                              onClick={() => setGuestbookPage(page)}
                              aria-current={
                                page === currentGuestbookPage ? 'page' : undefined
                              }
                            >
                              {page}
                            </button>
                          ))}
                          <button
                            className={styles.guestbookPageButton}
                            type="button"
                            onClick={() =>
                              setGuestbookPage((page) =>
                                Math.min(guestbookTotalPages, page + 1)
                              )
                            }
                            disabled={currentGuestbookPage === guestbookTotalPages}
                          >
                            다음
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

interface MyInvitationsClientProps {
  gateway?: CustomerDataGateway;
  routes?: AppRoutes;
  experience?: boolean;
}

export default function MyInvitationsClient({
  gateway: gatewayOverride,
  routes: routesOverride,
  experience = false,
}: MyInvitationsClientProps = {}) {
  const gateway = gatewayOverride ??
    (experience ? demoExperienceCustomerDataGateway : productionCustomerDataGateway);
  const routes = routesOverride ?? buildAppRoutes(experience ? 'experience' : 'production');
  const {
    authUser,
    isLoggedIn,
    isAdminLoading,
    logout,
    refreshSession,
    sendVerificationEmail,
  } = useAdmin();
  const [verificationNotice, setVerificationNotice] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [verificationRefreshing, setVerificationRefreshing] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const requiresEmailVerification =
    isLoggedIn && authUser ? !authUser.emailVerified : false;
  const eventsQuery = useQuery<CustomerOwnedEventSummary[]>({
    queryKey: appQueryKeys.ownedCustomerEvents(authUser?.uid ?? null),
    enabled:
      !isAdminLoading &&
      isLoggedIn &&
      Boolean(authUser?.uid) &&
      !requiresEmailVerification,
    queryFn: async () => gateway.listEvents(authUser?.uid ?? ''),
    staleTime: FIFTEEN_MINUTES_MS,
    gcTime: THIRTY_MINUTES_MS,
    refetchOnWindowFocus: 'always',
  });
  const events = eventsQuery.data ?? [];
  const loading = eventsQuery.isFetching && !eventsQuery.data;
  const refreshing = eventsQuery.isRefetching;
  const errorMessage =
    eventsQuery.error instanceof Error
      ? eventsQuery.error.message
      : eventsQuery.isError ? '이벤트 목록을 불러오지 못했습니다.' : '';

  const handleResendVerificationEmail = async () => {
    setVerificationLoading(true);
    setVerificationNotice('');
    setVerificationError('');

    const result = await sendVerificationEmail();
    if (!result.success) {
      setVerificationError(
        result.errorMessage ?? '인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.'
      );
      setVerificationLoading(false);
      return;
    }

    setVerificationNotice(
      result.alreadyVerified
        ? '이메일 인증이 확인되었습니다. 내 이벤트 화면으로 이동합니다.'
        : '인증 메일을 다시 보냈습니다. 받은 편지함에서 인증 링크를 확인해 주세요. 메일이 없으면 스팸 메일함도 확인해 주세요.'
    );
    setVerificationLoading(false);
  };

  const handleRefreshVerificationStatus = async () => {
    setVerificationRefreshing(true);
    setVerificationNotice('');
    setVerificationError('');

    const snapshot = await refreshSession();
    if (snapshot.authUser?.emailVerified) {
      setVerificationNotice('이메일 인증이 확인되었습니다. 화면을 업데이트합니다.');
      setVerificationRefreshing(false);
      return;
    }

    setVerificationNotice(
      '아직 이메일 인증이 확인되지 않았습니다. 받은 편지함의 인증 링크를 먼저 열어 주세요. 메일이 없으면 스팸 메일함도 확인해 주세요.'
    );
    setVerificationRefreshing(false);
  };

  if (isAdminLoading) {
    return (
      <main className={styles.page} data-operation-ui>
        <div className={styles.shell}>
          <section className={styles.loading}>로그인 상태를 확인하는 중입니다.</section>
          <LegalFooter />
        </div>
      </main>
    );
  }

  if (!isLoggedIn) {
    return (
      <main className={styles.page}>
        <div className={styles.shell}>
          <section className={styles.hero}>
            <h1 className={styles.title}>내 이벤트</h1>
            <p className={styles.description}>
              로그인한 계정에 연결된 이벤트 페이지를 확인하고 수정할 수 있습니다.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.primaryButton} href="/login">
                로그인
              </Link>
              <Link className={styles.secondaryButton} href="/signup">
                회원가입
              </Link>
            </div>
          </section>
          <LegalFooter />
        </div>
      </main>
    );
  }

  if (requiresEmailVerification) {
    return (
      <main className={styles.page}>
        <div className={styles.shell}>
          <section className={styles.hero}>
            <div className={styles.heroHeader}>
              <div>
                <h1 className={styles.title}>이메일 인증이 필요합니다</h1>
                <p className={styles.description}>
                  회원가입 계정은 이메일 인증을 완료한 뒤 내 이벤트 편집 기능을
                  이용할 수 있습니다.
                </p>
              </div>
              <dl className={styles.summaryList}>
                <div className={styles.summaryRow}>
                  <dt>계정</dt>
                  <dd>{authUser?.email ?? '이메일 없음'}</dd>
                </div>
                <div className={styles.summaryRow}>
                  <dt>상태</dt>
                  <dd>인증 대기</dd>
                </div>
              </dl>
            </div>

            <div className={styles.heroActions}>
              <button
                className={styles.primaryButton}
                type="button"
                onClick={() => void handleRefreshVerificationStatus()}
                disabled={verificationRefreshing || verificationLoading}
              >
                {verificationRefreshing ? '인증 상태 확인 중' : '인증 상태 확인'}
              </button>
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={() => void handleResendVerificationEmail()}
                disabled={verificationRefreshing || verificationLoading}
              >
                {verificationLoading ? '인증 메일 보내는 중' : '인증 메일 다시 보내기'}
              </button>
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={() => void logout()}
              >
                로그아웃
              </button>
            </div>

            {verificationNotice ? (
              <p className={styles.notice} role="status">
                {verificationNotice}
              </p>
            ) : null}
            {verificationError ? <p className={styles.error}>{verificationError}</p> : null}
          </section>
          <LegalFooter />
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page} data-experience-customer-ready={experience && events.length > 0 ? 'true' : undefined}>
      <div className={styles.shell}>
        <section className={styles.dashboardHeader}>
          <div className={styles.dashboardIntro}>
            <div className={styles.titleRow}>
              <h1 className={styles.title}>{experience ? '내 청첩장' : '내 이벤트'}</h1>
              {eventsQuery.data ? <span className={styles.eventCount}>{events.length}개</span> : null}
            </div>
            <p className={styles.description}>
              연결된 이벤트 페이지를 확인하고 바로 수정할 수 있습니다.
            </p>
          </div>
          <div className={styles.accountTools}>
            <dl className={`${styles.summaryList} ${styles.compactSummary}`}>
              <div>
                <dt>계정</dt>
                <dd>{authUser?.email ?? '이메일 없음'}</dd>
              </div>
            </dl>
            <div className={styles.accountActions}>
              <button
                className={styles.quietButton}
                type="button"
                onClick={() => {
                  void eventsQuery.refetch();
                }}
                disabled={refreshing}
              >
                {refreshing ? '새로고침 중' : '새로고침'}
              </button>
              <button className={styles.quietButton} type="button" onClick={() => void logout()}>
                로그아웃
              </button>
            </div>
          </div>
        </section>

        {events.length > 0 ? (
          <section className={styles.eventSection}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>내 이벤트 목록</h2>
            </div>
            <div className={styles.grid}>
              {events.map((event) => (
                <OwnedEventCard
                  authUid={authUser?.uid ?? null}
                  event={event}
                  key={`${authUser?.uid}-${event.eventId}-${event.slug}`}
                  gateway={gateway}
                  routes={routes}
                  experience={experience}
                />
              ))}
            </div>
          </section>
        ) : null}

        {errorMessage ? (
          <section className={styles.emptyState} role="alert">
            <p className={styles.error}>{errorMessage}</p>
            {eventsQuery.data ? <p>이전에 조회한 목록입니다. 다시 시도하면 최신 내용을 확인할 수 있습니다.</p> : null}
            <button className={styles.secondaryButton} type="button"
              onClick={() => void eventsQuery.refetch()} disabled={eventsQuery.isFetching}>
              {eventsQuery.isFetching ? '다시 불러오는 중' : '다시 시도'}
            </button>
          </section>
        ) : null}

        {loading ? (
          <section className={styles.loading}>이벤트 목록을 불러오는 중입니다.</section>
        ) : null}

        {!loading && !eventsQuery.isError && eventsQuery.data && events.length === 0 ? (
          <section className={styles.emptyState}>
            아직 연결된 이벤트가 없습니다. 관리자에게 초대장 생성과 계정 연결을 요청해 주세요.
          </section>
        ) : null}

        <LegalFooter />
      </div>
    </main>
  );
}
