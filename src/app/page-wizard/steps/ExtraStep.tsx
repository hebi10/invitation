import {
  AccountSectionPanel,
  GuideSectionPanel,
  VisibilitySwitch,
} from '@/app/page-wizard/pageWizardEditorPanels';

import { weddingSectionVisibility } from '@/lib/weddingSectionVisibility';
import { WeddingGuideEditor } from './WeddingGuideEditor';
import TemplateChoiceGroup from '../TemplateChoiceGroup';
import styles from '../page.module.css';
import panelStyles from '../pageWizardEditorPanels.module.css';
import blockStyles from './WizardVenueBlocks.module.css';
import { renderFieldMeta, type ExtraStepProps } from '../pageWizardShared';

const GIFT_MESSAGE_TEMPLATES = [
  {
    label: '기본 안내',
    value:
      '참석이 어려우신 분들을 위해 계좌번호를 함께 안내드립니다.\n전해 주시는 마음에 깊이 감사드립니다.',
  },
  {
    label: '마음만으로도',
    value:
      '축하해 주시는 따뜻한 마음만으로도 큰 기쁨입니다.\n필요하신 분들을 위해 계좌번호를 함께 남깁니다.',
  },
  {
    label: '정중한 안내',
    value:
      '멀리서도 축복해 주시는 소중한 마음에 감사드립니다.\n전해 주시는 마음은 감사히 받겠습니다.',
  },
] as const;

type GuideTab = 'parking' | 'wreath';

