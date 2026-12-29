import type { guideEditor, GuideRow } from '../../../../../src/contracts/weddingGuide';

export type NoteKind = 'parking' | 'transit' | 'other';
type GuideGroups = Map<GuideRow, NoteKind>;
const extraGuideLimit = 3;

export function groupVenue(
  editor: ReturnType<typeof guideEditor>, editing: GuideGroups, setEditing: (groups: GuideGroups) => void
) {
  const { free, updateFree } = editor;
  const remaining = Math.max(0, extraGuideLimit - free.length);

  // Only a single, complete matching row can be edited without its title field.
  function transit(title: string, example: string) {
    const matches = free.filter(row => row.title === title);
    const row = matches[0];
    if (row && (matches.length > 1 || editing.has(row) || !row.content.trim())) return null;
    if (!row && !remaining) return null;
    return {
      title, example, row,
      change(content: string) {
        if (!content.trim()) {
          if (row) updateFree(free.filter(item => item !== row));
        } else if (!row) {
          updateFree([...free, { title, content }]);
        } else {
          updateFree(free.map(item => item === row ? { ...row, content } : item));
        }
      },
    };
  }
  const routes = [transit('지하철', '예: 2호선 3번 출구에서 도보 5분'), transit('버스', '예: 시청 앞 하차 후 도보 3분')];

  function group(row: GuideRow) {
    if (routes.some(route => route?.row === row)) return;
    return editing.get(row) ?? (row.title.includes('주차') ? 'parking'
      : /지하철|버스|대중교통/.test(row.title) ? 'transit' : 'other');
  }

  function notes(kind: NoteKind) {
    const positions = free.flatMap((row, i) => group(row) === kind ? [i] : []);
    const value = positions.map(i => free[i]);
    return {
      value,
      indices: positions.map(i => editor.indices[i]),
      onChange(next: GuideRow[]) {
        // Keep a row under the user's finger while its title is being typed.
        const groups = new Map(editing);
        value.forEach(row => groups.delete(row));
        next.forEach(row => groups.set(row, kind));
        setEditing(groups);
        // The row editor retains object identity on removal. Don't regroup saved rows.
        const updated = free.flatMap((row, i) => {
          const j = positions.indexOf(i);
          if (j < 0) return [row];
          if (next.length < value.length) return next.includes(row) ? [row] : [];
          return [next[j]];
        });
        updateFree([...updated, ...next.slice(value.length)]);
      },
    };
  }
  return { routes, remaining, parking: notes('parking'), transit: notes('transit'), other: notes('other') };
}
