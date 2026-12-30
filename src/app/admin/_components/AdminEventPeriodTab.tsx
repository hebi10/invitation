'use client';

import { useRef, useState } from 'react';
import { getAdminSettingsSnapshot, type AdminEventSettings } from '@/lib/adminEventSettings';
import type { InvitationPageSummary } from '@/services/invitationPageService';

import { validateAdminEventPeriodInput } from './adminEventWorkspaceModel';
import { useAdminWorkGuard } from './AdminWorkGuard';
import styles from '../page.module.css';
import detail from './AdminEventDetailPage.module.css';

interface AdminEventPeriodTabProps {
  page: InvitationPageSummary;
  readOnly: boolean;
  requiresReviewPreview: boolean;
  publicationOnly?: boolean;
  onSave: (page: InvitationPageSummary, published: boolean, settings?: AdminEventSettings) => Promise<boolean>;
}

function toDateInputValue(value: Date | null) {
  if (!value || Number.isNaN(value.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(value);
}

function readSettings(page: InvitationPageSummary) {
  return {
    published: page.published,
    enabled: page.displayPeriodEnabled,
    startDate: toDateInputValue(page.displayPeriodStart),
    endDate: toDateInputValue(page.displayPeriodEnd),
  };
}

type Values = ReturnType<typeof readSettings>;
type Draft = { source: InvitationPageSummary; values: Values };

function periodChanged(before: Values, after: Values) {
  return before.enabled !== after.enabled ||
    (after.enabled && (before.startDate !== after.startDate || before.endDate !== after.endDate));
}

function getSettings(source: InvitationPageSummary, values: Values): AdminEventSettings {
  const expected = getAdminSettingsSnapshot(source);
  const before = readSettings(source);
  if (!periodChanged(before, values)) return { expected, period: null };
  if (!values.enabled) return { expected, period: { enabled: false, startAt: null, endAt: null } };
  return {
    expected,
    period: {
      enabled: true,
      startAt: before.enabled && values.startDate === before.startDate
        ? expected.startAt : new Date(`${values.startDate}T00:00:00+09:00`).getTime(),
      endAt: before.enabled && values.endDate === before.endDate
        ? expected.endAt : new Date(`${values.endDate}T23:59:59+09:00`).getTime(),
    },
  };
}

export default function AdminEventPeriodTab({
  page, readOnly, requiresReviewPreview, publicationOnly = false, onSave,
}: AdminEventPeriodTabProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const saveInProgress = useRef(false);
  // A background refetch must not silently rebase edits onto another administrator's changes.
  const source = draft?.source ?? page;
  const before = readSettings(source);
  const values = draft?.values ?? before;
  const { enabled, published, startDate, endDate } = values;
  const dirty = draft !== null;
  const awaitingRequest = page.salesIssued && !page.published && page.publicationReview?.status !== 'pending';
  const cannotPublish = requiresReviewPreview || awaitingRequest;
  const conflict = dirty && (
    source.slug !== page.slug || source.contentVersion !== page.contentVersion ||
    source.publicationReview?.requestedAt !== page.publicationReview?.requestedAt ||
    source.publicationReview?.status !== page.publicationReview?.status ||
    source.published !== page.published || source.displayPeriodEnabled !== page.displayPeriodEnabled ||
    source.displayPeriodStart?.getTime() !== page.displayPeriodStart?.getTime() ||
    source.displayPeriodEnd?.getTime() !== page.displayPeriodEnd?.getTime()
  );
  const locked = readOnly || saving || conflict;
  const change = (patch: Partial<Values>) => {
    const next = { ...values, ...patch };
    setError('');
    setDraft(next.published !== before.published || periodChanged(before, next) ? { source, values: next } : null);
  };
  const cancelChanges = () => { setDraft(null); setError(''); };

  const saveChanges = async (): Promise<boolean> => {
    if (locked || saveInProgress.current || (published && cannotPublish)) return false;
    if (!dirty) return true;
    if (!publicationOnly && (periodChanged(before, values) || published)) {
      const validationError = validateAdminEventPeriodInput({ enabled, startDate, endDate });
      if (validationError) {
        setError(validationError);
        return false;
      }
    }
    saveInProgress.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = await onSave(source, published, publicationOnly ? undefined : getSettings(source, values));
      if (saved) cancelChanges();
      return saved;
    } catch {
      setError('설정을 저장하지 못했습니다. 다시 시도해 주세요.');
      return false;
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  useAdminWorkGuard({ dirty, busy: saving, save: saveChanges });

  return (
    <form className={styles.eventManagementForm} onSubmit={(event) => { event.preventDefault(); void saveChanges(); }}>
      <p id="admin-settings-help" className={detail.help}>
        선택한 내용은 즉시 적용되지 않습니다. ‘설정 저장’을 누르면 {publicationOnly ? '공개 여부가 변경됩니다.' : '공개 여부와 노출 기간이 함께 변경됩니다.'}
      </p>
      <fieldset className={detail.publication} aria-label={`${page.displayName} 공개 설정`} aria-describedby="admin-settings-help">
        <legend>{publicationOnly ? '공개 상태' : '1. 공개 상태'}</legend>
        <div>
          {[true, false].map((choice) => (
            <label key={String(choice)} data-selected={published === choice}>
              <input type="radio" name="published" checked={published === choice}
                disabled={locked || (choice && cannotPublish)} onChange={() => change({ published: choice })} />
              <span>
                <strong>{choice ? '공개' : '비공개'}</strong>
                <small>{choice
                  ? enabled ? '설정한 노출 기간에 하객이 링크를 열 수 있습니다.' : '하객이 링크를 열 수 있습니다.'
                  : '저장하면 하객의 접근이 차단됩니다.'}</small>
              </span>
            </label>
          ))}
        </div>
        {awaitingRequest ? (
          <p className={detail.help}>고객이 최신 내용으로 검토를 요청하면 공개할 수 있습니다.</p>
        ) : requiresReviewPreview ? <p className={detail.help}>최신 내용을 하객 화면에서 미리 본 뒤 공개해 주세요.</p> : null}
      </fieldset>
      {!publicationOnly ? <>
        <h3 className={detail.periodHeading}>2. 노출 기간</h3>
        <label className={styles.eventManagementToggle}>
          <input type="checkbox" checked={enabled} disabled={locked} onChange={(event) => change({ enabled: event.target.checked })} />
          <span>노출 기간 제한 사용</span>
        </label>
        {enabled ? (
          <div className={styles.eventManagementFieldGrid}>
            <label className="admin-field">
              <span className="admin-field-label">시작일</span>
              <input className="admin-input" type="date" value={startDate} disabled={locked}
                onChange={(event) => change({ startDate: event.target.value })} />
            </label>
            <label className="admin-field">
              <span className="admin-field-label">종료일</span>
              <input className="admin-input" type="date" value={endDate} disabled={locked}
                onChange={(event) => change({ endDate: event.target.value })} />
            </label>
          </div>
        ) : null}
        <p className={detail.help}>{!published ? '비공개 상태에서는 노출 기간을 설정해도 하객에게 보이지 않습니다.' :
          enabled ? '변경한 날짜는 한국 시간 기준 시작일 00:00부터 종료일 23:59:59까지 적용됩니다.' : '기간 제한 없이 하객에게 공개됩니다.'}</p>
      </> : null}
      {conflict && !saving ? <p className={styles.eventManagementError} role="alert">다른 곳에서 변경된 내용이 있습니다. ‘되돌리기’로 최신 설정을 확인한 뒤 다시 수정해 주세요.</p> : null}
      {error ? <p className={styles.eventManagementError} role="alert">{error}</p> : null}
      <div className={styles.eventManagementActions}>
        <button type="button" className="admin-button admin-button-secondary" onClick={cancelChanges} disabled={saving || !dirty}>
          되돌리기
        </button>
        <button type="submit" className="admin-button admin-button-primary"
          disabled={locked || !dirty || (published && cannotPublish)}>
          {saving ? '저장 중' : '설정 저장'}
        </button>
      </div>
    </form>
  );
}
