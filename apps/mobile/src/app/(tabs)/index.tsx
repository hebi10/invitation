import { useRouter } from 'expo-router';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { ActionButton } from '../../components/ActionButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { DraftInvitationsSection } from '../../components/DraftInvitationsSection';
import { ThemePreviewGallery } from '../../components/ThemePreviewGallery';
import { WebPreviewNotice } from '../../components/WebPreviewNotice';
import { APP_SPACING } from '../../constants/uiTokens';
import { useAuth } from '../../contexts/AuthContext';
import { usePreferences } from '../../contexts/PreferencesContext';
import {
  INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS,
  INVITATION_PREMIUM_PRICE_LABEL,
} from '../../lib/invitationProductPolicy';

export default function MyInvitationsScreen() {
  const router = useRouter();
  const { isReady: isAuthReady } = useAuth();
  const { isReady: isPreferencesReady, palette } = usePreferences();
  const isExpoWebPreview = Platform.OS === 'web';

  if (!(isAuthReady && isPreferencesReady)) {
    return (
      <AppScreen title="홈">
        <View style={styles.loading}>
          <ActivityIndicator color={palette.accent} />
          <AppText variant="muted">저장한 연동 정보를 확인하고 있습니다.</AppText>
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen
      title="맞춤모청"
      subtitle="모바일 청첩장 · 초대장 만들기"
      compactHeader
    >
      {isExpoWebPreview ? <WebPreviewNotice /> : null}
      <View style={styles.creation}>
        <ActionButton fullWidth onPress={() => router.push('/create')}>
          새 청첩장 만들기
        </ActionButton>
        <AppText variant="muted">
          {INVITATION_PREMIUM_PRICE_LABEL} · 생성일부터 {INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월
        </AppText>
      </View>
      <ThemePreviewGallery variant="compact" />
      <View style={styles.accountActions}>
        <ActionButton
          variant="secondary"
          fullWidth
          disabled={isExpoWebPreview}
          onPress={() => router.push({ pathname: '/login', params: { next: '/guide' } })}
        >
          기존 청첩장 연결
        </ActionButton>
        <AppText variant="caption" color={palette.textMuted}>
          PC에서 만든 청첩장도 같은 고객 계정이나 앱 연동 링크로 관리할 수 있습니다.
        </AppText>
        <ActionButton variant="secondary" fullWidth onPress={() => router.push('/guide')}>
          마이페이지에서 내 청첩장 관리
        </ActionButton>
      </View>
      <DraftInvitationsSection />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  creation: { alignItems: 'center', gap: APP_SPACING.xs },
  accountActions: { gap: APP_SPACING.xs },
});
