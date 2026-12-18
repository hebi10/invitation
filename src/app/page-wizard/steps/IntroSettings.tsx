'use client';

import { useId, useState } from 'react';
import { getInvitationThemeLabel } from '@/lib/invitationThemes';
import {
  describeWeddingIntro,
  getWeddingIntroSettings,
  isWeddingIntroDesign,
  isWeddingVideoChoice,
  parseWeddingIntroSettings,
  getWeddingIntroOption,
  WEDDING_INTRO_CHOICES,
  WEDDING_INTRO_DESIGNS,
  type WeddingIntroChoice,
  type WeddingIntroDesign,
  type WeddingIntroSettings,
} from '@/lib/weddingIntroSettings';
import type { WizardStepProps } from '../pageWizardShared';
import type { InvitationPageSeed } from '@/types/invitationPage';
import styles from './IntroSettings.module.css';

export type SavedWeddingIntro = Pick<InvitationPageSeed, 'weddingIntro' | 'introPresetId' | 'introStyle'>;

export type WeddingIntroPreviewRequest = { choice?: WeddingIntroChoice };

export type WeddingIntroControls = {
  theme: WeddingIntroDesign;
  onThemeChange: (theme: WeddingIntroDesign) => void;
  onPreview: (choice?: WeddingIntroChoice) => void;
};

type Props = Pick<WizardStepProps, 'formState' | 'updateForm'> & {
  saved: SavedWeddingIntro | null;
  controls?: WeddingIntroControls;
};

function describeSelection(settings: WeddingIntroSettings, theme: WeddingIntroDesign) {
  return settings.enabled ? describeWeddingIntro(theme, settings.byDesign[theme]) : '사용 안 함';
}

