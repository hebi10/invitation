import { useId, useRef, useState, type ReactNode } from 'react';
import { isValidPhone } from '@/contracts/weddingContact';
import type { BankAccount, PersonInfo } from '@/types/invitationPage';
import { createEmptyAccount } from './pageWizardEditorUtils';

import styles from './pageWizardEditorPanels.module.css';

const MAX_REPEATABLE_ITEMS = 3;

function RepeatableEditor({ title, summary, initiallyOpen, flat, children }: {
  title: string;
  summary: string;
  initiallyOpen: boolean;
  flat?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  if (flat) {
    return <div className={styles.repeatableRow} role="group" aria-label={title}>{children}</div>;
  }

  return (
    <details className={styles.repeatableCard} open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={styles.repeatableSummary}>
        <span className={styles.repeatableTitle}>{title}</span>
        <span className={styles.repeatableDescription}>{summary}</span>
        <span className={styles.disclosureAction}>{open ? '접기' : '수정'}</span>
      </summary>
      <div className={styles.repeatableBody}>{children}</div>
    </details>
  );
}

type PersonRole = 'groom' | 'bride';
type ParentRole = 'father' | 'mother';
type GuideItem = {
  title: string;
  content: string;
};

interface PersonEditorCardProps {
  role: PersonRole;
  label: string;
  person: PersonInfo;
  disabled: boolean;
  nameReadOnly?: boolean;
  initiallyOpen?: boolean;
  visible?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
  onPersonFieldChange: (
    role: PersonRole,
    field: 'name' | 'order' | 'phone',
    value: string
  ) => void;
  onParentFieldChange: (
    role: PersonRole,
    parentRole: ParentRole,
    field: 'relation' | 'name' | 'phone',
    value: string
  ) => void;
}

interface GuideSectionPanelProps {
  flat?: boolean;
  renderContentActions?: (item: GuideItem, index: number, focus: () => void) => ReactNode;
  kind: 'venueGuide' | 'wreathGuide';
  title: string;
  description: string;
  items: GuideItem[];
  disabled: boolean;
  onAdd: (kind: 'venueGuide' | 'wreathGuide') => void;
  onRemove: (kind: 'venueGuide' | 'wreathGuide', index: number) => void;
  onChange: (
    kind: 'venueGuide' | 'wreathGuide',
    index: number,
    field: 'title' | 'content',
    value: string
  ) => void;
}

interface AccountSectionPanelProps {
  kind: 'groomAccounts' | 'brideAccounts';
  showFirstRow?: boolean;
  title: string;
  description: string;
  accounts: BankAccount[];
  disabled: boolean;
  onAdd: (kind: 'groomAccounts' | 'brideAccounts') => void;
  onRemove: (kind: 'groomAccounts' | 'brideAccounts', index: number) => void;
  onChange: (
    kind: 'groomAccounts' | 'brideAccounts',
    index: number,
    field: keyof BankAccount,
    value: string
  ) => void;
}

function renderFieldMeta(
  label: string,
  requirement: 'required' | 'optional'
) {
  return (
    <span className={styles.labelRow}>
      <span className={styles.label}>{label}</span>
      {requirement === 'required' && <span className={styles.fieldBadgeRequired}>필수</span>}
    </span>
  );
}

export function VisibilitySwitch({ label, checked, disabled, onChange }: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked}
      className={styles.visibilitySwitch} disabled={disabled} onClick={() => onChange(!checked)}>
      <span aria-hidden="true">{checked ? '표시' : '숨김'}</span>
      <span className={styles.switchTrack} aria-hidden="true" />
    </button>
  );
}

