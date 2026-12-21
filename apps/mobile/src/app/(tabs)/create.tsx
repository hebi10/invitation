import { useFocusEffect, useRouter } from 'expo-router';
import { formatPeriodEnd } from '../../features/manage/linkedInvitationDisplay';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { AccountHelpLinks } from '../../components/AccountHelpLinks';
import { ActionButton } from '../../components/ActionButton';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { SectionCard } from '../../components/SectionCard';
import { TextField } from '../../components/TextField';
import { ThemePreviewGallery } from '../../components/ThemePreviewGallery';
import { WeddingIntroHero } from '../../components/WeddingIntroHero';
import { WebPreviewNotice } from '../../components/WebPreviewNotice';
import { useAuth } from '../../contexts/AuthContext';
import { usePreferences } from '../../contexts/PreferencesContext';
import { CreationCompletedView } from '../../features/create/components/CreationCompletedView';
import { PaymentConfirmModal } from '../../features/create/components/PaymentConfirmModal';
import { listMobileCustomerInvitations } from '../../lib/apiAccount';
import { MobileApiError } from '../../lib/apiErrors';
import { purchaseBillingProduct } from '../../lib/billing';
import { createRandomSuffix } from '../../lib/id';
import { BASE_WEDDING_THEME } from '../../lib/invitationThemes';
import {
  getMobileBillingPageCreationProductId,
} from '../../lib/mobileBillingProducts';
import {
  getCreationBillingRecoveryState,
  recoverCreationBillingPurchase,
  runPendingBillingPurchase,
  type PurchaseRequest,
} from '../../lib/pendingBillingPurchase';
import {
  getInvitationDisplayPeriodEnd,
  INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS,
  INVITATION_PREMIUM_PRICE_KRW,
  INVITATION_PREMIUM_PRICE_LABEL,
} from '../../lib/invitationProductPolicy';
import type { MobileInvitationCreationInput } from '../../types/mobileInvitation';

type CheckoutVerification = {
  accountKey: string;
  status: 'checking' | 'verified' | 'unverified' | 'error';
  message?: string;
};

type CheckoutRecovery = {
  accountKey: string;
  status: 'checking' | 'none' | 'local' | 'store' | 'error';
  message?: string;
};

function buildPrivateInvitationDraft(): MobileInvitationCreationInput {
  return {
    slugBase: `wedding-${createRandomSuffix(12)}`,
    groomKoreanName: '신랑 입력 전',
    brideKoreanName: '신부 입력 전',
    groomEnglishName: '',
    brideEnglishName: '',
    servicePlan: 'premium',
    theme: BASE_WEDDING_THEME,
  };
}

