'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useDialogLayer } from '@/hooks/useDialogLayer';
import type { InvitationPage } from '@/types/invitationPage';
import {
  getWeddingIntroSettings, resolveWeddingOpening, shouldPlayWeddingOpening, weddingOpeningKey,
  weddingVideoOpacity, WEDDING_VIDEO_TIMING,
  type WeddingIntroDesign, type WeddingIntroChoice, type WeddingOpening,
} from '@/lib/weddingIntroSettings';
import WeddingOpeningScene from './WeddingOpeningScene';
import styles from './WeddingIntroOverlay.module.css';

interface Props {
  page: InvitationPage;
  imageUrl: string;
  theme: WeddingIntroDesign;
  preview?: boolean;
  choice?: WeddingIntroChoice;
}

const visited = new Set<string>();

function canStart(key: string, preview: boolean) {
  if (preview) return true;
  let seen = visited.has(key);
  try { seen ||= sessionStorage.getItem(key) === '1'; } catch { /* Restricted webview. */ }
  if (!shouldPlayWeddingOpening({ preview, hash: location.hash, seen, scrollY: window.scrollY })) return false;
  visited.add(key);
  try { sessionStorage.setItem(key, '1'); } catch { /* In-memory visit is sufficient. */ }
  return true;
}

export default function WeddingIntroOverlay(props: Props) {
  const { page, theme, choice } = props;
  const settings = getWeddingIntroSettings(page);
  const selected = choice ?? (settings.enabled ? settings.byDesign[theme] : 'none');
  const opening = resolveWeddingOpening(theme, selected);
  if (opening.kind === 'none' || (page.eventType && page.eventType !== 'wedding')) return null;
  const visitKey = weddingOpeningKey(page.slug, theme);
  return <OpeningPlayer key={visitKey + ':' + selected} {...props} opening={opening}
    visitKey={visitKey} touchFirst={selected === 'envelope-tap'} />;
}

interface PlayerProps extends Props {
  visitKey: string;
  opening: WeddingOpening;
  touchFirst: boolean;
}

