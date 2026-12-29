import { useState } from 'react';
import { View } from 'react-native';
import { guideEditor, type GuideKind, type GuideRow } from '../../../../../../src/contracts/weddingGuide';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { Disclosure } from '../../../components/Disclosure';
import { TextField } from '../../../components/TextField';
import { GuideRowsEditor, type EditorRowError } from './DelimitedRowsEditor';

type Props = {
  kind: GuideKind;
  value: GuideRow[];
  onChange: (rows: GuideRow[]) => void;
  error?: EditorRowError;
};

export function WeddingGuideEditor({ kind, value, onChange, error }: Props) {
  const [manual, setManual] = useState<string[]>([]);
  const [review, setReview] = useState<number | null>(null);
  const editor = guideEditor(kind, value, manual, setManual, onChange);
  const freeRow = error ? editor.indices.indexOf(error.row) : -1;
  const label = kind === 'venueGuide' ? '교통' : '화환';

  return <View style={{ gap: 12 }}>
    {editor.fixed.map(slot => slot.blocked ? null : (
      <Disclosure key={slot.id} title={slot.title}
        description={slot.index >= 0 ? '입력됨 · 열어서 수정' : slot.fields.map(f => f.label).join(' · ')}>
        {slot.fields.map((field, i) => (
          <TextField key={field.label} label={field.label} accessibilityLabel={field.label}
            value={slot.values[i]} placeholder={field.example} multiline={field.multiline}
            autoCorrect={false} onChangeText={text => slot.setField(i, text)} />
        ))}
        {slot.index >= 0 && editor.free.length < 3 ? <ActionButton variant="secondary" onPress={slot.editAsText}
          accessibilityLabel={slot.title + ' 직접 수정'}>직접 입력으로 수정</ActionButton> : null}
      </Disclosure>
    ))}
    <GuideRowsEditor label={label + ' 직접 입력'}
      examples={kind === 'venueGuide' ? ['예: 지하철', '예: 3번 출구에서 도보 5분'] : ['예: 배송 장소', '예: 1층 접수대']}
      value={editor.free}
      error={error && freeRow >= 0 ? { ...error, row: freeRow } : undefined}
      onChange={next => { setReview(null); editor.updateFree(next); }} />
    {editor.proposals.map(p => review === p.index ? (
      <View key={p.index} style={{ gap: 8 }}>
        <AppText>현재 · {p.before.title}{'\n'}{p.before.content}</AppText>
        <AppText>변경 후 · {p.after.title}{'\n'}{p.after.content}</AppText>
        <ActionButton onPress={() => { setReview(null); p.apply(); }}>항목별 입력 적용</ActionButton>
        <ActionButton variant="secondary" onPress={() => setReview(null)}>취소</ActionButton>
      </View>
    ) : (
      <ActionButton key={p.index} variant="secondary" onPress={() => setReview(p.index)}>
        {p.before.title + ' 항목별 입력으로 전환'}
      </ActionButton>
    ))}
  </View>;
}
