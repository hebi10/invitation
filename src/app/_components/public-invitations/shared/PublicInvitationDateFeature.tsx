'use client';

import { useEffect, useState } from 'react';

import { parseLegacyWeddingTime } from '@/contracts/weddingDateTime';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import type { InvitationPage } from '@/types/invitationPage';

import {
  buildPublicInvitationDateFeature,
  type PublicInvitationDateFeatureMode,
} from './dateFeatureModel';
import featureStyles from './PublicInvitationDateFeature.module.css';

type PublicInvitationDateFeatureProps = {
  className?: string;
  eventDate: Date;
  eventInstant?: Date;
  eventTimeLabel?: string;
  mode?: PublicInvitationDateFeatureMode;
  page: Pick<InvitationPage, 'features' | 'productTier'>;
  title: string;
  titleClassName?: string;
  presentation?: 'card';
  wedding?: { theme: InvitationThemeKey; venue: string; groom: string; bride: string };
  countdownTimeZone?: 'Asia/Seoul';
};

export function PublicInvitationDateFeature({
  className,
  eventDate,
  eventInstant,
  eventTimeLabel,
  mode = 'countdown',
  page,
  title,
  titleClassName,
  presentation,
  wedding,
  countdownTimeZone,
}: PublicInvitationDateFeatureProps) {
  const [now, setNow] = useState(() => new Date());
  const model = buildPublicInvitationDateFeature(page, eventDate, { mode, now, eventInstant, countdownTimeZone });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!model) {
    return null;
  }

  const card = presentation === 'card';
  const magazine = wedding?.theme === 'magazine';
  const hanji = wedding?.theme === 'hanji';
  const ticket = wedding?.theme === 'postcard';
  const numericDate = [eventDate.getFullYear(), String(eventDate.getMonth() + 1).padStart(2, '0'), String(model.eventDay).padStart(2, '0')].join('. ');
  const parsed = magazine && eventTimeLabel ? parseLegacyWeddingTime(eventTimeLabel) : null;
  const printedTime = parsed ? String(parsed.hour).padStart(2, '0') + ':' + String(parsed.minute).padStart(2, '0') : eventTimeLabel;
  const weekday = eventDate.toLocaleDateString(magazine ? 'en-US' : 'ko-KR', { weekday: 'long' });
  const dateText = magazine ? weekday.toUpperCase() : wedding && !hanji ? numericDate + ' ' + weekday : model.dateLabel;
  const days = model.remainingDays;
  const caption = days === 0 ? '오늘 결혼합니다' : days > 0
    ? '결혼식이 ' + days + '일 남았습니다'
    : '결혼한 지 ' + Math.abs(days) + '일 되었습니다';
  const coupleCaption = wedding && !magazine && !hanji && wedding.theme !== 'swiss';
  const summary = (
    <div className={featureStyles.summary}>
      <time className={featureStyles.date} dateTime={model.dateTime}
        aria-label={wedding ? [model.dateLabel, eventTimeLabel].filter(Boolean).join(' ') : undefined}>
        {dateText}{printedTime ? (wedding ? ' ' : ' · ') + printedTime : ''}
      </time>
      {hanji && wedding.venue ? <b>{wedding.venue}</b> : null}
      <strong className={featureStyles.countdown}>
        {!wedding || magazine || hanji ? model.countdownLabel : (
          <>
            {coupleCaption && <>{wedding.groom} <span aria-hidden="true">♥</span> {wedding.bride}{days > 0 ? '의 ' : ', '}</>}
            {caption}
          </>
        )}
      </strong>
    </div>
  );

  return (
    <section
      className={[featureStyles.section, card && featureStyles.card, className].filter(Boolean).join(' ')}
      data-calendar-design={wedding?.theme}
      data-wedding-base-calendar={card ? '' : undefined}
      data-public-invitation-feature={model.mode}
      aria-label={title}
    >
      {!card ? <h2 className={titleClassName || featureStyles.title}>{title}</h2> : null}
      {!card || magazine ? summary : null}

      {model.mode === 'calendar-countdown' ? (
        <div className={featureStyles.calendar} data-month-grid={wedding?.theme} aria-label={`${model.monthLabel} 달력`}>
          {ticket ? <>
            <span className={featureStyles.stub} aria-hidden="true">ADMIT ONE · WEDDING DAY</span>
            <span className={featureStyles.stub} aria-hidden="true">ADMIT ONE · WEDDING DAY</span>
          </> : null}
          <p className={featureStyles.month}>{model.monthLabel}</p>
          <div className={featureStyles.weekdays} aria-hidden="true">
            {model.weekdayLabels.map((weekday, index) => (
              <span key={weekday}>{magazine ? 'SMTWTFS'[index] : weekday}</span>
            ))}
          </div>
          {model.calendarWeeks.map((week, weekIndex) => (
            <div className={featureStyles.week} key={`${model.monthLabel}-${weekIndex}`}>
              {week.map((day, dayIndex) =>
                day === null ? (
                  <span
                    className={featureStyles.day}
                    key={`empty-${weekIndex}-${dayIndex}`}
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className={`${featureStyles.day} ${
                      day === model.eventDay ? featureStyles.eventDay : ''
                    }`}
                    key={day}
                    aria-current={day === model.eventDay ? 'date' : undefined}
                  >
                    {day}
                  </span>
                )
              )}
            </div>
          ))}
        </div>
      ) : null}
      {card && !magazine ? summary : null}
      {magazine ? <p className={featureStyles.colophon}>{wedding.groom} &amp; {wedding.bride} · {numericDate} ♥</p> : null}
    </section>
  );
}
