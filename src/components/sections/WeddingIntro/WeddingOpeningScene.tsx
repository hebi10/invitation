'use client';

import { photoStyle, resolvePhotoCrop } from '@/contracts/weddingPhoto';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { normalizeWeddingCoverSettings, resolveWeddingCoverTextPosition } from '@/lib/weddingCover';
import { resolveCeremonyScheduleDetail, resolveInvitationPageDataByTheme } from '@/lib/invitationThemePageData';
import type { WeddingIntroDesign, WeddingOpening } from '@/lib/weddingIntroSettings';
import type { InvitationPage } from '@/types/invitationPage';
import coverStyles from '@/app/_components/public-invitations/wedding/WeddingCover.module.css';
import '@/app/_components/public-invitations/wedding/WeddingFonts.css';
import styles from './WeddingIntroOverlay.module.css';

interface SceneProps {
  theme: WeddingIntroDesign;
  kind: WeddingOpening['kind'];
  page: InvitationPage;
  photo: string;
  onOpen?: () => void;
  still?: boolean;
  opened?: boolean;
}

// Align to the rendered cover rather than assuming the page starts at y = 0.
// This also works inside the editor iframe and below the sample navigation.
function useCoverTransition({ theme, kind, still, opened }: SceneProps) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scene = root.current;
    if (!scene || still || scene.closest('[data-reduced]') || !scene.animate) return;
    const cover = document.querySelector('[data-design="' + theme + '"] [data-cover-position]');
    if (!cover) return;
    const transitions: Animation[] = [];
    const align = (part: string, delay: number, duration: number, curtain = false) => {
      const source = scene.querySelector<HTMLElement>('[data-opening-' + part + ']');
      const target = cover.querySelector<HTMLElement>('[data-wedding-cover-' + part + ']');
      if (!source || !target) return;
      const anchor = part === 'masthead' ? source.querySelector('strong') : source;
      const from = (anchor ?? source).getBoundingClientRect();
      const to = target.getBoundingClientRect();
      if (!from.width || !to.width || to.bottom < 0 || to.top >= window.innerHeight) return;
      const x = to.left - from.left + (to.width - from.width) / 2;
      const y = to.top - from.top + (to.height - from.height) / 2;
      // Titles share a typeface with the cover. A padded column's width does not
      // represent its glyph size, especially with the postcard's skewed script.
      const type = part === 'script' ? source.firstElementChild : part === 'masthead' ? anchor : null;
      const scale = type
        ? parseFloat(getComputedStyle(target).fontSize) / parseFloat(getComputedStyle(type).fontSize)
        : to.width / from.width;
      const transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
      const start: Keyframe = { transform: 'none' };
      const end: Keyframe = { transform };
      if (curtain) {
        start.clipPath = getComputedStyle(source).clipPath;
        end.clipPath = 'inset(0% 0)';
      }
      transitions.push(source.animate([start, end], {
        duration, delay, easing: 'cubic-bezier(.33,0,.12,1)', fill: 'both',
      }));
    };
    if (kind === 'magazine') {
      align('frame', 1350, 525, true);
      align('masthead', 1350, 500);
    }
    if (kind === 'garden') align('frame', 1200, 570);
    if (kind === 'hanji') align('seal', 770, 410);
    if (opened && theme === 'postcard') {
      align('script', 0, 400);
      const card = scene.querySelector<HTMLElement>('[data-opening-card]');
      const stamp = cover.querySelector<HTMLElement>('[data-wedding-cover-frame]');
      if (card?.parentElement && stamp) {
        const letter = card.parentElement.getBoundingClientRect();
        const to = stamp.getBoundingClientRect();
        // The pocket drops 65% of its height as the card takes the stamp's place.
        const top = to.top - letter.top - letter.height * .65;
        transitions.push(card.animate([
          { top: '4%', left: '6%', width: '88%', height: '90%' },
          { top: '-69%', left: '3%', width: '94%', height: '102%', offset: .5 },
          { top: top + 'px', left: to.left - letter.left + 'px', width: to.width + 'px', height: to.height + 'px' },
        ], { duration: 890, delay: 440, easing: 'cubic-bezier(.32,0,.36,1)', fill: 'both' }));
      }
    }
    return () => transitions.forEach(animation => animation.cancel());
  }, [kind, theme, still, opened]);
  return root;
}

