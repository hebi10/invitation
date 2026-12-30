'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_WEDDING_GREETING } from '@/contracts/weddingCopy';
import { SAMPLE_INVITATION_PATH } from '@/config/homeWeddingSample';
import { getInvitationThemeLabel, WEDDING_INVITATION_THEME_KEYS } from '@/lib/invitationThemes';
import { getHomeLinkRenderProps, PLAY_STORE_URL } from './homeInteractionPolicy';
import {
  buildTrialPreview, INITIAL_TRIAL, isHomeTrial, TRIAL_LIMITS, TRIAL_PHOTOS, TRIAL_READY, TRIAL_UPDATE, type HomeTrial,
} from './homeTrial';
import styles from '../page.module.css';

const steps = [
  { section: 'cover', label: '표지', hint: '이름과 사진을 바꿔 보세요. 실제 청첩장을 공개할 때는 두 분 이름과 예식 일시, 예식장 이름, 주소를 직접 입력해 주세요.' },
  { section: 'schedule', label: '일정·장소', hint: '날짜와 시간은 예식 안내에, 예식장 이름은 오시는 길에 보여요.' },
  { section: 'greeting', label: '인사말', hint: '인사말을 비우면 예시 문구가 자동으로 들어가요. 직접 쓴 인사말은 줄바꿈까지 그대로 보여요.' },
  { section: 'final', label: '완성', hint: '표지부터 방명록까지 내려 보세요. 같은 내용으로 다른 디자인도 비교할 수 있어요.' },
] as const;
const photoLabels = ['두 사람', '꽃길', '부케'];

function DownloadLink() {
  return <a className={styles.primaryLink} href={PLAY_STORE_URL} {...getHomeLinkRenderProps(true)}>
    Google Play에서 다운로드<span className={styles.visuallyHidden}> (새 창)</span>
  </a>;
}

type ControlsProps = {
  trial: HomeTrial;
  onChange: (next: HomeTrial) => void;
  onExit: () => void;
  onPreview: () => void;
};

export function TrialControls({ trial, onChange, onExit, onPreview }: ControlsProps) {
  const active = trial.section === 'venue' ? 'schedule' : trial.section;
  const index = steps.findIndex(step => step.section === active);
  const next = steps[index + 1];
  const update = (changes: Partial<HomeTrial>) => onChange({ ...trial, ...changes });
  const invalidDate = !isHomeTrial(trial);
  const previewCard = active === 'final' && !invalidDate ? buildTrialPreview(trial).pageConfig.metadata : null;

  return <>
    <div className={styles.trialHeading}>
      <h1 id="service-title">청첩장 직접 체험하기</h1>
      <button type="button" className={styles.textLink} onClick={onExit}>체험 종료</button>
    </div>
    <p className={styles.privacy}>이 화면에서만 바뀌며, 입력한 내용은 저장되거나 공개되지 않아요.</p>
    <div className={styles.steps} role="group" aria-label="체험 단계">
      {steps.map(({ section, label }) => (
        <button type="button" key={section} aria-pressed={section === active} disabled={invalidDate && section !== 'schedule'}
          onClick={() => update({ section })}>{label}</button>
      ))}
    </div>
    <p className={styles.hint} role="status">{steps[index].hint}</p>
    <div className={styles.fields}>
      {(active === 'cover' || active === 'final') && (
        <label className={styles.design}>디자인
          <select value={trial.theme} onChange={event => update({ theme: event.target.value as HomeTrial['theme'] })}>
            {WEDDING_INVITATION_THEME_KEYS.map(key =>
              <option key={key} value={key}>{getInvitationThemeLabel(key)}</option>
            )}
          </select>
        </label>
      )}
      {active === 'cover' && <>
        <div className={styles.pair}>
          <label>신랑 이름<input autoComplete="off" maxLength={TRIAL_LIMITS.groom} value={trial.groom}
            placeholder={INITIAL_TRIAL.groom} onChange={event => update({ groom: event.target.value })} /></label>
          <label>신부 이름<input autoComplete="off" maxLength={TRIAL_LIMITS.bride} value={trial.bride}
            placeholder={INITIAL_TRIAL.bride} onChange={event => update({ bride: event.target.value })} /></label>
        </div>
        <fieldset>
          <legend>표지 사진</legend>
          <div className={styles.photos}>
            {TRIAL_PHOTOS.map((src, photo) => (
              <button key={src} type="button" aria-pressed={trial.photo === photo}
                onClick={() => update({ photo })}>
                <Image src={src} width={120} height={80} alt={photoLabels[photo]} />
              </button>
            ))}
          </div>
        </fieldset>
      </>}
      {active === 'schedule' && <>
        <div className={styles.pair}>
          <label>예식 날짜<input type="date" value={trial.date} min="1900-01-01" max="9999-12-31"
            onFocus={() => update({ section: 'schedule' })}
            onChange={event => update({ date: event.target.value, section: 'schedule' })} /></label>
          <label>예식 시간<input type="time" value={trial.time}
            onFocus={() => update({ section: 'schedule' })}
            onChange={event => update({ time: event.target.value, section: 'schedule' })} /></label>
        </div>
        <label>예식장 이름<input autoComplete="off" value={trial.venue} maxLength={TRIAL_LIMITS.venue}
          placeholder={INITIAL_TRIAL.venue} onFocus={() => update({ section: 'venue' })}
          onChange={event => update({ venue: event.target.value, section: 'venue' })} /></label>
      </>}
      {active === 'greeting' && <label>초대의 글
        <textarea rows={7} value={trial.greeting} maxLength={TRIAL_LIMITS.greeting}
          placeholder={DEFAULT_WEDDING_GREETING} onChange={event => update({ greeting: event.target.value })} />
      </label>}
      {previewCard && <div>
        <p className={styles.privacy}>공유 카드 예시</p>
        <strong>{previewCard.title}</strong>
        <p>{previewCard.description}</p>
      </div>}
      {active === 'final' && <p>실제 청첩장은 Android 앱에서 새로 만들 수 있어요. 앱에서 사진을 올리고 공개한 뒤 링크나 카카오톡으로 전하세요.</p>}
      {invalidDate && <p role="alert">날짜와 시간을 모두 입력하면 미리보기가 바뀝니다.
        <button type="button" className={styles.textLink} onClick={() =>
          update({ date: INITIAL_TRIAL.date, time: INITIAL_TRIAL.time, section: 'schedule' })}>예시 일정으로 복원</button>
      </p>}
    </div>
    <div className={styles.trialActions}>
      <button type="button" className={styles.secondaryLink} disabled={invalidDate} onClick={onPreview}>하객 화면 보기</button>
      {next ? <button type="button" className={styles.primaryLink} disabled={invalidDate} onClick={() => update({ section: next.section })}>
        {next.section === 'final' ? '완성본 확인' : '다음 · ' + next.label}
      </button> : <DownloadLink />}
    </div>
    <button type="button" className={styles.textLink} onClick={() => onChange({ ...INITIAL_TRIAL })}>처음 예시로 되돌리기</button>
  </>;
}

