import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../../../contexts/AuthContext';
import { usePreferences } from '../../../contexts/PreferencesContext';
import { createOwnerGuestbookSession, type GuestbookChange } from '../../../lib/apiComments';
import { isInvalidAuthError, MobileApiError } from '../../../lib/apiErrors';
import type { MobileCustomerOwnedEvent, MobileGuestbookComment } from '../../../types/mobileInvitation';
import { useGuestbook } from '../hooks/useGuestbook';
import { GuestbookModal } from './GuestbookModal';

type OwnerGuestbookProps = {
  invitation: MobileCustomerOwnedEvent;
  onClose: (reason?: string) => void;
};

const ownershipNotice = '청첩장 소유권을 확인할 수 없습니다. 소유 계정으로 로그인한 뒤 목록을 새로고침해 주세요.';

export function OwnerGuestbook({ invitation, onClose }: OwnerGuestbookProps) {
  const { customerSession, getCustomerIdToken } = useAuth();
  const { apiBaseUrl } = usePreferences();
  const scope = JSON.stringify([apiBaseUrl, customerSession?.uid, invitation.eventId, invitation.slug]);
  const [comments, setComments] = useState<MobileGuestbookComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const view = useGuestbook({ scope, comments });
  const current = useRef<ReturnType<typeof createOwnerGuestbookSession> | null>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);

  const close = useCallback((reason?: string) => {
    current.current?.dispose();
    current.current = null;
    setComments([]);
    closeRef.current(reason);
  }, []);

  const load = useCallback(async (change?: GuestbookChange) => {
    const session = current.current;
    if (!session || session.isBusy()) return;
    setError('');
    setNotice('');
    if (change) setSaving(true);
    else setLoading(true);
    try {
      const next = await session.run(change);
      if (!next || current.current !== session) return;
      setComments(next);
      if (change) {
        setNotice(change.action === 'hide' ? '하객 화면에서 숨겼습니다.'
          : change.action === 'restore' ? '방명록을 다시 공개했습니다.'
          : '삭제 예정으로 옮겼습니다. 30일 이내에 복구할 수 있습니다.');
      }
    } catch (failure) {
      if (current.current !== session) return;
      if (isInvalidAuthError(failure)) {
        close(ownershipNotice);
        return;
      }
      if (failure instanceof MobileApiError && failure.status === 409) {
        close('청첩장 또는 방명록 상태가 변경되었습니다. 목록을 새로고침한 뒤 다시 확인해 주세요.');
        return;
      }
      setComments([]);
      setError(change ? '처리 결과를 확인하지 못했습니다. 다시 시도하면 목록을 새로 불러옵니다.'
        : '방명록을 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.');
    } finally {
      if (current.current === session) {
        setLoading(false);
        setSaving(false);
      }
    }
  }, [close]);

  useLayoutEffect(() => {
    if (!customerSession?.uid) return;
    const session = createOwnerGuestbookSession(apiBaseUrl, invitation.slug, getCustomerIdToken);
    current.current = session;
    setComments([]);
    void load();
    // Clear private content on backgrounding. Revalidate quiet, still-open screens as well.
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active' && current.current === session) close();
    });
    let checking = false;
    const timer = setInterval(async () => {
      if (checking || current.current !== session) return;
      checking = true;
      const owned = await session.stillOwned(invitation.eventId).catch(() => false);
      if (current.current === session && !owned) close(ownershipNotice);
      checking = false;
    }, 60_000);
    return () => {
      listener.remove();
      clearInterval(timer);
      session.dispose();
      current.current = null;
    };
  }, [apiBaseUrl, close, customerSession?.uid, getCustomerIdToken, invitation.eventId, invitation.slug, load]);

  const expiresAt = customerSession?.expiresAt;
  useLayoutEffect(() => {
    // The first request may be renewing an expired ID token. Never extend the lifetime of visible content.
    if (!expiresAt || (loading && comments.length === 0)) return;
    const timer = setTimeout(() => close('로그인 시간이 만료되었습니다. 소유 계정으로 다시 로그인해 주세요.'),
      Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [close, expiresAt, loading, comments.length]);

  if (!customerSession?.uid) return null;
  return (
    <GuestbookModal
      key={scope}
      visible
      invitationName={invitation.displayName || invitation.title || invitation.slug}
      eventDate={invitation.eventDateLabel}
      loading={loading}
      saving={saving}
      error={error}
      notice={notice}
      totalCount={comments.length}
      filteredCount={view.filteredCount}
      filter={view.filter}
      counts={view.counts}
      onChangeFilter={view.setFilter}
      comments={view.guestbookPageComments}
      searchQuery={view.guestbookSearchQuery}
      page={view.guestbookPage}
      totalPages={view.guestbookTotalPages}
      canRefresh={!loading && !saving}
      onClose={() => close()}
      onChangeSearchQuery={view.setGuestbookSearchQuery}
      onChangePage={view.setGuestbookPage}
      onHideComment={commentId => load({ commentId, action: 'hide' })}
      onScheduleDeleteComment={commentId => load({ commentId, action: 'scheduleDelete' })}
      onRestoreComment={commentId => load({ commentId, action: 'restore' })}
      onRefresh={() => load()}
    />
  );
}
