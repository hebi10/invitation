'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  clampInvitationMusicVolume,
  DEFAULT_INVITATION_MUSIC_VOLUME,
} from '@/lib/musicLibrary';

import styles from './BackgroundMusic.module.css';

type WeddingMusicState = 'playing' | 'paused' | 'error';

function WeddingMusicGlyph({ state }: { state: WeddingMusicState }) {
  return (
    <svg
      className={styles.weddingMusicGlyph}
      data-wedding-music-icon={state}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {state === 'error' ? (
        <>
          <path d="M20 11a8 8 0 1 0-2.4 5.7" />
          <path d="M20 4v7h-7" />
        </>
      ) : (
        <>
          <path d="M5 9h3.5L13 5v14l-4.5-4H5V9Z" />
          {state === 'playing' ? (
            <>
              <path d="M16 9a5 5 0 0 1 0 6" />
              <path d="M18.5 6.5a8.5 8.5 0 0 1 0 11" />
            </>
          ) : (
            <path d="m16.5 9 4 6m0-6-4 6" />
          )}
        </>
      )}
    </svg>
  );
}

interface BackgroundMusicProps {
  alignToInvitation?: boolean;
  autoPlay?: boolean;
  volume?: number;
  musicIndex?: number;
  musicUrl?: string;
  loadError?: boolean;
  onRetryLoad?: () => void;
  initialControlHintText?: string;
  initialControlHintDurationMs?: number;
}