export default function HomeTryout() {
  const [trial, setTrial] = useState<HomeTrial | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  // The frame can hydrate before or after the homepage. Send the latest draft
  // on edits and again when the embedded sample reports that it can listen.
  useEffect(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    const send = () => {
      if (trial === null || isHomeTrial(trial)) {
        target.postMessage({ type: TRIAL_UPDATE, trial }, window.location.origin);
      }
    };
    const ready = (event: MessageEvent) => {
      if (event.source === target && event.origin === window.location.origin && event.data?.type === TRIAL_READY) send();
    };
    window.addEventListener('message', ready);
    send();
    return () => window.removeEventListener('message', ready);
  }, [trial]);

  function show(target: HTMLDivElement | null) {
    target?.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 820px)').matches) {
      target?.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else {
      target?.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }

  function change(next: HomeTrial | null) {
    const step = (draft: HomeTrial | null) => draft?.section === 'venue' ? 'schedule' : draft?.section;
    setTrial(next);
    if (step(next) !== step(trial)) {
      window.requestAnimationFrame(() => show(next?.section === 'final' ? preview.current : editor.current));
    }
  }

  return <>
    <div ref={editor} className={styles.heroCopy} tabIndex={-1} id="tryout">
      {trial ? <TrialControls trial={trial} onChange={change} onExit={() => change(null)}
        onPreview={() => { setTrial({ ...trial }); show(preview.current); }} /> : <>
        <h1 id="service-title" className={styles.title}>두 분의 이름과 사진으로<br />모바일 청첩장을 만들어 보세요</h1>
        <p className={styles.description}>이름과 예식 일정, 인사말을 바꿔 보세요. {WEDDING_INVITATION_THEME_KEYS.length}가지 디자인에 가족 연락처부터 주차·화환 안내까지 채워 두었어요. 실제 청첩장에서는 비워 둔 선택 항목이 보이지 않아요.</p>
        <div className={styles.heroLinks}>
          <DownloadLink />
          <button type="button" className={styles.secondaryLink} onClick={() => change(INITIAL_TRIAL)}>직접 체험하기</button>
        </div>
        <p className={styles.privacy}>로그인 없이 예시 사진으로 체험할 수 있어요.</p>
        <a href="https://kmong.com/gig/686626" {...getHomeLinkRenderProps(true)} className={styles.textLink}>제작 문의 <span>새 창</span></a>
      </>}
    </div>
    <div ref={preview} className={styles.preview} tabIndex={-1} role="group" aria-label="하객 화면">
      {trial && <div className={styles.previewHeading}>
        <span>하객 화면 · {getInvitationThemeLabel(trial.theme)}</span>
        <button type="button" className={styles.textLink} onClick={() => show(editor.current)}>입력으로 돌아가기</button>
      </div>}
      <div className={styles.phone}>
        <div className={styles.phoneSpeaker} aria-hidden="true" />
        <iframe ref={frame} src={SAMPLE_INVITATION_PATH + '?embed=1'}
          title="하객이 보는 청첩장 미리보기" className={styles.phoneScreen} aria-describedby="preview-instruction" />
      </div>
      <p id="preview-instruction" className={styles.previewCaption}>화면 안에서 스크롤하며 청첩장을 둘러보세요.</p>
      {!trial && <a href={SAMPLE_INVITATION_PATH} {...getHomeLinkRenderProps(true)}
        className={styles.previewOpen}>청첩장 샘플 크게 보기 · 새 창</a>}
    </div>
  </>;
}
