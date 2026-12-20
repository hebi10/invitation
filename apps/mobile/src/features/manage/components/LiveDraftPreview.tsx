import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { fetch as expoFetch } from 'expo/fetch';
import {
  isPreviewMessageSource, MAX_PREVIEW_BASE64, PREVIEW_FAILED, PREVIEW_READY, PREVIEW_VISIBLE, previewPageUrl,
} from '../../../../../../src/contracts/mobileDraftPreview';
import { AppText } from '../../../components/AppText';
import { ActionButton } from '../../../components/ActionButton';
import { APP_SPACING } from '../../../constants/uiTokens';
import { useAuth } from '../../../contexts/AuthContext';
import { usePreferences, useVisualPreferences } from '../../../contexts/PreferencesContext';
import { editorSessionExpiryMs } from '../../../lib/editorSession';
import { getInvitationThemeLabel } from '../../../lib/invitationThemes';
import { getOrCreateMobileDeviceId } from '../../../lib/storage';
import type { PhotoDesign } from '../../../lib/weddingPhoto';
import type { MobileInvitationDashboard, MobileSessionSummary } from '../../../types/mobileInvitation';
import { buildConfigFromForm } from '../buildConfigFromForm';
import { getWeddingDateTimeInputError } from '../editorWeddingDateTime';
import { prepareLiveDraft, readPreviewPhoto } from '../liveDraftPreview';
import type { ManageFormState } from '../shared';

type Props = {
  form: ManageFormState;
  dashboard: MobileInvitationDashboard;
  design: PhotoDesign;
  availableDesigns: readonly PhotoDesign[];
  onClose: () => void;
};

