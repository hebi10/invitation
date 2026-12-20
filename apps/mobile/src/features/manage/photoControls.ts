import { CENTER_CROP, type PhotoCrop, type PhotoDesign, type PhotoSettings } from '../../lib/weddingPhoto';

export type PhotoSize = { width: number; height: number };
export type PhotoTouch = { x: number; y: number; distance: number };

type LoadedPhotoSize = PhotoSize & { uri: string };

// Android can alternate between adjacent decoded pixel sizes as the crop resizes the image.
// Preserve object identity so the same photo does not start a layout/load feedback loop.
export function resolveLoadedPhotoSize(
  current: LoadedPhotoSize | null, uri: string, { width, height }: PhotoSize,
): LoadedPhotoSize | null {
  if (!(width > 0 && height > 0)) return current;
  if (current?.uri === uri && Math.abs(current.width - width) <= 1 && Math.abs(current.height - height) <= 1) {
    return current;
  }
  return { uri, width, height };
}

function clamp(value: number, max: number) {
  return Math.max(0, Math.min(value, max));
}

// Keep the editable fill position intact while previewing the whole photo.
export function photoWithFit(crop: PhotoCrop, fit: PhotoCrop['fit']): PhotoCrop {
  return fit === 'contain' ? { ...crop, ...CENTER_CROP, fit } : { ...crop, fit };
}

// Match the guest renderer's object-position and scale around that same point.
export function framePhoto(
  source: PhotoSize,
  frame: PhotoSize,
  crop: PhotoCrop,
  arch?: 'top' | 'bottom',
) {
  const fit = crop.fit === 'contain';
  const inset = arch && fit;
  const w = frame.width * (inset ? .90 : 1);
  const h = frame.height * (inset ? .71 : 1);
  const scale = fit
    ? Math.min(w / source.width, h / source.height)
    : Math.max(w / source.width, h / source.height) * crop.zoom;
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    width, height,
    left: (frame.width - w) / 2 + (w - width) * (fit ? .5 : crop.x / 100),
    top: (inset ? frame.height * (arch === 'top' ? .24 : .05) : 0) +
      (h - height) * (fit ? .5 : crop.y / 100),
  };
}

// Keep the image point between the fingers under their moving midpoint.
export function movePhoto(
  source: PhotoSize,
  frame: PhotoSize,
  crop: PhotoCrop,
  from: PhotoTouch,
  to: PhotoTouch,
): PhotoCrop {
  if (crop.fit !== 'cover') return crop;
  const zoom = from.distance && to.distance
    ? Math.max(1, Math.min(3, crop.zoom * to.distance / from.distance))
    : crop.zoom;
  const old = framePhoto(source, frame, crop);
  const ratio = zoom / crop.zoom;
  const xOverflow = old.width * ratio - frame.width;
  const yOverflow = old.height * ratio - frame.height;
  return {
    ...crop, zoom,
    x: xOverflow < .1 ? crop.x : clamp(((from.x - old.left) * ratio - to.x) * 100 / xOverflow, 100),
    y: yOverflow < .1 ? crop.y : clamp(((from.y - old.top) * ratio - to.y) * 100 / yOverflow, 100),
  };
}

export function updatePhotoSettings(
  current: PhotoSettings | null | undefined,
  design: PhotoDesign,
  common: boolean,
  crop: PhotoCrop,
): PhotoSettings {
  const byDesign = { ...current?.byDesign };
  if (!common) return { ...current, byDesign: { ...byDesign, [design]: crop } };
  // A common adjustment also takes effect on the previewed design. Keep other overrides.
  delete byDesign[design];
  return { common: crop, ...(Object.keys(byDesign).length ? { byDesign } : {}) };
}

export function gridTarget(from: number, dx: number, dy: number, cell: number, columns: number, count: number) {
  const column = clamp(from % columns + Math.round(dx / cell), columns - 1);
  const row = clamp(Math.floor(from / columns) + Math.round(dy / cell), Math.ceil(count / columns) - 1);
  return Math.min(count - 1, row * columns + column);
}
