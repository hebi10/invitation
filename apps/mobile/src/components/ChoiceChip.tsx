import { Ionicons } from '@expo/vector-icons';
import type { PropsWithChildren } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { APP_BUTTON_RADIUS, APP_CONTROL_MIN_HEIGHT, getScaledTypography } from '../constants/uiTokens';
import { useVisualPreferences } from '../contexts/PreferencesContext';

type ChoiceChipProps = {
  label: string;
  selected: boolean;
  showCheck?: boolean;
  onPress: () => void;
};

export function ChoiceGroup({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { palette } = useVisualPreferences();
  return (
    <View style={[styles.track, { backgroundColor: palette.buttonSecondary }, style]}>
      {children}
    </View>
  );
}

export function ChoiceChip({ label, selected, showCheck = true, onPress }: ChoiceChipProps) {
  const { palette, fontScale } = useVisualPreferences();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={selected ? `${label}, 선택됨` : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.content, selected && styles.selected, selected && { backgroundColor: palette.buttonSelected }]}>
        {showCheck && selected ? <Ionicons name="checkmark" size={15} color={palette.text} /> : null}
        <Text
          style={[
            styles.label,
            { color: selected ? palette.text : palette.textMuted },
            getScaledTypography(showCheck ? 'chip' : 'segment', fontScale),
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    paddingHorizontal: 4,
    borderRadius: APP_BUTTON_RADIUS,
  },
  chip: {
    flex: 1,
    minWidth: 48,
    minHeight: APP_CONTROL_MIN_HEIGHT,
    paddingVertical: 4,
  },
  content: {
    flexGrow: 1,
    paddingVertical: 6,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: { flexShrink: 1, textAlign: 'center' },
  selected: {
    borderRadius: APP_BUTTON_RADIUS - 2,
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.09,
    shadowRadius: 4,
  },
});
