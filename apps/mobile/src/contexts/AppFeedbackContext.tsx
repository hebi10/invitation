import {
  addNetworkStateListener,
  getNetworkStateAsync,
  type NetworkState,
  NetworkStateType,
} from 'expo-network';
import type { PropsWithChildren } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Platform,
  StyleSheet,
  Vibration,
  View,
} from 'react-native';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { APP_SPACING } from '../constants/uiTokens';

import { usePreferences } from './PreferencesContext';

export type AppToastTone = 'success' | 'error' | 'notice' | 'neutral';

type AppToastState = {
  id: number;
  message: string;
  tone: AppToastTone;
};

type AppFeedbackContextValue = {
  showToast: (
    message: string,
    options?: {
      tone?: AppToastTone;
      durationMs?: number;
    }
  ) => void;
  dismissToast: () => void;
  isOffline: boolean;
  refreshConnectivity: () => Promise<void>;
};

const DEFAULT_TOAST_DURATION_MS = 2800;
const OFFLINE_CONFIRM_DELAY_MS = 1500;
const SUCCESS_VIBRATION_DURATION_MS = 12;
const AppFeedbackContext = createContext<AppFeedbackContextValue | null>(null);

async function readNetworkState() {
  try {
    return await getNetworkStateAsync();
  } catch {
    // 기기 상태를 읽지 못한 경우에는 연결 끊김을 확정할 수 없다.
    return undefined;
  }
}

function isDisconnected(state: NetworkState | undefined) {
  if (state?.isConnected !== false || state.isInternetReachable !== false) return false;
  // Android 9 이하에서 Expo SDK 55는 활성 네트워크가 없는 경우에도 UNKNOWN을 반환한다.
  return state.type === NetworkStateType.NONE ||
    (Platform.OS === 'android' && Platform.Version < 29 && state.type === NetworkStateType.UNKNOWN);
}

