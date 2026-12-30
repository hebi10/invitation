'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  handleExperienceNoticeKeyDown,
  shouldDismissExperienceNotice,
} from './homeInteractionPolicy';

import styles from './ExperienceStartButton.module.css';

export default function ExperienceStartButton() {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLDialogElement>(null);
  const startingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const closeNotice = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open || !noticeRef.current) {
      return;
    }

    const notice = noticeRef.current;
    if (!notice.open) {
      notice.showModal();
    }
    notice.focus();
  }, [open]);

  const start = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setLoading(true);
    setErrorMessage('');
    try {
      const response = await fetch('/api/experience/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        throw new Error(payload?.error || '체험을 시작하지 못했습니다.');
      }
      router.push('/experience/my-invitations');
    } catch (error) {
      startingRef.current = false;
      setErrorMessage(error instanceof Error ? error.message : '체험을 시작하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <span className={styles.audience}>여러 사람이 함께 쓰는 샘플입니다. 실제 개인정보는 입력하지 마세요.</span>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        전체 편집기 체험하기
      </button>
      {open ? (
        <dialog
          ref={noticeRef}
          className={styles.notice}
          aria-modal="true"
          aria-label="체험 시작 안내"
          tabIndex={-1}
          onCancel={(event) => {
            event.preventDefault();
            if (shouldDismissExperienceNotice('Escape', loading)) {
              closeNotice();
            }
          }}
          onKeyDown={(event) => {
            if (
              handleExperienceNoticeKeyDown(event.key, loading, closeNotice)
            ) {
              event.preventDefault();
            }
          }}
        >
          <strong>공용 샘플로 편집과 저장을 체험해 보세요.</strong>
          <ul>
            <li>내 청첩장에서 「내용 수정」을 누르고 인사말을 바꿔 보세요. 저장한 뒤 하객 화면에서 확인할 수 있어요.</li>
            <li>모든 체험자가 같은 청첩장을 함께 수정합니다. 오늘의 입력은 다시 시작해도 유지되며, 매일 00:00(KST)에 초기화됩니다.</li>
            <li>다른 체험자도 저장한 내용을 볼 수 있어요. 실제 이름, 연락처와 계좌번호는 입력하지 마세요.</li>
          </ul>
          <div className={styles.noticeActions}>
            <button type="button" onClick={closeNotice} disabled={loading}>
              취소
            </button>
            <button type="button" onClick={() => void start()} disabled={loading}>
              {loading ? '준비 중' : '체험 시작'}
            </button>
          </div>
          {errorMessage ? (
            <p role="alert">
              {errorMessage} 잠시 후 다시 시도하거나
              <a href="#tryout" onClick={() => setOpen(false)}>홈에서 저장 없이 체험하기</a>
            </p>
          ) : null}
        </dialog>
      ) : null}
    </div>
  );
}
