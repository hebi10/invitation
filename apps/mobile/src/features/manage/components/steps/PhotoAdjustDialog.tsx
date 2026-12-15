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
import type { ManageFormState } from '../../shared';
import { PhotoFrame, PreviewImage, previewRatio, type CoverTextPosition } from './PhotoFrame';

type PhotoAdjustProps = {
  form: ManageFormState;
  design: PhotoDesign;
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
  form, design, index, uri, initialMode, coverTextPosition, coverFallback, onApply, onClose,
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
  const ratio = previewRatio(design, cover);
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const frameWidth = Math.min(available.width, available.height * ratio);
  const zoom = (change: number) => {
    setCrop(value => ({ ...value, zoom: Math.max(1, Math.min(3, value.zoom + change)) }));
  };
  return (
    <Modal visible onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={[styles.page, { backgroundColor: palette.surface }]}>
        <AppText accessibilityRole="header" variant="cardTitle">
          {title} · {adjusting ? getInvitationThemeLabel(design) : '크게 보기'}
        </AppText>
        {adjusting ? (
          <View style={[styles.work, wide && styles.wide]}>
            <View style={styles.preview} onLayout={({ nativeEvent: { layout } }) => {
              setAvailable({ width: layout.width, height: layout.height });
            }}>
              {frameWidth > 0 && (
                <View style={{ width: frameWidth }}>
                  <PhotoFrame uri={uri} alt={title} design={design} crop={crop}
                    cover={cover ? { form, textPosition: coverTextPosition } : undefined}
                    onChange={setCrop} onReady={() => setReady(true)} />
                </View>
              )}
            </View>
            <ScrollView style={styles.controls} contentContainerStyle={styles.options}>
              <View style={styles.row}>
                <ActionButton style={styles.option} variant={!full ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: !full }} onPress={() => { if (full) setCrop(fill); }}>
                  채우기
                </ActionButton>
                <ActionButton style={styles.option} variant={full ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: full }} onPress={() => {
                    if (!full) setFill(crop);
                    setCrop({ ...CENTER_CROP, fit: 'contain' });
                  }}>
                  전체 보기
                </ActionButton>
              </View>
              {full ? (
                <AppText variant="muted">사진 전체가 보이도록 여백이 생겨요. 크기와 위치는 채우기에서 조절하세요.</AppText>
              ) : (
                <>
                  <AppText variant="muted">사진을 끌어 옮기고 두 손가락으로 크기를 조절하세요.</AppText>
                  <View style={styles.row}>
                    <ActionButton style={styles.zoom} variant="secondary" accessibilityLabel="축소"
                      disabled={crop.zoom <= 1} onPress={() => zoom(-.1)}>−</ActionButton>
                    <AppText accessibilityLiveRegion="polite">{Math.round(crop.zoom * 100)}%</AppText>
                    <ActionButton style={styles.zoom} variant="secondary" accessibilityLabel="확대"
                      disabled={crop.zoom >= 3} onPress={() => zoom(.1)}>＋</ActionButton>
                  </View>
                  <View style={styles.row}>
                    {DIRECTIONS.map(([name, label, axis, amount]) => (
                      <Pressable key={name} accessibilityRole="button" accessibilityLabel={`사진 ${label} 이동`}
                        style={({ pressed }) => [styles.arrow, { backgroundColor: pressed ? palette.accentSoft : palette.surfaceMuted }]}
                        onPress={() => setCrop(value => ({
                          ...value, [axis]: Math.min(100, Math.max(0, value[axis] + amount)),
                        }))}>
                        <Ionicons name={name} size={20} color={palette.accent} />
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              <AppText variant="cardTitle">적용 범위</AppText>
              <View style={styles.row}>
                <ActionButton style={styles.option} variant={common ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: common }} onPress={() => setCommon(true)}>공통</ActionButton>
                <ActionButton style={styles.option} variant={common ? 'secondary' : 'primary'}
                  accessibilityState={{ selected: !common }} onPress={() => setCommon(false)}>이 디자인만</ActionButton>
              </View>
              <AppText variant="muted">
                {common ? '현재 디자인과 공통 구도를 쓰는 디자인에 적용해요. 따로 맞춘 다른 디자인은 유지돼요.'
                  : `${getInvitationThemeLabel(design)}에서만 이 구도로 보여요.`}
              </AppText>
              {!cover && <AppText variant="muted">갤러리의 사진 위치에 따라 보이는 영역이 달라요. 편집본 미리보기에서 확인하세요.</AppText>}
              <ActionButton variant="secondary" onPress={() => { setCrop(CENTER_CROP); setFill(CENTER_CROP); }}>
                크기와 위치 초기화
              </ActionButton>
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
  page: { flex: 1, padding: APP_SPACING.md, gap: APP_SPACING.sm },
  work: { flex: 1, gap: APP_SPACING.sm },
  wide: { flexDirection: 'row' },
  preview: { flex: 1.3, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, width: '100%' },
  controls: { flex: 1 },
  options: { gap: APP_SPACING.sm, paddingBottom: APP_SPACING.sm },
  row: { flexDirection: 'row', gap: APP_SPACING.xs, alignItems: 'center', flexWrap: 'wrap' },
  option: { flexGrow: 1, flexBasis: 116 },
  zoom: { flex: 1, minWidth: 48 },
  arrow: { flex: 1, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
