import { createContext } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { APP_SPACING } from '../constants/uiTokens';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import { usePlayUpdate } from '../lib/playUpdates/usePlayUpdate';
import { ActionButton } from './ActionButton';
import { AppModalFrame } from './AppModalFrame';

export const PlayUpdateDraftWork = createContext<(inProgress: boolean) => void>(() => {});

export function PlayUpdateDialog({ ready }: { ready: boolean }) {
  const { width, fontScale: systemFontScale } = useWindowDimensions();
  const { fontScale } = useVisualPreferences();
  const update = usePlayUpdate(ready);
  if (!update.copy) return null;

  const stackActions = width < 360 || fontScale * systemFontScale >= 1.3;
  return (
    <AppModalFrame
      visible={update.visible}
      placement="center"
      title={update.copy.title}
      description={update.copy.message}
      onClose={update.dismiss}
      hideBackdropFromAccessibility
      cardStyle={styles.card}
      footer={(
        <View style={[styles.actions, stackActions && styles.stacked]}>
          <ActionButton variant="secondary" style={!stackActions && styles.action} onPress={update.dismiss}>
            나중에
          </ActionButton>
          <ActionButton style={!stackActions && styles.action} disabled={update.working} onPress={() => { void update.confirm(); }}>
            {update.copy.confirm}
          </ActionButton>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    maxWidth: 280,
    paddingHorizontal: APP_SPACING.sm,
    gap: APP_SPACING.xs / 2,
  },
  actions: { flexDirection: 'row', gap: APP_SPACING.xs },
  stacked: { flexDirection: 'column' },
  action: { flex: 1, paddingHorizontal: APP_SPACING.xs },
});
