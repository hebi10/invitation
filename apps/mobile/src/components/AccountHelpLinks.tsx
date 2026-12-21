import { useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Keyboard, Linking, StyleSheet, View } from 'react-native';

import { usePreferences } from '../contexts/PreferencesContext';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';

export function AccountHelpLinks() {
  const { apiBaseUrl, palette } = usePreferences();
  const [opening, setOpening] = useState(false);

  const openAccountPage = async (path: '/signup' | '/forgot-password') => {
    if (opening) return;
    setOpening(true);
    Keyboard.dismiss();
    try {
      const accountUrl = new URL(path, apiBaseUrl);
      accountUrl.searchParams.set('from', 'mobile');
      const url = accountUrl.toString();
      try {
        // Keep the Android tab on the app's back stack so closing it returns to the form.
        await WebBrowser.openBrowserAsync(url, { controlsColor: palette.accent, createTask: false });
      } catch {
        await Linking.openURL(url);
      }
    } catch {
      Alert.alert('계정 페이지를 열지 못했습니다', '네트워크 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setOpening(false);
    }
  };

  return (
    <View style={styles.container}>
      <AppText variant="caption" color={palette.textMuted}>
        가입이나 비밀번호 재설정을 마치면 브라우저를 닫고 앱에서 로그인해 주세요.
      </AppText>
      <View style={styles.actions}>
        <ActionButton
          variant="secondary"
          disabled={opening}
          onPress={() => void openAccountPage('/signup')}
          accessibilityHint="브라우저에서 회원가입 페이지를 엽니다"
          style={styles.action}
        >
          회원가입
        </ActionButton>
        <ActionButton
          variant="secondary"
          disabled={opening}
          onPress={() => void openAccountPage('/forgot-password')}
          accessibilityHint="브라우저에서 비밀번호 재설정 페이지를 엽니다"
          style={styles.action}
        >
          비밀번호 재설정
        </ActionButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
});
