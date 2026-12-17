import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppModalFrame } from '../../../components/AppModalFrame';
import { AppText } from '../../../components/AppText';
import { APP_BUTTON_RADIUS, APP_CONTROL_MIN_HEIGHT } from '../../../constants/uiTokens';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import {
  calendarMonth, calendarWeeks, dateInput, moveCalendarMonth, readPickerTime, timeInput,
  type PickerTime,
} from '../editorWeddingPicker';

type PickerProps = {
  value: string;
  onSelect: (value: string) => void;
  onCancel: () => void;
};

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

function Choice({ text, label, selected, onPress }: {
  text: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette } = useVisualPreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, {
        backgroundColor: selected ? palette.buttonPrimary : pressed ? palette.buttonSecondary : palette.surface,
      }]}
    >
      <AppText color={selected ? palette.surface : palette.text}>{text}</AppText>
    </Pressable>
  );
}

export function WeddingCalendarPicker({ value, onSelect, onCancel }: PickerProps) {
  const [visibleMonth, setVisibleMonth] = useState(() => calendarMonth(value));
  const previous = moveCalendarMonth(visibleMonth, -1);
  const next = moveCalendarMonth(visibleMonth, 1);
  const label = `${visibleMonth.year}년 ${visibleMonth.month + 1}월`;
  return (
    <AppModalFrame visible title="예식 날짜 선택" onClose={onCancel}
      footer={<ActionButton variant="secondary" onPress={onCancel}>취소</ActionButton>}>
      <View style={styles.row}>
        <ActionButton variant="secondary" accessibilityLabel="이전 달" style={styles.arrow}
          disabled={!previous} onPress={() => previous && setVisibleMonth(previous)}>‹</ActionButton>
        <AppText variant="cardTitle" accessibilityLiveRegion="polite" style={styles.current}>{label}</AppText>
        <ActionButton variant="secondary" accessibilityLabel="다음 달" style={styles.arrow}
          disabled={!next} onPress={() => next && setVisibleMonth(next)}>›</ActionButton>
      </View>
      <View>
        <View style={styles.row}>
          {weekdays.map(day => <AppText key={day} variant="muted" style={styles.current}>{day}</AppText>)}
        </View>
        {calendarWeeks(visibleMonth).map((week, index) => (
          <View key={index} style={styles.row}>
            {week.map((day, weekday) => {
              if (day === null) return <View key={weekday} style={styles.cell} />;
              const date = dateInput(visibleMonth, day);
              return (
                <Choice
                  key={weekday}
                  text={String(day)}
                  label={`${label} ${day}일 ${weekdays[weekday]}요일`}
                  selected={date === value}
                  onPress={() => onSelect(date)}
                />
              );
            })}
          </View>
        ))}
      </View>
    </AppModalFrame>
  );
}

export function WeddingTimePicker({ value, onSelect, onCancel }: PickerProps) {
  const [time, setTime] = useState<PickerTime>(() =>
    readPickerTime(value) ?? { period: '오후', hour: 1, minute: 0 }
  );
  const label = `${time.period} ${time.hour}시 ${time.minute}분`;
  function grid(unit: 'hour' | 'minute') {
    return [0, 6].map(start => (
      <View key={start} style={styles.row}>
        {Array.from({ length: 6 }, (_, index) => {
          const number = unit === 'hour' ? start + index + 1 : (start + index) * 5;
          return (
            <Choice key={number}
              text={String(number).padStart(2, '0')}
              label={`${number}${unit === 'hour' ? '시' : '분'}`}
              selected={time[unit] === number}
              onPress={() => setTime({ ...time, [unit]: number })}
            />
          );
        })}
      </View>
    ));
  }
  return (
    <AppModalFrame visible title="예식 시간 선택" onClose={onCancel}
      footer={<View style={styles.actions}>
        <ActionButton variant="secondary" onPress={onCancel}>취소</ActionButton>
        <ActionButton style={styles.apply} onPress={() => onSelect(timeInput(time))}>{label} 적용</ActionButton>
      </View>}>
      <View style={styles.row}>
        {(['오전', '오후'] as const).map(period => (
          <Choice key={period} text={period} label={period} selected={time.period === period}
            onPress={() => setTime({ ...time, period })} />
        ))}
      </View>
      <View>
        <AppText variant="caption" accessibilityRole="header">시</AppText>
        {grid('hour')}
      </View>
      <View>
        <AppText variant="caption" accessibilityRole="header">분</AppText>
        {grid('minute')}
      </View>
      <View style={styles.row}>
        <ActionButton variant="secondary" disabled={time.minute === 0} accessibilityLabel="1분 줄이기"
          onPress={() => setTime({ ...time, minute: time.minute - 1 })}>−1분</ActionButton>
        <AppText accessibilityLiveRegion="polite" style={styles.current}>{time.minute}분</AppText>
        <ActionButton variant="secondary" disabled={time.minute === 59} accessibilityLabel="1분 늘리기"
          onPress={() => setTime({ ...time, minute: time.minute + 1 })}>+1분</ActionButton>
      </View>
    </AppModalFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  current: { flex: 1, minWidth: 0, textAlign: 'center' },
  cell: { flex: 1, borderRadius: APP_BUTTON_RADIUS, minWidth: 0, minHeight: APP_CONTROL_MIN_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  arrow: { minWidth: APP_CONTROL_MIN_HEIGHT, justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  apply: { flexGrow: 1, flexBasis: 156, minWidth: 0 },
});
