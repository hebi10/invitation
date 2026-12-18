'use client';

import { getPhotoAspectRatio, isPhotoDesign, photoStyle, resolvePhotoCrop } from '@/contracts/weddingPhoto';
import { useState } from 'react';
import type { InvitationPage } from '@/types/invitationPage';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import { normalizeWeddingCoverSettings, resolveWeddingCoverTextPosition, type WeddingCoverSettings } from '@/lib/weddingCover';
import styles from './WeddingCover.module.css';
import './WeddingFonts.css';

interface Props {
  theme: InvitationThemeKey;
  page: InvitationPage;
  imageUrl: string;
  time?: string;
  titleId?: string;
  settings?: WeddingCoverSettings;
}

export default function WeddingCover({ theme, page, imageUrl, time, titleId = 'wedding-cover-title', settings }: Props) {
  const [imageState, setImageState] = useState({ url: imageUrl, failed: false });
  if (imageState.url !== imageUrl) {
    setImageState({ url: imageUrl, failed: false });
  }
  const hasPhoto = Boolean(imageUrl && !(imageState.url === imageUrl && imageState.failed));
  const cover = normalizeWeddingCoverSettings(settings ?? page.pageData?.weddingCover);
  const framing = resolvePhotoCrop(page.pageData?.photoLayout?.cover, isPhotoDesign(theme) ? theme : 'simple',
    { x: cover.focusX, y: cover.focusY, fit: 'cover', zoom: 1 });
  const aspectRatio = getPhotoAspectRatio(framing);
  // Theme masks and overlaid text would hide parts of the area chosen in the editor.
  const position = hasPhoto && !aspectRatio ? resolveWeddingCoverTextPosition(theme, cover.textPosition) : 'below';
  const overlay = position !== 'below';
  const { year, month, day } = page.weddingDateTime;
  const monthLabel = String(month + 1).padStart(2, '0');
  const dayLabel = String(day).padStart(2, '0');
  const weddingDay = new Date(Date.UTC(year, month, day));
  const weekday = weddingDay.toLocaleDateString('ko-KR', { weekday: 'long', timeZone: 'UTC' });
  const date = [year, monthLabel, dayLabel].join('.');
  const magazine = theme === 'magazine';
  const swiss = theme === 'swiss';
  const join = magazine ? '&' : swiss ? '/' : theme === 'garden' ? '그리고' : '·';
  const heading = (
    <h1 data-wedding-motion="copy" id={titleId} className={styles.names}>
      <span>{page.groomName}</span><span aria-hidden="true" className={styles.join}>{join}</span><span>{page.brideName}</span>
    </h1>
  );
  const schedule = (
    <div className={styles.schedule} data-wedding-motion="copy">
      <p className={styles.date}>
        <span>{theme === 'hanji' ? page.date : date + ' ' + (swiss
          ? weddingDay.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()
          : magazine || theme === 'postcard' ? '(' + weekday[0] + ')' : weekday)}</span>
        {time ? <span>{time}</span> : null}
      </p>
      <p className={styles.venue}>{page.venue}</p>
    </div>
  );
  const masthead = magazine ? (
    <div className={styles.masthead} aria-hidden="true" lang="en">
      <strong data-wedding-cover-masthead>THE WEDDING</strong>
      <span>ISSUE NO. {monthLabel} · {weddingDay.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
    </div>
  ) : null;
  const postmark = (position: 'top' | 'bottom') => (
    <span className={styles.postmark} data-postmark={position} aria-hidden="true">
      <span>WEDDING</span><b>{date}</b><span>WITH LOVE</span>
    </span>
  );
  const photo = hasPhoto ? (
    <div className={styles.photoFrame} data-wedding-cover-frame
      style={aspectRatio ? { aspectRatio, borderRadius: 0 } : undefined}>
      <img src={imageUrl} alt={page.displayName + ' 대표 사진'} className={styles.photo}
        style={photoStyle(framing, theme === 'garden' && !aspectRatio ? (position === 'top' ? 'bottom' : 'top') : undefined)}
        data-wedding-cover-photo loading="eager" decoding="async"
        onError={() => setImageState({ url: imageUrl, failed: true })} />
      {magazine && !aspectRatio && position !== 'top' ? masthead : null}
      {overlay ? <div className={styles.photoCopy}>
        {heading}
        {magazine ? schedule : null}
      </div> : null}
    </div>
  ) : null;

  if (theme === 'simple') return (
    <section className={styles.cover + ' ' + styles.basic} data-cover-position={position} aria-labelledby={titleId}>
      {photo}
      <div className={styles.details} data-wedding-cover-details>
        {!overlay ? heading : null}
        <p className={styles.basicSchedule} data-wedding-motion="copy">
          <span className={styles.basicDate}>{date}</span>
          <span>{weekday}</span>
          {time ? <span>{time}</span> : null}
        </p>
        <p className={styles.venue} data-wedding-motion="copy">{page.venue}</p>
      </div>
    </section>
  );

  const details = (
    <div className={styles.details} data-wedding-cover-details>
      {!overlay ? heading : null}
      {schedule}
    </div>
  );

  return (
    <section className={styles.cover + ' ' + styles[theme]} data-cover-position={position}
      data-cover-has-photo={hasPhoto} aria-labelledby={titleId}>
      {theme === 'hanji' ? <span className={styles.seal} data-wedding-cover-seal aria-hidden="true">혼인</span> : null}
      {theme === 'postcard' ? <p className={styles.script} data-wedding-cover-script lang="en">We’re Getting<br />Married</p> : null}
      {magazine && (!photo || aspectRatio || position === 'top') ? masthead : null}
      {swiss && !overlay ? details : null}
      {theme === 'postcard' && photo && !aspectRatio ? (
        <div className={styles.stamp}>
          {photo}
          {postmark('top')}
          {postmark('bottom')}
        </div>
      ) : photo}
      {(!swiss || overlay) && (!magazine || !overlay) ? details : null}
    </section>
  );
}