export default function IntroSettings({ formState, updateForm, saved: source, controls }: Props) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [browsing, setBrowsing] = useState<{ theme: WeddingIntroDesign; choice: WeddingIntroChoice; videos: boolean } | null>(null);
  const theme = controls?.theme ?? 'simple';
  const designName = getInvitationThemeLabel(theme);
  const settings = getWeddingIntroSettings(formState);
  const saved = source && getWeddingIntroSettings(source);
  const choice = settings.byDesign[theme];
  const showVideos = browsing?.theme === theme && browsing.choice === choice ? browsing.videos : isWeddingVideoChoice(choice);
  const changedDesigns = WEDDING_INTRO_DESIGNS.filter(design => saved?.byDesign[design] !== settings.byDesign[design]);
  const dirty = !saved || saved.enabled !== settings.enabled || changedDesigns.length > 0;
  const changedHere = saved && (saved.enabled !== settings.enabled || changedDesigns.includes(theme));

  if (formState.weddingIntro !== undefined && !parseWeddingIntroSettings(formState.weddingIntro)) {
    return (
      <p className={styles.description} role="status">
        이 버전에서는 저장된 첫 화면 연출을 편집할 수 없습니다. 다른 내용을 저장해도 기존 설정은 유지됩니다.
      </p>
    );
  }

  const edit = (change: (value: WeddingIntroSettings) => void) => {
    setBrowsing(null);
    updateForm(draft => {
      const updated = getWeddingIntroSettings(draft);
      change(updated);
      // Reverting an unsaved edit must keep a legacy invitation unmodified.
      if (saved && source?.weddingIntro === undefined && saved.enabled === updated.enabled &&
          WEDDING_INTRO_DESIGNS.every(key => saved.byDesign[key] === updated.byDesign[key])) {
        delete draft.weddingIntro;
        return;
      }
      draft.weddingIntro = updated;
    });
  };
  const setChoice = (next: WeddingIntroChoice) => edit(updated => { updated.byDesign[theme] = next; });

  return (
    <div className={styles.section} data-wedding-intro-editor>
      <div className={styles.row}>
        <div aria-live="polite">
          <strong className={styles.title}>{settings.enabled ? '디자인에 맞춤' : '사용 안 함'}</strong>
          <span className={styles.status}>{dirty ? '저장 전' : '적용 중'}</span>
          <p className={styles.description}>
            {designName} · {settings.enabled ? describeSelection(settings, theme) : '바로 열기'}
          </p>
          {changedHere && <p className={styles.description}>마지막 저장값 · {describeSelection(saved, theme)}</p>}
        </div>
        <button type="button" className={styles.button} aria-expanded={expanded} aria-controls={id}
          onClick={() => setExpanded(value => !value)}>{expanded ? '접기' : '변경'}</button>
      </div>

      <div id={id} className={styles.settings} hidden={!expanded}>
        <fieldset className={styles.options}>
          <legend className={styles.legend}>모든 디자인에 적용</legend>
          {[true, false].map(enabled => (
            <label className={styles.choice} key={String(enabled)}>
              <input type="radio" name={id + '-enabled'} checked={settings.enabled === enabled}
                onChange={() => edit(updated => { updated.enabled = enabled; })} />
              {enabled ? '디자인에 맞춤' : '사용 안 함'}
            </label>
          ))}
        </fieldset>
        <p className={styles.description}>
          {settings.enabled
            ? '공유한 디자인에 따라 첫 화면이 달라집니다.'
            : '모든 링크가 표지부터 열립니다. 다시 켜면 디자인별 설정이 복원됩니다.'}
        </p>

        {controls && <div className={styles.row}>
          <label className={styles.design}>
            <span>설정할 디자인</span>
            <select value={theme} onChange={event => {
              const value = event.target.value;
              if (isWeddingIntroDesign(value)) controls.onThemeChange(value);
            }}>
              {WEDDING_INTRO_DESIGNS.map(design => (
                <option key={design} value={design}>{getInvitationThemeLabel(design)}</option>
              ))}
            </select>
          </label>
          <button type="button" className={styles.previewButton} onClick={() => controls.onPreview()}>미리보기</button>
        </div>}

        {settings.enabled && <>
          <div className={styles.row}>
            <button type="button" className={styles.action} aria-expanded={customizing} aria-controls={id + '-design'}
              onClick={() => setCustomizing(value => !value)}>{customizing ? '디자인별 설정 접기' : '디자인별 설정'}</button>
            <button type="button" className={styles.action} disabled={choice === 'auto'}
              onClick={() => setChoice('auto')}>추천값으로 되돌리기</button>
          </div>
          <div id={id + '-design'} hidden={!customizing}>
            <fieldset className={styles.introList}>
              <legend className={styles.legend}>저장하면 {designName} 링크에만 적용됩니다.</legend>
              <div role="group" aria-label="연출 종류" className={styles.groups}>
                {[false, true].map(videos => (
                  <button type="button" key={String(videos)} className={styles.button} aria-pressed={showVideos === videos}
                    onClick={() => setBrowsing({ theme, choice, videos })}>
                    {videos ? '영상 연출' : '기본 연출'}
                  </button>
                ))}
              </div>
              {controls && <p className={styles.description}>재생해도 선택은 바뀌지 않습니다.</p>}
              {WEDDING_INTRO_CHOICES.filter(option => isWeddingVideoChoice(option) === showVideos).map(option => {
                const { opening, label, detail } = getWeddingIntroOption(theme, option);
                const action = opening.kind === 'none' ? '보기' : '재생';
                return (
                  <div key={option} className={styles.choiceRow}>
                    <label className={styles.choice}>
                      <input type="radio" name={id + '-choice'} value={option} checked={choice === option}
                        aria-label={label} aria-describedby={detail ? id + option : undefined} onChange={() => setChoice(option)} />
                      {opening.kind === 'video' && (
                        <img className={styles.poster} src={opening.poster} alt="" width={36} height={64} loading="lazy" />
                      )}
                      <span>
                        {label}
                        {detail && <small id={id + option}>{detail}</small>}
                      </span>
                    </label>
                    {controls && <button type="button" className={styles.button} aria-label={label + ' ' + action}
                      onClick={() => controls.onPreview(option)}>{action}</button>}
                  </div>
                );
              })}
            </fieldset>
            {!showVideos && choice === 'envelope-tap' && <p className={styles.description}>누르지 않아도 3초 안에 청첩장이 열립니다.</p>}
          </div>
        </>}
        {dirty && saved && changedDesigns.some(design => design !== theme) && (
          <p className={styles.description}>
            함께 저장할 디자인 · {changedDesigns.filter(design => design !== theme).map(getInvitationThemeLabel).join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}
