import type { MobileInvitationAccountItem, MobileInvitationGuideItem } from '../../types/mobileInvitation';

type EditorRows = MobileInvitationAccountItem[] | MobileInvitationGuideItem[];
const accountFields = ['bank', 'accountNumber', 'accountHolder'] as const;

export function readEditorRows(value: EditorRows): string[][] {
  return value.map(item => 'bank' in item
    ? accountFields.map(field => item[field])
    : [item.title, item.content]);
}

export function updateEditorCell(value: MobileInvitationAccountItem[], row: number, column: number, next: string) {
  const field = accountFields[column];
  if (!value[row] || !field) return value;
  return value.map((account, index) => index === row ? { ...account, [field]: next } : account);
}

export function appendEditorRow(value: MobileInvitationAccountItem[]) {
  if (value.length >= 3) return value;
  return [...value, { bank: '', accountNumber: '', accountHolder: '' }];
}

export function removeEditorRow(value: MobileInvitationAccountItem[], row: number) {
  return value.filter((_, index) => index !== row);
}

export function validateEditorRows(value: EditorRows, saved?: MobileInvitationGuideItem[]): number | null {
  const index = readEditorRows(value).findIndex(cells => {
    if (!cells.some(cell => cell.trim()) || cells.every(cell => cell.trim())) return false;
    // The web editor permits a title or body on its own. Preserve those existing items.
    return !saved?.some(item => item.title === cells[0] && item.content === cells[1]);
  });
  return index === -1 ? null : index + 1;
}
