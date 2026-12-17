import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { APP_BUTTON_RADIUS, APP_SPACING } from '../constants/uiTokens';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import { AppText } from './AppText';

type DisclosureProps = PropsWithChildren<{
  title: string;
  description?: string;
  defaultExpanded?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  expandWhenPopulated?: boolean;
}>;

export function Disclosure({
  title, description, defaultExpanded = false, expandWhenPopulated = false, children,
  expanded: controlledExpanded, onExpandedChange, disabled = false,
}: DisclosureProps) {
  const { palette } = useVisualPreferences();
  const [localExpanded, setExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? localExpanded;

  useEffect(() => {
    if (expandWhenPopulated && defaultExpanded) setExpanded(true);
  }, [defaultExpanded, expandWhenPopulated]);

  return (
    <View style={[styles.container, { borderColor: palette.buttonSecondary, backgroundColor: palette.surface }]}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        accessibilityLabel={title}
        accessibilityHint={disabled ? undefined : expanded ? '접으려면 두 번 탭하세요' : '내용을 펼치려면 두 번 탭하세요'}
        accessibilityState={{ expanded }}
        onPress={() => {
          if (controlledExpanded === undefined) setExpanded(!expanded);
          onExpandedChange?.(!expanded);
        }}
        style={({ pressed }) => [
          styles.toggle,
          {
            backgroundColor: expanded || pressed ? palette.accentSoft : palette.buttonSecondary,
            opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
          },
        ]}
      >
        <View style={styles.copy}>
          <AppText variant="body" style={styles.title}>{title}</AppText>
          {description ? <AppText variant="muted">{description}</AppText> : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={expanded ? palette.accent : palette.textMuted}
        />
      </Pressable>
      {expanded ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderRadius: APP_BUTTON_RADIUS, overflow: 'hidden' },
  toggle: {
    minHeight: 56,
    paddingHorizontal: APP_SPACING.md,
    paddingVertical: APP_SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: APP_SPACING.md,
  },
  copy: { flex: 1, minWidth: 0, gap: APP_SPACING.xs },
  title: { fontWeight: '700' },
  content: { padding: APP_SPACING.md, gap: APP_SPACING.md },
});
