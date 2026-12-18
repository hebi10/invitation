// Shared between native controls and guest HTML. Positions are relative to
// overflow (the same convention as CSS object-position), never screen pixels.
export const PHOTO_RATIOS = {
  simple: 4 / 5, hanji: 3 / 2, swiss: 4 / 3, magazine: 5 / 8, garden: 0.81, postcard: 1.02,
} as const;
export type PhotoDesign = keyof typeof PHOTO_RATIOS;
export const PHOTO_ASPECTS = ['original', '1:1', '3:4', '4:5', '9:16', '4:3', '16:9'] as const;
export type PhotoAspect = typeof PHOTO_ASPECTS[number];
export type PhotoCrop = {
  x: number; y: number; zoom: number; fit: 'cover' | 'contain';
  // Omission preserves the existing design and gallery slot. Only 'original' needs dimensions.
  aspect?: PhotoAspect;
  originalRatio?: number;
};

export function getPhotoAspectRatio({ aspect, originalRatio }: Pick<PhotoCrop, 'aspect' | 'originalRatio'>) {
  if (aspect === 'original') {
    return typeof originalRatio === 'number' && originalRatio >= 1 / 32 && originalRatio <= 32
      ? originalRatio : undefined;
  }
  if (!aspect || !PHOTO_ASPECTS.includes(aspect)) return undefined;
  const [width, height] = aspect.split(':').map(Number);
  return width / height;
}

export function withPhotoAspect(
  { x, y, zoom, fit }: PhotoCrop, aspect?: PhotoAspect, originalRatio?: number,
): PhotoCrop {
  const base = { x, y, zoom, fit };
  if (!getPhotoAspectRatio({ aspect, originalRatio })) return base;
  return aspect === 'original' ? { ...base, aspect, originalRatio } : { ...base, aspect };
}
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
  const { x, y, zoom, fit, aspect, originalRatio } = record(value);
  const frame = PHOTO_ASPECTS.find(option => option === aspect);
  const ratio = typeof originalRatio === 'number' ? originalRatio : undefined;
  if (fit === 'contain') return withPhotoAspect({ ...CENTER_CROP, fit }, frame, ratio);
  if (fit !== 'cover' || typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number' ||
    ![x, y, zoom].every(Number.isFinite)) return;
  return withPhotoAspect({ x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)),
    zoom: Math.max(1, Math.min(3, zoom)), fit }, frame, ratio);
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
