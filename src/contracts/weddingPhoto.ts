// Shared between native controls and guest HTML. Positions are relative to
// overflow (the same convention as CSS object-position), never screen pixels.
export const PHOTO_RATIOS = {
  simple: 4 / 5, hanji: 3 / 2, swiss: 4 / 3, magazine: 5 / 8, garden: 0.81, postcard: 1.02,
} as const;
export type PhotoDesign = keyof typeof PHOTO_RATIOS;
export type PhotoCrop = { x: number; y: number; zoom: number; fit: 'cover' | 'contain' };
export type PhotoSettings = { common?: PhotoCrop; byDesign?: Partial<Record<PhotoDesign, PhotoCrop>> };
export type WeddingPhotoLayout = { cover?: PhotoSettings; gallery?: (PhotoSettings | null)[] };
export const CENTER_CROP: PhotoCrop = { x: 50, y: 50, zoom: 1, fit: 'cover' };

export function isPhotoDesign(value: string): value is PhotoDesign {
  return Object.prototype.hasOwnProperty.call(PHOTO_RATIOS, value);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function crop(value: unknown): PhotoCrop | undefined {
  const { x, y, zoom, fit } = record(value);
  if (fit === 'contain') return { ...CENTER_CROP, fit };
  if (fit !== 'cover' || typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number' ||
    ![x, y, zoom].every(Number.isFinite)) return;
  return { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)),
    zoom: Math.max(1, Math.min(3, zoom)), fit };
}

function normalizeSettings(value: unknown): PhotoSettings | undefined {
  const source = record(value);
  const common = crop(source.common);
  const overrides = record(source.byDesign);
  const byDesign: PhotoSettings['byDesign'] = {};
  for (const key of Object.keys(PHOTO_RATIOS) as PhotoDesign[]) {
    const custom = crop(overrides[key]);
    if (custom) byDesign[key] = custom;
  }
  const hasOverrides = Object.keys(byDesign).length > 0;
  if (!common && !hasOverrides) return;
  return { ...(common && { common }), ...(hasOverrides && { byDesign }) };
}

export function normalizePhotoLayout(value: unknown, limit = 18): WeddingPhotoLayout {
  const source = record(value);
  const cover = normalizeSettings(source.cover);
  const gallery = Array.isArray(source.gallery)
    ? source.gallery.slice(0, Math.max(0, Math.min(limit, 100))).map(entry => normalizeSettings(entry) ?? null)
    : [];
  return { ...(cover && { cover }), ...(gallery.some(Boolean) && { gallery }) };
}

export function resolvePhotoCrop(settings: PhotoSettings | null | undefined, design: PhotoDesign,
  fallback: PhotoCrop = CENTER_CROP): PhotoCrop {
  return crop(settings?.byDesign?.[design]) ?? crop(settings?.common) ?? fallback;
}

export function photoStyle(value: PhotoCrop, arch?: 'top' | 'bottom') {
  const position = value.x + '% ' + value.y + '%';
  return {
    objectPosition: position,
    objectFit: value.fit,
    ...(value.zoom !== 1 && { transform: 'scale(' + value.zoom + ')', transformOrigin: position }),
    ...(value.fit === 'contain' && arch && {
      inset: 'auto', left: '5%', top: arch === 'top' ? '24%' : '5%', width: '90%', height: '71%',
    }),
  };
}