function OpeningPlayer({ theme, imageUrl, page, preview = false, opening, visitKey, touchFirst }: PlayerProps) {
  // A late media refresh must never restart or extend an opening already in progress.
  const [firstImage] = useState(imageUrl.trim());
  const dialog = useRef<HTMLDivElement>(null);
  const admitted = useRef<boolean | undefined>(undefined);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [scene, setScene] = useState<WeddingOpening | null>(null);
  const [opened, setOpened] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [photo, setPhoto] = useState('');
  const close = useCallback(() => setFinished(true), []);
  const active = started && !finished;
  useDialogLayer(dialog, { open: active, onClose: close });

  useLayoutEffect(() => {
    if (finished) return;
    // Keep the admission result across the development Strict Mode effect replay.
    admitted.current ??= !!dialog.current && getComputedStyle(dialog.current).visibility !== 'hidden' && canStart(visitKey, preview);
    if (!admitted.current) {
      close();
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const video = opening.kind === 'video';
    if (video && !preview && (media.matches || document.hidden)) {
      close();
      return;
    }
    setStarted(true);
    const withPhoto = opening.kind === 'magazine' || opening.kind === 'garden';
    const fallback = resolveWeddingOpening(theme, 'type');
    setReduced(media.matches);
    // Video deadlines start in the player so the preview can wait for a tap.
    const timeout = video ? undefined
      : window.setTimeout(close, media.matches ? 400 : Math.min(2970, opening.duration + 600));
    const onHide = () => { if (document.hidden) close(); };
    window.addEventListener('pagehide', close);
    window.addEventListener('hashchange', close);
    document.addEventListener('visibilitychange', onHide);
    media.addEventListener?.('change', close);

    let pendingCleanup: (() => void) | undefined;
    let photoTimer: number | undefined;
    if (video) {
      setScene(opening);
    } else if (media.matches || !withPhoto || !firstImage) {
      setScene(media.matches || withPhoto ? fallback : opening);
    }
    if (!media.matches && firstImage && (withPhoto || opening.kind === 'envelope')) {
      // Reuse the real eager cover element, including local blob URLs in the wizard.
      const cover = document.querySelector<HTMLImageElement>('[data-design="' + theme + '"] [data-wedding-cover-photo]');
      const image = cover?.getAttribute('src') === firstImage ? cover : new Image();
      const decide = () => {
        image.removeEventListener('load', decide);
        image.removeEventListener('error', decide);
        window.clearTimeout(photoTimer);
        const loaded = image.complete && image.naturalWidth > 0;
        if (loaded) setPhoto(firstImage);
        if (withPhoto) setScene(loaded ? opening : fallback);
      };
      image.addEventListener('load', decide);
      image.addEventListener('error', decide);
      if (image !== cover) image.src = firstImage;
      if (image.complete) decide();
      else photoTimer = window.setTimeout(decide, withPhoto ? 320 : 670);
      pendingCleanup = () => {
        image.removeEventListener('load', decide);
        image.removeEventListener('error', decide);
        window.clearTimeout(photoTimer);
      };
    }
    function cleanup() {
      pendingCleanup?.();
      window.clearTimeout(timeout);
      media.removeEventListener?.('change', close);
      window.removeEventListener('pagehide', close);
      window.removeEventListener('hashchange', close);
      document.removeEventListener('visibilitychange', onHide);
    }
    return cleanup;
  }, [finished, opening, visitKey, preview, firstImage, theme, close]);

  useEffect(() => {
    if (!active || !scene || scene.kind === 'video') return;
    const envelope = scene.kind === 'envelope' && !reduced;
    const waiting = envelope && !opened;
    const delay = reduced ? 380 : waiting ? (touchFirst ? 1300 : 700) : envelope ? 1700 : scene.duration;
    const id = window.setTimeout(waiting ? () => setOpened(true) : close, delay);
    return () => window.clearTimeout(id);
  }, [active, scene, opened, touchFirst, close, reduced]);

  useLayoutEffect(() => {
    const root = dialog.current;
    if (!active || !root || !scene || scene.kind === 'video') return;
    const measure = () => {
      const copy = root.querySelector<HTMLElement>('[data-opening-copy]');
      const skip = root.querySelector('button');
      if (!copy || !skip) return;
      const bounds = copy.getBoundingClientRect();
      if (bounds.top < skip.getBoundingClientRect().bottom || bounds.bottom > root.clientHeight ||
          copy.scrollWidth > root.clientWidth) close();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    const copy = root.querySelector<HTMLElement>('[data-opening-copy]');
    if (copy) observer.observe(copy);
    return () => observer.disconnect();
  }, [active, close, scene]);

  if (finished) return null;
  const video = opening.kind === 'video';
  const manual = touchFirst && !reduced && !opened;
  const duration = reduced ? 380 : opened ? 1700 : scene?.duration;
  return (
    <div ref={dialog} className={styles.layer} data-intro-design={theme} data-opening={scene?.kind}
      data-video={video ? opening.id : undefined}
      data-wedding-intro-pending={scene ? undefined : true} data-opened={opened || undefined}
      data-reduced={reduced || undefined} data-preview={preview || undefined}
      style={{ '--duration': (duration ?? 0) + 'ms' } as CSSProperties}
      role={active ? 'dialog' : undefined} aria-modal={active || undefined} aria-label="결혼식 초대장"
      onClick={manual ? undefined : close}>
      {!scene ? <noscript><style>{'[data-wedding-intro-pending]{display:none!important}'}</style></noscript> : null}
      <div className={video ? styles.videoStage : styles.stage} tabIndex={-1} data-dialog-initial-focus>
        <button type="button" className={video ? styles.videoSkip : styles.skip} onClick={close}>
          {video ? <span>건너뛰기</span> : '건너뛰기'}
        </button>
        {scene?.kind === 'video' ? (
          <OpeningVideo scene={scene} layer={dialog} preview={preview} reduced={reduced} close={close} />
        ) : scene ? <WeddingOpeningScene page={page} theme={theme} kind={scene.kind}
          photo={photo} opened={opened} onOpen={manual ? () => setOpened(true) : undefined} /> : null}
      </div>
    </div>
  );
}

interface VideoProps {
  scene: Extract<WeddingOpening, { kind: 'video' }>;
  layer: RefObject<HTMLDivElement | null>;
  preview: boolean;
  reduced: boolean;
  close: () => void;
}

function OpeningVideo({ scene, layer, preview, reduced, close }: VideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [needsTap, setNeedsTap] = useState(reduced);

  useEffect(() => {
    const player = video.current;
    const overlay = layer.current;
    if (!player || !overlay) return;
    let disposed = false;
    const { duration, fade, startup, previewWait, stallAllowance } = WEDDING_VIDEO_TIMING;
    let deadline = window.setTimeout(close, preview ? previewWait : startup);
    let start = performance.now();
    let fadeTimer: number | undefined;
    let frame = 0;

    // Fade the whole layer, including the margins and controls, over the live cover.
    // Only sample frames during the transition. A delayed start must not cut it short.
    const revealCover = () => {
      const opacity = weddingVideoOpacity(player.currentTime * 1000, performance.now() - start);
      overlay.style.opacity = String(opacity);
      if (opacity > 0) frame = requestAnimationFrame(revealCover);
      else close();
    };
    const onStart = () => {
      window.clearTimeout(deadline);
      if (preview) start = performance.now();
      const elapsed = performance.now() - start;
      if (!preview && elapsed > startup) return close();
      deadline = window.setTimeout(close, duration + stallAllowance - elapsed);
      fadeTimer = window.setTimeout(revealCover, duration - fade - player.currentTime * 1000);
    };
    player.addEventListener('playing', onStart, { once: true });
    if (!reduced) {
      player.play().catch(() => {
        if (disposed) return;
        if (preview) setNeedsTap(true);
        else close();
      });
    }
    return () => {
      disposed = true;
      window.clearTimeout(deadline);
      window.clearTimeout(fadeTimer);
      cancelAnimationFrame(frame);
      player.removeEventListener('playing', onStart);
      player.pause();
    };
  }, [preview, reduced, close, layer]);

  return (
    <>
      <video ref={video} className={styles.video} src={scene.src} poster={scene.first}
        muted playsInline disablePictureInPicture preload={reduced ? 'none' : 'auto'}
        aria-hidden="true" onEnded={close} onError={close} />
      {needsTap && (
        <button type="button" className={styles.videoPlay} aria-label={scene.label + ' 미리보기 재생'}
          onClick={event => {
            event.stopPropagation();
            setNeedsTap(false);
            video.current?.play().catch(close);
          }}>
          영상 재생
        </button>
      )}
    </>
  );
}
