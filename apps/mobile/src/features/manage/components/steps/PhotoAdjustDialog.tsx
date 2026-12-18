import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { ChoiceChip, ChoiceGroup } from '../../../../components/ChoiceChip';
import { Disclosure } from '../../../../components/Disclosure';
import { APP_BUTTON_RADIUS, APP_CONTROL_MIN_HEIGHT, APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { getInvitationThemeLabel } from '../../../../lib/invitationThemes';
import {
  CENTER_CROP, PHOTO_ASPECTS, resolvePhotoCrop, withPhotoAspect, type PhotoCrop, type PhotoDesign, type PhotoSettings,
} from '../../../../lib/weddingPhoto';
import { photoWithFit, updatePhotoSettings } from '../../photoControls';
import { fitPhotoWidth, resolvePhotoGuide, type PhotoGuide } from '../../photoGuides';
import type { ManageFormState } from '../../shared';
import { PhotoFrame, PreviewImage, type CoverTextPosition } from './PhotoFrame';

type PhotoAdjustProps = {
  form: ManageFormState;
  design: PhotoDesign;
  guide: PhotoGuide;
  index: number | null;
  uri: string;
  initialMode: 'view' | 'adjust';
  coverTextPosition?: CoverTextPosition;
  coverFallback?: PhotoCrop;
  onApply: (settings: PhotoSettings) => void;
  onClose: () => void;
};

const DIRECTIONS = [
  ['arrow-back', '왼쪽으로', 'x', 5],
  ['arrow-forward', '오른쪽으로', 'x', -5],
  ['arrow-up', '위로', 'y', 5],
  ['arrow-down', '아래로', 'y', -5],
] as const;

export function PhotoAdjustDialog({
  form, design, guide: designGuide, index, uri, initialMode, coverTextPosition, coverFallback, onApply, onClose,
}: PhotoAdjustProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width, height, fontScale: deviceScale } = useWindowDimensions();
  const cover = index === null;
  const settings = cover ? form.photoLayout?.cover : form.photoLayout?.gallery?.[index];
  const [adjusting, setAdjusting] = useState(initialMode === 'adjust');
  const [originalRatio, setOriginalRatio] = useState<number>();
  const ready = originalRatio !== undefined;
  const [common, setCommon] = useState(!settings?.byDesign?.[design]);
  const [adjustment, setAdjustment] = useState(() => resolvePhotoCrop(settings, design, cover ? coverFallback : undefined));
  const [fit, setFit] = useState(adjustment.fit);
  const crop = photoWithFit(adjustment, fit);
  const guide = resolvePhotoGuide(designGuide, crop);
  const originalAllowed = !!withPhotoAspect(crop, 'original', originalRatio).aspect;
  const title = cover ? '대표 사진' : `갤러리 사진 ${index + 1}`;
  const full = crop.fit === 'contain';
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const frameWidth = fitPhotoWidth(available, guide.ratio);
  const [expanded, setExpanded] = useState(false);
  const sideBySide = adjusting && (width >= 740 || (width > height && width >= 540));
  const panelWidth = sideBySide ? Math.min(480, width * .52) : Math.min(width, 560);
  const compact = panelWidth < 370;
  const largeText = panelWidth - (compact ? 24 : 40) < 220 * fontScale * deviceScale;
  const spacing = compact ? APP_SPACING.xs : APP_SPACING.sm;
  // Keep both zoom targets full size. At large font scales the stepper gets its own row.
  const controlWidth = APP_CONTROL_MIN_HEIGHT * 2 + Math.ceil(46 * fontScale * deviceScale);
  const zoom = (change: number) => {
    setAdjustment(value => ({ ...value, zoom: Math.max(1, Math.min(3, value.zoom + change)) }));
  };

  return (
    <Modal visible onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: palette.background }}>
        <View style={[styles.page, sideBySide && styles.wide]}>
          <View style={[styles.canvas, sideBySide && styles.sideCanvas]}>
            <View style={styles.header}>
              <AppText accessibilityRole="header" variant="cardTitle" style={styles.center} color="#ffffff">
                {title} · {adjusting ? getInvitationThemeLabel(design) : '크게 보기'}
              </AppText>
              {adjusting && (
                <AppText variant="caption" accessibilityLiveRegion="polite" color="#c7c7cc" style={styles.center}>
                  {guide.label}
                </AppText>
              )}
            </View>
            {adjusting ? (
              <View style={[styles.preview, sideBySide && styles.sidePreview]} onLayout={({ nativeEvent: { layout } }) => {
                setAvailable({ width: layout.width, height: layout.height });
              }}>
                {frameWidth > 0 && (
                  <View style={{ width: frameWidth }}>
                    <PhotoFrame uri={uri} alt={title} design={design} crop={crop} guide={guide}
                      cover={cover ? { form, textPosition: coverTextPosition } : undefined}
                      onChange={setAdjustment} onReady={setOriginalRatio} />
                  </View>
                )}
              </View>
            ) : (
              <PreviewImage uri={uri} alt={title} style={styles.viewer} fit="contain" />
            )}
          </View>
          <SafeAreaView edges={['bottom']} style={[
            styles.sheet, { backgroundColor: palette.surface },
            sideBySide ? styles.sidePanel : styles.bottomPanel,
          ]}>
            <View style={[styles.panel, { paddingHorizontal: compact ? 12 : 20 }]}>
              {adjusting && !sideBySide && (
                <View style={[styles.handle, { backgroundColor: palette.cardBorder }]} />
              )}
              {adjusting && (
                <ScrollView style={styles.scroll} contentContainerStyle={{ gap: spacing, paddingVertical: compact ? 4 : 8 }}>
                  <View style={[styles.row, { gap: spacing }]}>
                    <AppText style={styles.scopeLabel}>사진 비율</AppText>
                    <Pressable accessibilityRole="button" accessibilityLabel="크기와 위치 초기화"
                      style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
                      onPress={() => {
                        setAdjustment(value => ({ ...value, ...CENTER_CROP }));
                        setFit('cover');
                      }}>
                      <Ionicons name="refresh" size={18} color={palette.textMuted} />
                      <AppText color={palette.textMuted} style={styles.resetLabel}>구도 초기화</AppText>
                    </Pressable>
                  </View>
                  <View accessibilityRole="radiogroup" accessibilityLabel="사진 비율"
                    style={[styles.aspects, { backgroundColor: palette.buttonSecondary }]}>
                    {[undefined, ...PHOTO_ASPECTS].map(aspect => {
                      const label = aspect === 'original' ? '원본' : aspect ?? '기본';
                      const checked = crop.aspect === aspect;
                      const disabled = aspect === 'original' && !originalAllowed;
                      return (
                        <Pressable key={label} accessibilityRole="radio"
                          accessibilityLabel={aspect ? label : '디자인 기본 비율'}
                          accessibilityState={{ checked, disabled }} disabled={disabled}
                          style={({ pressed }) => [
                            styles.aspect, { width: largeText ? '50%' : '25%' }, (pressed || disabled) && styles.pressed,
                          ]}
                          onPress={() => setAdjustment(value => withPhotoAspect(value, aspect, originalRatio))}>
                          <View style={[styles.aspectLabel, checked && { backgroundColor: palette.buttonSelected }]}>
                            <AppText style={checked ? styles.scopeLabel : undefined}
                              color={checked ? palette.text : palette.textMuted}>{label}</AppText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                  {ready && !originalAllowed && (
                    <AppText variant="caption" color={palette.textMuted}>이 사진은 가로나 세로가 너무 길어 원본 비율을 쓸 수 없어요.</AppText>
                  )}
                  <AppText variant="caption" color={palette.textMuted}>
                    {full ? '위치와 크기를 조절하려면 채우기를 누르세요.'
                      : '사진을 끌어 옮기고 두 손가락으로 크기를 조절하세요.'}
                  </AppText>
                  <View style={[styles.row, { gap: spacing }]}>
                    <ChoiceGroup style={{ flexGrow: 1, flexBasis: controlWidth, maxWidth: '100%' }}>
                      <ChoiceChip label="채우기" showCheck={false} selected={!full} onPress={() => setFit('cover')} />
                      <ChoiceChip label="전체 보기" showCheck={false} selected={full} onPress={() => {
                        setFit('contain');
                        setExpanded(false);
                      }} />
                    </ChoiceGroup>
                    <View style={[styles.zoomGroup, { flexBasis: controlWidth, backgroundColor: palette.buttonSecondary }]}>
                      <ZoomButton label="축소" disabled={full || crop.zoom <= 1} onPress={() => zoom(-.1)} />
                      <View style={[styles.divider, { backgroundColor: palette.cardBorder }]} />
                      <AppText accessibilityLiveRegion="polite" style={styles.percent}>{Math.round(crop.zoom * 100)}%</AppText>
                      <View style={[styles.divider, { backgroundColor: palette.cardBorder }]} />
                      <ZoomButton label="확대" disabled={full || crop.zoom >= 3} onPress={() => zoom(.1)} />
                    </View>
                  </View>
                  <Disclosure title="위치 미세 조정" inlineActions expanded={expanded} onExpandedChange={setExpanded} disabled={full}>
                    <View style={styles.arrows}>
                      {DIRECTIONS.map(([name, label, axis, amount]) => (
                        <Pressable key={name} accessibilityRole="button" accessibilityLabel={`사진 ${label} 이동`}
                          style={({ pressed }) => [styles.arrow, { backgroundColor: palette.buttonSelected }, pressed && styles.pressed]}
                          onPress={() => setAdjustment(value => ({
                            ...value, [axis]: Math.min(100, Math.max(0, value[axis] + amount)),
                          }))}>
                          <Ionicons name={name} size={20} color={palette.text} />
                        </Pressable>
                      ))}
                    </View>
                  </Disclosure>
                  <View style={[styles.rule, { backgroundColor: palette.cardBorder, marginVertical: compact ? 0 : 4 }]} />
                  <View style={[styles.row, { gap: spacing }]}>
                    <AppText style={styles.scopeLabel}>적용 범위</AppText>
                    <ChoiceGroup style={[styles.scope, { flexBasis: Math.ceil(172 * fontScale * deviceScale) }]}>
                      <ChoiceChip label="공통" showCheck={false} selected={common} onPress={() => setCommon(true)} />
                      <ChoiceChip label="이 디자인만" showCheck={false} selected={!common} onPress={() => setCommon(false)} />
                    </ChoiceGroup>
                  </View>
                  <AppText variant="caption" color={palette.textMuted}>
                    {common ? '다른 디자인에서 따로 맞춘 구도는 그대로 유지돼요.'
                      : `${getInvitationThemeLabel(design)}에서만 이 구도로 보여요.`}
                  </AppText>
                </ScrollView>
              )}
              <View style={[styles.footer, { gap: spacing, paddingVertical: compact ? 10 : APP_SPACING.md }]}>
                <ActionButton variant="secondary" style={styles.cancel} onPress={onClose}>
                  {adjusting ? '취소' : '닫기'}
                </ActionButton>
                {adjusting ? (
                  <ActionButton style={styles.apply} disabled={!ready}
                    onPress={() => onApply(updatePhotoSettings(settings, design, common, crop))}>
                    {common ? '공통 적용' : '이 디자인에 적용'}
                  </ActionButton>
                ) : (
                  <ActionButton style={styles.apply} onPress={() => setAdjusting(true)}>사진 맞추기</ActionButton>
                )}
              </View>
            </View>
          </SafeAreaView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function ZoomButton({ label, disabled, onPress }: {
  label: '축소' | '확대'; disabled: boolean; onPress: () => void;
}) {
  const { palette } = useVisualPreferences();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled }} onPress={onPress}
      style={({ pressed }) => [styles.zoom, (pressed || disabled) && styles.pressed]}>
      <Ionicons name={label === '축소' ? 'remove' : 'add'} size={22} color={palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0c0c0d' },
  wide: { flexDirection: 'row' },
  canvas: { flex: 1, paddingHorizontal: 20, paddingVertical: APP_SPACING.sm, gap: APP_SPACING.xs },
  sideCanvas: { justifyContent: 'center', gap: APP_SPACING.md },
  sidePreview: { maxHeight: 320 },
  header: { alignItems: 'center', gap: 2 },
  center: { textAlign: 'center' },
  preview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, width: '100%' },
  sheet: { borderTopLeftRadius: 18 },
  bottomPanel: { borderTopRightRadius: 18, maxHeight: '60%' },
  sidePanel: { borderBottomLeftRadius: 18, width: '52%', maxWidth: 480, justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8, marginBottom: 6 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  aspects: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: APP_BUTTON_RADIUS, padding: 2 },
  aspect: { minHeight: APP_CONTROL_MIN_HEIGHT, padding: 2 },
  aspectLabel: {
    flexGrow: 1, borderRadius: APP_BUTTON_RADIUS - 2, alignItems: 'center', justifyContent: 'center', paddingVertical: 4,
  },
  reset: { minHeight: APP_CONTROL_MIN_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 4 },
  resetLabel: { fontWeight: '600' },
  zoomGroup: { flexDirection: 'row', flexGrow: 1, maxWidth: '100%', alignItems: 'center', borderRadius: APP_BUTTON_RADIUS },
  zoom: { width: APP_CONTROL_MIN_HEIGHT, minHeight: APP_CONTROL_MIN_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  percent: { flex: 1, textAlign: 'center', fontWeight: '600', fontVariant: ['tabular-nums'] },
  divider: { height: 20, width: 1 },
  pressed: { opacity: .45 },
  arrows: { flexDirection: 'row', gap: 4 },
  arrow: {
    flex: 1, minHeight: APP_CONTROL_MIN_HEIGHT, borderRadius: APP_BUTTON_RADIUS,
    alignItems: 'center', justifyContent: 'center',
  },
  rule: { height: StyleSheet.hairlineWidth },
  scopeLabel: { fontWeight: '600' },
  scope: { maxWidth: '100%' },
  footer: { flexDirection: 'row' },
  cancel: { flex: 1, minHeight: 52, paddingHorizontal: APP_SPACING.xs },
  apply: { flex: 2.2, minHeight: 52, paddingHorizontal: APP_SPACING.xs },
});
