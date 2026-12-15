import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { TextField } from '../../../components/TextField';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { appendEditorRow, readEditorRows, removeEditorRow, updateEditorCell } from '../editorDelimitedRows';

export type EditorRowError = {
  field: 'groomAccountsText' | 'brideAccountsText' | 'venueGuideText' | 'wreathGuideText';
  row: number;
  column: number;
};

export function useRowsDisclosure(hasEntries: boolean, error?: EditorRowError) {
  const [expanded, onExpandedChange] = useState(hasEntries || Boolean(error));
  useEffect(() => {
    if (error) onExpandedChange(true);
  }, [error]);
  return { expanded, onExpandedChange };
}

type DelimitedRowsEditorProps = {
  label: string;
  value: string;
  fields: readonly string[];
  examples?: readonly string[];
  error?: EditorRowError;
  onChange: (value: string) => void;
};

export function DelimitedRowsEditor({ label, value, fields, examples, error, onChange }: DelimitedRowsEditorProps) {
  const { palette } = useVisualPreferences();
  const rows = readEditorRows(value, fields.length);
  const invalidInput = useRef<TextInput>(null);
  useEffect(() => {
    if (!error) return;
    const frame = requestAnimationFrame(() => invalidInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [error]);

  return (
    <View style={styles.group}>
      <AppText accessibilityRole="header" style={styles.title}>{label} ({rows.length}/3)</AppText>
      {rows.map((cells, row) => (
        <View key={row} style={[styles.row, { backgroundColor: palette.surfaceMuted, borderColor: palette.cardBorder }]}>
          <AppText variant="caption" style={styles.rowTitle}>{label} {row + 1}</AppText>
          {fields.map((field, column) => (
            <TextField
              key={field}
              label={field}
              accessibilityLabel={`${label} ${row + 1}번째 ${field}`}
              value={cells[column]}
              placeholder={examples?.[column]}
              autoCorrect={false}
              keyboardType={field === '계좌번호' ? 'number-pad' : 'default'}
              inputRef={error?.row === row && error.column === column ? invalidInput : undefined}
              errorText={error?.row === row && !cells[column].trim() ? `${field} 입력이 필요합니다.` : undefined}
              onChangeText={next => onChange(updateEditorCell(value, row, column, next, fields.length))}
            />
          ))}
          <ActionButton variant="secondary" onPress={() => onChange(removeEditorRow(value, row))}
            accessibilityLabel={`${label} ${row + 1}번째 항목 삭제`}>이 항목 삭제</ActionButton>
        </View>
      ))}
      {rows.length < 3 ? <ActionButton variant="secondary" onPress={() => onChange(appendEditorRow(value, fields.length))}>
        {label} 추가
      </ActionButton> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  title: { fontWeight: '700' },
  rowTitle: { fontWeight: '700' },
  row: { borderWidth: 1, borderRadius: 0, padding: 12, gap: 12 },
});