export default function CreateScreen() {
  const router = useRouter();
  const isWebPreview = Platform.OS === 'web';
  const { apiBaseUrl, palette } = usePreferences();
  const {
    authError,
    clearAuthError,
    createInvitationPage,
    getCustomerIdToken,
    customerAuthError,
    customerSession,
    isCustomerAuthenticating,
    loginCustomer,
    logoutCustomer,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginValidation, setLoginValidation] = useState('');
  const [notice, setNotice] = useState('');
  const [checkoutVerification, setCheckoutVerification] = useState<CheckoutVerification | null>(null);
  const [checkoutRecovery, setCheckoutRecovery] = useState<CheckoutRecovery | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentVisible, setPaymentVisible] = useState(false);
  const [creationCompleted, setCreationCompleted] = useState(false);
  const [showDesignPreview, setShowDesignPreview] = useState(false);
  const [estimateAt, setEstimateAt] = useState(() => new Date());
  const pendingCheckVersion = useRef(0);
  const checkoutCheckVersion = useRef(0);
  const customerUid = customerSession?.uid ?? null;
  const accountKey = customerUid ? JSON.stringify([apiBaseUrl, customerUid]) : null;
  const currentVerification = checkoutVerification?.accountKey === accountKey ? checkoutVerification : null;
  const canUseCheckout = !isWebPreview && currentVerification?.status === 'verified';
  const currentRecovery = checkoutRecovery?.accountKey === accountKey ? checkoutRecovery : null;
  const recoveryStatus = currentRecovery?.status ?? 'checking';
  const hasRecovery = recoveryStatus === 'local' || recoveryStatus === 'store';

  const refreshPending = useCallback(async () => {
    if (!accountKey || !customerUid || !canUseCheckout) return;
    const version = ++pendingCheckVersion.current;
    setCheckoutRecovery({ accountKey, status: 'checking' });
    try {
      const status = await getCreationBillingRecoveryState({ appUserId: customerUid, apiBaseUrl });
      if (version !== pendingCheckVersion.current) return;
      if (status !== 'none') setPaymentVisible(false);
      setCheckoutRecovery({ accountKey, status });
    } catch (error) {
      if (version !== pendingCheckVersion.current) return;
      setPaymentVisible(false);
      setCheckoutRecovery({
        accountKey,
        status: 'error',
        message: error instanceof Error ? error.message : '이전 결제 내역을 확인하지 못했습니다.',
      });
    }
  }, [accountKey, apiBaseUrl, canUseCheckout, customerUid]);

  useFocusEffect(useCallback(() => {
    void refreshPending();
    return () => {
      pendingCheckVersion.current++;
    };
  }, [refreshPending]));

  const verifyCheckoutAccount = useCallback(async ({
    forceRefresh = false,
    showProgress = true,
  }: { forceRefresh?: boolean; showProgress?: boolean } = {}) => {
    if (!accountKey || isWebPreview) return false;
    const version = ++checkoutCheckVersion.current;
    if (showProgress) setCheckoutVerification({ accountKey, status: 'checking' });

    try {
      const idToken = await getCustomerIdToken({ forceRefresh });
      if (!idToken) throw new Error('다시 시도하거나 고객 계정으로 다시 로그인해 주세요.');
      await listMobileCustomerInvitations(apiBaseUrl, idToken);
      if (version !== checkoutCheckVersion.current) return false;
      setCheckoutVerification({ accountKey, status: 'verified' });
      return true;
    } catch (error) {
      if (version !== checkoutCheckVersion.current) return false;
      const unverified = error instanceof MobileApiError && error.status === 403;
      setCheckoutVerification({
        accountKey,
        status: unverified ? 'unverified' : 'error',
        message: error instanceof MobileApiError
          ? error.message
          : '연결 상태를 확인한 뒤 다시 시도해 주세요. 문제가 계속되면 다시 로그인해 주세요.',
      });
      setPaymentVisible(false);
      return false;
    }
  }, [accountKey, apiBaseUrl, getCustomerIdToken, isWebPreview]);

  useFocusEffect(useCallback(() => {
    if (!accountKey) {
      setCheckoutVerification(null);
      setPaymentVisible(false);
      return;
    }
    void verifyCheckoutAccount();
    return () => {
      checkoutCheckVersion.current++;
    };
  }, [accountKey, verifyCheckoutAccount]));

  useFocusEffect(useCallback(() => {
    setEstimateAt(new Date());
    const timer = setInterval(() => setEstimateAt(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []));
  const estimatedEndLabel = formatPeriodEnd(getInvitationDisplayPeriodEnd(estimateAt));

  const signIn = async () => {
    if (isCustomerAuthenticating) return;
    if (!email.trim() || !password) {
      setLoginValidation('이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    setLoginValidation('');
    clearAuthError();
    setNotice('');
    const success = await loginCustomer(email.trim(), password);
    setPassword(current => success || current === password ? '' : current);
    if (success) setEmail('');
  };

  const finish = () => {
    setPaymentVisible(false);
    setNotice('');
    setCreationCompleted(true);
  };

  const recoverPurchase = async () => {
    if (!customerUid || !canUseCheckout || !hasRecovery || isSubmitting) return;
    const recoveryVersion = pendingCheckVersion.current;
    let checkedAccount = false;
    setIsSubmitting(true);
    setNotice('기존 결제를 확인 중입니다. 추가 결제는 진행하지 않습니다.');
    try {
      if (!await verifyCheckoutAccount({ showProgress: false })) {
        setNotice('');
        return;
      }
      checkedAccount = true;
      const created = await recoverCreationBillingPurchase(
        { appUserId: customerUid, apiBaseUrl },
        buildPrivateInvitationDraft,
        (request, receipt) => {
          if (request.target.action !== 'createInvitationPage') {
            throw new Error('복구할 청첩장 제작 거래가 아닙니다.');
          }
          return createInvitationPage(request.target.input, { billingPurchase: receipt });
        }
      );
      if (created) finish();
      else setNotice('청첩장 생성 결과를 확인하지 못했습니다. 동일한 거래로 복구해 주세요.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '기존 결제를 복구하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
      if (checkedAccount && recoveryVersion === pendingCheckVersion.current) void refreshPending();
    }
  };

  const confirmPurchase = async () => {
    if (!customerUid || !canUseCheckout || recoveryStatus !== 'none' || isSubmitting) return;
    const recoveryVersion = pendingCheckVersion.current;
    let checkedAccount = false;
    setIsSubmitting(true);
    setNotice('');
    clearAuthError();
    const productId = getMobileBillingPageCreationProductId('premium');
    const input = buildPrivateInvitationDraft();
    const request: PurchaseRequest = {
      appUserId: customerUid,
      productId,
      apiBaseUrl,
      target: { action: 'createInvitationPage', input },
    };
    try {
      if (!await verifyCheckoutAccount({ showProgress: false })) return;
      checkedAccount = true;
      const created = await runPendingBillingPurchase(request, {
        purchase: (beforeLaunch) => purchaseBillingProduct(productId, { appUserId: customerUid, beforeLaunch }),
        fulfill: (receipt) => createInvitationPage(input, { billingPurchase: receipt }),
        onResume: () => setNotice('기존 거래를 추가 결제 없이 이어서 처리하고 있습니다.'),
      });
      if (created) finish();
      else setNotice('결제 후 청첩장 생성 결과를 확인하지 못했습니다. 복구를 이용해 주세요.');
    } catch (error) {
      setPaymentVisible(false);
      setNotice(error instanceof Error ? error.message : '결제를 진행하지 못했습니다.');
    } finally {
      setIsSubmitting(false);
      if (checkedAccount && recoveryVersion === pendingCheckVersion.current) void refreshPending();
    }
  };

  if (creationCompleted) {
    return (
      <CreationCompletedView
        onStartEditing={() => {
          setCreationCompleted(false);
          router.replace('/guide');
        }}
      />
    );
  }

  return (
    <>
      <AppScreen
        title="청첩장 만들기"
        subtitle="고객 계정 로그인 → Google Play 결제 → 청첩장 정보 입력"
        compactHeader
        contentContainerStyle={styles.compactContent}
      >
        {isWebPreview ? (
          <WebPreviewNotice
            title="웹 생성 제한 안내"
            description="실제 결제는 Google Play 내부 테스트 또는 스토어 설치 앱에서 진행해 주세요."
          />
        ) : null}
        <View style={styles.progressRow} accessibilityLabel="청첩장 만들기 진행 단계">
          {[
            { number: 1, label: '로그인' },
            { number: 2, label: '결제' },
            { number: 3, label: '정보 입력' },
          ].map((step) => {
            const current = customerSession ? 2 : 1;
            const selected = step.number === current;
            return (
              <View
                key={step.number}
                style={[
                  styles.progressStep,
                  { backgroundColor: selected ? palette.accent : palette.surface, borderColor: selected ? palette.accent : palette.cardBorder },
                ]}
              >
                <AppText
                  variant="caption"
                  color={selected ? palette.surface : palette.textMuted}
                  style={styles.progressText}
                >
                  {step.number} {step.label}
                </AppText>
              </View>
            );
          })}
        </View>
        {!customerSession ? (
          <SectionCard
            compact
            title="고객 계정 로그인"
            description="이메일 인증을 마쳤다면 가입한 이메일과 비밀번호로 로그인해 주세요."
          >
            <TextField
              label="이메일"
              containerStyle={styles.loginField}
              value={email}
              onChangeText={setEmail}
              placeholder="이메일을 입력해 주세요"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextField
              label="비밀번호"
              containerStyle={styles.loginField}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="비밀번호를 입력해 주세요"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => void signIn()}
            />
            <ActionButton
              loading={isCustomerAuthenticating}
              onPress={() => void signIn()}
              fullWidth
            >
              앱에서 이메일로 로그인
            </ActionButton>
            {loginValidation || customerAuthError ? (
              <AppText color={palette.danger} accessibilityRole="alert">
                {loginValidation || customerAuthError}
              </AppText>
            ) : null}
            <AccountHelpLinks />
          </SectionCard>
        ) : (
          <SectionCard title="고객 계정 확인" badge="로그인됨" badgeTone="success">
            <AppText variant="caption" color={palette.textMuted}>구매 및 관리 계정</AppText>
            <AppText selectable>{customerSession.email}</AppText>
            <ActionButton
              variant="secondary"
              disabled={isSubmitting}
              onPress={() => void logoutCustomer()}
              fullWidth
            >
              다른 계정으로 로그인
            </ActionButton>
          </SectionCard>
        )}

        <SectionCard compact title="프리미엄 청첩장" badge={`${INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS}개월 이용`} badgeTone="neutral">
          <AppText variant="display" style={styles.productPrice}>{INVITATION_PREMIUM_PRICE_LABEL}</AppText>
          <View style={styles.summaryRow}>
            <AppText variant="muted">기본형 청첩장으로 시작해 디자인 6종을 모두 확인하고 공유할 수 있습니다.</AppText>
            <AppText style={styles.summaryStrong}>추가 요금 없음</AppText>
          </View>
          {!hasRecovery ? (
            <AppText variant="caption" color={palette.textMuted}>
              지금 만들면 예상 종료일은 {estimatedEndLabel}입니다. 한국 시간 기준이며 제작 기간을 포함합니다. 신규 연장은 제공하지 않습니다.
            </AppText>
          ) : null}
        </SectionCard>

        {customerSession && !isWebPreview && !canUseCheckout ? (
          <SectionCard
            title="이메일 인증 확인"
            description={currentVerification?.status === 'unverified'
              ? '받은 편지함이나 스팸함에서 인증 링크를 연 뒤 앱에서 인증 상태를 다시 확인해 주세요.'
              : currentVerification?.message}
          >
            {currentVerification === null || currentVerification.status === 'checking' ? (
              <View style={styles.loading} accessibilityLiveRegion="polite">
                <ActivityIndicator color={palette.accent} />
                <AppText variant="muted">이메일 인증 상태를 확인하고 있습니다.</AppText>
              </View>
            ) : (
              <ActionButton
                variant="secondary"
                fullWidth
                disabled={isSubmitting}
                onPress={() => void verifyCheckoutAccount({ forceRefresh: true })}
              >
                인증 상태 다시 확인
              </ActionButton>
            )}
          </SectionCard>
        ) : null}

        {customerSession && canUseCheckout ? (
          hasRecovery ? (
            <SectionCard
              title="결제 복구"
              description="완료하지 못한 거래를 추가 결제 없이 이어서 처리합니다."
              badge="확인 필요"
              badgeTone="notice"
            >
              <View style={[styles.warning, { backgroundColor: palette.noticeSoft }]}>
                <AppText color={palette.notice} style={styles.summaryStrong}>
                  {recoveryStatus === 'store' ? 'Google Play에서 완료한 결제를 찾았습니다.' : '처리할 이전 결제가 있습니다.'}
                </AppText>
                <AppText color={palette.notice}>
                  새로 결제하지 말고 기존 거래를 먼저 확인해 주세요.
                </AppText>
              </View>
              <View style={styles.summaryRow}>
                <AppText variant="muted">상품</AppText>
                <AppText>프리미엄 청첩장</AppText>
              </View>
              <View style={styles.summaryRow}>
                <AppText variant="muted">결제 상품 금액</AppText>
                <AppText>{INVITATION_PREMIUM_PRICE_LABEL}</AppText>
              </View>
              <ActionButton
                loading={isSubmitting}
                onPress={() => void recoverPurchase()}
                fullWidth
              >
                이전 결제 이어서 처리
              </ActionButton>
              <AppText variant="caption" color={palette.textMuted}>
                복구가 완료되지 않으면 네트워크와 로그인 계정을 확인하고 같은 거래로 재시도해 주세요. 복구 과정에서 신규 결제를 요청하지 않습니다.
              </AppText>
            </SectionCard>
          ) : (
            <SectionCard
              title="Google Play 결제"
              description="결제 확인 후 비공개 청첩장 초안이 생성됩니다."
            >
              <View style={styles.summaryRow}>
                <AppText variant="muted">프리미엄 청첩장</AppText>
                <AppText>{INVITATION_PREMIUM_PRICE_LABEL}</AppText>
              </View>
              {recoveryStatus === 'checking' ? (
                <View style={styles.loading} accessibilityLiveRegion="polite">
                  <ActivityIndicator color={palette.accent} />
                  <AppText variant="muted">이전 결제 기록 확인 중</AppText>
                </View>
              ) : recoveryStatus === 'error' ? (
                <>
                  <AppText color={palette.danger} accessibilityRole="alert">
                    {currentRecovery?.message}
                  </AppText>
                  <ActionButton
                    variant="secondary"
                    onPress={() => void refreshPending()}
                    disabled={isSubmitting}
                    fullWidth
                  >
                    이전 결제 다시 확인
                  </ActionButton>
                </>
              ) : (
                <>
                  <AppText variant="muted">복구할 이전 결제가 없습니다.</AppText>
                  <ActionButton
                    onPress={() => { setEstimateAt(new Date()); setPaymentVisible(true); }}
                    disabled={isSubmitting}
                    fullWidth
                  >
                    Google Play 결제 확인
                  </ActionButton>
                </>
              )}
            </SectionCard>
          )
        ) : null}

        <View style={[styles.guidance, { backgroundColor: palette.surfaceMuted }]}>
          <AppText variant="caption" color={palette.textMuted}>
            결제 후 청첩장 주소가 자동 생성됩니다. 신랑·신부 이름, 예식 정보와 사진은 결제 후 입력합니다.
          </AppText>
          <AppText variant="caption" color={palette.textMuted}>
            결제 완료 후 비공개 청첩장이 생성됩니다. 예식 정보·사진·음악 등은 마이페이지에서 7단계로 입력합니다.
          </AppText>
        </View>
        {notice || authError ? (
          <AppText color={palette.danger} accessibilityRole="alert">
            {notice || authError}
          </AppText>
        ) : null}
        <ActionButton
          variant="secondary"
          fullWidth
          accessibilityState={{ expanded: showDesignPreview }}
          onPress={() => setShowDesignPreview(!showDesignPreview)}
        >
          {showDesignPreview ? '웨딩 디자인 미리보기 닫기' : '웨딩 디자인 미리보기'}
        </ActionButton>
        {showDesignPreview ? (
          <SectionCard compact title="웨딩 디자인 살펴보기">
            <WeddingIntroHero />
            <ThemePreviewGallery />
          </SectionCard>
        ) : null}
      </AppScreen>

      <PaymentConfirmModal
        visible={paymentVisible && canUseCheckout && recoveryStatus === 'none'}
        onClose={() => setPaymentVisible(false)}
        onConfirm={() => void confirmPurchase()}
        loading={isSubmitting}
        authError={authError}
        notice={notice}
        hasPendingPurchase={hasRecovery}
        recoverySummary="기존 청첩장 제작 거래"
        onRecover={() => void recoverPurchase()}
        palette={palette}
        serviceName="프리미엄 청첩장"
        selectedThemeLabel="기본형 청첩장 · 디자인 6종 포함"
        estimatedEndLabel={estimatedEndLabel}
        slugPreview="결제 후 자동 생성"
        totalPrice={INVITATION_PREMIUM_PRICE_KRW}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  compactContent: { gap: 12 },
  loginField: { gap: 4 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  progressStep: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  progressText: { textAlign: 'center', fontWeight: '600' },
  productPrice: { fontSize: 30, lineHeight: 40, fontWeight: '700' },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryStrong: { fontWeight: '700' },
  guidance: { padding: 12, gap: 4 },
  warning: { padding: 12, gap: 6 },
});
