'use client';

import { useState } from 'react';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
import { normalizeKakaoShareLinkUrl } from '../_components/kakaoShareUtils';
import footerStyles from '../_components/WeddingShareFooter.module.css';
import styles from './share.module.css';

interface CopyGuestLinkProps {
  publicPath: string;
  onFeedback?: (message: string) => void;
}

export default function CopyGuestLink({ publicPath, onFeedback }: CopyGuestLinkProps) {
  const [manualLink, setManualLink] = useState('');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const normalized = normalizeKakaoShareLinkUrl(publicPath, window.location.origin);
    if (!normalized) return;
    const url = new URL(normalized);
    if (url.origin !== window.location.origin) return;
    const ok = await copyTextToClipboard(url.href).catch(() => false);
    if (onFeedback) {
      onFeedback(ok ? '청첩장 주소를 복사했습니다.' : '주소를 직접 선택해 복사해 주세요.');
    } else {
      setCopied(ok);
    }
    setManualLink(ok ? '' : url.href);
  };

  return (
    <>
      {onFeedback ? (
        <button type="button" className={footerStyles.copy} onClick={copy}>
          <span>청첩장 주소 복사</span>
        </button>
      ) : (
        <button type="button" className={styles.copyLink} onClick={copy} aria-live="polite">
          {copied ? '하객용 링크를 복사했습니다' : '선택한 디자인 링크 복사'}
        </button>
      )}
      {manualLink ? (
        <label className={onFeedback ? footerStyles.manual : styles.copyHelp}>
          {onFeedback ? '청첩장 공개 주소' : '아래 주소를 선택해 복사해 주세요.'}
          <input className={styles.manualLink} value={manualLink} readOnly onFocus={event => event.target.select()} />
        </label>
      ) : null}
    </>
  );
}
