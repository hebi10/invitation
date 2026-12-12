import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { designThemes, findGuideSamplePageUrl, getDesignPreview, homeSampleThemeKeys } from '../constants/content';
import { themePreviewImages } from '../constants/themePreviewImages';
import { APP_SPACING } from '../constants/uiTokens';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import type { MobileInvitationProductTier } from '../types/mobileInvitation';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';

const homeSampleThemes = homeSampleThemeKeys.map(getDesignPreview);

type ThemePreviewGalleryProps = {
  tier?: MobileInvitationProductTier;
  variant?: 'detailed' | 'compact';
};

export function ThemePreviewGallery({ tier = 'premium', variant = 'detailed' }: ThemePreviewGalleryProps) {
  const { palette } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const { showToast } = useAppFeedback();
  const isCompact = variant === 'compact';
  const [showAll, setShowAll] = useState(false);
  const gallery = useRef<ScrollView>(null);
  const themes = isCompact && !showAll ? homeSampleThemes : designThemes;
  const spaceAroundCards = 2 * (APP_SPACING.md + APP_SPACING.sm) + APP_SPACING.lg;
  const itemWidth = isCompact
    ? Math.min(160, Math.max(96, Math.floor((width - spaceAroundCards) / 2)))
    : Math.min(248, Math.max(112, Math.floor((width - 76) / 2)));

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
      {isCompact ? (
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header">
            {showAll ? '전체 디자인' : '대표 예시'} {themes.length}종
          </AppText>
          <ActionButton
            variant="secondary"
            accessibilityState={{ expanded: showAll }}
            onPress={() => setShowAll(current => !current)}
          >
            {showAll ? '대표 예시 보기' : `전체 ${designThemes.length}종 보기`}
          </ActionButton>
        </View>
      ) : null}
      <AppText variant="caption" color={palette.textMuted}>
        {isCompact && showAll
          ? '한글 서약장은 사진 없이도 이름과 예식 일정으로 완성할 수 있어요.'
          : '옆으로 넘겨 웨딩 디자인을 비교해 보세요.'}
      </AppText>
      <ScrollView
        ref={gallery}
        onContentSizeChange={() => {
          if (!isCompact) return;
          if (showAll) gallery.current?.scrollToEnd({ animated: false });
          else gallery.current?.scrollTo({ x: 0, animated: false });
        }}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel="청첩장 디자인 미리보기"
        contentContainerStyle={styles.gallery}
        snapToInterval={itemWidth + APP_SPACING.sm}
        decelerationRate="fast"
      >
        {themes.map((theme) => {
          const url = findGuideSamplePageUrl(theme.key, tier);
          const preview = themePreviewImages[theme.key];
          const itemStyle = [
            styles.item,
            { width: itemWidth, borderColor: palette.cardBorder, backgroundColor: palette.surface },
          ];
          const imageStyle = [
            styles.image,
            isCompact && styles.compactImage,
            { backgroundColor: palette.surfaceMuted },
          ];
          const thumbnail = preview ? (
            <Image
              source={preview}
              style={imageStyle}
              contentFit="contain"
              contentPosition="top"
              alt={isCompact ? '' : `${theme.label} 디자인 참고 이미지`}
            />
          ) : (
            <View style={[imageStyle, styles.textPreview]}>
              <AppText variant="title">{theme.label}</AppText>
            </View>
          );

          if (isCompact) {
            return (
              <Pressable
                key={theme.key}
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
            );
          }

          return (
            <View key={theme.key} style={itemStyle}>
              {thumbnail}
              <View style={styles.copy}>
                <AppText accessibilityRole="header" style={styles.title}>{theme.label}</AppText>
                <AppText variant="muted" style={styles.description}>{theme.description}</AppText>
                <AppText variant="caption" color={palette.textMuted}>신민제·김현지 공개 샘플</AppText>
                <ActionButton
                  variant="secondary"
                  fullWidth
                  disabled={!url}
                  accessibilityLabel={`${theme.label} 프리미엄 샘플 열기`}
                  onPress={() => url ? void openPreview(url) : undefined}
                >
                  샘플 보기
                </ActionButton>
              </View>
            </View>
          );
        })}
      </ScrollView>
      {isCompact ? null : (
        <AppText variant="caption" color={palette.textMuted}>
          이미지는 디자인 참고용입니다. 샘플 보기를 누르면 신민제·김현지의 공개 샘플 청첩장이 열립니다.
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: APP_SPACING.sm },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: APP_SPACING.xs },
  gallery: { gap: APP_SPACING.sm, paddingBottom: 4, alignItems: 'stretch' },
  item: { borderWidth: 1, borderRadius: 0, gap: 0 },
  image: { width: '100%', aspectRatio: 9 / 14 },
  compactImage: { aspectRatio: 390 / 720 },
  textPreview: { justifyContent: 'center', alignItems: 'center', padding: 16 },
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
  description: { flexGrow: 1 },
});
