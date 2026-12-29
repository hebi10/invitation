import { useState } from 'react';
import { guideEditor, type GuideKind, type GuideRow } from '@/contracts/weddingGuide';
import { GuideSectionPanel } from '../pageWizardEditorPanels';
import styles from '../pageWizardEditorPanels.module.css';
import block from './WizardVenueBlocks.module.css';

type Props = { kind: GuideKind; items: GuideRow[]; onChange: (rows: GuideRow[]) => void };

export function WeddingGuideEditor({ kind, items, onChange }: Props) {
  const [manual, setManual] = useState<string[]>([]);
  const [review, setReview] = useState<number | null>(null);
  const editor = guideEditor(kind, items, manual, setManual, onChange);
  const { free } = editor;
  const update = (rows: GuideRow[]) => {
    setReview(null);
    editor.updateFree(rows);
  };

  return <div className={styles.stackColumn}>
    {editor.fixed.map(slot => slot.blocked ? null : (
      <details key={slot.id} className={block.optional}>
        <summary className={block.summary}>{slot.title}
          <span className={block.summaryText}>
            {slot.index >= 0 ? '입력됨 · 열어서 수정' : slot.fields.map(f => f.label).join(' · ')}
          </span>
        </summary>
        <div className={block.body}>
          {slot.fields.map((field, i) => (
            <label className={styles.field} key={field.label}>
              <span>{field.label}</span>
              {field.multiline ? (
                <textarea className={styles.textarea} rows={4} value={slot.values[i]}
                  placeholder={field.example} onChange={e => slot.setField(i, e.target.value)} />
              ) : (
                <input className={styles.input} type="text" value={slot.values[i]}
                  placeholder={field.example} onChange={e => slot.setField(i, e.target.value)} />
              )}
            </label>
          ))}
          {slot.index >= 0 && editor.free.length < 3 ? <button className={styles.ghostButton} type="button"
            onClick={slot.editAsText} aria-label={slot.title + ' 직접 수정'}>직접 입력으로 수정</button> : null}
        </div>
      </details>
    ))}
    <GuideSectionPanel kind={kind} items={free} disabled={false}
      title={kind === 'venueGuide' ? '교통 직접 입력' : '화환 직접 입력'}
      description={kind === 'venueGuide' ? '지하철, 버스 등 추가 안내를 작성해 주세요.' : '배송 장소 등 별도 안내를 작성해 주세요.'}
      onAdd={() => update([...free, { title: '', content: '' }])}
      onRemove={(_, index) => update(free.filter((__, i) => i !== index))}
      onChange={(_, index, field, value) => update(free.map((row, i) =>
        index === i ? { ...row, [field]: value } : row))} />
    {editor.proposals.map(p => review === p.index ? (
      <div className={styles.stackColumn} key={p.index}>
        <div style={{ whiteSpace: 'pre-wrap' }}>현재 · {p.before.title}{'\n'}{p.before.content}</div>
        <div style={{ whiteSpace: 'pre-wrap' }}>변경 후 · {p.after.title}{'\n'}{p.after.content}</div>
        <button type="button" className={styles.ghostButton} onClick={() => { setReview(null); p.apply(); }}>항목별 입력 적용</button>
        <button type="button" className={styles.textButton} onClick={() => setReview(null)}>취소</button>
      </div>
    ) : (
      <button key={p.index} type="button" className={styles.ghostButton} onClick={() => setReview(p.index)}>
        {p.before.title} 항목별 입력으로 전환
      </button>
    ))}
  </div>;
}
