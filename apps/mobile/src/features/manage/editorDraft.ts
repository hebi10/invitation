import { EDITOR_STEPS, isTemporaryImagePreviewUrl, type ManageFormState } from './shared';
import { normalizePhotoLayout } from '../../lib/weddingPhoto';
import { getInvitationThemeLabel } from '../../lib/invitationThemes';
import { parseWeddingIntroSettings, WEDDING_INTRO_DESIGNS, WEDDING_INTRO_LABELS } from '../../lib/weddingIntro';
import type { MobileInvitationGuideItem } from '../../types/mobileInvitation';

const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const excluded = new Set(['published', 'defaultTheme', 'introPresetId', 'introStyle', 'legacyWeddingDateTimeLabel']);

function stablePhotos(form: ManageFormState) {
  const source = (preview: string, original: string) => isTemporaryImagePreviewUrl(preview) ? original : preview;
  return {
    ...form,
    coverImageThumbnailUrl: source(form.coverImageThumbnailUrl, form.coverImageUrl),
    kakaoCardImageThumbnailUrl: source(form.kakaoCardImageThumbnailUrl, form.kakaoCardImageUrl),
    sharePreviewImageThumbnailUrl: source(form.sharePreviewImageThumbnailUrl, form.sharePreviewImageUrl),
    galleryImageThumbnailUrls: form.galleryImages.map((uri, i) => source(form.galleryImageThumbnailUrls[i] || uri, uri)),
  };
}

export function encodeEditorDraft(baseline: ManageFormState, form: ManageFormState,
  version: number, step: number, now = Date.now(), scope?: string) {
  const before = stablePhotos(baseline);
  const fields = Object.fromEntries(Object.entries(stablePhotos(form)).filter(([key, value]) =>
    !excluded.has(key) && value !== undefined && JSON.stringify(value) !== JSON.stringify(before[key as keyof ManageFormState])
  ));
  if (!Object.keys(fields).length) return null;
  // Snapshot every coupled field, including unchanged coordinates and photo sources.
  const stable = stablePhotos(form);
  for (const group of groups) {
    if (group.some(key => Object.prototype.hasOwnProperty.call(fields, key))) {
      for (const key of group) {
        if (stable[key] !== undefined) fields[key] = stable[key];
      }
    }
  }
  return JSON.stringify({ schema: 1, version, scope, step, savedAt: now, fields });
}

function sameShape(value: unknown, example: unknown): boolean {
  if (Array.isArray(example)) return Array.isArray(value) && value.every(item => typeof item === 'string');
  if (!example || typeof example !== 'object') return typeof value === typeof example;
  return Boolean(value && typeof value === 'object' && Object.keys(value).length === Object.keys(example).length &&
    Object.entries(example).every(([key, v]) => sameShape((value as Record<string, unknown>)[key], v)));
}

// Older drafts stored title|content lines, including literal newlines from web content.
// Only old drafts need this parser. New drafts keep the original item boundaries.
function restoreLegacyGuides(text: string, saved: MobileInvitationGuideItem[]) {
  if (!text) return [];
  if (saved.map(item => item.title.trim() + '|' + item.content.trim()).join('\n') === text) return saved;

  const items: MobileInvitationGuideItem[] = [];
  for (const part of text.split(/\r?\n(?=[^|\n]*\|)/)) {
    const separator = part.indexOf('|');
    if (separator < 0 || items.length >= 3) return null;
    items.push({ title: part.slice(0, separator), content: part.slice(separator + 1) });
  }
  return items;
}

