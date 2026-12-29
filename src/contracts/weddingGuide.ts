// Keep the same title/content rows in saved invitations, local drafts and previews.
export type GuideKind = 'venueGuide' | 'wreathGuide';
export type GuideRow = { title: string; content: string };
type Field = { label: string; example: string; multiline?: boolean };
export type GuideSlot = {
  id: 'parking' | 'lot' | 'ticket' | 'address' | 'wreath';
  title: string;
  fields: Field[];
};

const venueSlots: GuideSlot[] = [
  { id: 'parking', title: '주차 안내', fields: [
    { label: '주차 방법', example: '예: 만차 시 인근 공영주차장을 이용해 주세요.', multiline: true },
  ] },
  { id: 'lot', title: '공영주차장', fields: [
    { label: '주차장명', example: '예: 천호 공영주차장' },
    { label: '가까운 주차구역', example: '예: A~D 20~60번 (B1·B2층)' },
    { label: '이동 시간', example: '예: 도보 또는 셔틀버스 5~10분' },
    { label: '도보 이동', example: '예: 지하통로에서 10번 출구 방향' },
  ] },
  { id: 'ticket', title: '주차권 안내', fields: [
    { label: '무료 주차 시간', example: '예: 1시간 30분' },
    { label: '등록 방법', example: '예: 연회장 입구에서 등록' },
  ] },
  { id: 'address', title: '주차장 주소', fields: [
    { label: '복사할 주차장 주소', example: '예: 서울 강동구 천호대로 1026-1' },
  ] },
];
const wreathSlots: GuideSlot[] = [
  { id: 'wreath', title: '화환 안내', fields: [
    { label: '화환 접수 안내', example: '예: 축하의 마음만 감사히 받겠습니다.', multiline: true },
  ] },
];

export function guideSlots(kind: GuideKind) {
  return kind === 'venueGuide' ? venueSlots : wreathSlots;
}

const addressPrefix = '주소: ';

export function composeGuide(slot: GuideSlot, values: string[]): GuideRow {
  if (slot.id === 'address') {
    return { title: slot.title, content: values[0]?.trim() ? addressPrefix + values[0] : '' };
  }
  const content = slot.fields.length === 1 ? values[0] : slot.fields.flatMap(({ label }, i) =>
    values[i]?.trim() ? [label + ': ' + values[i]] : []
  ).join('\n');
  return { title: slot.title, content };
}

// Recognize a compound row only when a round trip reproduces the entire original.
export function readSlot(slot: GuideSlot, item: GuideRow): string[] | null {
  if (item.title !== slot.title || !item.content.trim()) return null;
  if (slot.fields.length === 1) {
    if (!slot.fields[0].multiline && /[\r\n]/.test(item.content)) return null;
    if (slot.id === 'address') {
      const address = parkingAddress(item);
      return address ? [item.content.startsWith(addressPrefix) ? item.content.slice(addressPrefix.length) : item.content] : null;
    }
    return [item.content];
  }
  const lines = item.content.split('\n');
  const values = slot.fields.map(({ label }) => {
    const prefix = label + ': ';
    return lines.find(line => line.startsWith(prefix))?.slice(prefix.length) ?? '';
  });
  return composeGuide(slot, values).content === item.content ? values : null;
}

