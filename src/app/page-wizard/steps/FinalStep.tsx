import { createContext, useContext, useId, useRef, useState, type ReactNode } from 'react';

import styles from '../page.module.css';
import { renderFieldMeta, type FinalStepProps } from '../pageWizardShared';
import finalStyles from './FinalStep.module.css';
import ShareCardPreview from './ShareCardPreview';

type ReviewTab = 'review' | 'sharing';
const ReviewContext = createContext<{ id: string; active: ReviewTab } | null>(null);

export function FinalReviewTabs({
  review,
  children,
  onTabChange,
  publicationMessage,
  disabled = false,
}: {
  review: ReactNode;
  children: ReactNode;
  onTabChange: (tab: ReviewTab) => void;
  publicationMessage?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [active, setActive] = useState<ReviewTab>('review');
  const buttons = useRef<Partial<Record<ReviewTab, HTMLButtonElement | null>>>({});
  const select = (tab: ReviewTab) => {
    if (disabled) return;
    setActive(tab);
    onTabChange(tab);
  };

  return (
    <div className={finalStyles.review}>
      <div className={finalStyles.tabs} role="tablist" aria-label="최종 확인">
        {(['review', 'sharing'] as const).map(tab => (
          <button
            key={tab}
            ref={button => { buttons.current[tab] = button; }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab}`}
            aria-controls={`${id}-${tab}`}
            aria-selected={active === tab}
            tabIndex={active === tab ? 0 : -1}
            disabled={disabled}
            onClick={() => select(tab)}
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? 'review' : event.key === 'End' ? 'sharing'
                : tab === 'review' ? 'sharing' : 'review';
              select(next);
              buttons.current[next]?.focus();
            }}
          >
            {tab === 'review' ? '입력 내용 검수' : '공유 카드 설정'}
          </button>
        ))}
      </div>
      {publicationMessage && <p className={finalStyles.publishHint}>{publicationMessage}</p>}
      <div role="tabpanel" id={`${id}-review`} aria-labelledby={`${id}-tab-review`} hidden={active !== 'review'} tabIndex={0}>
        {review}
      </div>
      {/* 공유 탭을 닫아도 파일 입력과 사진 선택은 유지하고 공개 권한은 탭과 분리한다. */}
      <ReviewContext.Provider value={{ id, active }}>{children}</ReviewContext.Provider>
    </div>
  );
}

export default function FinalStep({
  formState,
  previewFormState,
  updateForm,
  published,
  setPublished,
  canManagePublication = false,
  resolveImageDisplayUrl,
  protectedMediaLoading,
  children,
}: FinalStepProps & {
  children?: ReactNode;
  resolveImageDisplayUrl?: (url: string) => string;
  protectedMediaLoading?: boolean;
}) {
  const tabs = useContext(ReviewContext);
  const { metadata } = formState;
  const preview = previewFormState.metadata;
  const hasDistinctCopy = preview.openGraph.title !== preview.title || preview.openGraph.description !== preview.description;
  const changeCopy = (field: 'title' | 'description', value: string) => {
    updateForm(draft => {
      draft.metadata[field] = value;
      draft.metadata.openGraph[field] = value;
      draft.metadata.twitter[field] = value;
    });
  };
  const copyHint = (formState.eventType ?? 'wedding') === 'wedding' ? (
    <p className={finalStyles.help}>공유 제목을 비우면 청첩장 제목을 사용합니다. 공유 설명은 소개 글을 사용하고, 소개 글도 없으면 두 분 이름으로 초대 문구를 만듭니다.</p>
  ) : null;
  const fields = (
    <div className={tabs ? finalStyles.shareFields : styles.fieldGrid}>
      <label className={tabs ? finalStyles.field : styles.field}>
        {tabs ? '공유 제목' : renderFieldMeta('공유 제목', 'optional', '카카오톡 등으로 링크를 보낼 때 표시되는 제목입니다.')}
        <input
          className={tabs ? undefined : styles.input}
          value={(tabs && metadata.openGraph.title) || metadata.title}
          placeholder={(tabs && preview.openGraph.title) || preview.title}
          onChange={event => changeCopy('title', event.target.value)}
        />
      </label>
      <label className={tabs ? finalStyles.field : styles.field}>
        {tabs ? '공유 설명' : renderFieldMeta('공유 설명', 'optional', '링크를 보냈을 때 제목 아래에 표시되는 짧은 설명입니다. 초대장 본문에는 표시되지 않습니다.')}
        <textarea
          className={tabs ? undefined : styles.textarea}
          rows={tabs ? 1 : undefined}
          value={(tabs && metadata.openGraph.description) || metadata.description}
          placeholder={(tabs && preview.openGraph.description) || preview.description}
          onChange={event => changeCopy('description', event.target.value)}
        />
      </label>
    </div>
  );

  return (
    <div className={tabs ? finalStyles.finalStep : styles.fieldGrid}>
      {tabs ? (
        <div role="tabpanel" id={`${tabs.id}-sharing`} aria-labelledby={`${tabs.id}-tab-sharing`} hidden={tabs.active !== 'sharing'} tabIndex={0}>
          <div className={finalStyles.sharing}>
            <h3>① 링크 주소 직접 붙여넣기 <span>(카톡·문자)</span></h3>
            {fields}
            {copyHint}
            <p className={finalStyles.help}>
              {hasDistinctCopy ? '기존 카카오톡 문구와 다릅니다. 수정한 항목만 두 공유 방식에 함께 적용됩니다.'
                : '수정한 제목과 설명은 카카오톡 공유 버튼에도 적용됩니다.'}
            </p>
            {children}
          </div>
        </div>
      ) : (
        <>
          <section className={finalStyles.shareSummary} aria-labelledby="wizard-share-preview-title">
            <div>
              <h3 id="wizard-share-preview-title" className={styles.cardTitle}>공유 카드 확인</h3>
              <p className={styles.cardText}>링크를 보냈을 때 표시되는 사진과 문구입니다.</p>
            </div>
            <ShareCardPreview previewFormState={previewFormState} resolveImageDisplayUrl={resolveImageDisplayUrl}
              protectedMediaLoading={protectedMediaLoading} linkOnly />
          </section>
          <details className={finalStyles.shareDetails}>
            <summary className={finalStyles.shareDetailsSummary}>공유 이미지·문구 변경</summary>
            <div className={finalStyles.shareDetailsBody}>
              {fields}
              {copyHint}
              {children}
            </div>
          </details>
        </>
      )}
      {canManagePublication ? (
        <label className={tabs ? finalStyles.publication : styles.switchRow}>
          <input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} />
          최종 저장 시 공개 설정
        </label>
      ) : <p className={tabs ? finalStyles.help : styles.sectionText}>공개 설정은 관리자가 변경할 수 있습니다.</p>}
    </div>
  );
}