export default function BackgroundMusic({
  alignToInvitation = false,
  autoPlay = true,
  volume = DEFAULT_INVITATION_MUSIC_VOLUME,
  musicIndex: _musicIndex = 0,
  musicUrl: customMusicUrl,
  loadError = false,
  onRetryLoad,
  initialControlHintText,
  initialControlHintDurationMs = 3000,
}: BackgroundMusicProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const [isErrorDismissed, setIsErrorDismissed] = useState(false);
  const [shouldRenderInitialControlHint, setShouldRenderInitialControlHint] = useState(
    Boolean(initialControlHintText?.trim())
  );
  const [isInitialControlHintFading, setIsInitialControlHintFading] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const controlRef = useRef<HTMLButtonElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const hasAutoPlayedRef = useRef(false);
  const playRequestRef = useRef(0);
  const previousMusicUrlRef = useRef('');
  const normalizedMusicUrl = customMusicUrl?.trim() ?? '';
  const normalizedInitialControlHintText = initialControlHintText?.trim() ?? '';
  const errorMessage = loadError
    ? '음악을 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.'
    : playbackError;
  const musicControlState: WeddingMusicState = errorMessage
    ? 'error'
    : isPlaying
      ? 'playing'
      : 'paused';

  const pauseAudio = useCallback(() => {
    // A pending play() may reject after a pause or a change of source.
    playRequestRef.current += 1;
    const audio = audioRef.current;
    audio?.pause();
    setIsPlaying(false);
  }, []);

  const playAudio = useCallback(async (manual = false) => {
    const audio = audioRef.current;
    if (!audio || !normalizedMusicUrl || (!manual && hasAutoPlayedRef.current)) return;

    const request = ++playRequestRef.current;
    hasAutoPlayedRef.current = true;
    setPlaybackError('');

    try {
      await audio.play();
      if (request === playRequestRef.current) setIsPlaying(!audio.paused);
    } catch (error) {
      if (request !== playRequestRef.current) return;
      setIsPlaying(false);
      if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'NotAllowedError') {
        // The browser needs a guest gesture. Keep the normal play control available.
        hasAutoPlayedRef.current = false;
        return;
      }
      if (!alignToInvitation && !manual) hasAutoPlayedRef.current = false;
      setPlaybackError('음악을 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.');
    }
  }, [alignToInvitation, normalizedMusicUrl]);

  useEffect(() => {
    setIsErrorDismissed(false);
  }, [normalizedMusicUrl, loadError]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    audio.volume = clampInvitationMusicVolume(
      volume,
      DEFAULT_INVITATION_MUSIC_VOLUME
    );
  }, [volume, normalizedMusicUrl]);

  useEffect(() => {
    if (previousMusicUrlRef.current !== normalizedMusicUrl) {
      previousMusicUrlRef.current = normalizedMusicUrl;
      hasAutoPlayedRef.current = false;
      setPlaybackError('');
      pauseAudio();
      audioRef.current?.load();
    }
    if (alignToInvitation && autoPlay && normalizedMusicUrl) {
      void playAudio();
    }
  }, [alignToInvitation, autoPlay, normalizedMusicUrl, pauseAudio, playAudio]);

  useEffect(() => {
    if (!normalizedInitialControlHintText || !normalizedMusicUrl) {
      setShouldRenderInitialControlHint(false);
      setIsInitialControlHintFading(false);
      return;
    }

    setShouldRenderInitialControlHint(true);
    setIsInitialControlHintFading(false);

    const fadeTimer = window.setTimeout(() => {
      setIsInitialControlHintFading(true);
    }, initialControlHintDurationMs);

    const removeTimer = window.setTimeout(() => {
      setShouldRenderInitialControlHint(false);
    }, initialControlHintDurationMs + 400);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
    };
  }, [initialControlHintDurationMs, normalizedInitialControlHintText, normalizedMusicUrl]);

  useEffect(() => {
    if (!autoPlay || !normalizedMusicUrl) {
      return;
    }

    const handleFirstInteraction = (event: Event) => {
      // Music controls and notice dismissal handle their own gestures.
      if (event.target && (
        playerRef.current?.contains(event.target as Node)
        || controlRef.current?.contains(event.target as Node)
      )) {
        return;
      }
      void playAudio();
    };

    // Capture the intro's skip gesture before it dismisses the overlay.
    const events: Array<keyof DocumentEventMap> = alignToInvitation
      ? ['click', 'touchend', 'keydown']
      : ['click', 'touchstart', 'scroll', 'keydown'];

    events.forEach((eventName) => {
      document.addEventListener(eventName, handleFirstInteraction, true);
    });

    return () => {
      events.forEach((eventName) => {
        document.removeEventListener(eventName, handleFirstInteraction, true);
      });
    };
  }, [alignToInvitation, autoPlay, normalizedMusicUrl, playAudio]);

  // Move only the floating player, keeping contact and parking controls aligned.
  useEffect(() => {
    const player = playerRef.current;
    const button = controlRef.current;
    if (!alignToInvitation || !player || !button) return;
    const panels = player.ownerDocument.querySelectorAll('#wedding-contact, [data-wedding-section="transport"]');
    if (!panels.length) return;

    const reposition = () => {
      const gap = 4;
      const top = player.offsetTop;
      const height = button.offsetHeight;
      let y = top;
      let x = 0;
      for (const panel of panels) {
        const bounds = panel.getBoundingClientRect();
        if (bounds.bottom <= y - gap || bounds.top >= y + height + gap) continue;
        const left = player.offsetLeft + button.offsetLeft;
        const right = left + button.offsetWidth;
        let firstAction = right;
        // Walk down the same column until the player fits between groups or
        // below the last action. A folded list only exposes the summary.
        for (const target of panel.querySelectorAll('summary, a, button')) {
          const box = target.getBoundingClientRect();
          if (!box.width) continue;
          if (target.tagName !== 'SUMMARY') firstAction = Math.min(firstAction, box.left);
          if (box.right > left - gap && box.left < right + gap &&
              box.top < y + height + gap && box.bottom > y - gap) {
            y = Math.ceil(box.bottom) + gap;
          }
        }
        // A short landscape viewport can be entirely filled by the list.
        if (y + height + gap > window.innerHeight) {
          x = Math.max(gap - left, firstAction - right - gap);
          y = top;
        }
      }
      const shift = !x && y === top ? '' : `translate(${x}px, ${y - top}px)`;
      if (player.style.transform !== shift) player.style.transform = shift;
    };

    reposition();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reposition) : null;
    panels.forEach(panel => observer?.observe(panel));
    observer?.observe(button);
    window.addEventListener('scroll', reposition, { passive: true });
    window.addEventListener('resize', reposition);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', reposition);
      window.removeEventListener('resize', reposition);
      player.style.transform = '';
    };
  }, [alignToInvitation, loadError, normalizedMusicUrl]);

  const togglePlay = async () => {
    setIsErrorDismissed(false);
    if (!normalizedMusicUrl) {
      onRetryLoad?.();
      return;
    }

    // A manual choice takes precedence over subsequent page interactions.
    hasAutoPlayedRef.current = true;

    const audio = audioRef.current;
    if (audio?.error) {
      audio.load();
    } else if (audio && !audio.paused) {
      pauseAudio();
      return;
    }

    await playAudio(true);
  };

  if (!normalizedMusicUrl && !loadError) {
    return null;
  }

  return (
    <div ref={playerRef} className={`${styles.musicPlayer} ${alignToInvitation ? styles.invitationAligned : ''}`.trim()}>
      {normalizedMusicUrl ? <audio
        ref={audioRef}
        src={normalizedMusicUrl}
        loop
        preload="auto"
        onPause={() => setIsPlaying(false)}
        onPlay={() => { setIsPlaying(true); setPlaybackError(''); }}
        onError={() => {
          playRequestRef.current += 1;
          if (alignToInvitation) hasAutoPlayedRef.current = true;
          setIsPlaying(false);
          setPlaybackError('음악을 불러오지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.');
        }}
      /> : null}

      <button
        ref={controlRef}
        type="button"
        onClick={togglePlay}
        className={`${styles.toggleButton} ${isPlaying ? styles.on : styles.off}`}
        aria-label={isPlaying ? '음악 끄기' : errorMessage ? '음악 다시 시도' : '음악 켜기'}
        title={isPlaying ? '음악 끄기' : errorMessage ? '음악 다시 시도' : '음악 켜기'}
        aria-pressed={isPlaying}
        data-wedding-music-state={alignToInvitation ? musicControlState : undefined}
      >
        {alignToInvitation ? (
          <WeddingMusicGlyph state={musicControlState} />
        ) : (
          <span className={styles.controlIcon} aria-hidden="true">{isPlaying ? 'Ⅱ' : '♪'}</span>
        )}
        <span className={styles.controlLabel}>
          {isPlaying ? '음악 끄기' : errorMessage ? '음악 다시 시도' : '음악 켜기'}
        </span>
      </button>

      {errorMessage && !isErrorDismissed ? (
        <div className={styles.errorNotice}>
          <p className={styles.errorMessage} role="status">{errorMessage}</p>
          <button
            type="button"
            className={styles.dismissButton}
            aria-label="음악 안내 닫기"
            onClick={() => {
              setIsErrorDismissed(true);
              controlRef.current?.focus();
            }}
          >
            닫기
          </button>
        </div>
      ) : null}

      {!errorMessage && shouldRenderInitialControlHint ? (
        <div
          className={`${styles.autoPlayHint} ${styles.initialControlHint} ${
            isInitialControlHintFading ? styles.initialControlHintFading : ''
          }`}
          aria-hidden
        >
          <span className={styles.initialControlHintText}>
            {normalizedInitialControlHintText}
          </span>
        </div>
      ) : null}

    </div>
  );
}