function SectionSwitch({ label, checked, onChange }: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={panelStyles.visibilityRow}>
      <h3 className={panelStyles.subCardTitle}>{label}</h3>
      <VisibilitySwitch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

function WeddingGuides({ formState, updateForm, guideTab }: Pick<ExtraStepProps, 'formState' | 'updateForm'> & {
  guideTab?: GuideTab;
}) {
  const { wreath } = weddingSectionVisibility(formState);
  return (
    <div className={blockStyles.stack} data-preview-step="guide">
      {guideTab !== 'wreath' && (
        <section className={blockStyles.block} aria-label="주차·교통">
          <label className={styles.field}>
            {renderFieldMeta('오시는 길 안내 문구', 'optional')}
            <textarea className={`${styles.textarea} ${blockStyles.shortText}`} rows={2}
              value={formState.pageData?.mapDescription ?? ''}
              placeholder="예: 2번 출구에서 직진하면 오른쪽에 예식장이 보입니다."
              onChange={event => {
                const value = event.target.value;
                updateForm(draft => {
                  draft.pageData ??= {};
                  draft.pageData.mapDescription = value;
                });
              }} />
          </label>
          <WeddingGuideEditor kind="venueGuide" items={formState.pageData?.venueGuide ?? []}
            onChange={rows => updateForm(draft => {
              draft.pageData ??= {};
              draft.pageData.venueGuide = rows;
            })} />
        </section>
      )}
      {guideTab !== 'parking' && (
        <section className={blockStyles.block} aria-label="화환 안내" data-preview-step="wreath">
          <SectionSwitch label="화환 안내 표시" checked={wreath}
            onChange={value => updateForm(draft => {
              draft.pageData ??= {};
              draft.pageData.showWreathGuide = value;
            })} />
          {wreath ? (
            <WeddingGuideEditor kind="wreathGuide" items={formState.pageData?.wreathGuide ?? []}
              onChange={rows => updateForm(draft => {
                draft.pageData ??= {};
                draft.pageData.wreathGuide = rows;
              })} />
          ) : (
            <p className={blockStyles.description}>저장하면 하객에게 화환 안내를 숨깁니다. 입력한 내용은 유지됩니다.</p>
          )}
        </section>
      )}
    </div>
  );
}

export default function ExtraStep({
  mode = 'all',
  guideTab,
  formState,
  updateForm,
  onAccountAdd,
  onAccountRemove,
  onAccountChange,
  onGuideAdd,
  onGuideRemove,
  onGuideChange,
}: ExtraStepProps & { mode?: 'all' | 'accounts' | 'guides'; guideTab?: GuideTab }) {
  const giftMessage = formState.pageData?.giftInfo?.message ?? '';
  const isFirstBirthday = formState.eventType === 'first-birthday';
  const isWedding = formState.eventType === 'wedding';
  const showAccounts = !isWedding || weddingSectionVisibility(formState).accounts;
  const setGiftMessage = (value: string) => updateForm(draft => {
    draft.pageData ??= {};
    draft.pageData.giftInfo ??= {};
    draft.pageData.giftInfo.message = value;
  });

  if (formState.eventType === 'opening') {
    return (
      <div className={styles.fieldGrid}>
        <section className={blockStyles.stack}>
          <details className={blockStyles.optional}>
          <summary className={blockStyles.summary}>
            브랜드 소개 <span className={blockStyles.badge}>선택</span>
            <span className={blockStyles.summaryText}>{(formState.pageData?.venueGuide ?? []).length ? `${(formState.pageData?.venueGuide ?? []).length}개 안내 · 열어서 확인 및 수정` : '필요한 안내만 추가해 주세요'}</span>
          </summary>
          <div className={blockStyles.body}>
          <GuideSectionPanel
            kind="venueGuide"
            title="브랜드 소개"
            description="대표 메뉴, 서비스, 공간 콘셉트처럼 매장을 소개할 내용을 적습니다."
            items={formState.pageData?.venueGuide ?? []}
            disabled={false}
            onAdd={onGuideAdd}
            onRemove={onGuideRemove}
            onChange={onGuideChange}
          />
          </div>
        </details>
          <details className={blockStyles.optional}>
          <summary className={blockStyles.summary}>
            오픈 기념 혜택 <span className={blockStyles.badge}>선택</span>
            <span className={blockStyles.summaryText}>{(formState.pageData?.wreathGuide ?? []).length ? `${(formState.pageData?.wreathGuide ?? []).length}개 안내 · 열어서 확인 및 수정` : '필요한 안내만 추가해 주세요'}</span>
          </summary>
          <div className={blockStyles.body}>
          <GuideSectionPanel
            kind="wreathGuide"
            title="오픈 기념 혜택"
            description="할인율, 선착순 혜택, 이벤트 안내를 입력합니다."
            items={formState.pageData?.wreathGuide ?? []}
            disabled={false}
            onAdd={onGuideAdd}
            onRemove={onGuideRemove}
            onChange={onGuideChange}
          />
          </div>
        </details>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.fieldGrid}>
      {mode !== 'guides' && isWedding && (
        <SectionSwitch label="계좌번호(마음 전하실 곳) 표시" checked={showAccounts}
          onChange={value => updateForm(draft => {
            draft.pageData ??= {};
            draft.pageData.showAccounts = value;
          })} />
      )}
      {mode !== 'guides' && !showAccounts && (
        <p className={blockStyles.description}>저장하면 하객에게 계좌번호와 안내 문구를 숨깁니다. 입력한 내용은 유지됩니다.</p>
      )}
      {mode !== 'guides' && showAccounts && (
        <>
          <p className={blockStyles.description}>
            등록할 계좌의 은행명·계좌번호·예금주를 모두 입력해 주세요. 계좌번호 앞자리 0도 그대로 적어 주세요.
          </p>
          <div className={panelStyles.accountSections}>
            {(['groomAccounts', 'brideAccounts'] as const).map(kind => (
              <AccountSectionPanel
                key={kind}
                kind={kind}
                showFirstRow={isWedding}
                title={kind === 'groomAccounts'
                  ? (isFirstBirthday ? '아빠 계좌' : '신랑측 계좌')
                  : (isFirstBirthday ? '엄마 계좌' : '신부측 계좌')}
                description="최대 3개까지 등록할 수 있습니다."
                accounts={formState.pageData?.giftInfo?.[kind] ?? []}
                disabled={false}
                onAdd={onAccountAdd}
                onRemove={onAccountRemove}
                onChange={onAccountChange}
              />
            ))}
          </div>
          <details className={blockStyles.optional}>
            <summary className={blockStyles.summary}>
              {isFirstBirthday ? '마음 전하기 안내 문구' : '축의금 안내 문구'}
              <span className={blockStyles.summaryText}>{giftMessage.trim() || '계좌 앞에 보여줄 문구를 추가할 수 있습니다'}</span>
            </summary>
            <div className={blockStyles.body}>
              <label className={styles.field}>
                {renderFieldMeta(isFirstBirthday ? '마음 전하기 안내 문구' : '축의금 안내 문구', 'optional')}
                <textarea className={styles.textarea} value={giftMessage}
                  placeholder="예: 전해 주시는 마음에 깊이 감사드립니다."
                  onChange={event => setGiftMessage(event.target.value)} />
              </label>
              <TemplateChoiceGroup
                labelId="gift-message-template-title"
                title={isFirstBirthday ? '마음 전하기 템플릿' : '축의금 안내 템플릿'}
                description="문구를 미리 확인한 뒤 적용해 주세요."
                templates={GIFT_MESSAGE_TEMPLATES}
                value={giftMessage}
                onSelect={setGiftMessage}
              />
            </div>
          </details>
        </>
      )}
      {mode !== 'accounts' && isWedding && (
        <WeddingGuides formState={formState} updateForm={updateForm} guideTab={guideTab} />
      )}
      {mode !== 'accounts' && !isWedding ? <section className={blockStyles.stack} aria-label="교통 및 추가 안내" data-preview-step="guide">
        <details className={blockStyles.optional}>
          <summary className={blockStyles.summary}>
            교통 · 방문 안내 <span className={blockStyles.badge}>선택</span>
            <span className={blockStyles.summaryText}>{(formState.pageData?.venueGuide ?? []).length ? `${(formState.pageData?.venueGuide ?? []).length}개 안내 · 열어서 확인 및 수정` : '필요한 안내만 추가해 주세요'}</span>
          </summary>
          <div className={blockStyles.body}>
            <GuideSectionPanel
              kind="venueGuide"
              title="교통 · 방문 안내"
              description="주차, 대중교통, 건물 위치처럼 손님 안내에 필요한 내용을 적습니다."
              items={formState.pageData?.venueGuide ?? []}
              disabled={false}
              onAdd={onGuideAdd}
              onRemove={onGuideRemove}
              onChange={onGuideChange}
            />
          </div>
        </details>
        <details className={blockStyles.optional}>
          <summary className={blockStyles.summary}>
            {isFirstBirthday ? '추가 안내' : '화환 안내'} <span className={blockStyles.badge}>선택</span>
            <span className={blockStyles.summaryText}>{(formState.pageData?.wreathGuide ?? []).length ? `${(formState.pageData?.wreathGuide ?? []).length}개 안내 · 열어서 확인 및 수정` : '필요한 안내만 추가해 주세요'}</span>
          </summary>
          <div className={blockStyles.body}>
            <GuideSectionPanel
              kind="wreathGuide"
              title={isFirstBirthday ? '추가 안내' : '화환 안내'}
              description={
                isFirstBirthday
                  ? '답례품, 포토테이블, 식사 안내처럼 손님에게 필요한 내용을 적습니다.'
                  : '화환 전달 관련 안내를 선택적으로 입력합니다.'
              }
              items={formState.pageData?.wreathGuide ?? []}
              disabled={false}
              onAdd={onGuideAdd}
              onRemove={onGuideRemove}
              onChange={onGuideChange}
            />
          </div>
        </details>
      </section> : null}
    </div>
  );
}
