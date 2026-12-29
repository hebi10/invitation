import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, type TextInput } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { TextField } from '../../../components/TextField';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { getWeddingDateTimeInputError, getWeddingSchedulePreview } from '../editorWeddingDateTime';
import { readPickerTime } from '../editorWeddingPicker';
import { manageStyles } from '../manageStyles';
import type { ManageFormState, ManageStringFieldKey } from '../shared';
import { WeddingCalendarPicker, WeddingTimePicker } from './WeddingSchedulePicker';

type Props = {
  nextInput?: () => void;
  form: ManageFormState;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
};

export function WeddingDateTimeFields({ form, onUpdateField, nextInput }: Props) {
  const timeInput = useRef<TextInput>(null);
  const { palette } = useVisualPreferences();
  const { weddingDateInput: date, weddingTimeInput: time } = form;
  const dateError = date ? getWeddingDateTimeInputError({ weddingDateInput: date, weddingTimeInput: '0000' }) : null;
  const parsedTime = readPickerTime(time);
  const timeError = time && !parsedTime ? '00시 00분부터 23시 59분 사이로 입력해 주세요.' : undefined;
  const [manual, setManual] = useState(Boolean(dateError || timeError));
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const preview = getWeddingSchedulePreview(form);
  const dateLabel = date && !dateError
    ? `${date.slice(0, 4)}. ${date.slice(4, 6)}. ${date.slice(6)}`
    : '날짜 선택';
  const timeLabel = parsedTime ? `${parsedTime.period} ${parsedTime.hour}:${time.slice(2)}` : '시간 선택';

  function openPicker(next: 'date' | 'time') {
    Keyboard.dismiss();
    setPicker(next);
  }

  function closePicker() {
    setPicker(null);
  }

  return (
    <>
      {form.legacyWeddingDateTimeLabel ? (
        <AppText variant="muted">
          기존 예식 일시 {form.legacyWeddingDateTimeLabel}. 확인 후 아래 두 항목에 새로 입력해 주세요.
        </AppText>
      ) : null}
      {manual ? (
        <>
          <TextField
            label="예식 날짜"
            value={date}
            nextInput={() => timeInput.current?.focus()}
            onChangeText={(value) => onUpdateField('weddingDateInput', value.replace(/[./\s-]/g, ''))}
            keyboardType="number-pad"
            placeholder="예: 20270506"
            helperText="연도 4자리, 월 2자리, 일 2자리를 입력해 주세요."
            errorText={date.length >= 8 ? dateError ?? undefined : undefined}
          />
          <TextField
            label="예식 시간"
            value={time}
            inputRef={timeInput}
            nextInput={nextInput}
            onChangeText={(value) => onUpdateField('weddingTimeInput', value.replace(/[:\s]/g, ''))}
            keyboardType="number-pad"
            placeholder="예: 1430"
            helperText="24시간제로 입력해 주세요. 오후 2시 30분은 1430입니다."
            errorText={time.length >= 4 ? timeError : undefined}
          />
        </>
      ) : (
        <View style={manageStyles.twoColumnRow}>
          <ActionButton variant="secondary" style={manageStyles.halfField}
            accessibilityLabel={`예식 날짜, ${dateLabel}`} onPress={() => openPicker('date')}>
            {dateLabel}
          </ActionButton>
          <ActionButton variant="secondary" style={manageStyles.halfField}
            accessibilityLabel={`예식 시간, ${timeLabel}`} onPress={() => openPicker('time')}>
            {timeLabel}
          </ActionButton>
        </View>
      )}
      {preview ? <AppText accessibilityLiveRegion="polite">{preview.label} (한국 시간)</AppText> : null}
      {!manual && (dateError || timeError) ? (
        <AppText color={palette.danger} accessibilityRole="alert">
          {dateError ? '예식 날짜를 다시 선택해 주세요.' : '예식 시간을 다시 선택해 주세요.'}
        </AppText>
      ) : null}
      <ActionButton
        variant="secondary"
        onPress={() => {
          Keyboard.dismiss();
          setManual(!manual);
        }}
        style={styles.switchMode}
      >
        {manual ? '달력·시간 선택으로 전환' : '숫자로 직접 입력'}
      </ActionButton>
      {picker === 'date' ? (
        <WeddingCalendarPicker value={date} onCancel={closePicker} onSelect={(value) => {
          onUpdateField('weddingDateInput', value);
          closePicker();
        }} />
      ) : null}
      {picker === 'time' ? (
        <WeddingTimePicker value={time} onCancel={closePicker} onSelect={(value) => {
          onUpdateField('weddingTimeInput', value);
          closePicker();
        }} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  switchMode: { alignSelf: 'flex-start' },
});
