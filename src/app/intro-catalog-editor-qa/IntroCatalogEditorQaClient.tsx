'use client';

import { useEffect, useRef, useState } from 'react';
import IntroCatalogSettings from '../page-wizard/steps/IntroCatalogSettings';
import type { WeddingIntroControls, WeddingIntroPreviewRequest } from '../page-wizard/steps/IntroSettings';
import WeddingWizardPreview from '../page-wizard/WeddingWizardPreview';
import { normalizeFormConfig } from '../page-wizard/pageWizardEditorUtils';
import { prepareWizardConfigForSave } from '../page-wizard/pageWizardData';
import { getRequiredWeddingPageBySlug } from '@/config/weddingPages';
import { SAMPLE_WEDDING_COVER } from '@/config/homeWeddingSample';
import { listEnabledEventTypes, getEventTypeMeta, type EventTypeKey } from '@/lib/eventTypes';
import { mergeInvitationPageSeed } from '@/lib/invitationPagePersistence';
import { parseInvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import { describeWeddingIntro, getWeddingIntroSettings, type WeddingIntroDesign } from '@/lib/weddingIntroSettings';
import type { InvitationPageSeed } from '@/types/invitationPage';

const initialPage = getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna');

function fixture(eventType: EventTypeKey): InvitationPageSeed {
  return normalizeFormConfig({
    ...structuredClone(initialPage),
    metadata: {
      ...initialPage.metadata,
      images: { ...initialPage.metadata.images, wedding: SAMPLE_WEDDING_COVER },
    },
    eventType,
    introStyle: eventType === 'wedding' ? 'cinema' : 'none',
    displayName: initialPage.displayName || '초대장 테스트',
  });
}

export default function IntroCatalogEditorQaClient() {
  const [eventType, setEventType] = useState<EventTypeKey>('wedding');
  const [saved, setSaved] = useState<InvitationPageSeed>(() => fixture('wedding'));
  const [form, setForm] = useState<InvitationPageSeed>(() => fixture('wedding'));
  const [hydrated, setHydrated] = useState(false);
  const [saveCount, setSaveCount] = useState(0);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState<WeddingIntroDesign>('simple');
  const [introPreview, setIntroPreview] = useState<WeddingIntroPreviewRequest | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const changeTheme = (next: WeddingIntroDesign) => {
    setIntroPreview(null);
    setTheme(next);
  };
  const preview: WeddingIntroControls['onPreview'] = choice => {
    setIntroPreview({ choice });
    previewRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  const describe = (page: InvitationPageSeed) => {
    if (eventType !== 'wedding') return parseInvitationIntroChoice(page.introPresetId) ?? '미선택';
    const settings = getWeddingIntroSettings(page);
    return settings.enabled ? describeWeddingIntro(theme, settings.byDesign[theme]) : '사용 안 함';
  };

  useEffect(() => { setHydrated(true); }, []);

  const updateForm = (updater: (draft: InvitationPageSeed) => void) => {
    setIntroPreview(null);
    setForm((current) => {
      const copy = structuredClone(current);
      updater(copy);
      return copy;
    });
  };

  const onSave = () => {
    const prepared = prepareWizardConfigForSave(form, saved.slug);
    const reloaded = mergeInvitationPageSeed(saved, prepared as unknown as Record<string, unknown>);
    if (!reloaded) {
      setError('저장/복원 검증에 실패했습니다.');
      return;
    }
    setIntroPreview(null);
    setSaved(reloaded);
    setForm(normalizeFormConfig(reloaded));
    setSaveCount((current) => current + 1);
    setError('');
  };

  const changeEventType = (value: EventTypeKey) => {
    const next = fixture(value);
    setEventType(value);
    setSaved(next);
    setForm(next);
    changeTheme('simple');
    setSaveCount(0);
    setError('');
  };

  return (
    <main data-intro-editor-qa data-ready={hydrated ? 'true' : 'false'}
      style={{ maxWidth: 960, margin: 'auto', padding: 16, color: '#242424' }}>
      <h1>PC 고객 인트로 선택·저장 QA</h1>
      <p>개발용 가상 데이터입니다. 실제 계정·Firebase에 저장하지 않습니다.</p>
      <label style={{ display: 'grid', gap: 6 }}>
        이벤트 종류
        <select value={eventType} onChange={(event) => changeEventType(event.target.value as EventTypeKey)}
          data-qa-event-type style={{ padding: 12 }}>
          {listEnabledEventTypes().map((type) => (
            <option key={type} value={type}>{getEventTypeMeta(type).label}</option>
          ))}
        </select>
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 370px), 1fr))', gap: 24, marginTop: 24 }}>
        <div>
          <IntroCatalogSettings key={eventType} formState={form} previewFormState={form}
            controls={{ theme, onThemeChange: changeTheme, onPreview: preview }}
            savedWeddingIntro={saved}
            savedValue={parseInvitationIntroChoice(saved.introPresetId)} updateForm={updateForm} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
            <button type="button" onClick={onSave} data-qa-save style={{ minHeight: 48, padding: 12 }}>저장 검증</button>
            <button type="button" onClick={() => { setIntroPreview(null); setForm(normalizeFormConfig(saved)); }} data-qa-reset
              style={{ minHeight: 48, padding: 12 }}>미저장 변경 취소</button>
          </div>
          <p role="status" data-qa-summary>
            입력값 · {describe(form)}<br />저장값 · {describe(saved)}<br />저장 성공 {saveCount}회
          </p>
          {error ? <p role="alert">{error}</p> : null}
        </div>
        {eventType === 'wedding' && <div ref={previewRef}>
          <WeddingWizardPreview formState={form} theme={theme} onThemeChange={changeTheme}
            activeStepKey="intro" introPreview={introPreview} />
        </div>}
      </div>
    </main>
  );
}