export function LiveDraftPreview(props: Props) {
  const { palette } = useVisualPreferences();
  const { apiBaseUrl } = usePreferences();
  const { session } = useAuth();
  const [owner] = useState(session);
  const [expired, setExpired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { dashboard, form, onClose } = props;
  const url = previewPageUrl(apiBaseUrl, __DEV__);
  const expiresAtMs = owner ? editorSessionExpiryMs(owner.expiresAt) : 0;
  const authorized = session && owner === session && !expired && expiresAtMs > Date.now()
    && dashboard.permissions.canViewDashboard && session.pageSlug === dashboard.page.slug
    && session.pageSlug === dashboard.page.config.slug;

  useEffect(() => {
    if (!expiresAtMs) return;
    // Mobile sessions last up to 30 days, longer than a single 32-bit timer.
    let timer: ReturnType<typeof setTimeout>;
    function checkExpiry() {
      const remaining = expiresAtMs - Date.now();
      if (remaining <= 0) setExpired(true);
      else timer = setTimeout(checkExpiry, Math.min(remaining, 86400000));
    }
    checkExpiry();
    return () => clearTimeout(timer);
  }, [expiresAtMs]);

  const issue = !authorized ? '편집 권한을 다시 확인해 주세요.'
    : !url ? '미리보기를 지원하는 서버에 연결해 주세요.'
    : !props.availableDesigns.includes(props.design) ? '사용 가능한 디자인을 선택해 주세요.'
    : getWeddingDateTimeInputError(form, true);

  return <Modal visible animationType="none" onRequestClose={onClose}>
    <SafeAreaView style={[styles.page, { backgroundColor: palette.surface }]}>
      <View style={styles.bar}>
        <AppText variant="cardTitle" style={styles.page} accessibilityRole="header">편집본 미리보기</AppText>
        <ActionButton variant="secondary" onPress={onClose}>닫기</ActionButton>
      </View>
      {issue || !url || !session ? <View style={styles.center}><AppText>{issue}</AppText></View> :
        <DraftReader key={attempt} {...props} session={session} url={url} baseUrl={apiBaseUrl}
          retry={() => setAttempt(value => value + 1)} />}
    </SafeAreaView>
  </Modal>;
}

function DraftReader({ dashboard, form, design, availableDesigns, session, url, baseUrl, retry }: Props & {
  session: MobileSessionSummary; url: string; baseUrl: string; retry: () => void;
}) {
  const { palette } = useVisualPreferences();
  const web = useRef<WebView>(null);
  const source = useMemo(() => ({ uri: url }), [url]);
  const [active, setActive] = useState(design);
  const [status, setStatus] = useState<'loading' | 'sending' | 'visible' | 'failed'>('loading');
  const [progress, setProgress] = useState('청첩장을 불러오고 있습니다.');
  const [notice, setNotice] = useState('');
  const draftSent = useRef(false);
  const loaded = useRef(false);
  const bridgeReady = useRef(false);
  const [snapshot] = useState({ dashboard, form, design });
  const controller = useRef<AbortController | null>(null);

  function fail() {
    loaded.current = false;
    controller.current?.abort();
    setStatus('failed');
  }

  function startWhenReady() {
    if (loaded.current && bridgeReady.current) setStatus(value => value === 'loading' ? 'sending' : value);
  }

  useEffect(() => {
    if (status === 'visible' || status === 'failed') return;
    const timer = setTimeout(fail, status === 'loading' ? 15000 : 45000);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (status !== 'sending' || !loaded.current) return;
    const batch = new AbortController();
    controller.current = batch;
    const signal = batch.signal;
    void (async () => {
      const config = buildConfigFromForm(snapshot);
      const { photos, content } = prepareLiveDraft(
        config, snapshot.dashboard.page.features.showCountdown, snapshot.form.weddingIntro,
      );
      const deviceId = photos.length ? await getOrCreateMobileDeviceId() : '';
      let missing = 0;
      let remaining = MAX_PREVIEW_BASE64;
      for (const [index, reference] of photos.entries()) {
        if (signal.aborted) return;
        setProgress('사진을 불러오고 있습니다. ' + (index + 1) + ' / ' + photos.length);
        try {
          const data = await readPreviewPhoto({
            reference, slug: session.pageSlug, baseUrl, allowLocal: __DEV__, signal,
            token: session.token, deviceId,
          }, (target, init) => expoFetch(target, init));
          if (signal.aborted) return;
          if (data.length > remaining) { missing++; continue; }
          remaining -= data.length;
          web.current?.postMessage(JSON.stringify({ type: 'photo', index, data }));
        } catch { missing++; }
      }
      if (signal.aborted) return;
      if (missing) setNotice('사진 ' + missing + '장을 불러오지 못했습니다. 다시 열어 확인해 주세요.');
      else if (content.cover === null) setNotice('대표 사진을 추가하면 표지와 인트로에 반영됩니다.');
      draftSent.current = true;
      web.current?.postMessage(JSON.stringify({ type: 'draft', design: snapshot.design, content }));
    })().catch(() => { if (!signal.aborted) fail(); });
    return () => batch.abort();
  }, [baseUrl, snapshot, session, status]);

  function play(next: PhotoDesign) {
    if (status !== 'visible' || !loaded.current || !availableDesigns.includes(next)) return;
    web.current?.postMessage(JSON.stringify({ type: 'play', design: next }));
    setActive(next);
  }

  if (status === 'failed') return <View style={styles.center}>
    <AppText accessibilityRole="alert">미리보기를 열지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.</AppText>
    <ActionButton onPress={retry}>다시 시도</ActionButton>
  </View>;

  return <>
    <View>
      <ScrollView horizontal contentContainerStyle={styles.buttons}>
        <ActionButton variant="secondary" disabled={status !== 'visible'} onPress={() => play(active)}>다시 보기</ActionButton>
        {availableDesigns.map(theme => <ActionButton key={theme}
          variant={theme === active ? 'primary' : 'secondary'} accessibilityState={{ selected: theme === active }}
          disabled={status !== 'visible'} onPress={() => play(theme)}>
          {getInvitationThemeLabel(theme)}
        </ActionButton>)}
      </ScrollView>
    </View>
    <AppText variant="muted" style={styles.note}>
      {notice || '저장 전 화면입니다. 전화·지도 연결과 방명록 쓰기는 꺼져 있습니다.'}
    </AppText>
    <View style={styles.page}>
      <WebView ref={web} source={source}
        // WebView auto-opens non-whitelisted schemes via Linking. Route every URL
        // through our exact-match check instead, including tel:, sms: and intent:.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={request => !loaded.current && request.isTopFrame !== false && request.url === url}
        onLoadStart={event => { if (loaded.current || event.nativeEvent.url !== url) fail(); }}
        onLoad={event => {
          if (event.nativeEvent.url !== url) { fail(); return; }
          loaded.current = true;
          startWhenReady();
        }}
        onNavigationStateChange={navigation => { if (navigation.url !== url) fail(); }}
        onOpenWindow={fail} onError={fail} onHttpError={fail} onRenderProcessGone={fail}
        onContentProcessDidTerminate={fail} webviewDebuggingEnabled={false}
        incognito cacheEnabled={false} domStorageEnabled={false}
        sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
        allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        javaScriptCanOpenWindowsAutomatically={false} mixedContentMode="never"
        // Only the iOS wrapper converts this string to the array required by the native view.
        dataDetectorTypes={Platform.OS === 'ios' ? 'none' : undefined}
        onMessage={({ nativeEvent }) => {
          if (!isPreviewMessageSource(url, nativeEvent.url, Platform.OS === 'android')
            || nativeEvent.data === PREVIEW_FAILED) { fail(); return; }
          if (nativeEvent.data === PREVIEW_READY && status === 'loading') {
            bridgeReady.current = true;
            startWhenReady();
          }
          if (nativeEvent.data === PREVIEW_VISIBLE && loaded.current && status === 'sending' && draftSent.current) {
            setStatus('visible');
          }
        }}
      />
      {status !== 'visible' && <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: palette.surface }]}>
        <ActivityIndicator color={palette.accent} />
        <AppText variant="muted" accessibilityLiveRegion="polite">{progress}</AppText>
      </View>}
    </View>
  </>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: APP_SPACING.lg, gap: APP_SPACING.md },
  bar: { flexDirection: 'row', alignItems: 'center', gap: APP_SPACING.xs, padding: APP_SPACING.sm },
  buttons: { gap: APP_SPACING.xs, paddingHorizontal: APP_SPACING.sm },
  note: { paddingHorizontal: APP_SPACING.md, paddingVertical: APP_SPACING.xs },
});