export function restoreEditorDraft(raw: string, baseline: ManageFormState, version: number, now = Date.now()) {
  try {
    const data = JSON.parse(raw);
    if (data?.schema !== 1 || data.version !== version || !Number.isFinite(data.savedAt) ||
      data.savedAt > now || now - data.savedAt > MAX_AGE || !Number.isInteger(data.step) || !EDITOR_STEPS[data.step] ||
      !data.fields || typeof data.fields !== 'object' || Array.isArray(data.fields)) return null;
    const form = { ...baseline };
    let needsGuideReview = false;
    let needsAccountReview = false;
    for (const [key, value] of Object.entries(data.fields)) {
      if (excluded.has(key)) return null;
      if (key === 'groomAccountsText' || key === 'brideAccountsText') {
        const field = key === 'groomAccountsText' ? 'groomAccounts' : 'brideAccounts';
        if (typeof value !== 'string' || Object.prototype.hasOwnProperty.call(data.fields, field)) return null;
        // A legacy row with extra separators is unambiguous only if it matches a saved account.
        form[field] = value ? value.split(/\r?\n/).map(line => {
          const known = baseline[field].find(item => [item.bank, item.accountNumber, item.accountHolder].join('|') === line);
          if (known) return known;
          const cells = line.split('|');
          if (cells.length === 3) return { bank: cells[0], accountNumber: cells[1], accountHolder: cells[2] };
          needsAccountReview = true;
          return { bank: '', accountNumber: '', accountHolder: line };
        }) : [];
      } else if (key === 'groomAccounts' || key === 'brideAccounts') {
        if (!Array.isArray(value) || !value.every(item =>
          sameShape(item, { bank: '', accountNumber: '', accountHolder: '' }))) return null;
        form[key] = value;
      } else if (key === 'venueGuideText' || key === 'wreathGuideText') {
        const field = key === 'venueGuideText' ? 'venueGuide' : 'wreathGuide';
        if (typeof value !== 'string' || Object.prototype.hasOwnProperty.call(data.fields, field)) return null;
        const items = restoreLegacyGuides(value, baseline[field]);
        // Keep ambiguous text intact for the owner to review before saving.
        if (!items) needsGuideReview = true;
        form[field] = items ?? [{ title: '', content: value }];
      } else if (key === 'venueGuide' || key === 'wreathGuide') {
        if (!Array.isArray(value) || !value.every(item => sameShape(item, { title: '', content: '' }))) return null;
        form[key] = value;
      } else if (key === 'photoLayout') form.photoLayout = normalizePhotoLayout(value, 18) ?? {};
      else if (key === 'weddingIntro') {
        const intro = parseWeddingIntroSettings(value);
        if (!baseline.weddingIntro || !intro) return null;
        form.weddingIntro = intro;
      } else {
        if (!Object.prototype.hasOwnProperty.call(baseline, key) || !sameShape(value, baseline[key as keyof ManageFormState])) return null;
        Object.assign(form, { [key]: value });
      }
    }
    return { form, step: data.step as number, savedAt: data.savedAt as number, needsGuideReview, needsAccountReview };
  } catch {
    return null;
  }
}

type Field = keyof ManageFormState;
const groups: Field[][] = [
  ['weddingDateInput', 'weddingTimeInput'],
  ['ceremonyAddress', 'mapUrl', 'naverMapUrl', 'kakaoLatitude', 'kakaoLongitude', 'kakaoLevel', 'kakaoMarkerTitle'],
  ['coverImageUrl', 'coverImageThumbnailUrl', 'galleryImages', 'galleryImageThumbnailUrls', 'galleryImagesText', 'photoLayout'],
  ['sharePreviewImageUrl', 'sharePreviewImageThumbnailUrl'],
  ['kakaoCardImageUrl', 'kakaoCardImageThumbnailUrl'],
  ['musicCategoryId', 'musicTrackId', 'musicStoragePath'],
];

const labels: Partial<Record<Field, string>> = {
  displayName: '청첩장 제목', subtitle: '한 줄 소개', description: '소개 글',
  weddingDateInput: '예식 일시', venue: '예식장', ceremonyTimeNote: '시간 안내', ceremonyLocation: '층·홀 이름',
  receptionTime: '피로연 시간', receptionLocation: '피로연 장소', ceremonyAddress: '주소와 지도 핀',
  ceremonyContact: '예식장 연락처', mapDescription: '오시는 길', mapProviders: '표시할 지도 앱',
  greetingMessage: '인사말', greetingAuthor: '인사말 서명', coverImageUrl: '대표 사진·갤러리와 구도',
  sharePreviewImageUrl: '공유 사진', kakaoCardImageUrl: '카카오톡 사진', giftMessage: '축의금 안내',
  groomAccounts: '신랑측 계좌', brideAccounts: '신부측 계좌', venueGuide: '교통 안내', wreathGuide: '화환 안내',
  shareTitle: '공유 제목', shareDescription: '공유 설명', musicEnabled: '배경음악 사용',
  musicCategoryId: '음악 선택', musicVolume: '음량', introPresetId: '인트로 선택', introStyle: '인트로 스타일',
};

function describe(field: Field, form: ManageFormState) {
  switch (field) {
    case 'ceremonyAddress':
      return [form.ceremonyAddress, form.kakaoLatitude && form.kakaoLongitude
        ? [form.kakaoLatitude, form.kakaoLongitude].join(', ') : '지도 핀 없음', form.kakaoMarkerTitle, form.naverMapUrl].filter(Boolean).join(' · ');
    case 'coverImageUrl':
      return [form.coverImageUrl ? '대표 사진 있음' : '대표 사진 없음', '갤러리 ' + form.galleryImages.length + '장',
        form.photoLayout ? '구도 설정 포함' : '기본 구도'].join(' · ');
    case 'sharePreviewImageUrl':
    case 'kakaoCardImageUrl':
      return form[field] ? '사진 있음' : '사진 없음';
    case 'groomAccounts':
    case 'brideAccounts':
      return form[field].map(item => item.bank + ' · 끝 ' + item.accountNumber.slice(-4) + ' · ' + item.accountHolder).join('\n');
    case 'wreathGuide':
    case 'venueGuide':
      return form[field].map(item => item.title + ' ' + item.content).join('\n');
    case 'weddingDateInput': return [form.weddingDateInput, form.weddingTimeInput].join(' ').trim();
    case 'musicCategoryId': return [form.musicCategoryId, form.musicTrackId].filter(Boolean).join(' · ');
    case 'musicEnabled': return form.musicEnabled ? '켜짐' : '꺼짐';
    default: return String(form[field] ?? '');
  }
}