export default function WeddingOpeningScene(props: SceneProps) {
  const { theme, kind, page, photo, onOpen } = props;
  const root = useCoverTransition(props);
  // Shared videos have no personalised still or text fallback.
  if (kind === 'video') return null;
  const data = resolveInvitationPageDataByTheme(page, theme);
  const cover = normalizeWeddingCoverSettings(data?.weddingCover);
  const position = resolveWeddingCoverTextPosition(theme, cover.textPosition);
  const { year, month, day } = page.weddingDateTime;
  const monthLabel = String(month + 1).padStart(2, '0');
  const date = [year, monthLabel, String(day).padStart(2, '0')].join('. ');
  const when = new Date(Date.UTC(year, month, day));
  const time = resolveCeremonyScheduleDetail(data, page.venue)?.time?.trim();
  const joint = theme === 'magazine' ? '&' : theme === 'garden' ? '그리고' : theme === 'swiss' ? '/' : '·';
  // The portrait strip starts above centre, with room for the chosen vertical focal point.
  const crop = resolvePhotoCrop(data?.photoLayout?.cover, theme,
    { x: cover.focusX, y: cover.focusY, zoom: 1, fit: 'cover' });
  const framing = { '--strip-shift': Math.min(33, 13 + (50 - crop.y) * .8) + '%' } as CSSProperties;
  const envelope = kind === 'envelope';
  const issue = theme === 'magazine' && !envelope;
  const garden = theme === 'garden' && !envelope;
  const title = theme === 'postcard' || envelope;
  const names = (
    <div className={styles.names}>
      <span>{page.groomName}</span>
      <span className={styles.join} aria-hidden="true">{joint}</span>
      <span>{page.brideName}</span>
    </div>
  );
  const image = photo
    ? <img src={photo} alt="" className={styles.photo} style={photoStyle(crop, kind === 'garden' ? (position === 'top' ? 'bottom' : 'top') : undefined)} />
    : null;
  const letter = (
    <span className={styles.envelope} aria-hidden="true">
      <span className={styles.card} data-opening-card={photo ? true : undefined}>
        {image || <><strong>{page.groomName} · {page.brideName}</strong><span>{date}</span></>}
      </span>
      <span className={styles.pocket} />
      <span className={styles.flap} />
      <span className={styles.wax} />
    </span>
  );
  return (
    <div className={styles.scene} data-position={position} ref={root}>
      <div className={styles.content} data-opening-copy>
        {kind === 'simple' || kind === 'swiss' ? <div className={styles.label} lang="en">Wedding Invitation</div> : null}
        {kind === 'simple' ? <span className={styles.leaf} aria-hidden="true" /> : null}
        {kind === 'hanji' ? <span className={coverStyles.seal} data-opening-seal aria-hidden="true">혼인</span> : null}
        {issue ? <div className={styles.masthead} lang="en" data-opening-masthead>
          <strong>THE WEDDING</strong>
          <span>Issue No. {monthLabel} · {when.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
        </div> : null}
        {title ? <div data-opening-script><div className={styles.script} lang="en">We’re Getting<br />Married</div></div> : null}
        {kind === 'magazine' || kind === 'garden' ? (
          <div className={styles.window}>
            <div className={styles.frame} style={framing} data-opening-frame>
              {kind === 'garden' ? <span className={styles.cropMask}>{image}</span> : image}
            </div>
          </div>
        ) : null}
        {garden && kind === 'type' ? <span className={styles.sprig} aria-hidden="true" /> : null}
        {envelope && (onOpen ? (
          <button type="button" className={styles.letterButton} onClick={onOpen}>
            {letter}
            <span className={styles.prompt}>봉투를 눌러 열어 주세요</span>
          </button>
        ) : letter)}
        <div className={styles.details}>
          {names}
          <div className={styles.date}>
            {kind === 'hanji' ? page.date : kind === 'swiss'
              ? [date, when.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase(), time].filter(Boolean).join(' ')
              : date}
          </div>
          {(kind === 'hanji' || kind === 'swiss') && page.venue ? <div className={styles.venue}>{page.venue}</div> : null}
        </div>
        {kind === 'hanji' ? <span className={styles.tassel} aria-hidden="true" /> : null}
        {kind === 'garden' ? <span className={styles.sprig} aria-hidden="true" /> : null}
      </div>
    </div>
  );
}
