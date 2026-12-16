import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { TextField } from '../../../components/TextField';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import type { MobileInvitationGuideItem } from '../../../types/mobileInvitation';
import { appendEditorRow, readEditorRows, removeEditorRow, updateEditorCell } from '../editorDelimitedRows';

export type EditorRowError = {
  field: 'groomAccountsText' | 'brideAccountsText' | 'venueGuide' | 'wreathGuide';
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

type RowLabels = {
  label: string;
  examples?: readonly string[];
  error?: EditorRowError;
};

type DelimitedRowsEditorProps = RowLabels & {
  value: string;
  fields: readonly string[];
  onChange: (value: string) => void;
};

export function DelimitedRowsEditor({ value, fields, onChange, ...labels }: DelimitedRowsEditorProps) {
  return <RowsEditor {...labels} fields={fields} rows={readEditorRows(value, fields.length)}
    onCellChange={(row, column, next) => onChange(updateEditorCell(value, row, column, next, fields.length))}
    onRemove={row => onChange(removeEditorRow(value, row))}
    onAdd={() => onChange(appendEditorRow(value, fields.length))} />;
}

type GuideRowsEditorProps = RowLabels & {
  value: MobileInvitationGuideItem[];
  onChange: (items: MobileInvitationGuideItem[]) => void;
};

export function GuideRowsEditor({ value, onChange, ...labels }: GuideRowsEditorProps) {
  return <RowsEditor {...labels} fields={['제목', '내용']} rows={readEditorRows(value, 2)} multilineColumn={1}
    onCellChange={(row, column, next) => onChange(value.map((item, index) =>
      index === row ? { ...item, [column === 0 ? 'title' : 'content']: next } : item))}
    onRemove={row => onChange(value.filter((_, index) => index !== row))}
    onAdd={() => onChange([...value, { title: '', content: '' }])} />;
}

type RowsEditorProps = RowLabels & {
  rows: string[][];
  fields: readonly string[];
  multilineColumn?: number;
  onCellChange: (row: number, column: number, text: string) => void;
  onRemove: (row: number) => void;
  onAdd: () => void;
};

function RowsEditor({ label, rows, fields, examples, error, multilineColumn, onCellChange, onRemove, onAdd }: RowsEditorProps) {
  const { palette } = useVisualPreferences();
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
              multiline={column === multilineColumn}
              placeholder={examples?.[column]}
              autoCorrect={false}
              keyboardType={field === '계좌번호' ? 'number-pad' : 'default'}
              inputRef={error?.row === row && error.column === column ? invalidInput : undefined}
              errorText={error?.row === row && !cells[column].trim() ? `${field} 입력이 필요합니다.` : undefined}
              onChangeText={next => onCellChange(row, column, next)}
            />
          ))}
          <ActionButton variant="secondary" onPress={() => onRemove(row)}
            accessibilityLabel={`${label} ${row + 1}번째 항목 삭제`}>이 항목 삭제</ActionButton>
        </View>
      ))}
      {rows.length < 3 ? <ActionButton variant="secondary" onPress={onAdd}>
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