export function guideEditor(
  kind: GuideKind, items: GuideRow[], manual: string[],
  setManual: (titles: string[]) => void, onChange: (rows: GuideRow[]) => void
) {
  const slots = guideSlots(kind);
  const matchesTitle = (s: GuideSlot, title: string) => s.title === title ||
    (s.id === 'parking' && title === '주차') || (s.id === 'wreath' && title === '화환') ||
    (s.id === 'ticket' && title === '주차권');
  const fixed = slots.map(slot => {
    const matches = items.filter(row => matchesTitle(slot, row.title));
    const row = matches.length === 1 && !manual.includes(slot.title) ? matches[0] : undefined;
    const values = row && readSlot(slot, row);
    const index = row && values ? items.indexOf(row) : -1;
    return {
      ...slot, index, blocked: index < 0 && matches.length > 0,
      values: values || slot.fields.map(() => ''),
      setField(column: number, text: string) {
        const parts = values ? [...values] : slot.fields.map(() => '');
        parts[column] = text;
        const next = composeGuide(slot, parts);
        if (!next.content.trim()) {
          if (index >= 0) onChange(items.filter((_, i) => i !== index));
        } else if (index < 0) {
          onChange([...items, next]);
        } else {
          onChange(items.map((item, i) => i === index ? next : item));
        }
      },
      editAsText() { setManual([...manual, slot.title]); },
    };
  });
  const indices = items.flatMap((_, i) => fixed.some(slot => slot.index === i) ? [] : [i]);
  const free = indices.map(i => items[i]);

  // Free text is never reclassified mid-keystroke, even if its title matches a preset.
  function updateFree(rows: GuideRow[]) {
    const result = items.flatMap((item, i) => {
      const n = indices.indexOf(i);
      if (n < 0) return [item];
      if (rows.length < free.length) return rows.includes(item) ? [item] : [];
      return [rows[n]];
    }).concat(rows.slice(free.length));
    setManual(slots.filter(slot => rows.some(row => row.title === slot.title)).map(slot => slot.title));
    onChange(result);
  }

  const proposals = free.flatMap((row, i) => {
    if (!row.content.trim() || items.filter(item => item.title === row.title).length > 1) return [];
    const slot = slots.find(s => matchesTitle(s, row.title));
    if (!slot || items.some(other => other !== row && matchesTitle(slot, other.title))) return [];
    const next = slot.id === 'ticket' && !readSlot(slot, row) && !/[\r\n]/.test(row.content)
      ? composeGuide(slot, ['', row.content]) : { title: slot.title, content: row.content };
    if (!readSlot(slot, next)) return [];
    return [{
      before: row, after: next, index: indices[i],
      apply() {
        setManual(manual.filter(title => title !== slot.title));
        onChange(items.map((item, n) => n === indices[i] ? next : item));
      },
    }];
  });
  return { fixed, indices, free, updateFree, proposals };
}

const labels = { parking: '주차', lot: '공영주차장', ticket: '주차권', address: '주차장 주소' };
export function parkingAddress({ title, content }: GuideRow) {
  if (!/(?:^|\s)(?:공영)?주차장\s*주소$/.test(title) || /[\r\n]/.test(content)) return '';
  // Dedicated input is explicit. A legacy free-text row needs an unambiguous address.
  if (title === '주차장 주소' && content.startsWith(addressPrefix)) return content.slice(addressPrefix.length).trim();
  // A single road / lot address. A sentence, phone number or several destinations isn't an address.
  const address = content.trim();
  return /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|[가-힣0-9·]+(?:시|도|구|군|읍|면|동|리|로|길|가))\s+)*[가-힣a-zA-Z0-9.·-]+(?:로|길|동|리|가|읍|면)\s+(?:산\s*)?\d+(?:-\d+)?(?:번지)?(?:\s*\([^()\n]+\))?$/.test(address) &&
    (address.match(/(?:로|길|동|리|가|읍|면)\s+(?:산\s*)?\d/g) ?? []).length === 1 ? address : '';
}

export function guideSummary(venue: GuideRow[], wreath: GuideRow[], reception: boolean) {
  const titles = venue.map(item => {
    if (item.title === '주차') return '주차';
    if (item.title === '주차권') return '주차권';
    if (/(?:^|\s)공영주차장\s*주소$/.test(item.title)) return '공영주차장';
    const slot = venueSlots.find(s => s.title === item.title);
    if (!slot || slot.id === 'wreath') return item.title || '방문 안내';
    if (slot.id === 'address' && venue.some(row => row.title === '공영주차장')) return '공영주차장';
    return labels[slot.id];
  });
  // Keep free labels in their original order. Summarize a parking group in reading order.
  const group = ['주차', '주차권', '공영주차장', '주차장 주소'];
  if (new Set(titles.filter(title => group.includes(title))).size > 1) {
    const rank = (label: string) => group.includes(label) ? group.indexOf(label) : group.length;
    titles.sort((a, b) => rank(a) - rank(b));
  }
  if (wreath.length) titles.push('화환 안내');
  if (reception) titles.push('피로연 안내');
  return [...new Set(titles)].join(' · ');
}

export function orderedVenueGuides(items: GuideRow[]) {
  // Keep legacy text in place. Group the dedicated rows regardless of the order of entry.
  function priority(item: GuideRow) {
    if (item.title === '주차') return 0;
    if (item.title === '주차권 안내' || item.title === '주차권') return 2;
    if (parkingAddress(item)) return 3;
    const rank = venueSlots.findIndex(slot => readSlot(slot, item));
    return rank < 0 ? venueSlots.length : rank;
  }
  if (!items.some(item => venueSlots.some(slot => readSlot(slot, item)))) return items;
  return [...items].sort((a, b) => priority(a) - priority(b));
}