export function AppFeedbackProvider({ children }: PropsWithChildren) {
  const { palette } = usePreferences();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<AppToastState | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const dismissTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSerialRef = useRef(0);
  const offlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectivityRequestIdRef = useRef(0);

  const dismissToast = useCallback(() => {
    if (dismissTimeoutRef.current) {
      clearTimeout(dismissTimeoutRef.current);
      dismissTimeoutRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      options: {
        tone?: AppToastTone;
        durationMs?: number;
      } = {}
    ) => {
      const trimmedMessage = message.trim();
      if (!trimmedMessage) {
        return;
      }

      if (dismissTimeoutRef.current) {
        clearTimeout(dismissTimeoutRef.current);
      }

      const tone = options.tone ?? 'neutral';
      toastSerialRef.current += 1;
      const nextToast = {
        id: toastSerialRef.current,
        message: trimmedMessage,
        tone,
      } satisfies AppToastState;

      setToast(nextToast);

      if (tone === 'success' && Platform.OS !== 'web') {
        Vibration.vibrate(SUCCESS_VIBRATION_DURATION_MS);
      }

      dismissTimeoutRef.current = setTimeout(() => {
        setToast((current) => (current?.id === nextToast.id ? null : current));
        dismissTimeoutRef.current = null;
      }, options.durationMs ?? (tone === 'error' ? 5000 : DEFAULT_TOAST_DURATION_MS));
    },
    []
  );

  const cancelConnectivityCheck = useCallback(() => {
    connectivityRequestIdRef.current += 1;
    if (offlineTimerRef.current !== null) {
      clearTimeout(offlineTimerRef.current);
      offlineTimerRef.current = null;
    }
  }, []);

  const refreshConnectivity = useCallback(async (event?: NetworkState) => {
    cancelConnectivityCheck();
    const requestId = connectivityRequestIdRef.current;
    const state = event ?? await readNetworkState();
    if (requestId !== connectivityRequestIdRef.current) return;

    const disconnected = isDisconnected(state);
    if (!disconnected || Platform.OS === 'web') {
      setIsOffline(disconnected);
      return;
    }

    // Wi-Fi와 모바일 데이터 사이를 전환할 때는 두 연결이 잠시 모두 사라질 수 있다.
    offlineTimerRef.current = setTimeout(async () => {
      offlineTimerRef.current = null;
      const current = await readNetworkState();
      if (requestId === connectivityRequestIdRef.current) {
        setIsOffline(isDisconnected(current));
      }
    }, OFFLINE_CONFIRM_DELAY_MS);
  }, [cancelConnectivityCheck]);

  useEffect(() => {
    let active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const network = addNetworkStateListener(state => {
      if (active) void refreshConnectivity(state);
    });
    const app = AppState.addEventListener('change', state => {
      active = state === 'active';
      if (active) {
        void refreshConnectivity();
      } else {
        cancelConnectivityCheck();
      }
    });
    if (active) void refreshConnectivity();

    return () => {
      cancelConnectivityCheck();
      network.remove();
      app?.remove();
    };
  }, [cancelConnectivityCheck, refreshConnectivity]);

  useEffect(() => {
    return () => {
      if (dismissTimeoutRef.current) {
        clearTimeout(dismissTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!toast || Platform.OS === 'web') {
      return;
    }

    const label = toast.tone === 'error' ? '오류'
      : toast.tone === 'success' ? '성공'
        : toast.tone === 'notice' ? '주의' : '안내';
    AccessibilityInfo.announceForAccessibility(`${label} 알림: ${toast.message}`);
  }, [toast]);

  useEffect(() => {
    if (!isOffline || Platform.OS === 'web') {
      return;
    }

    AccessibilityInfo.announceForAccessibility(
      '오프라인 상태입니다. 연결이 복구되면 다시 시도해 주세요.'
    );
  }, [isOffline]);

  const toastStyle = useMemo(() => {
    if (!toast) {
      return null;
    }

    if (toast.tone === 'success') {
      return {
        backgroundColor: palette.successSoft,
        borderColor: palette.success,
        textColor: palette.success,
      };
    }

    if (toast.tone === 'error') {
      return {
        backgroundColor: palette.dangerSoft,
        borderColor: palette.danger,
        textColor: palette.danger,
      };
    }

    if (toast.tone === 'notice') {
      return {
        backgroundColor: palette.noticeSoft,
        borderColor: palette.notice,
        textColor: palette.notice,
      };
    }

    return {
      backgroundColor: palette.surface,
      borderColor: palette.cardBorder,
      textColor: palette.text,
    };
  }, [palette.cardBorder, palette.danger, palette.dangerSoft, palette.notice, palette.noticeSoft, palette.success, palette.successSoft, palette.surface, palette.text, toast]);

  const toastToneLabel = toast?.tone === 'error' ? '오류'
    : toast?.tone === 'success' ? '성공'
      : toast?.tone === 'notice' ? '주의' : '안내';

  const value = useMemo<AppFeedbackContextValue>(
    () => ({
      showToast,
      dismissToast,
      isOffline,
      refreshConnectivity,
    }),
    [dismissToast, isOffline, refreshConnectivity, showToast]
  );

  return (
    <AppFeedbackContext.Provider value={value}>
      {children}
      <View style={styles.overlay}>
        {isOffline ? (
          <View
            accessible
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.offlineBanner,
              {
                top: insets.top + APP_SPACING.sm,
                backgroundColor: palette.noticeSoft,
                borderColor: palette.cardBorder,
              },
            ]}
          >
            <AppText color={palette.notice} style={styles.bannerText}>
              오프라인 상태입니다. 연결이 복구되면 다시 시도해 주세요.
            </AppText>
          </View>
        ) : null}

        {toast && toastStyle ? (
          <View
            accessible
            accessibilityRole={toast.tone === 'error' ? 'alert' : 'text'}
            accessibilityLabel={`${toastToneLabel}: ${toast.message}`}
            accessibilityLiveRegion={toast.tone === 'error' ? 'assertive' : 'polite'}
            style={[
              styles.toast,
              {
                bottom: insets.bottom + 84,
                backgroundColor: toastStyle.backgroundColor,
                borderColor: toastStyle.borderColor,
              },
            ]}
          >
            <AppText variant="caption" color={toastStyle.textColor} style={styles.toastTone}>
              {toastToneLabel}
            </AppText>
            <AppText color={toastStyle.textColor} style={styles.toastText}>
              {toast.message}
            </AppText>
          </View>
        ) : null}
      </View>
    </AppFeedbackContext.Provider>
  );
}

export function useAppFeedback() {
  const context = useContext(AppFeedbackContext);
  if (!context) {
    throw new Error('useAppFeedback must be used within AppFeedbackProvider.');
  }

  return context;
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: 'box-none',
  },
  offlineBanner: {
    position: 'absolute',
    alignSelf: 'center',
    width: '90%',
    maxWidth: 640,
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: APP_SPACING.md,
    paddingVertical: APP_SPACING.sm,
  },
  bannerText: {
    fontWeight: '600',
    flexShrink: 1,
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    width: '90%',
    maxWidth: 640,
    borderWidth: 1,
    borderRadius: 0,
    paddingHorizontal: APP_SPACING.md,
    paddingVertical: APP_SPACING.sm,
  },
  toastTone: { fontWeight: '700', marginBottom: APP_SPACING.xs },
  toastText: {
    fontWeight: '600',
    flexShrink: 1,
  },
});
