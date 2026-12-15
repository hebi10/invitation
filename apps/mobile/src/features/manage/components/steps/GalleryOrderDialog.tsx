import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Modal, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { gridTarget } from '../../photoControls';
import type { ManageGalleryPreviewItem } from '../../shared';
import { PreviewImage } from './PhotoFrame';

type OrderProps = {
  items: ManageGalleryPreviewItem[];
  onReorder: (from: number, to: number) => void;
  onClose: () => void;
};

// Keep every destination visible while a finger owns the gesture.
function gridFor(count: number, width: number, height: number) {
  let columns = 1;
  let cell = 0;
  for (let i = 1; i <= count; i++) {
    const candidate = Math.min(Math.floor(width / i), Math.floor(height / Math.ceil(count / i)), 160);
    if (candidate > cell) {
      columns = i;
      cell = candidate;
    }
  }
  return { columns, cell };
}

export function GalleryOrderDialog({ items, onReorder, onClose }: OrderProps) {
  const { palette } = useVisualPreferences();
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<{ from: number; to: number; dx: number; dy: number } | null>(null);
  const start = useRef<{ from: number; x: number; y: number } | null>(null);
  const { columns, cell } = gridFor(items.length, bounds.width, bounds.height);

  const reset = () => {
    start.current = null;
    setDrag(null);
  };
  const move = ({ nativeEvent }: GestureResponderEvent, release: boolean) => {
    if (!start.current) return;
    const { from, x, y } = start.current;
    const dx = nativeEvent.pageX - x;
    const dy = nativeEvent.pageY - y;
    const to = gridTarget(from, dx, dy, cell, columns, items.length);
    if (release) {
      reset();
      if (from !== to) onReorder(from, to);
    } else setDrag({ from, to, dx, dy });
  };

  return (
    <Modal visible onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={[styles.page, { backgroundColor: palette.surface }]}>
        <AppText variant="title" accessibilityRole="header">갤러리 순서</AppText>
        <AppText variant="muted" accessibilityLiveRegion="polite">
          {drag ? `사진 ${drag.from + 1} → ${drag.to + 1}번째` : '사진을 원하는 자리로 끌어 놓으세요.'}
        </AppText>
        <View style={styles.board} onLayout={({ nativeEvent: { layout } }) => {
          reset();
          setBounds({ width: layout.width, height: layout.height });
        }}>
          {cell > 0 && (
            <View style={[styles.grid, { width: columns * cell }]}>
              {items.map((item, index) => (
                <View key={item.id} accessible accessibilityRole="adjustable"
                  accessibilityLabel={`갤러리 사진 ${index + 1}`}
                  accessibilityValue={{ min: 1, max: items.length, now: index + 1 }}
                  accessibilityActions={[{ name: 'increment', label: '뒤로' }, { name: 'decrement', label: '앞으로' }]}
                  onAccessibilityAction={({ nativeEvent }) => {
                    const to = index + (nativeEvent.actionName === 'increment' ? 1 : -1);
                    if (to >= 0 && to < items.length) onReorder(index, to);
                  }}
                  style={[styles.item, { width: cell, height: cell },
                    drag?.to === index && { backgroundColor: palette.accent },
                    drag?.from === index && {
                      transform: [{ translateX: drag.dx }, { translateY: drag.dy }], zIndex: 1, opacity: .75,
                    }]}
                  onStartShouldSetResponder={() => true}
                  onResponderGrant={({ nativeEvent }) => {
                    start.current = { from: index, x: nativeEvent.pageX, y: nativeEvent.pageY };
                    setDrag({ from: index, to: index, dx: 0, dy: 0 });
                  }}
                  onResponderMove={event => move(event, false)} onResponderRelease={event => move(event, true)}
                  onResponderTerminate={reset}>
                  <View style={styles.photo} pointerEvents="none">
                    <PreviewImage uri={item.previewUrl} alt={`사진 ${index + 1}`} style={styles.photo} />
                    <View style={styles.handle}>
                      <AppText variant="caption" color="white">{index + 1}</AppText>
                      <Ionicons name="reorder-three" color="white" size={19} />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
        <ActionButton fullWidth onPress={onClose}>완료</ActionButton>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: APP_SPACING.md, gap: APP_SPACING.sm },
  board: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { padding: 3 },
  photo: { flex: 1, width: '100%' },
  handle: {
    position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 5,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,.65)',
  },
});
