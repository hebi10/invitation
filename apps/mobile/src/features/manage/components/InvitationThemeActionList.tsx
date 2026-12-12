import { Image } from 'expo-image';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { themePreviewImages } from '../../../constants/themePreviewImages';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { getInvitationThemeLabel, getInvitationThemePreviewDescription } from '../../../lib/invitationThemes';
import type { MobileInvitationThemeKey } from '../../../types/mobileInvitation';

type InvitationThemeActionListProps = {
  themes: readonly MobileInvitationThemeKey[];
  currentTheme?: MobileInvitationThemeKey;
  action: 'preview' | 'share';
  busy?: boolean;
  onSelect: (theme: MobileInvitationThemeKey) => void;
};

export function InvitationThemeActionList({
  themes,
  currentTheme,
  action,
  busy = false,
  onSelect,
}: InvitationThemeActionListProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const compactLayout = width < 360 || (width < 390 && fontScale > 1);
  return (
    <View style={styles.list}>
      <AppText variant="muted">
        아래 이미지는 디자인 샘플입니다. 실제 청첩장 내용은 미리보기 또는 공유 시 반영됩니다.
      </AppText>
      {themes.length === 0 ? (
        <AppText variant="muted">사용 가능한 디자인이 없습니다. 청첩장 연결 정보를 확인해 주세요.</AppText>
      ) : null}
      {themes.map((theme) => {
        const isCurrentTheme = currentTheme === theme;
        return (
        <View
          key={theme}
          style={[
            styles.item,
            compactLayout ? styles.itemCompact : null,
            {
              backgroundColor: isCurrentTheme ? palette.accentSoft : palette.surface,
              borderColor: isCurrentTheme ? palette.accent : palette.cardBorder,
            },
          ]}
        >
          {themePreviewImages[theme] ? <Image
            source={themePreviewImages[theme]}
            style={[styles.thumbnail, compactLayout ? styles.thumbnailCompact : null, { backgroundColor: palette.surfaceMuted }]}
            contentFit="contain"
            contentPosition="top"
            alt={`${getInvitationThemeLabel(theme)} 디자인 샘플 이미지`}
          /> : null}
          <View style={styles.details}>
            <AppText variant="cardTitle" style={styles.name}>
              {getInvitationThemeLabel(theme)}
            </AppText>
            <AppText variant="caption" color={palette.textMuted} numberOfLines={3}>
              {getInvitationThemePreviewDescription(theme)}
            </AppText>
            {isCurrentTheme ? (
              <AppText variant="caption" color={palette.accent}>현재 기본 디자인</AppText>
            ) : null}
            <ActionButton
              variant={isCurrentTheme ? 'primary' : 'secondary'}
              fullWidth
              disabled={busy}
              onPress={() => onSelect(theme)}
              accessibilityLabel={`${getInvitationThemeLabel(theme)} ${action === 'preview' ? '미리보기 열기' : '카카오톡 카드 공유'}`}
            >
              {action === 'preview' ? '미리보기' : '카카오톡 공유'}
            </ActionButton>
          </View>
        </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  item: {
    borderWidth: 1,
    borderRadius: 0,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbnail: { width: 108, height: 156 },
  itemCompact: { padding: 10, gap: 10 },
  thumbnailCompact: { width: 84, height: 120 },
  details: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 8 },
  name: { fontWeight: '700' },
});
