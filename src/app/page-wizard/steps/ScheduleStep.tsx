import { WizardField } from '../WizardFieldValidation';
import styles from '../page.module.css';
import blockStyles from './WizardVenueBlocks.module.css';
import { getWizardScheduleInputs } from '../pageWizardData';
import { renderFieldMeta, type ScheduleStepProps } from '../pageWizardShared';

export default function ScheduleStep({
  previewFormState,
  updateForm,
  currentWeddingSummary,
  onDateInputChange,
  onTimeInputChange,
  mode = 'all',
}: ScheduleStepProps & { mode?: 'primary' | 'details' | 'all' }) {
  const inputs = getWizardScheduleInputs(previewFormState);
  const detailSummary = [
    previewFormState.pageData?.ceremonyTimeNote,
    previewFormState.pageData?.ceremony?.location,
    previewFormState.pageData?.reception?.time,
    previewFormState.pageData?.reception?.location,
  ].filter((value) => value?.trim()).join(' · ');
  const isOpening = previewFormState.eventType === 'opening';

  const handleScheduleDetailChange = (
    kind: 'ceremony' | 'reception',
    field: 'time' | 'location',
    value: string
  ) => {
    updateForm((draft) => {
      if (!draft.pageData) {
        return;
      }

      const currentDetail = draft.pageData[kind] ?? {};
      draft.pageData[kind] = {
        ...currentDetail,
        [field]: value,
      };
    });
  };

  const dateLabel = isOpening ? '오픈 날짜' : '예식 날짜';
  const timeLabel = isOpening ? '오픈 시간' : '예식 시간';
  const isWedding = previewFormState.eventType === 'wedding';
  const details = (
    <div className={blockStyles.stack}>
      <section className={blockStyles.block} data-preview-step={isWedding ? 'schedule' : undefined}>
        {isWedding && <h3 className={blockStyles.title}>본식</h3>}
        <div className={blockStyles.inlineFields}>
          <label className={styles.field}>
            {renderFieldMeta(isOpening ? '영업 시작 시간 안내' : '별도 시간 안내 문구', 'optional')}
            <input className={styles.input} value={previewFormState.pageData?.ceremonyTimeNote ?? ''}
              placeholder={isOpening ? '예: 오전 10시' : '예: 오후 2시 30분부터 입장'}
              onChange={event => {
                const value = event.target.value;
                updateForm(draft => {
                  if (draft.pageData) draft.pageData.ceremonyTimeNote = value;
                });
              }} />
          </label>
          <label className={styles.field}>
            {renderFieldMeta(isOpening ? '매장 내 위치' : '층·홀 이름', 'optional')}
            <input className={styles.input} value={previewFormState.pageData?.ceremony?.location ?? ''}
              placeholder={isOpening ? '예: 1층 쇼룸' : '예: 3층 그랜드홀'}
              onChange={event => handleScheduleDetailChange('ceremony', 'location', event.target.value)} />
          </label>
        </div>
      </section>
      <section className={blockStyles.block} data-preview-step={isWedding ? 'guide' : undefined}>
        {isWedding && <h3 className={blockStyles.title}>피로연</h3>}
        <div className={blockStyles.inlineFields}>
          <label className={styles.field}>
            {renderFieldMeta(isOpening ? '운영시간' : '피로연 시간', 'optional')}
            <input className={styles.input} value={previewFormState.pageData?.reception?.time ?? ''}
              placeholder={isOpening ? '예: 매일 10:00 - 21:00' : '예: 오후 4시 30분'}
              onChange={event => handleScheduleDetailChange('reception', 'time', event.target.value)} />
          </label>
          <label className={styles.field}>
            {renderFieldMeta(isOpening ? '예약/채널 안내' : '피로연 장소', 'optional')}
            <input className={styles.input} value={previewFormState.pageData?.reception?.location ?? ''}
              placeholder={isOpening ? '예: 네이버 예약 가능' : '예: 1층 연회장'}
              onChange={event => handleScheduleDetailChange('reception', 'location', event.target.value)} />
          </label>
        </div>
      </section>
    </div>
  );

  return (
    <div className={styles.fieldGrid}>
      {mode !== 'details' && (
        <section className={blockStyles.block} aria-label={isOpening ? '오픈 일정' : '예식 일정'}>
          {!isWedding && <h3 className={blockStyles.title}>{isOpening ? '오픈 일정' : '예식 일정'}</h3>}
          <div className={blockStyles.inlineFields}>
            <WizardField label={dateLabel} className={styles.field}>
              {renderFieldMeta(dateLabel, 'required')}
              <input className={styles.input} type="date" aria-required="true" value={inputs.date}
                onChange={event => onDateInputChange(event.target.value)} />
            </WizardField>
            <WizardField label={timeLabel} className={styles.field}>
              {renderFieldMeta(timeLabel, 'required')}
              <input className={styles.input} type="time" aria-required="true" value={inputs.time}
                onChange={event => onTimeInputChange(event.target.value)} />
            </WizardField>
          </div>
          {currentWeddingSummary && <p className={blockStyles.description}>{currentWeddingSummary}</p>}
        </section>
      )}
      {mode !== 'primary' && (isWedding ? details : (
        <details className={blockStyles.optional}>
          <summary className={blockStyles.summary}>
            {isOpening ? '영업시간·예약 안내' : '본식 상세·피로연 안내'}
            <span className={blockStyles.badge}>선택</span>
            <span className={blockStyles.summaryText}>{detailSummary || '필요한 경우에만 입력해 주세요'}</span>
          </summary>
          <div className={blockStyles.body}>{details}</div>
        </details>
      ))}
    </div>
  );
}