export type EditorChange = {
  id: string; label: string; current: string; mine: string;
  apply: (form: ManageFormState) => ManageFormState;
};

export function editorChanges(latest: ManageFormState, proposed: ManageFormState) {
  const options: EditorChange[] = [];
  for (const role of ['groom', 'bride'] as const) {
    const person = role === 'groom' ? '신랑' : '신부';
    const titles = { name: '이름', order: '서열', phone: '연락처', relation: '관계' };
    for (const key of ['name', 'order', 'phone'] as const) {
      const current = latest[role][key], mine = proposed[role][key];
      if (current !== mine) options.push({ id: role + '.' + key, label: person + ' ' + titles[key], current, mine,
        apply: form => ({ ...form, [role]: { ...form[role], [key]: mine } }) });
    }
    for (const parent of ['father', 'mother'] as const) {
      for (const key of ['relation', 'name', 'phone'] as const) {
        const current = latest[role][parent][key], mine = proposed[role][parent][key];
        if (current !== mine) options.push({
          id: [role, parent, key].join('.'), label: person + (parent === 'father' ? ' 부친 ' : ' 모친 ') + titles[key],
          current, mine, apply: form => ({ ...form, [role]: { ...form[role], [parent]: { ...form[role][parent], [key]: mine } } }),
        });
      }
    }
  }
  const currentIntro = latest.weddingIntro;
  const proposedIntro = proposed.weddingIntro;
  if (currentIntro && proposedIntro) {
    if (currentIntro.enabled !== proposedIntro.enabled) {
      options.push({
        id: 'weddingIntro.enabled', label: '인트로 사용',
        current: currentIntro.enabled ? '켜짐' : '꺼짐', mine: proposedIntro.enabled ? '켜짐' : '꺼짐',
        apply: form => form.weddingIntro
          ? { ...form, weddingIntro: { ...form.weddingIntro, enabled: proposedIntro.enabled } }
          : form,
      });
    }
    for (const design of WEDDING_INTRO_DESIGNS) {
      const current = currentIntro.byDesign[design];
      const mine = proposedIntro.byDesign[design];
      if (current === mine) continue;
      options.push({
        id: 'weddingIntro.byDesign.' + design, label: getInvitationThemeLabel(design) + ' 인트로',
        current: WEDDING_INTRO_LABELS[current], mine: WEDDING_INTRO_LABELS[mine],
        apply: form => form.weddingIntro ? {
          ...form,
          weddingIntro: { ...form.weddingIntro, byDesign: { ...form.weddingIntro.byDesign, [design]: mine } },
        } : form,
      });
    }
  }
  for (const id of Object.keys(labels) as Field[]) {
    const fields = groups.find(group => group[0] === id) ?? [id];
    if (fields.every(field => JSON.stringify(latest[field]) === JSON.stringify(proposed[field]))) continue;
    options.push({
      id, label: labels[id]!, current: describe(id, latest), mine: describe(id, proposed),
      apply: form => ({ ...form, ...Object.fromEntries(fields.map(field => [field, proposed[field]])) }),
    });
  }
  return options;
}

export function chooseEditorChanges(latest: ManageFormState, changes: EditorChange[], selected: string[]) {
  return changes.reduce((form, change) => selected.includes(change.id) ? change.apply(form) : form, latest);
}

/** Read only from the already account-, origin- and invitation-scoped secure storage key.
 * Older drafts lack an embedded scope. Never apply a mismatched version without comparing. */
export function reviewEditorDraft(raw: string, latest: ManageFormState, version: number, scope: string, now = Date.now()) {
  try {
    const data = JSON.parse(raw);
    if (!scope || (data.scope !== undefined && data.scope !== scope) ||
        !Number.isSafeInteger(data.version) || data.version < 0 || data.version > version) return null;
    const restored = restoreEditorDraft(raw, latest, data.version, now);
    if (!restored) return null;
    const stale = data.version !== version;
    const fields = data.fields;
    const has = (key: Field) => Object.prototype.hasOwnProperty.call(fields, key);
    const skipped: string[] = [];
    if (stale) {
      for (const group of groups) {
        if (!group.some(has)) continue;
        if (!group.every(key => key === 'photoLayout' || has(key))) {
          // Old partial groups cannot be safely combined with a different server revision.
          for (const key of group) Object.assign(restored.form, { [key]: latest[key] });
          skipped.push(labels[group[0]]!);
        } else if (group.includes('photoLayout') && !has('photoLayout')) {
          // Omission preserves the server layout during serialization. Explicitly clear it for the restored photos.
          restored.form.photoLayout = {};
        }
      }
    }
    return { ...restored, stale, skipped };
  } catch {
    return null;
  }
}
