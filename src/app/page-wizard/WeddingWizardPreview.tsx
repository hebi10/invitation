'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { InvitationPageSeed, InvitationThemeKey } from '@/types/invitationPage';
import { getInvitationThemeLabel } from '@/lib/invitationThemes';
import { getWeddingPreviewThemeKeys, isWeddingPreviewThemeKey } from '@/lib/eventPreviewLinks';
import { describeWeddingIntro, getWeddingIntroSettings, resolveWeddingOpening, type WeddingIntroDesign } from '@/lib/weddingIntroSettings';
import { isPreviewStep, previewSections, type PreviewStep } from '../wizard-preview/previewSections';
import type { WeddingIntroPreviewRequest } from './steps/IntroSettings';
import styles from './WeddingWizardPreview.module.css';

const availableThemes = getWeddingPreviewThemeKeys();

export default function WeddingWizardPreview({ formState, theme: selectedTheme, activeStepKey = 'basic', introPreview = null, showSampleCover = true, hideThemeSelect = false, onThemeChange }: {
  formState: InvitationPageSeed;
  theme?: InvitationThemeKey;
  activeStepKey?: PreviewStep;
  introPreview?: WeddingIntroPreviewRequest | null;
  showSampleCover?: boolean;
  hideThemeSelect?: boolean;
  onThemeChange?: (theme: WeddingIntroDesign) => void;
}) {
  const theme = isWeddingPreviewThemeKey(selectedTheme) ? selectedTheme : availableThemes[0];
  const settings = getWeddingIntroSettings(formState);
  const choice = introPreview?.choice ?? (settings.enabled ? settings.byDesign[theme] : 'none');
  const hasIntro = resolveWeddingOpening(theme, choice).kind !== 'none';
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [frameVersion, setFrameVersion] = useState(0);
  const [focusedStep, setFocusedStep] = useState(activeStepKey);
  const [viewingTop, setViewingTop] = useState(false);
  const lastIntroPreview = useRef<WeddingIntroPreviewRequest | null>(null);
  const hasRetriedStartup = useRef(false);
  const reload = useCallback(() => {
    lastIntroPreview.current = null;
    setReady(false);
    setTimedOut(false);
    setFrameVersion((version) => version + 1);
  }, []);
  const sendPreview = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'wedding-wizard-preview:update', formState, theme, showSampleCover },
      window.location.origin,
    );
  }, [formState, theme, showSampleCover]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === 'wedding-wizard-preview:rendered') {
        setReady(true);
        setTimedOut(false);
        return;
      }
      if (event.data?.type !== 'wedding-wizard-preview:ready') return;
      sendPreview();
    };
    window.addEventListener('message', receive);
    sendPreview();
    return () => window.removeEventListener('message', receive);
  }, [sendPreview]);

  useEffect(() => {
    if (ready) return;
    const timeout = window.setTimeout(() => {
      // A loaded document is not complete until it acknowledges a rendered
      // draft. Recover a stalled first navigation once, then leave retry explicit.
      if (!hasRetriedStartup.current) {
        hasRetriedStartup.current = true;
        reload();
        return;
      }
      setTimedOut(true);
    }, 15000);
    return () => window.clearTimeout(timeout);
  }, [ready, frameVersion, reload]);

  const focusSection = useCallback((step: PreviewStep = focusedStep) => {
    setViewingTop(false);
    frameRef.current?.contentWindow?.postMessage({ type: 'wedding-wizard-preview:section', step }, window.location.origin);
  }, [focusedStep]);
  useEffect(() => { if (ready && !introPreview) focusSection(); }, [ready, focusSection, introPreview]);
  useEffect(() => { setFocusedStep(activeStepKey); }, [activeStepKey]);
  useEffect(() => {
    const focus = (event: Event) => {
      const detail = (event as CustomEvent<{ step?: unknown; target?: unknown }>).detail;
      const step: unknown = detail?.target === 'cover' ? 'cover' : detail?.step;
      if (!isPreviewStep(step)) return;
      setFocusedStep(step);
      focusSection(step);
    };
    window.addEventListener('wizard-preview-focus', focus);
    return () => window.removeEventListener('wizard-preview-focus', focus);
  }, [focusSection]);

  const playFromTop = useCallback(() => {
    setViewingTop(true);
    // 직접 재생할 때만 화면 밖의 프레임을 가져와 건너뛰기 버튼이 보이게 합니다.
    frameRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    frameRef.current?.contentWindow?.postMessage({ type: 'wedding-wizard-preview:top', choice }, window.location.origin);
  }, [choice]);
  useEffect(() => {
    if (!introPreview) {
      lastIntroPreview.current = null;
      return;
    }
    if (!ready || lastIntroPreview.current === introPreview) return;
    lastIntroPreview.current = introPreview;
    playFromTop();
  }, [ready, introPreview, playFromTop]);

  return (
    <div className={styles.preview}>
      <div className={styles.toolbar}>
        {hideThemeSelect ? null : onThemeChange ? <label className={styles.themeSelect}>
          <span>미리볼 디자인</span>
          <select value={theme} onChange={event => {
            const nextTheme = event.target.value;
            if (isWeddingPreviewThemeKey(nextTheme)) onThemeChange(nextTheme);
          }}>
            {availableThemes.map(option => <option key={option} value={option}>{getInvitationThemeLabel(option)}</option>)}
          </select>
        </label> : <span>{getInvitationThemeLabel(theme)}</span>}
        <div className={styles.positionActions} role="group" aria-label="미리보기 위치">
          <button type="button" disabled={!ready} aria-pressed={!viewingTop} onClick={() => focusSection()}>편집 위치 보기</button>
          <button type="button" disabled={!ready} aria-pressed={viewingTop} onClick={playFromTop}>
            {hasIntro ? '연출 다시 보기' : '처음부터 보기'}
          </button>
        </div>
      </div>
      <div className={styles.phone}>
        <iframe
          key={frameVersion}
          ref={frameRef}
          className={styles.frame}
          src="/wizard-preview/"
          title={`${getInvitationThemeLabel(theme)} 청첩장 미리보기`}
          tabIndex={0}
          onLoad={() => { if (!ready) sendPreview(); }}
        />
      </div>
      <div className={styles.previewMeta}>
        {activeStepKey === 'schedule' && !formState.date.trim() ? (
          <p className={styles.hint}>날짜와 시간을 모두 입력하면 예시 일정이 실제 일정으로 바뀝니다.</p>
        ) : null}
        <p className={styles.location} role="status">{!ready
          ? timedOut || frameVersion > 0
            ? <>{timedOut ? '미리보기를 불러오지 못했습니다.' : '미리보기를 다시 준비하고 있습니다.'} <button type="button" onClick={reload}>다시 불러오기</button></>
            : '초대장 미리보기를 준비하고 있습니다.'
          : viewingTop ? describeWeddingIntro(theme, choice) : `편집 위치 · ${previewSections[focusedStep].label}`}</p>
        <details className={styles.previewHelp}>
          <summary>미리보기 안내</summary>
          <p className={styles.hint}>저장 전 내용이 반영됩니다. 인사말이 비어 있으면 예시 문구가 자동으로 저장됩니다. 미리보기용 이름과 예식 정보{showSampleCover ? ' 및 사진은' : '는'} 저장되지 않습니다. 지도는 실제 페이지에서 확인할 수 있고, 미리보기 방명록은 연습용입니다.{onThemeChange ? ' 디자인 선택은 미리보기에만 적용됩니다.' : ''}</p>
        </details>
      </div>
    </div>
  );
}
