import { Stack, usePathname, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { PlayUpdateDialog, PlayUpdateDraftWork } from '../components/PlayUpdateDialog';
import { resolveAppColorScheme } from '../constants/theme';
import { AppStateProvider } from '../contexts/AppStateContext';
import { useAuth } from '../contexts/AuthContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { useAppDeepLinkHandler } from '../hooks/useAppDeepLinkHandler';
import { isInvitationUpdateReady } from '../lib/playUpdates/session';

function AppNavigator() {
  const { themePreference, isReady: preferencesReady } = usePreferences();
  const { isReady: authReady } = useAuth();
  const path = usePathname();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const [draftBusy, setDraftBusy] = useState(false);
  const systemColorScheme = useColorScheme();
  const colorScheme = resolveAppColorScheme(systemColorScheme, themePreference);

  const linkReady = useAppDeepLinkHandler();
  const readyForPlayUpdate = isInvitationUpdateReady({
    path, authReady, preferencesReady, linkReady, navigationReady, draftBusy,
  });

  return (
    <>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <PlayUpdateDraftWork.Provider value={setDraftBusy}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" />
        </Stack>
      </PlayUpdateDraftWork.Provider>
      <PlayUpdateDialog ready={readyForPlayUpdate} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AppStateProvider>
          <AppNavigator />
        </AppStateProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}
