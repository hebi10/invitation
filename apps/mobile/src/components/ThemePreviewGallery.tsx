import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { findGuideSamplePageUrl, getDesignPreview } from '../constants/content';
import { themePreviewImages } from '../constants/themePreviewImages';
import { APP_SPACING } from '../constants/uiTokens';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import { BASE_WEDDING_THEME } from '../lib/invitationThemes';
import type { MobileInvitationProductTier } from '../types/mobileInvitation';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';

const theme = getDesignPreview(BASE_WEDDING_THEME);

type ThemePreviewGalleryProps = {
  tier?: MobileInvitationProductTier;
  variant?: 'detailed' | 'compact';
};

export function ThemePreviewGallery({ tier = 'premium', variant = 'detailed' }: ThemePreviewGalleryProps) {
  const { palette } = useVisualPreferences();
  const { showToast } = useAppFeedback();
  const isCompact = variant === 'compact';
  const url = findGuideSamplePageUrl(theme.key, tier);

  const openPreview = async (url: string) => {
    try {
      if (Platform.OS === 'web') {
        await Linking.openURL(url);
      } else {
        await WebBrowser.openBrowserAsync(url, { controlsColor: palette.accent });
      }
    } catch {
      showToast('샘플을 열지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.', { tone: 'error' });
    }
  };

  const itemStyle = [styles.item, { borderColor: palette.cardBorder, backgroundColor: palette.surface }];
  const thumbnail = (
    <Image
      source={themePreviewImages[theme.key]}
      style={[styles.image, { backgroundColor: palette.surfaceMuted }]}
      contentFit="contain"
      contentPosition="top"
      alt={isCompact ? '' : `${theme.label} 디자인 참고 이미지`}
    />
  );

  if (isCompact) {
    return (
      <View style={styles.wrapper}>
        <AppText variant="title" accessibilityRole="header">청첩장 예시</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${theme.label} 예시 청첩장 열기`}
          disabled={!url}
          onPress={() => url ? void openPreview(url) : undefined}
          style={({ pressed }) => [itemStyle, pressed && styles.pressed]}
        >
          {thumbnail}
          <View style={styles.compactCaption}>
            <AppText style={styles.compactLabel}>{theme.label}</AppText>
            <Ionicons name="chevron-forward" size={16} color={palette.textMuted} accessible={false} />
          </View>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={itemStyle}>
      {thumbnail}
      <View style={styles.copy}>
        <AppText accessibilityRole="header" style={styles.title}>{theme.label}</AppText>
        <AppText variant="muted">{theme.description}</AppText>
        <ActionButton
          variant="secondary"
          fullWidth
          disabled={!url}
          accessibilityLabel={`${theme.label} 예시 청첩장 열기`}
          onPress={() => url ? void openPreview(url) : undefined}
        >
          샘플 보기
        </ActionButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: APP_SPACING.sm },
  item: { width: '100%', maxWidth: 208, borderWidth: 1 },
  image: { width: '100%', aspectRatio: 9 / 14 },
  compactCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: APP_SPACING.xs,
    gap: APP_SPACING.xs,
  },
  compactLabel: { flexShrink: 1, fontWeight: '600' },
  pressed: { opacity: 0.88 },
  copy: { padding: 12, gap: 8, flex: 1 },
  title: { fontWeight: '600' },
});
