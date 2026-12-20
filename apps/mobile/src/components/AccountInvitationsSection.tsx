import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useAuth } from '../contexts/AuthContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { getOwnedInvitationStatus } from '../features/manage/ownedInvitationPresentation';
import { OwnerGuestbook } from '../features/manage/components/OwnerGuestbook';
import { listMobileCustomerInvitations } from '../lib/apiAccount';
import { createOwnedInvitationListRequestGate } from '../lib/ownedInvitationListRequestGate';
import type { MobileCustomerOwnedEvent } from '../types/mobileInvitation';
import { AccountHelpLinks } from './AccountHelpLinks';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';
import { InvitationSummaryCard } from './InvitationSummaryCard';
import { SectionCard } from './SectionCard';
import { TextField } from './TextField';

export function AccountInvitationsSection({
  compactUnauthenticated = false,
  refreshKey,
}: { compactUnauthenticated?: boolean; refreshKey?: string | null } = {}) {
  const { apiBaseUrl, palette } = usePreferences();
  const {
    customerSession,
    customerAuthError,
    isCustomerAuthenticating,
    loginCustomer,
    logoutCustomer,
    getCustomerIdToken,
    activateOwnedInvitation,
    isAuthenticating,
    session,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<MobileCustomerOwnedEvent[]>([]);
  const [listOwner, setListOwner] = useState<string | null>(null);
  const [guestbookTarget, setGuestbookTarget] = useState<{
    uid: string; eventId: string; slug: string;
  } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [openingSlug, setOpeningSlug] = useState<string | null>(null);
  const [showLoginForm, setShowLoginForm] = useState(false);
  const loadGateRef = useRef(createOwnedInvitationListRequestGate());
  const activeCustomerUidRef = useRef<string | null>(customerSession?.uid ?? null);
  activeCustomerUidRef.current = customerSession?.uid ?? null;

  const refreshAccountList = useCallback(async (forceRefresh = false) => {
    const ownerUid = customerSession?.uid ?? null;
    setGuestbookTarget(null);
    if (!ownerUid) {
      loadGateRef.current.invalidate();
      setItems([]);
      setLoaded(false);
      setError('');
      setLoading(false);
      return;
    }

    const request = loadGateRef.current.begin(ownerUid);
    const isCurrent = () => loadGateRef.current.isCurrent(request, activeCustomerUidRef.current);
    setItems([]);
    setLoaded(false);
    setError('');
    setLoading(true);
    try {
      const token = await getCustomerIdToken({ forceRefresh });
      if (!isCurrent()) return;
      if (!token) throw new Error('로그인 상태가 만료되었습니다. 다시 로그인해 주세요.');
      const owned = await listMobileCustomerInvitations(apiBaseUrl, token);
      if (isCurrent()) {
        setListOwner(ownerUid);
        setItems(owned);
      }
    } catch (failure) {
      if (isCurrent()) {
        setError(failure instanceof Error ? failure.message : '계정 청첩장 목록을 불러오지 못했습니다.');
      }
    } finally {
      if (isCurrent()) {
        setLoaded(true);
        setLoading(false);
      }
    }
  }, [apiBaseUrl, customerSession?.uid, getCustomerIdToken]);

  useFocusEffect(useCallback(() => {
    // The editor can save every step. Wait until it closes to fetch the account list once.
    if (refreshKey === null) return;
    void refreshAccountList();
    return () => { loadGateRef.current.invalidate(); };
  }, [refreshAccountList, refreshKey]));

  const signIn = async () => {
    if (isCustomerAuthenticating) return;
    if (!email.trim() || !password) {
      setError('계정 이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    setError('');
    const succeeded = await loginCustomer(email.trim(), password);
    setPassword(current => succeeded || current === password ? '' : current);
    if (succeeded) {
      setEmail('');
      setShowLoginForm(false);
    }
  };

  const openInvitation = async (slug: string, action: 'edit' | 'design' = 'edit') => {
    if (openingSlug || isAuthenticating) return;
    const params = action === 'design' ? { designSlug: slug } : { editSlug: slug };
    if (session?.pageSlug === slug) {
      router.setParams(params);
      return;
    }
    setOpeningSlug(slug);
    setError('');
    try {
      const opened = await activateOwnedInvitation(slug);
      if (opened) router.replace({ pathname: '/guide', params });
      else setError('청첩장을 열지 못했습니다. 계정 소유권과 로그인 상태를 확인해 주세요.');
    } catch {
      setError('청첩장을 열지 못했습니다. 네트워크 연결 상태를 확인한 뒤 다시 시도해 주세요.');
    } finally {
      setOpeningSlug(null);
    }
  };

  const signOut = async () => {
    loadGateRef.current.invalidate();
    setGuestbookTarget(null);
    setItems([]);
    setLoaded(false);
    setLoading(false);
    setError('');
    try {
      await logoutCustomer();
    } catch {
      setError('로그아웃에 실패했습니다. 다시 시도해 주세요.');
    }
  };

  if (!customerSession?.uid) {
    return (
      <SectionCard
        title={compactUnauthenticated ? '내 청첩장 확인' : '고객 계정 로그인'}
        description={compactUnauthenticated
          ? '로그인하면 제작한 청첩장 목록과 수정·공유 기능을 사용할 수 있습니다.'
          : '로그인하면 PC와 앱에서 만든 모든 청첩장을 함께 관리할 수 있습니다.'}
      >
        {compactUnauthenticated && !showLoginForm ? (
          <>
            <AppText variant="caption" color={palette.textMuted}>
              로그인 후 내 청첩장을 확인합니다. 새 청첩장 제작은 만들기 탭에서 진행해 주세요.
            </AppText>
            <ActionButton onPress={() => setShowLoginForm(true)} fullWidth>
              고객 계정 로그인
            </ActionButton>
            <ActionButton variant="secondary" onPress={() => router.push({ pathname: '/login', params: { next: '/guide' } })} fullWidth>
              기존 청첩장 연결
            </ActionButton>
          </>
        ) : (
          <>
        <TextField
          label="고객 계정 이메일"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="이메일"
        />
        <TextField
          label="비밀번호"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={() => void signIn()}
          placeholder="비밀번호"
        />
        {error || customerAuthError ? (
          <View style={[styles.errorState, { backgroundColor: palette.dangerSoft, borderColor: palette.cardBorder }]}>
            <AppText color={palette.danger} accessibilityRole="alert">
              {error || customerAuthError}
            </AppText>
          </View>
        ) : null}
        <ActionButton onPress={() => void signIn()} loading={isCustomerAuthenticating} fullWidth>
          로그인하고 청첩장 조회
        </ActionButton>
        <AccountHelpLinks />
          </>
        )}
      </SectionCard>
    );
  }

  const ownedItems = listOwner === customerSession.uid ? items : [];
  const guestbookInvitation = guestbookTarget?.uid === customerSession.uid
    ? ownedItems.find(item => item.eventId === guestbookTarget.eventId && item.slug === guestbookTarget.slug)
    : undefined;

  return (
    <SectionCard
      title="내 청첩장"
      badge={loaded && !error ? `${ownedItems.length}개` : undefined}
    >
      <View style={styles.accountRow}>
        <View style={styles.accountHeading}>
          <AppText variant="caption" color={palette.textMuted} style={styles.accountEmail} selectable>
            {customerSession.email}
          </AppText>
        </View>
        <View style={styles.accountActions}>
          <ActionButton
            variant="secondary"
            onPress={() => router.push('/create')}
          >
            새로 만들기
          </ActionButton>
          <ActionButton
            variant="secondary"
            disabled={loading}
            onPress={() => void refreshAccountList(true)}
          >
            새로고침
          </ActionButton>
        </View>
      </View>
      {loading ? (
        <View style={styles.loadingRow} accessibilityLiveRegion="polite">
          <ActivityIndicator color={palette.accent} size="small" />
          <AppText variant="muted">계정의 청첩장을 불러오는 중입니다.</AppText>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.errorState, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
          <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText>
          <ActionButton
            variant="secondary"
            disabled={loading}
            onPress={() => void refreshAccountList(true)}
            fullWidth
          >
            목록 다시 불러오기
          </ActionButton>
        </View>
      ) : null}
      {!loading && loaded && !error && items.length === 0 ? (
        <View style={[styles.emptyState, { backgroundColor: palette.surfaceMuted }]}>
          <AppText variant="title">계정에 등록된 청첩장이 없습니다</AppText>
          <AppText variant="muted">
            새 청첩장을 만들거나 다른 고객 계정으로 로그인해 주세요.
          </AppText>
          <ActionButton variant="secondary" onPress={() => router.push('/create')} fullWidth>
            새 청첩장 만들기
          </ActionButton>
        </View>
      ) : null}
      <AccountOwnedWeddingCards
        items={ownedItems}
        onOpenGuestbook={item => {
          setError('');
          setGuestbookTarget({ uid: customerSession.uid, eventId: item.eventId, slug: item.slug });
        }}
        currentSlug={session?.pageSlug}
        openingSlug={openingSlug}
        busy={isAuthenticating || loading}
        onOpen={(slug, action) => void openInvitation(slug, action)}
      />
      {guestbookInvitation ? (
        <OwnerGuestbook
          key={`${customerSession.uid}:${guestbookInvitation.eventId}:${guestbookInvitation.slug}`}
          invitation={guestbookInvitation}
          onClose={reason => {
            setGuestbookTarget(null);
            if (reason) setError(reason);
          }}
        />
      ) : null}
      <ActionButton
        variant="secondary"
        fullWidth
        disabled={Boolean(openingSlug) || isAuthenticating || isCustomerAuthenticating}
        onPress={() => void signOut()}
      >
        고객 계정 로그아웃
      </ActionButton>
    </SectionCard>
  );
}

export function AccountOwnedWeddingCards({
  items,
  currentSlug,
  openingSlug,
  busy,
  onOpenGuestbook,
  onOpen,
}: {
  items: MobileCustomerOwnedEvent[];
  currentSlug?: string | null;
  openingSlug?: string | null;
  busy?: boolean;
  onOpenGuestbook: (item: MobileCustomerOwnedEvent) => void;
  onOpen: (slug: string, action?: 'edit' | 'design') => void;
}) {
  const { palette } = usePreferences();

  return (
    <View style={styles.list}>
      {items.map((item) => {
        const isSelected = currentSlug === item.slug;
        const status = getOwnedInvitationStatus(item);

        return (
          <InvitationSummaryCard
            key={item.eventId}
            palette={palette}
            name={item.displayName || item.title || item.slug}
            contextLabel={isSelected ? '현재 관리 중 · 계정 소유' : '고객 계정에 등록된 청첩장'}
            imageUrl={item.coverImageUrl}
            dateLabel={item.eventDateLabel ? `예식일 ${item.eventDateLabel}` : '예식일 미입력'}
            statusLabel={status.label}
            statusTone={status.tone}
            selected={isSelected}
            compact
          >
            <View style={styles.cardActions}>
              <ActionButton
                style={styles.cardAction}
                variant="secondary"
                accessibilityLabel={`${item.displayName || item.title || item.slug} 편집`}
                loading={openingSlug === item.slug}
                disabled={Boolean(openingSlug) || busy}
                onPress={() => onOpen(item.slug)}
              >
                편집
              </ActionButton>
              <ActionButton
                variant="secondary"
                style={styles.cardAction}
                disabled={Boolean(openingSlug) || busy}
                accessibilityLabel={`${item.displayName || item.title || item.slug} 방명록`}
                onPress={() => onOpenGuestbook(item)}
              >
                방명록
              </ActionButton>
              <ActionButton
                style={styles.cardAction}
                accessibilityLabel={`${item.displayName || item.title || item.slug} 보내기`}
                disabled={Boolean(openingSlug) || busy}
                onPress={() => onOpen(item.slug, 'design')}
              >
                보내기
              </ActionButton>
            </View>
          </InvitationSummaryCard>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cardAction: { flexGrow: 1, flexBasis: 64, minWidth: 60, paddingHorizontal: 4 },
  accountRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  accountHeading: { flexGrow: 1, flexBasis: 124 },
  accountActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accountEmail: { flexShrink: 1 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  errorState: { borderWidth: 1, borderRadius: 0, padding: 14, gap: 12 },
  emptyState: { padding: 16, gap: 12 },
});
