'use client';

import { useState } from 'react';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
import styles from './share.module.css';

export default function CopyGuestLink({ publicPath }: { publicPath: string }) {
  const [manualLink, setManualLink] = useState('');
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const url = new URL(publicPath, window.location.origin);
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
        <label>
          아래 주소를 길게 눌러 복사해 주세요.
          <input className={styles.manualLink} value={manualLink} readOnly onFocus={event => event.target.select()} />
        </label>
      ) : null}
    </>
  );
}
