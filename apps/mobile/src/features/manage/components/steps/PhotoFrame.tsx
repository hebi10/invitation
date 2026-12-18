import { Image as ExpoImage } from 'expo-image';
import { useRef, useState } from 'react';
import {
  Image as NativeImage, StyleSheet, Text, View, type GestureResponderEvent, type ImageStyle,
  type StyleProp,
} from 'react-native';

import { ProtectedEditorImage } from '../../../../components/ProtectedEditorImage';
import { isStableNativeMediaReference } from '../../../../lib/nativeEditorMedia';
import { getPhotoAspectRatio, PHOTO_RATIOS, type PhotoCrop, type PhotoDesign } from '../../../../lib/weddingPhoto';
import { getWeddingSchedulePreview } from '../../editorWeddingDateTime';
import { framePhoto, movePhoto, type PhotoSize, type PhotoTouch } from '../../photoControls';
import type { PhotoGuide } from '../../photoGuides';
import { isTemporaryImagePreviewUrl, type ManageFormState } from '../../shared';

type PreviewImageProps = {
  uri: string;
  alt: string;
  style: StyleProp<ImageStyle>;
  fit?: 'cover' | 'contain';
  onSize?: (size: PhotoSize) => void;
};

export function PreviewImage({ uri, alt, style, fit = 'cover', onSize }: PreviewImageProps) {
  if (isStableNativeMediaReference(uri)) {
    return <ProtectedEditorImage uri={uri} alt={alt} style={style} fit={fit} onSize={onSize} />;
  }
  const normalized = uri.trim().toLowerCase();
  if (!normalized.startsWith('ph://') && !normalized.startsWith('assets-library://') &&
    isTemporaryImagePreviewUrl(uri)) {
    return <NativeImage key={uri} source={{ uri }} accessibilityLabel={alt} style={style}
      resizeMode={fit} onLoad={event => onSize?.(event.nativeEvent.source)} />;
  }
  return <ExpoImage key={uri} source={{ uri }} alt={alt} accessibilityLabel={alt} style={style}
    contentFit={fit} cachePolicy="memory-disk" onLoad={event => onSize?.(event.source)} />;
}

export type CoverTextPosition = 'theme' | 'top' | 'bottom' | 'below';
export type PhotoFrameProps = {
  uri: string;
  alt: string;
  design: PhotoDesign;
  crop: PhotoCrop;
  thumbnail?: boolean;
  guide?: PhotoGuide;
  cover?: { form: ManageFormState; textPosition?: CoverTextPosition };
  onChange?: (crop: PhotoCrop) => void;
  onReady?: (originalRatio: number) => void;
};

function FramingGrid({ arch }: { arch?: 'top' | 'bottom' }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.guideLine, styles.vertical, { left: '33.333%' }]} />
      <View style={[styles.guideLine, styles.vertical, { left: '66.667%' }]} />
      <View style={[styles.guideLine, styles.horizontal, { top: '33.333%' }]} />
      <View style={[styles.guideLine, styles.horizontal, { top: '66.667%' }]} />
      {(['top', 'bottom'] as const).map(edge => edge === arch ? null : (
        <View key={edge} style={[styles.edge, { [edge]: 0 }]}>
          <View style={[styles.tick, { left: 0, [edge]: 0 }]} />
          <View style={[styles.tick, { right: 0, [edge]: 0 }]} />
          <View style={[styles.mark, { [edge]: 0 }]} />
          <View style={[styles.mark, { left: 0, [edge]: 0 }]} />
          <View style={[styles.mark, { right: 0, [edge]: 0 }]} />
        </View>
      ))}
      <View style={[styles.tick, { left: 0, top: '50%', marginTop: -9 }]} />
      <View style={[styles.tick, { right: 0, top: '50%', marginTop: -9 }]} />
    </View>
  );
}

function touchPoint(event: GestureResponderEvent): PhotoTouch | null {
  const [a, b] = event.nativeEvent.touches;
  if (!a) return null;
  if (!b) return { x: a.locationX, y: a.locationY, distance: 0 };
  return {
    x: (a.locationX + b.locationX) / 2,
    y: (a.locationY + b.locationY) / 2,
    distance: Math.hypot(a.locationX - b.locationX, a.locationY - b.locationY),
  };
}

