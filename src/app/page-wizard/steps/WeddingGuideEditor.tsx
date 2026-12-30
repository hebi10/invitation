import { useRef, useState } from 'react';
import { guideEditor, type GuideKind, type GuideRow } from '@/contracts/weddingGuide';
import { GuideSectionPanel } from '../pageWizardEditorPanels';
import styles from '../pageWizardEditorPanels.module.css';
import block from './WizardVenueBlocks.module.css';

type Props = { kind: GuideKind; items: GuideRow[]; onChange: (rows: GuideRow[]) => void };

const wreathChoices = [
  { label: '정중히 사양', value: '화환은 정중히 사양합니다. 따뜻한 축하의 마음만 감사히 받겠습니다.' },
  { label: '화환 접수 가능', value: '축하 화환을 보내실 수 있습니다. 보내 주시는 마음에 감사드립니다.' },
];

type WreathChoice = (typeof wreathChoices)[number];

function WreathChoices({ value, onChange, onEdit }: {
  value: string;
  onChange: (text: string) => void;
  onEdit: () => void;
}) {
  const [pending, setPending] = useState<{ before: string; choice: WreathChoice } | null>(null);
  const [editing, setEditing] = useState(false);
  const active = !editing && wreathChoices.find(choice => choice.value === value);
  const preview = pending?.before === value ? pending.choice : null;
  const apply = (choice: WreathChoice) => {
    setPending(null);
    setEditing(false);
    onChange(choice.value);
  };

  return (
    <>
      <div className={block.chips} role="group" aria-label="화환 안내 문구">
        {wreathChoices.map(choice => (
          <button type="button" key={choice.label} aria-pressed={(preview || active) === choice}
            onClick={() => {
              if (!active && value.trim() && value !== choice.value) {
                setPending({ before: value, choice });
              } else {
                apply(choice);
              }
            }}>
            {choice.label}
          </button>
        ))}
        <button type="button" aria-pressed={!preview && !active}
          onClick={() => {
            setPending(null);
            setEditing(true);
            onEdit();
          }}>
          직접 입력
        </button>
      </div>
      {preview && (
        <div className={styles.templatePreview} aria-live="polite">
          <p>{preview.value}</p>
          <div className={block.chips}>
            <button type="button" onClick={() => apply(preview)}>기존 문구 바꾸기</button>
            <button type="button" onClick={() => setPending(null)}>취소</button>
          </div>
        </div>
      )}
    </>
  );
}

export function WeddingGuideEditor({ kind, items, onChange }: Props) {
  const wreathInput = useRef<HTMLTextAreaElement>(null);
  const [manual, setManual] = useState<string[]>([]);
  const [review, setReview] = useState<number | null>(null);
  const editor = guideEditor(kind, items, manual, setManual, onChange);
  const { free } = editor;
  const freeWreath = kind === 'wreathGuide' && editor.fixed.some(slot => slot.blocked);
  const update = (rows: GuideRow[]) => {
    setReview(null);
    editor.updateFree(rows);
  };

  return <div className={styles.stackColumn}>
    {editor.fixed.map(slot => slot.blocked ? null : (
      <section key={slot.id} className={block.guideGroup} aria-label={slot.title}>
        {slot.id === 'wreath'
          ? <WreathChoices value={slot.values[0]} onChange={text => slot.setField(0, text)}
              onEdit={() => wreathInput.current?.focus()} />
          : slot.fields.length > 1 && <h3 className={block.title}>{slot.title}</h3>}
        <div className={slot.fields.length > 1 ? block.inlineFields : block.singleField}>
          {slot.fields.map((field, i) => (
            <label className={styles.field} key={field.label}>
              <span className={styles.label}>{field.label}</span>
              {field.multiline ? (
                <textarea ref={slot.id === 'wreath' ? wreathInput : undefined}
                  className={`${styles.textarea} ${block.shortText}`} rows={slot.id === 'wreath' ? 4 : 2}
                  value={slot.values[i]} placeholder={field.example}
                  onChange={event => slot.setField(i, event.target.value)} />
              ) : (
                <input className={styles.input} type="text" value={slot.values[i]}
                  placeholder={field.example} onChange={event => slot.setField(i, event.target.value)} />
              )}
            </label>
          ))}
        </div>
        {slot.index >= 0 && editor.free.length < 3 && (
          <button className={block.editAsText} type="button" onClick={slot.editAsText}
            aria-label={slot.title + ' 직접 수정'}>제목과 내용 직접 수정</button>
        )}
      </section>
    ))}
    <GuideSectionPanel flat kind={kind} items={free} disabled={false}
      renderContentActions={freeWreath ? (item, index, focus) => (
        item.title === '화환' || item.title === '화환 안내'
          ? <WreathChoices value={item.content} onEdit={focus} onChange={text =>
              update(free.map((row, i) => i === index ? { ...row, content: text } : row))} />
          : null
      ) : undefined}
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
