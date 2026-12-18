import React from 'react';
import { getPhotoAspectRatio, photoStyle, type PhotoCrop } from '@/contracts/weddingPhoto';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import type { InvitationPage } from '@/types/invitationPage';

import styles from './WeddingClosing.module.css';
import './public-invitations/wedding/WeddingFonts.css';

export interface WeddingClosingProps {
  groomName: string;
  brideName: string;
  theme: InvitationThemeKey;
  className?: string;
  weddingDateTime?: InvitationPage['weddingDateTime'];
  imageUrl?: string;
  imageCrop?: PhotoCrop;
}

export function WeddingClosing({
  groomName,
  brideName,
  theme,
  className,
  weddingDateTime,
  imageUrl,
  imageCrop,
}: WeddingClosingProps) {
  const closingClassName = [styles.closing, className].filter(Boolean).join(' ');
  const aspectRatio = imageCrop && getPhotoAspectRatio(imageCrop);
  const alt = groomName + ' · ' + brideName + '의 웨딩 사진';

  return (
    <footer
      className={closingClassName}
      data-wedding-closing
      data-theme={theme}
      aria-label={`${groomName}과 ${brideName}의 결혼식 초대 마무리`}
    >
      {theme === 'simple' ? (
        <>
          <p className={styles.simpleNames}>{groomName} · {brideName}</p>
          {weddingDateTime ? <p className={styles.simpleDate}>{weddingDateTime.year}. {String(weddingDateTime.month + 1).padStart(2, '0')}. {String(weddingDateTime.day).padStart(2, '0')}</p> : null}
          <p className={styles.simpleThanks}>귀한 걸음과 따뜻한 마음에 감사드립니다</p>
        </>
      ) : (
        <>
          {theme === 'postcard' && imageUrl ? (
            aspectRatio && imageCrop ? (
              <div className={styles.closingFrame} style={{ aspectRatio }}>
                <img src={imageUrl} alt={alt} style={photoStyle(imageCrop)} loading="lazy" decoding="async" />
              </div>
            ) : <img className={styles.photoFinalImage} src={imageUrl} alt={alt} loading="lazy" decoding="async" />
          ) : null}
          {theme === 'postcard' ? <p className={styles.phrase} lang="en">Always Together</p> : null}
          {theme === 'hanji' ? <b aria-hidden="true" className={styles.seal}>혼인</b> : null}
          <p className={styles.names}>{groomName} {theme === 'magazine' ? '&' : '·'} {brideName}</p>
          {weddingDateTime ? <p className={styles.date}>{theme === 'hanji'
            ? weddingDateTime.year + '년 ' + (weddingDateTime.month + 1) + '월 ' + weddingDateTime.day + '일'
            : [weddingDateTime.year, String(weddingDateTime.month + 1).padStart(2, '0'), String(weddingDateTime.day).padStart(2, '0')].join('. ')}</p> : null}
          <p className={styles.thanks}>{theme === 'hanji' ? '감사합니다' : 'THANK YOU'}</p>
          {theme === 'swiss' ? <p className={styles.copyright}>Copyright © {groomName} · {brideName}. All rights reserved.</p> : null}
          {theme === 'magazine' ? <p className={styles.credit} lang="en">THE WEDDING EDITORIAL</p> : null}
        </>
      )}
    </footer>
  );
}