export function PersonEditorCard({
  role,
  label,
  person,
  disabled,
  nameReadOnly = false,
  initiallyOpen = false,
  visible = true,
  onVisibilityChange,
  onPersonFieldChange,
  onParentFieldChange,
}: PersonEditorCardProps) {
  const id = useId();
  const side = role === 'groom' ? '신랑' : '신부';
  const familyNames = [person.father?.name, person.mother?.name].filter(Boolean).join(' · ');
  const familySummary = [person.order, familyNames, person.phone?.trim() ? '연락처 입력됨' : '']
    .filter(Boolean).join(' · ');
  const hasPhoneError = visible && [person, person.father, person.mother].some(member => !isValidPhone(member?.phone));
  const [open, setOpen] = useState(hasPhoneError || (visible && initiallyOpen));

  const personFields = (
    <div className={styles.personFields}>
      {!nameReadOnly && (
        <label className={styles.field}>
          {renderFieldMeta('이름', 'required')}
          <input className={styles.input} value={person.name ?? ''}
            placeholder={role === 'groom' ? '예: 김신랑' : '예: 한신부'}
            onChange={event => onPersonFieldChange(role, 'name', event.target.value)}
            disabled={disabled} />
        </label>
      )}
      <label className={styles.field}>
        {renderFieldMeta('호칭', 'optional')}
        <input className={styles.input} value={person.order ?? ''}
          placeholder={role === 'groom' ? '예: 장남' : '예: 장녀'}
          onChange={event => onPersonFieldChange(role, 'order', event.target.value)}
          disabled={disabled} />
      </label>
      <label className={styles.field}>
        {renderFieldMeta(nameReadOnly ? side + ' 연락처' : '연락처', 'optional')}
        <input className={styles.input} type="tel" inputMode="tel" autoComplete="tel"
          value={person.phone ?? ''} placeholder="예: 010-1234-5678"
          aria-invalid={(visible && !isValidPhone(person.phone)) || undefined}
          onChange={event => onPersonFieldChange(role, 'phone', event.target.value)}
          disabled={disabled} />
      </label>
    </div>
  );

  const parents = (
    <div className={styles.parentGrid}>
      {(['father', 'mother'] as const).map(parentRole => {
        const parent = person[parentRole];
        const father = parentRole === 'father';
        return (
          <div key={parentRole} className={styles.nestedCard} role="group"
            aria-label={side + (father ? '측 아버님' : '측 어머님')}>
            <h4 className={styles.nestedCardTitle}>{father ? '아버님 정보' : '어머님 정보'}</h4>
            <div className={styles.personFields}>
              <label className={`${styles.field} ${styles.relationField}`}>
                {renderFieldMeta('관계', 'optional')}
                <input className={styles.input} value={parent?.relation ?? ''}
                  placeholder={father ? '예: 아버지' : '예: 어머니'}
                  onChange={event => onParentFieldChange(role, parentRole, 'relation', event.target.value)}
                  disabled={disabled} />
              </label>
              <label className={`${styles.field} ${styles.nameField}`}>
                {renderFieldMeta('이름', 'optional')}
                <input className={styles.input} value={parent?.name ?? ''}
                  placeholder={father ? '예: 김민수' : '예: 이정희'}
                  onChange={event => onParentFieldChange(role, parentRole, 'name', event.target.value)}
                  disabled={disabled} />
              </label>
              <label className={`${styles.field} ${styles.phoneField}`}>
                {renderFieldMeta('연락처', 'optional')}
                <input className={styles.input} type="tel" inputMode="tel"
                  value={parent?.phone ?? ''} placeholder="예: 010-1234-5678"
                  aria-invalid={(visible && !isValidPhone(parent?.phone)) || undefined}
                  onChange={event => onParentFieldChange(role, parentRole, 'phone', event.target.value)}
                  disabled={disabled} />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );

  if (!nameReadOnly) {
    return (
      <div className={`${styles.subCard} ${styles.personCard}`} data-preview-step="family">
        <div className={styles.subCardHeader}>
          <div>
            <h3 className={styles.subCardTitle}>{label}</h3>
            <p className={styles.subCardDescription}>이름을 입력해 주세요. 연락처는 공개할 때만 입력해 주세요.</p>
          </div>
          <button type="button" className={styles.familyToggle} aria-expanded={open}
            aria-controls={id} onClick={() => setOpen(!open)}>
            {open ? '부모님 정보 접기' : '부모님 정보 보기'}
          </button>
        </div>
        {personFields}
        <div id={id} hidden={!open}>
          <p className={styles.familyHint}>표시하지 않을 분의 관계·이름·연락처는 모두 비워 주세요.</p>
          {parents}
        </div>
      </div>
    );
  }

  return (
    <section className={styles.familyDisclosure} data-preview-step="family" aria-label={side + '측 가족 정보'}>
      <div className={styles.visibilityRow}>
        <button type="button" className={styles.familyDisclosureSummary}
          aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} disabled={disabled}>
          <span>{side}측 가족 정보</span>
          <span className={styles.disclosureAction}>{open ? '접기' : '펼치기'}</span>
          {familySummary && <span className={styles.familyDisclosureDescription}>{familySummary}</span>}
        </button>
        {onVisibilityChange && (
          <VisibilitySwitch label={side + '측 가족 정보 표시'} checked={visible} disabled={disabled}
            onChange={value => {
              onVisibilityChange(value);
              setOpen(value);
            }} />
        )}
      </div>
      <div id={id} hidden={!open}>
        <div className={styles.familyBody}>
          {personFields}
          {parents}
        </div>
      </div>
    </section>
  );
}

export function GuideSectionPanel({
  flat = false,
  renderContentActions,
  kind,
  title,
  description,
  items,
  disabled,
  onAdd,
  onRemove,
  onChange,
}: GuideSectionPanelProps) {
  const canAdd = !disabled && items.length < MAX_REPEATABLE_ITEMS;
  const contentFields = useRef<Array<HTMLTextAreaElement | null>>([]);

  return (
    <section className={styles.section}>
      <div className={styles.sectionHeader}>
        <div>
          <div className={styles.sectionTitleRow}>
            <h2 className={styles.sectionTitle}>{title}</h2>
          </div>
          <p className={styles.sectionDescription}>{description}</p>
          {!flat && <p className={styles.countText}>현재 {items.length} / {MAX_REPEATABLE_ITEMS}개</p>}
        </div>
        <button
          type="button"
          className={`${styles.ghostButton} ${styles.panelHeaderButton}`}
          onClick={() => onAdd(kind)}
          disabled={!canAdd}
        >
          항목 추가{flat ? ` (${items.length}/${MAX_REPEATABLE_ITEMS})` : ''}
        </button>
      </div>

      <div className={styles.stackColumn}>
        {items.length > 0 ? (
          items.map((item, index) => (
            <RepeatableEditor key={`${kind}-${index}`}
              flat={flat}
              title={item.title.trim() || `안내 항목 ${index + 1}`}
              summary={item.content.trim() || '제목과 안내 내용을 입력해 주세요.'}
              initiallyOpen={!item.title.trim() && !item.content.trim()}>
              <div className={styles.subCardHeader}>
                <h3 className={styles.subCardTitle}>안내 항목 {index + 1}</h3>
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => onRemove(kind, index)}
                  disabled={disabled}
                >
                  삭제
                </button>
              </div>

              <div className={styles.fieldGrid}>
                <label className={styles.field}>
                  {renderFieldMeta('제목', 'optional')}
                  <input
                    className={styles.input}
                    value={item.title}
                    placeholder={flat && kind === 'wreathGuide' ? '예: 화환 배송지' : '예: 방문 안내'}
                    onChange={(event) =>
                      onChange(kind, index, 'title', event.target.value)
                    }
                    disabled={disabled}
                  />
                </label>

                {renderContentActions && (
                  <div className={styles.fieldWide}>
                    {renderContentActions(item, index, () => contentFields.current[index]?.focus())}
                  </div>
                )}
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  {renderFieldMeta('내용', 'optional')}
                  <textarea
                    ref={element => { contentFields.current[index] = element; }}
                    className={styles.textarea}
                    value={item.content}
                    placeholder={flat && kind === 'wreathGuide' ? '예: 1층 로비로 보내 주세요.' : '예: 2번 출구에서 도보 5분입니다.'}
                    onChange={(event) =>
                      onChange(kind, index, 'content', event.target.value)
                    }
                    disabled={disabled}
                  />
                </label>
              </div>
            </RepeatableEditor>
          ))
        ) : (
          !flat && <div className={styles.emptyCard}>등록된 안내 항목이 없습니다.</div>
        )}
      </div>
    </section>
  );
}

export function AccountSectionPanel({
  kind,
  showFirstRow,
  title,
  description,
  accounts,
  disabled,
  onAdd,
  onRemove,
  onChange,
}: AccountSectionPanelProps) {
  const canAdd = !disabled && accounts.length < MAX_REPEATABLE_ITEMS;
  const placeholder = showFirstRow && accounts.length === 0;
  const rows = placeholder ? [createEmptyAccount()] : accounts;
  const holder = kind === 'groomAccounts' ? '예: 김신랑' : '예: 한신부';
  return (
    <section className={styles.subCard} aria-label={title}>
      <div className={showFirstRow ? styles.visibilityRow : styles.subCardHeader}>
        <div>
          <h3 className={styles.subCardTitle}>{title}</h3>
          {!showFirstRow && (
            <>
              <p className={styles.subCardDescription}>{description}</p>
              <p className={styles.countText}>현재 {accounts.length} / {MAX_REPEATABLE_ITEMS}개</p>
            </>
          )}
        </div>
        <button type="button" className={styles.ghostButton}
          onClick={() => onAdd(kind)} disabled={!canAdd || placeholder}
          aria-label={title + ' 추가'}>
          {showFirstRow
            ? `계좌 추가 (${accounts.length}/${MAX_REPEATABLE_ITEMS})`
            : accounts.length > 0 ? '부모님 계좌 추가하기' : '계좌 추가하기'}
        </button>
      </div>

      <div className={styles.stackColumn}>
        {rows.length > 0 ? rows.map((account, index) => {
          const started = [account.bank, account.accountNumber, account.accountHolder].some(value => value.trim());
          const requirement = !showFirstRow && !placeholder ? 'required' : 'optional';
          return (
            <RepeatableEditor key={`${kind}-${index}`} flat={showFirstRow}
              title={[account.accountHolder, account.bank].filter(Boolean).join(' · ') || `계좌 ${index + 1}`}
              summary={account.accountNumber || '은행명, 계좌번호, 예금주를 입력해 주세요.'}
              initiallyOpen={!account.bank.trim() || !account.accountNumber.trim() || !account.accountHolder.trim()}>
              <div className={showFirstRow ? styles.accountFields : styles.fieldGrid}>
                <label className={styles.field}>
                  {renderFieldMeta('은행명', requirement)}
                  <input className={styles.input}
                    value={account.bank} placeholder="예: 국민은행"
                    aria-required={started || undefined}
                    aria-invalid={(started && !account.bank.trim()) || undefined}
                    onChange={event => onChange(kind, index, 'bank', event.target.value)}
                    disabled={disabled} />
                </label>
                <label className={styles.field}>
                  {renderFieldMeta('계좌번호', requirement)}
                  <input className={styles.input} inputMode="numeric"
                    value={account.accountNumber} placeholder="예: 123456-78-901234"
                    aria-required={started || undefined}
                    aria-invalid={(started && !account.accountNumber.trim()) || undefined}
                    onChange={event => onChange(kind, index, 'accountNumber', event.target.value)}
                    disabled={disabled} />
                </label>
                <label className={styles.field}>
                  {renderFieldMeta('예금주', requirement)}
                  <input className={styles.input}
                    value={account.accountHolder} placeholder={showFirstRow ? holder : '예: 김민수'}
                    aria-required={started || undefined}
                    aria-invalid={(started && !account.accountHolder.trim()) || undefined}
                    onChange={event => onChange(kind, index, 'accountHolder', event.target.value)}
                    disabled={disabled} />
                </label>
              </div>
              {!placeholder && (
                <button type="button" className={styles.textButton}
                  aria-label={`${title} ${index + 1}번째 항목 삭제하기`}
                  onClick={() => onRemove(kind, index)} disabled={disabled}>
                  {showFirstRow ? '계좌 삭제' : '항목 삭제하기'}
                </button>
              )}
            </RepeatableEditor>
          );
        }) : <div className={styles.emptyCard}>등록된 계좌가 없습니다.</div>}
      </div>
    </section>
  );
}
