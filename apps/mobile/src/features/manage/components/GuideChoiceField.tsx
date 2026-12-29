import { useState } from 'react';
import { View } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { TextField } from '../../../components/TextField';

const durations = ['1시간', '1시간 30분', '2시간', '3시간'].map(text => ({ title: text, text }));
const messages = [
  { title: '화환을 받지 않습니다', text: '축하의 마음만 감사히 받겠습니다.\n화환은 정중히 사양합니다.' },
  { title: '화환을 받습니다', text: '보내주시는 축하 화환은 감사히 받겠습니다.' },
];

type Props = {
  kind: 'duration' | 'wreath';
  label: string;
  value: string;
  onChange: (text: string) => void;
};

export function GuideChoiceField({ kind, label, value, onChange }: Props) {
  const [manual, setManual] = useState(false);
  const [pending, setPending] = useState<{ before: string; after: string } | null>(null);
  const time = kind === 'duration';
  const options = time ? durations : messages;
  const direct = time ? '직접 입력' : '직접 작성';
  const custom = manual || Boolean(value && !options.some(option => option.text === value));

  function choose(text: string) {
    setPending(null);
    if (value && value !== text) {
      setPending({ before: value, after: text });
      return;
    }
    setManual(false);
    if (value !== text) onChange(text);
  }

  return <View style={{ gap: 8 }}>
    <AppText variant="body">{time ? label : '화환을 받으시나요?'}</AppText>
    <View style={time ? { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } : { gap: 8 }}>
      {options.map(({ title, text }) => {
        const selected = !custom && value === text;
        // Keep the Korean labels measured against the full row when Android lays out the new input.
        return <ActionButton key={title} fullWidth={!time}
          style={time ? { flexBasis: '46%', flexGrow: 1 } : undefined}
          labelStyle={time ? undefined : { width: '100%' }}
          variant={selected ? 'primary' : 'secondary'} accessibilityState={{ selected }}
          onPress={() => choose(text)}>{title}</ActionButton>;
      })}
      <ActionButton style={time ? { flexBasis: '100%' } : undefined} variant={custom ? 'primary' : 'secondary'}
        accessibilityState={{ selected: custom }}
        onPress={() => { setPending(null); setManual(true); }}>{direct}</ActionButton>
    </View>
    {pending && pending.before === value ? (
      <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
        <AppText>현재 입력{'\n'}{value}</AppText>
        <AppText>적용 후{'\n'}{pending.after}</AppText>
        <ActionButton onPress={() => {
          setPending(null);
          setManual(false);
          onChange(pending.after);
        }}>{time ? '시간 적용' : '문구 적용'}</ActionButton>
        <ActionButton variant="secondary" onPress={() => setPending(null)}>취소</ActionButton>
      </View>
    ) : custom || (!time && value) ? (
      <TextField label={time ? '무료 주차 시간 직접 입력' : label} accessibilityLabel={label}
        value={value} multiline={!time} autoCorrect={false}
        placeholder={time ? '예: 90분' : '예: 축하의 마음만 감사히 받겠습니다.'}
        onChangeText={text => { setManual(true); onChange(text); }} />
    ) : null}
  </View>;
}
