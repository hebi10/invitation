import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { TextField } from '../../../components/TextField';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import type { MobileInvitationAccountItem, MobileInvitationGuideItem } from '../../../types/mobileInvitation';
import { appendEditorRow, readEditorRows, removeEditorRow, updateEditorCell } from '../editorDelimitedRows';

export type EditorRowError = {
  field: 'groomAccounts' | 'brideAccounts' | 'venueGuide' | 'wreathGuide';
  row: number;
  column: number;
};

export function useRowsDisclosure(initiallyExpanded: boolean, error?: EditorRowError) {
  const [expanded, onExpandedChange] = useState(initiallyExpanded || Boolean(error));
  useEffect(() => {
    if (error) onExpandedChange(true);
  }, [error]);
  return { expanded, onExpandedChange };
}

type RowLabels = {
  label: string;
  limit?: number;
  examples?: readonly string[];
  error?: EditorRowError;
};

type AccountRowsEditorProps = RowLabels & {
  value: MobileInvitationAccountItem[];
  showFirstRow?: boolean;
  onChange: (value: MobileInvitationAccountItem[]) => void;
};

export function AccountRowsEditor({ value: accounts, showFirstRow, onChange, ...labels }: AccountRowsEditorProps) {
  // Keep the empty row out of the draft until the first keystroke.
  const placeholder = showFirstRow && accounts.length === 0;
  const value = placeholder ? appendEditorRow(accounts) : accounts;
  return <RowsEditor {...labels} fields={['은행', '계좌번호', '예금주']} rows={readEditorRows(value)}
    placeholderRow={placeholder}
    onCellChange={(row, column, next) => onChange(updateEditorCell(value, row, column, next))}
    onRemove={row => onChange(removeEditorRow(value, row))}
    onAdd={() => onChange(appendEditorRow(value))} />;
}

type GuideRowsEditorProps = RowLabels & {
  value: MobileInvitationGuideItem[];
  onChange: (items: MobileInvitationGuideItem[]) => void;
};

export function GuideRowsEditor({ value, onChange, ...labels }: GuideRowsEditorProps) {
  return <RowsEditor {...labels} fields={['제목', '내용']} rows={readEditorRows(value)} multilineColumn={1}
    onCellChange={(row, column, next) => onChange(value.map((item, index) =>
      index === row ? { ...item, [column === 0 ? 'title' : 'content']: next } : item))}
    onRemove={row => onChange(value.filter((_, index) => index !== row))}
    onAdd={() => onChange([...value, { title: '', content: '' }])} />;
}

type RowsEditorProps = RowLabels & {
  rows: string[][];
  fields: readonly string[];
  placeholderRow?: boolean;
  multilineColumn?: number;
  onCellChange: (row: number, column: number, text: string) => void;
  onRemove: (row: number) => void;
  onAdd: () => void;
};

function RowsEditor({ label, rows, limit = 3, fields, examples, error, placeholderRow, multilineColumn, onCellChange, onRemove, onAdd }: RowsEditorProps) {
  const { palette } = useVisualPreferences();
  const inputs = useRef(new Map<string, TextInput>());
  const invalidInput = useRef<TextInput | null>(null);
  useEffect(() => {
    if (!error) return;
    const frame = requestAnimationFrame(() => invalidInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [error]);

  return (
    <View style={styles.group}>
      <AppText accessibilityRole="header" style={styles.title}>{label}{limit && rows.length <= limit
        ? ` (${placeholderRow ? 0 : rows.length}/${limit})` : ''}</AppText>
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
              inputRef={input => {
                const key = row + '-' + column;
                if (input) inputs.current.set(key, input);
                else inputs.current.delete(key);
                if (error?.row === row && error.column === column) invalidInput.current = input;
              }}
              nextInput={column + 1 < fields.length
                ? () => inputs.current.get(row + '-' + (column + 1))?.focus() : undefined}
              errorText={error?.row === row && !cells[column].trim() ? `${field} 입력이 필요합니다.` : undefined}
              onChangeText={next => onCellChange(row, column, next)}
            />
          ))}
          {!placeholderRow ? <ActionButton variant="secondary" onPress={() => onRemove(row)}
            accessibilityLabel={`${label} ${row + 1}번째 항목 삭제`}>이 항목 삭제</ActionButton> : null}
        </View>
      ))}
      {!placeholderRow && rows.length < limit ? <ActionButton variant="secondary" onPress={onAdd}>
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
