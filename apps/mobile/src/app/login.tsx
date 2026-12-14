import { Redirect, type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { ActionButton } from '../components/ActionButton';
import { AppScreen } from '../components/AppScreen';
import { AppText } from '../components/AppText';
import { SectionCard } from '../components/SectionCard';
import { WebPreviewNotice } from '../components/WebPreviewNotice';
import { useAuth } from '../contexts/AuthContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { RecentLinkedInvitationsSection } from '../features/login/components/RecentLinkedInvitationsSection';
import { useNoticeToast } from '../hooks/useNoticeToast';
import {
  canActivateLinkedInvitationCard,
  getLinkedInvitationCards,
  type LinkedInvitationCard,
} from '../lib/linkedInvitationCards';
import { normalizeLoginRedirectPath } from '../lib/appDeepLink';
import { validateMobileClientEditorSession } from '../lib/apiAuth';
import { getVerifiedMobileShareTarget } from '../lib/invitationSharing';
import { copyTextWithFallback } from '../lib/textTransfer';

function resolveNextPath(value: string | string[] | undefined): Href {
  const next = Array.isArray(value) ? value[0] : value;
  return normalizeLoginRedirectPath(typeof next === 'string' ? next : null);
}

function resolveLinkToken(value: string | string[] | undefined) {
  const token = Array.isArray(value) ? value[0] : value;
  return typeof token === 'string' ? token.trim() : '';
}

type LinkAttempt = { token: string; status: 'checking' | 'failed' | 'complete' };

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    next?: string | string[];
    linkToken?: string | string[];
  }>();
  const nextPath = resolveNextPath(params.next);
  const linkToken = resolveLinkToken(params.linkToken);
  const {
    authError,
    isAuthenticated,
    isReady: isAuthReady,
    loginWithLinkToken,
    activateStoredSession,
    clearAuthError,
  } = useAuth();
  const { isReady: isPreferencesReady, palette, apiBaseUrl } = usePreferences();
  const isExpoWebPreview = Platform.OS === 'web';
  const isBootstrapping = !(isAuthReady && isPreferencesReady);
  const [notice, setNotice] = useState('');
  const [recentCards, setRecentCards] = useState<LinkedInvitationCard[]>([]);
  const [isLoadingRecentCards, setIsLoadingRecentCards] = useState(false);
  const [recentCardsLoadFailed, setRecentCardsLoadFailed] = useState(false);
  const [activatingRecentSlug, setActivatingRecentSlug] = useState<string | null>(null);
  const [linkAttempt, setLinkAttempt] = useState<LinkAttempt | null>(null);
  const [linkRetryNonce, setLinkRetryNonce] = useState(0);
  const activeLinkTokenRef = useRef(linkToken);
  activeLinkTokenRef.current = linkToken;
  const hasUnresolvedLink = Boolean(
    linkToken && (linkAttempt?.token !== linkToken || linkAttempt.status !== 'complete')
  );

  useNoticeToast(notice);
  useNoticeToast(authError, { tone: 'error' });

  const loadRecentCards = useCallback(async () => {
    setIsLoadingRecentCards(true);
    setRecentCardsLoadFailed(false);

    try {
      const cards = await getLinkedInvitationCards();
      setRecentCards(
        [...cards]
          .sort((left, right) => right.updatedAt - left.updatedAt)
          .slice(0, 4)
      );
    } catch {
      setRecentCards([]);
      setRecentCardsLoadFailed(true);
    } finally {
      setIsLoadingRecentCards(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isBootstrapping || isExpoWebPreview || isAuthenticated) {
        return undefined;
      }

      void loadRecentCards();
      return undefined;
    }, [isAuthenticated, isBootstrapping, isExpoWebPreview, loadRecentCards])
  );

  useEffect(() => {
    if (isBootstrapping || isExpoWebPreview || !linkToken) {
      return;
    }

    const controller = new AbortController();
    setLinkAttempt({ token: linkToken, status: 'checking' });
    clearAuthError();
    setNotice('앱 연동 링크를 확인하고 있습니다.');

    void (async () => {
      const authenticated = await loginWithLinkToken(linkToken, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || activeLinkTokenRef.current !== linkToken) {
        return;
      }
      if (!authenticated) {
        setLinkAttempt({ token: linkToken, status: 'failed' });
        setNotice('앱 연동 링크를 확인하지 못했습니다. 다시 시도해 주세요.');
        return;
      }

      setLinkAttempt({ token: linkToken, status: 'complete' });
      router.replace(nextPath);
    })();
    return () => controller.abort();
  }, [
    clearAuthError,
    isBootstrapping,
    isExpoWebPreview,
    linkToken,
    linkRetryNonce,
    loginWithLinkToken,
    nextPath,
    router,
  ]);

  const handleCopyLinkedInvitationLink = useCallback(async (card: LinkedInvitationCard) => {
    const { url: address, notice } = await getVerifiedMobileShareTarget(
      apiBaseUrl, card, { kind: 'base' }, validateMobileClientEditorSession
    );
    if (!address) {
      setNotice(notice);
      return;
    }

    try {
      const method = await copyTextWithFallback(address);
      setNotice(
        method === 'clipboard'
          ? '청첩장 주소를 복사했습니다.'
          : '이 기기에서는 복사 대신 공유창을 열었습니다.'
      );
    } catch {
      setNotice('청첩장 주소를 전달하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }, [apiBaseUrl]);

  const handleContinueLinkedInvitation = useCallback(
    async (card: LinkedInvitationCard) => {
      if (!canActivateLinkedInvitationCard(card) || !card.session) {
        setNotice('저장된 연동 정보가 만료되었습니다. 관리자에게 새 앱 연동 링크를 요청해 주세요.');
        return;
      }

      clearAuthError();
      setActivatingRecentSlug(card.slug);
      setNotice(`${card.displayName.trim() || '청첩장'}을 불러오는 중입니다.`);

      try {
        const activated = await activateStoredSession(card.session);
        if (!activated) {
          setNotice('저장된 연동 정보가 만료되었습니다. 관리자에게 새 앱 연동 링크를 요청해 주세요.');
          return;
        }

        router.replace(nextPath);
      } finally {
        setActivatingRecentSlug(null);
      }
    },
    [activateStoredSession, clearAuthError, nextPath, router]
  );

  if (isBootstrapping) {
    return (
      <AppScreen
        title="청첩장 연동"
        subtitle="저장된 연동 상태와 운영 권한을 확인하고 있습니다."
      >
        <View style={styles.loadingRow}>
          <ActivityIndicator color={palette.accent} />
          <AppText variant="muted">자동 연동 상태를 확인하는 중입니다.</AppText>
        </View>
      </AppScreen>
    );
  }

  if (isExpoWebPreview) {
    return (
      <AppScreen
        title="웹 미리보기"
        subtitle="청첩장 연동과 운영 편집은 앱에서 이용해 주세요. 웹에서는 화면과 초안을 확인할 수 있습니다."
        contentContainerStyle={styles.screenContent}
      >
        <WebPreviewNotice />
        <ActionButton
          variant="secondary"
          onPress={() => router.replace('/')}
          fullWidth
          style={styles.bottomAction}
        >
          메인 화면으로 이동
        </ActionButton>
      </AppScreen>
    );
  }

  if (isAuthenticated && !hasUnresolvedLink) {
    return <Redirect href={nextPath} />;
  }

  if (hasUnresolvedLink) {
    const failed = linkAttempt?.token === linkToken && linkAttempt.status === 'failed';
    return (
      <AppScreen
        title="청첩장 연동"
        subtitle={failed ? '새 앱 연동을 완료하지 못했습니다.' : '새 앱 연동 링크를 확인하고 있습니다.'}
      >
        <SectionCard
          title={failed ? '앱 연동을 다시 확인해 주세요' : '앱 연동 확인 중'}
          description={failed
            ? '네트워크 연결을 확인한 뒤 다시 시도해 주세요. 링크가 만료되었다면 새 링크를 요청해 주세요.'
            : '확인이 끝나면 해당 청첩장 운영 화면으로 이동합니다.'}
        >
          {failed ? (
            <ActionButton onPress={() => setLinkRetryNonce((value) => value + 1)} fullWidth>
              앱 연동 다시 시도
            </ActionButton>
          ) : <ActivityIndicator color={palette.accent} />}
          {failed && isAuthenticated ? (
            <ActionButton variant="secondary" onPress={() => router.replace(nextPath)} fullWidth>
              기존 청첩장으로 돌아가기
            </ActionButton>
          ) : null}
          {failed && !isAuthenticated ? (
            <ActionButton variant="secondary" onPress={() => router.replace('/')} fullWidth>
              메인 화면으로 이동
            </ActionButton>
          ) : null}
        </SectionCard>
      </AppScreen>
    );
  }

  return (
    <AppScreen
      title="기존 청첩장 연결"
      subtitle="이 기기에 저장된 연동 정보로 기존 청첩장을 다시 열 수 있습니다."
      contentContainerStyle={styles.screenContent}
    >
      <SectionCard
        title="기기 연동 안내"
        description="이미 제작한 청첩장을 앱 연동 링크로 연결하거나 저장된 연동 기록을 열 수 있습니다."
      >
        <View style={[styles.linkGuide, { backgroundColor: palette.surfaceMuted }]}>
          <AppText variant="caption">1. 청첩장 관리 화면에서 앱 연동 링크를 받습니다.</AppText>
          <AppText variant="caption">2. 이 기기에서 연동 링크를 열어 연결합니다.</AppText>
          <AppText variant="caption">3. 이전에 연결한 청첩장은 아래 최근 기록에서 다시 열 수 있습니다.</AppText>
        </View>
        <AppText variant="caption" color={palette.textMuted}>
          새 청첩장은 만들기 탭에서 고객 계정 로그인 후 결제할 수 있습니다.
        </AppText>
        <ActionButton variant="secondary" onPress={() => router.replace('/create')} fullWidth>
          새 청첩장 만들기
        </ActionButton>
      </SectionCard>
      {isLoadingRecentCards && recentCards.length === 0 ? (
        <View style={styles.loadingRow} accessibilityLiveRegion="polite">
          <ActivityIndicator color={palette.accent} />
          <AppText variant="muted">최근 연동한 청첩장을 확인하고 있습니다.</AppText>
        </View>
      ) : null}
      {recentCardsLoadFailed ? (
        <SectionCard
          title="최근 연동 기록을 읽지 못했습니다"
          description="이 기기에 저장된 연동 목록을 확인하는 중 오류가 발생했습니다."
        >
          <ActionButton
            variant="secondary"
            disabled={isLoadingRecentCards}
            onPress={() => void loadRecentCards()}
            fullWidth
          >
            연동 기록 다시 불러오기
          </ActionButton>
        </SectionCard>
      ) : null}
      {!isLoadingRecentCards || recentCards.length ? (
        <RecentLinkedInvitationsSection
          cards={recentCards}
          palette={palette}
          activatingSlug={activatingRecentSlug}
          onContinue={(card) => void handleContinueLinkedInvitation(card)}
          onCopyLink={(card) => void handleCopyLinkedInvitationLink(card)}
        />
      ) : null}
      <ActionButton
        variant="secondary"
        onPress={() => router.replace('/')}
        fullWidth
        style={styles.bottomAction}
      >
        메인 화면으로 이동
      </ActionButton>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  screenContent: {
    flexGrow: 1,
  },
  bottomAction: {
    marginTop: 'auto',
  },
  linkGuide: { padding: 12, gap: 8 },
});