function CoverGuide({ width, design, position, form }: {
  width: number; design: PhotoDesign; position: Exclude<CoverTextPosition, 'theme'>; form: ManageFormState;
}) {
  const magazine = design === 'magazine';
  const separator = magazine ? '&' : design === 'garden' ? '그리고' : design === 'swiss' ? '/' : '·';
  const names = [form.groom.name.trim() || '신랑', separator, form.bride.name.trim() || '신부'].join(' ');
  const schedule = getWeddingSchedulePreview(form)?.label || form.legacyWeddingDateTimeLabel;
  const fontSize = Math.min(width * .075, 28);
  const detail = { fontSize: Math.min(width * .038, 15) };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {magazine && position !== 'top' && (
        <View style={[styles.overlay, { top: 0 }]}>
          <Text style={[styles.ink, { fontSize: Math.min(34, width * .104) }]}>THE WEDDING</Text>
        </View>
      )}
      {position !== 'below' && (
        <View style={[styles.overlay, position === 'top' ? { top: 0 } : { bottom: 0 }]}>
          <Text numberOfLines={2} adjustsFontSizeToFit style={[styles.ink, { fontSize }]}>{names}</Text>
          {magazine && !!schedule && <Text style={[styles.ink, detail]}>{schedule}</Text>}
          {magazine && !!form.venue && <Text style={[styles.ink, detail]}>{form.venue}</Text>}
        </View>
      )}
      {design === 'postcard' && ['top', 'bottom'].map(side => (
        <View key={side} style={[styles.stamp, { width: width * .25, borderRadius: width * .125 },
          side === 'top' ? { top: '-7%', right: '-5%' } : { bottom: '-7%', left: '-6%' }]} />
      ))}
    </View>
  );
}

export function PhotoFrame({ uri, alt, design, crop, guide, cover, thumbnail, onChange, onReady }: PhotoFrameProps) {
  const [frame, setFrame] = useState<PhotoSize>({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<(PhotoSize & { uri: string }) | null>(null);
  const start = useRef<{ point: PhotoTouch; crop: PhotoCrop } | null>(null);
  const source = loaded?.uri === uri ? loaded : null;
  const customRatio = getPhotoAspectRatio(crop);
  const position = !cover?.textPosition || cover.textPosition === 'theme'
    ? design === 'magazine' ? 'bottom' : 'below' : cover.textPosition;
  const arch = !customRatio && cover && design === 'garden' ? position === 'top' ? 'bottom' : 'top' : undefined;
  const galleryArch = !customRatio && !cover && guide?.arch;
  const radius = cover ? frame.width / 2 : frame.height * .44;
  const rect = source && frame.width ? framePhoto(source, frame, crop, arch) : undefined;
  const interactive = !!(onChange && source && crop.fit === 'cover');
  const begin = (event: GestureResponderEvent) => {
    const point = touchPoint(event);
    start.current = point ? { point, crop } : null;
  };
  const move = (event: GestureResponderEvent) => {
    const point = touchPoint(event);
    const origin = start.current;
    if (!point || !source || !origin || !!point.distance !== !!origin.point.distance) {
      begin(event);
      return;
    }
    onChange?.(movePhoto(source, frame, origin.crop, origin.point, point));
  };
  return (
    <View style={[
      styles.frame,
      { aspectRatio: customRatio ?? guide?.ratio ?? PHOTO_RATIOS[design], backgroundColor: design === 'magazine' ? '#111' : '#fcfbf7' },
      thumbnail && customRatio !== undefined && { maxWidth: 192 * customRatio, alignSelf: 'center' },
      (arch === 'top' || galleryArch) && { borderTopLeftRadius: radius, borderTopRightRadius: radius },
      arch === 'bottom' && { borderBottomLeftRadius: radius, borderBottomRightRadius: radius },
    ]} onLayout={({ nativeEvent: { layout } }) => setFrame({ width: layout.width, height: layout.height })}>
      <PreviewImage uri={uri} alt={alt} fit={crop.fit}
        style={rect ? { position: 'absolute', ...rect } : styles.loading}
        onSize={({ width, height }) => {
          if (!(width > 0 && height > 0)) return;
          setLoaded(current => current?.uri === uri && current.width === width && current.height === height
            ? current : { uri, width, height });
          onReady?.(width / height);
        }} />
      {source && cover && !customRatio && frame.width > 0 && (
        <CoverGuide width={frame.width} design={design} position={position} form={cover.form} />
      )}
      {interactive && <FramingGrid arch={arch ?? (galleryArch ? 'top' : undefined)} />}
      {interactive && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-only"
          onStartShouldSetResponder={() => true}
          onResponderGrant={begin} onResponderStart={begin} onResponderMove={move}
          onResponderEnd={begin}
          onResponderTerminationRequest={() => false}
          onResponderTerminate={() => { start.current = null; }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
  guideLine: {
    position: 'absolute', backgroundColor: 'rgba(255,255,255,.48)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,.18)',
  },
  vertical: { top: 0, bottom: 0, width: 1 + StyleSheet.hairlineWidth },
  horizontal: { left: 0, right: 0, height: 1 + StyleSheet.hairlineWidth },
  edge: { position: 'absolute', width: '100%', alignItems: 'center' },
  mark: { position: 'absolute', width: 18, height: 3, backgroundColor: '#ffffff' },
  tick: { position: 'absolute', width: 3, height: 18, backgroundColor: '#ffffff' },
  loading: { width: '100%', height: '100%' },
  overlay: {
    position: 'absolute', width: '100%', alignItems: 'center', padding: '6%',
    backgroundColor: 'rgba(0,0,0,0.54)',
  },
  ink: { color: 'white', textAlign: 'center', fontWeight: '500' },
  stamp: { position: 'absolute', aspectRatio: 1, backgroundColor: 'rgba(108,75,57,0.25)' },
});
