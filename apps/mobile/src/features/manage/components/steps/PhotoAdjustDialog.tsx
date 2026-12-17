import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { getInvitationThemeLabel } from '../../../../lib/invitationThemes';
import { CENTER_CROP, resolvePhotoCrop, type PhotoCrop, type PhotoDesign, type PhotoSettings } from '../../../../lib/weddingPhoto';
import { updatePhotoSettings } from '../../photoControls';
import { fitPhotoWidth, type PhotoGuide } from '../../photoGuides';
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
  form, design, guide, index, uri, initialMode, coverTextPosition, coverFallback, onApply, onClose,
}: PhotoAdjustProps) {
  const { palette } = useVisualPreferences();
  const { width, height } = useWindowDimensions();
  const cover = index === null;
  const settings = cover ? form.photoLayout?.cover : form.photoLayout?.gallery?.[index];
  const [adjusting, setAdjusting] = useState(initialMode === 'adjust');
  const [ready, setReady] = useState(false);
  const [common, setCommon] = useState(!settings?.byDesign?.[design]);
  const [crop, setCrop] = useState(() => resolvePhotoCrop(settings, design, cover ? coverFallback : undefined));
  const [fill, setFill] = useState(crop.fit === 'cover' ? crop : CENTER_CROP);
  const title = cover ? '대표 사진' : `갤러리 사진 ${index + 1}`;
  const full = crop.fit === 'contain';
  const wide = width > height || width >= 740;
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const frameWidth = fitPhotoWidth(available, guide.ratio);
  const zoom = (change: number) => {
    setCrop(value => ({ ...value, zoom: Math.max(1, Math.min(3, value.zoom + change)) }));
  };
  return (
    <Modal visible onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={[styles.page, { backgroundColor: palette.surface }]}>
        <View>
          <AppText accessibilityRole="header" variant="cardTitle">
            {title} · {adjusting ? getInvitationThemeLabel(design) : '크게 보기'}
          </AppText>
          {adjusting && <AppText variant="muted">{guide.label}</AppText>}
        </View>
        {adjusting ? (
          <View style={[styles.work, wide && styles.wide]}>
            <View style={styles.preview} onLayout={({ nativeEvent: { layout } }) => {
              setAvailable({ width: layout.width, height: layout.height });
            }}>
              {frameWidth > 0 && (
                <View style={{ width: frameWidth }}>
                  <PhotoFrame uri={uri} alt={title} design={design} crop={crop} guide={guide}
                    cover={cover ? { form, textPosition: coverTextPosition } : undefined}
                    onChange={setCrop} onReady={() => setReady(true)} />
                </View>
              )}
            </View>
            <ScrollView style={wide ? styles.wideControls : styles.controls} contentContainerStyle={styles.options}>
              <AppText variant="caption" color={palette.textMuted}>
                {full ? '사진 전체가 보여요. 조절하려면 채우기를 누르세요.' : '사진을 끌어 옮기고 두 손가락으로 크기를 조절하세요.'}
              </AppText>
              <View style={styles.row}>
                <View style={styles.fitGroup}>
                  <ActionButton style={styles.fit} variant={!full ? 'primary' : 'secondary'}
                    accessibilityState={{ selected: !full }} onPress={() => { if (full) setCrop(fill); }}>
                    채우기
                  </ActionButton>
                  <ActionButton style={styles.fit} variant={full ? 'primary' : 'secondary'}
                    accessibilityState={{ selected: full }} onPress={() => {
                      if (!full) setFill(crop);
                      setCrop({ ...CENTER_CROP, fit: 'contain' });
                    }}>
                    전체 보기
                  </ActionButton>
                </View>
                <View style={styles.zoomGroup}>
                  <ActionButton style={styles.zoom} variant="secondary" accessibilityLabel="축소"
                    disabled={full || crop.zoom <= 1} onPress={() => zoom(-.1)}>−</ActionButton>
                  <AppText accessibilityLiveRegion="polite">{Math.round(crop.zoom * 100)}%</AppText>
                  <ActionButton style={styles.zoom} variant="secondary" accessibilityLabel="확대"
                    disabled={full || crop.zoom >= 3} onPress={() => zoom(.1)}>＋</ActionButton>
                </View>
              </View>
              <View style={styles.row}>
                <View style={styles.arrows}>
                  {DIRECTIONS.map(([name, label, axis, amount]) => (
                    <Pressable key={name} accessibilityRole="button" accessibilityLabel={`사진 ${label} 이동`}
                      disabled={full} accessibilityState={{ disabled: full }}
                      style={({ pressed }) => [styles.arrow, {
                        backgroundColor: pressed ? palette.accentSoft : palette.surfaceMuted, opacity: full ? .5 : 1,
                      }]}
                      onPress={() => setCrop(value => ({
                        ...value, [axis]: Math.min(100, Math.max(0, value[axis] + amount)),
                      }))}>
                      <Ionicons name={name} size={20} color={palette.accent} />
                    </Pressable>
                  ))}
                </View>
                <ActionButton variant="secondary" style={styles.reset} accessibilityLabel="크기와 위치 초기화"
                  onPress={() => { setCrop(CENTER_CROP); setFill(CENTER_CROP); }}>초기화</ActionButton>
              </View>
              <View style={styles.row}>
                <AppText>적용 범위</AppText>
                <ActionButton style={styles.fit} variant={common ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: common }} onPress={() => setCommon(true)}>공통</ActionButton>
                <ActionButton style={styles.fit} variant={common ? 'secondary' : 'primary'}
                  accessibilityState={{ selected: !common }} onPress={() => setCommon(false)}>이 디자인만</ActionButton>
              </View>
              <AppText variant="caption" color={palette.textMuted}>
                {common ? '다른 디자인에서 따로 맞춘 구도는 그대로 유지돼요.'
                  : `${getInvitationThemeLabel(design)}에서만 이 구도로 보여요.`}
              </AppText>
            </ScrollView>
          </View>
        ) : (
          <PreviewImage uri={uri} alt={title} style={styles.viewer} fit="contain" />
        )}
        <View style={styles.row}>
          <ActionButton variant="secondary" style={styles.option} onPress={onClose}>
            {adjusting ? '취소' : '닫기'}
          </ActionButton>
          {adjusting ? (
            <ActionButton style={styles.option} disabled={!ready}
              onPress={() => onApply(updatePhotoSettings(settings, design, common, crop))}>
              {common ? '공통 적용' : '이 디자인에 적용'}
            </ActionButton>
          ) : (
            <ActionButton style={styles.option} onPress={() => setAdjusting(true)}>사진 맞추기</ActionButton>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: APP_SPACING.sm, gap: APP_SPACING.xs },
  work: { flex: 1, gap: APP_SPACING.xs },
  wide: { flexDirection: 'row' },
  preview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, width: '100%' },
  controls: { flexGrow: 0, flexShrink: 1, maxHeight: '62%' },
  wideControls: { flex: 1 },
  options: { gap: APP_SPACING.xs },
  row: { flexDirection: 'row', gap: APP_SPACING.xs, alignItems: 'center', flexWrap: 'wrap' },
  option: { flexGrow: 1, flexBasis: 116, paddingHorizontal: APP_SPACING.xs },
  fitGroup: { flexDirection: 'row', flexGrow: 1, flexBasis: 140, gap: 4 },
  fit: { flex: 1, minWidth: 56, paddingHorizontal: 2 },
  zoomGroup: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  zoom: { width: 48, paddingHorizontal: 4 },
  arrows: { flexDirection: 'row', flexGrow: 1, flexBasis: 204, gap: 4 },
  reset: { minWidth: 72, paddingHorizontal: APP_SPACING.xs },
  arrow: { flex: 1, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
