'use client';

import { useState } from 'react';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
import { normalizeKakaoShareLinkUrl } from '../_components/kakaoShareUtils';
import styles from './share.module.css';

export default function CopyGuestLink({ publicPath }: { publicPath: string }) {
  const [manualLink, setManualLink] = useState('');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const normalized = normalizeKakaoShareLinkUrl(publicPath, window.location.origin);
    if (!normalized) return;
    const url = new URL(normalized);
    if (url.origin !== window.location.origin) return;
    const ok = await copyTextToClipboard(url.href).catch(() => false);
    setCopied(ok);
    setManualLink(ok ? '' : url.href);
  };

  return (
    <>
      <button type="button" className={styles.copyLink} onClick={copy} aria-live="polite">
        {copied ? '하객용 링크를 복사했습니다' : '선택한 디자인 링크 복사'}
      </button>
      {manualLink ? (
        <label className={styles.copyHelp}>
          아래 주소를 선택해 복사해 주세요.
          <input className={styles.manualLink} value={manualLink} readOnly onFocus={event => event.target.select()} />
        </label>
      ) : null}
    </>
  );
}
