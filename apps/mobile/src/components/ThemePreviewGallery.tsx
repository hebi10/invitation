import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { findGuideSamplePageUrl, getDesignPreview, guideSamplePages } from '../constants/content';
import { themePreviewImages } from '../constants/themePreviewImages';
import { APP_SPACING } from '../constants/uiTokens';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import type { MobileInvitationProductTier } from '../types/mobileInvitation';
import { AppText } from './AppText';

type ThemePreviewGalleryProps = {
  tier?: MobileInvitationProductTier;
  variant?: 'detailed' | 'compact';
};

export function ThemePreviewGallery({ tier = 'premium', variant = 'detailed' }: ThemePreviewGalleryProps) {
  const { palette } = useVisualPreferences();
  const { showToast } = useAppFeedback();
  const isCompact = variant === 'compact';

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

  return (
    <View style={styles.wrapper}>
      {isCompact ? <AppText variant="title" accessibilityRole="header">청첩장 예시</AppText> : (
        <AppText variant="muted">기본형으로 만든 뒤 관리 화면에서 같은 내용으로 여섯 디자인을 모두 사용할 수 있습니다.</AppText>
      )}
      <View style={isCompact ? styles.grid : styles.wrapper}>
        {guideSamplePages.map(({ themeKey }) => {
          const theme = getDesignPreview(themeKey);
          const url = findGuideSamplePageUrl(theme.key, tier);
          return (
            <Pressable
              key={theme.key}
              accessibilityRole="button"
              accessibilityLabel={`${theme.label} 예시 청첩장 열기`}
              disabled={!url}
              onPress={() => url ? void openPreview(url) : undefined}
              style={({ pressed }) => [
                styles.item, isCompact ? styles.compactItem : styles.row,
                { borderColor: palette.cardBorder, backgroundColor: palette.surface },
                pressed && styles.pressed,
              ]}
            >
              <Image
                source={themePreviewImages[theme.key]}
                cachePolicy="none"
                style={[isCompact ? styles.image : styles.thumbnail, { backgroundColor: palette.surfaceMuted }]}
                contentFit="contain"
                contentPosition="top"
                alt=""
              />
              <View style={isCompact ? styles.compactCaption : styles.copy}>
                <AppText variant={isCompact ? 'caption' : 'cardTitle'} style={styles.label}>{theme.label}</AppText>
                {!isCompact ? (
                  <>
                    <AppText variant="caption" color={palette.textMuted}>{theme.description}</AppText>
                    <AppText color={palette.accent}>샘플 보기 <Ionicons name="chevron-forward" size={12} /></AppText>
                  </>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: APP_SPACING.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: APP_SPACING.xs },
  item: { borderWidth: 1 },
  compactItem: { flexGrow: 1, flexBasis: '30%', minWidth: 76 },
  row: { flexDirection: 'row', alignItems: 'center', padding: APP_SPACING.xs },
  image: { width: '100%', aspectRatio: 9 / 14 },
  thumbnail: { width: 86, height: 134 },
  compactCaption: { alignItems: 'center', paddingVertical: APP_SPACING.xs },
  label: { fontWeight: '600' },
  pressed: { opacity: 0.88 },
  copy: { paddingLeft: APP_SPACING.sm, gap: APP_SPACING.xs, flex: 1 },
});
