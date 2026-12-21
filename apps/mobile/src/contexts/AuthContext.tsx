import type { PropsWithChildren } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createMobileInvitationDraft,
  activateMobileCustomerInvitation,
  exchangeMobileClientEditorLinkToken,
  fulfillMobileBillingPageCreation,
  loginMobileCustomerAuth,
  refreshMobileCustomerAuth,
  validateMobileClientEditorSession,
  verifyMobileClientEditorHighRiskSession,
  type MobileBillingPurchaseReceiptInput,
} from '../lib/api';
import { HighRiskActionModal } from '../components/manage/HighRiskActionModal';
import {
  buildLinkedInvitationCardFromPageSummary,
  upsertLinkedInvitationCard,
} from '../lib/linkedInvitationCards';
import { getStoredJson, setStoredJson, setStoredString } from '../lib/storage';
import { isInvalidAuthError, MobileApiError } from '../lib/apiErrors';
import { editorSessionExpiryMs } from '../lib/editorSession';
import type { MobileClientEditorPermissions } from '../../../../src/types/mobileClientEditor';
import type {
  MobileBillingPageCreationResponse,
  MobileEditableInvitationPageConfig,
  MobileCustomerAuthSession,
  MobileHighRiskSessionSummary,
  MobileInvitationCreationInput,
  MobileInvitationLinks,
  MobilePageSummary,
  MobileSessionSummary,
  PendingManageOnboarding,
} from '../types/mobileInvitation';

import { usePreferences } from './PreferencesContext';

const SESSION_STORAGE_KEY = 'mobile-invitation:session';
const CUSTOMER_AUTH_STORAGE_KEY = 'mobile-invitation:customer-auth-session';
const SESSION_EXPIRY_BUFFER_MS = 30 * 1000;
const CUSTOMER_AUTH_EXPIRY_BUFFER_MS = 60 * 1000;

export type AuthInitialDashboardSeed = {
  dashboardPage: MobileEditableInvitationPageConfig | null | undefined;
  links: MobileInvitationLinks | null | undefined;
  pageFallback: MobilePageSummary | null;
  ticketCount: number;
  permissions: MobileClientEditorPermissions | null | undefined;
};

type HighRiskActionOptions = {
  title: string;
  description: string;
  confirmLabel: string;
};

type PendingHighRiskAction = HighRiskActionOptions & {
  execute: () => Promise<boolean>;
  resolve: (value: boolean) => void;
};

type AuthContextValue = {
  session: MobileSessionSummary | null;
  highRiskSession: MobileHighRiskSessionSummary | null;
  customerSession: MobileCustomerAuthSession | null;
  getHighRiskToken: (pageSlug?: string | null) => string | null;
  getPublicationToken: (pageSlug: string) => Promise<string>;
  isAuthenticated: boolean;
  isCustomerAuthenticated: boolean;
  isAuthenticating: boolean;
  isCustomerAuthenticating: boolean;
  isReady: boolean;
  authError: string | null;
  customerAuthError: string | null;
  pendingManageOnboarding: PendingManageOnboarding | null;
  initialDashboardSeed: AuthInitialDashboardSeed | null;
  loginCustomer: (email: string, password: string) => Promise<boolean>;
  logoutCustomer: () => Promise<void>;
  getCustomerIdToken: (options?: { forceRefresh?: boolean }) => Promise<string | null>;
  activateOwnedInvitation: (slug: string) => Promise<boolean>;
  loginWithLinkToken: (linkToken: string, options?: { signal?: AbortSignal }) => Promise<boolean>;
  createInvitationPage: (
    input: MobileInvitationCreationInput,
    options?: {
      billingPurchase?: MobileBillingPurchaseReceiptInput;
    }
  ) => Promise<boolean | MobileBillingPageCreationResponse>;
  activateStoredSession: (candidateSession: MobileSessionSummary) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
  clearPendingManageOnboarding: () => void;
  consumeInitialDashboardSeed: () => void;
  reportAuthError: (message: string) => void;
  runHighRiskAction: (
    options: HighRiskActionOptions,
    execute: () => Promise<boolean>
  ) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const {
    apiBaseUrl,
    fontScale,
    isReady: isPreferencesReady,
    palette,
  } = usePreferences();

  const [session, setSession] = useState<MobileSessionSummary | null>(null);
  const [highRiskSession, setHighRiskSession] =
    useState<MobileHighRiskSessionSummary | null>(null);
  const [customerSession, setCustomerSession] =
    useState<MobileCustomerAuthSession | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isCustomerAuthenticating, setIsCustomerAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [customerAuthError, setCustomerAuthError] = useState<string | null>(null);
  const [pendingManageOnboarding, setPendingManageOnboarding] =
    useState<PendingManageOnboarding | null>(null);
  const [initialDashboardSeed, setInitialDashboardSeed] =
    useState<AuthInitialDashboardSeed | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [pendingHighRiskAction, setPendingHighRiskAction] =
    useState<PendingHighRiskAction | null>(null);
  const [highRiskError, setHighRiskError] = useState<string | null>(null);
  const [highRiskLoading, setHighRiskLoading] = useState(false);

  const hasRestoredSessionRef = useRef(false);
  const lastApiBaseUrlRef = useRef<string | null>(null);
  const highRiskSessionRef = useRef<MobileHighRiskSessionSummary | null>(null);
  const customerSessionRef = useRef<MobileCustomerAuthSession | null>(null);
  const linkLoginRequestRef = useRef(0);
  const customerAuthRevisionRef = useRef(0);
  const customerSessionCommitQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const customerRefreshInFlightRef = useRef<{
    revision: number;
    refreshToken: string;
    promise: Promise<MobileCustomerAuthSession | null>;
  } | null>(null);
  const sessionCommitQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const activeSessionRef = useRef(session);
  activeSessionRef.current = session;

  const updateHighRiskSession = useCallback(
    (nextSession: MobileHighRiskSessionSummary | null) => {
      highRiskSessionRef.current = nextSession;
      setHighRiskSession(nextSession);
    },
    []
  );

  const updateCustomerSession = useCallback(
    (nextSession: MobileCustomerAuthSession | null) => {
      customerSessionRef.current = nextSession;
      setCustomerSession(nextSession);
    },
    []
  );

  const clearSession = useCallback(async () => {
    setSession(null);
    updateHighRiskSession(null);
    setPendingManageOnboarding(null);
    setInitialDashboardSeed(null);
    setPendingHighRiskAction(null);
    setHighRiskError(null);
    setHighRiskLoading(false);
    await setStoredString(SESSION_STORAGE_KEY, null, { sensitive: true });
  }, [updateHighRiskSession]);

  const clearCustomerSession = useCallback(async () => {
    ++customerAuthRevisionRef.current;
    customerRefreshInFlightRef.current = null;
    updateCustomerSession(null);
    setCustomerAuthError(null);
    setIsCustomerAuthenticating(false);
    const commit = customerSessionCommitQueueRef.current.then(() =>
      setStoredString(CUSTOMER_AUTH_STORAGE_KEY, null, { sensitive: true })
    );
    customerSessionCommitQueueRef.current = commit.catch(() => undefined);
    await commit;
  }, [updateCustomerSession]);

  const hasSessionExpired = useCallback((candidateSession: MobileSessionSummary) => {
    return editorSessionExpiryMs(candidateSession.expiresAt) <= Date.now() + SESSION_EXPIRY_BUFFER_MS;
  }, []);

  const hasCustomerSessionExpired = useCallback(
    (candidateSession: MobileCustomerAuthSession) => {
      return candidateSession.expiresAt <= Date.now() + CUSTOMER_AUTH_EXPIRY_BUFFER_MS;
    },
    []
  );

  const hasHighRiskSessionExpired = useCallback(
    (candidateSession: MobileHighRiskSessionSummary) => {
      return candidateSession.expiresAt <= Date.now() + SESSION_EXPIRY_BUFFER_MS;
    },
    []
  );

  const verifyHighRiskAccess = useCallback(
    async () => {
      if (!session) {
        return {
          verified: false,
          error: '청첩장을 연동한 뒤 다시 시도해 주세요.',
        } as const;
      }

      try {
        const revision = customerAuthRevisionRef.current;
        const currentCustomerSession = customerSessionRef.current;
        const customerIdToken =
          currentCustomerSession && !hasCustomerSessionExpired(currentCustomerSession)
            ? currentCustomerSession.idToken
            : null;
        const response = await verifyMobileClientEditorHighRiskSession(
          apiBaseUrl,
          session.pageSlug,
          session.token,
          customerIdToken
        );

        if (session.token !== activeSessionRef.current?.token || revision !== customerAuthRevisionRef.current ||
            !response.verified || response.session?.pageSlug !== session.pageSlug ||
            !response.session.token || !Number.isFinite(response.session.expiresAt) ||
            hasHighRiskSessionExpired(response.session)) {
          return { verified: false, error: '권한을 확인하지 못했습니다. 다시 시도해 주세요.' } as const;
        }
        updateHighRiskSession(response.session);
        return {
          verified: true,
          session: response.session,
          error: null,
        } as const;
      } catch (error) {
        return {
          verified: false,
          session: null,
          error:
            error instanceof Error
              ? error.message
              : '재인증을 확인하지 못했습니다. 다시 시도해 주세요.',
        } as const;
      }
    },
    [apiBaseUrl, hasCustomerSessionExpired, hasHighRiskSessionExpired, session, updateHighRiskSession]
  );

  const getHighRiskToken = useCallback(
    (pageSlug?: string | null) => {
      const currentHighRiskSession = highRiskSessionRef.current;
      const normalizedPageSlug = pageSlug?.trim() ?? session?.pageSlug ?? '';

      if (!currentHighRiskSession || !normalizedPageSlug) {
        return null;
      }

      if (currentHighRiskSession.pageSlug !== normalizedPageSlug) {
        return null;
      }

      if (hasHighRiskSessionExpired(currentHighRiskSession)) {
        updateHighRiskSession(null);
        return null;
      }

      return currentHighRiskSession.token;
    },
    [hasHighRiskSessionExpired, session?.pageSlug, updateHighRiskSession]
  );

  // The editor's “저장 후 공개” and “공개로 전환” buttons already express intent.
  // Keep the server's recent-auth check without opening the link-management modal.
  const getPublicationToken = useCallback(async (pageSlug: string) => {
    if (!session || session.pageSlug !== pageSlug || session.token !== activeSessionRef.current?.token) {
      throw new Error('공개할 청첩장을 다시 열어 주세요.');
    }
    const cached = getHighRiskToken(pageSlug);
    if (cached) return cached;
    const result = await verifyHighRiskAccess();
    if (!result.verified) throw new Error(result.error);
    return result.session.token;
  }, [getHighRiskToken, session, verifyHighRiskAccess]);

  const hydrateSession = useCallback(
    async (
      candidateSession: MobileSessionSummary,
      nextBaseUrl: string,
      options: {
        clearOnFailure: boolean;
        failureMessage?: string;
      }
    ) => {
      setIsAuthenticating(true);

      try {
        if (hasSessionExpired(candidateSession)) {
          if (options.clearOnFailure) {
            await clearSession();
          } else if (options.failureMessage) {
            setAuthError(options.failureMessage);
          }
          return false;
        }

        const response = await validateMobileClientEditorSession(
          nextBaseUrl,
          candidateSession.pageSlug,
          candidateSession.token
        );

        if (!response.authenticated) {
          if (options.clearOnFailure) {
            await clearSession();
          } else if (options.failureMessage) {
            setAuthError(options.failureMessage);
          }
          return false;
        }

        setSession(candidateSession);
        updateHighRiskSession(null);
        setInitialDashboardSeed({
          dashboardPage: response.dashboardPage,
          links: response.links,
          pageFallback: response.page ?? null,
          ticketCount: response.page?.ticketCount ?? 0,
          permissions: response.permissions,
        });
        setAuthError(null);
        await setStoredJson(SESSION_STORAGE_KEY, candidateSession, {
          sensitive: true,
        });

        if (response.page) {
          await upsertLinkedInvitationCard(
            buildLinkedInvitationCardFromPageSummary(response.page, {
              publicUrl: response.links?.publicUrl ?? null,
              links: response.links,
              config: response.dashboardPage?.config,
              updatedAt: Date.now(),
              ticketCount: response.page.ticketCount,
              session: candidateSession,
            })
          );
        }
        return true;
      } catch (error) {
        if (options.clearOnFailure && isInvalidAuthError(error)) {
          await clearSession();
        } else if (isInvalidAuthError(error) && options.failureMessage) {
          setAuthError(options.failureMessage);
        } else {
          if (options.clearOnFailure) setSession(candidateSession);
          setAuthError('연동 상태를 확인하지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
        }
        return false;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [clearSession, hasSessionExpired, updateHighRiskSession]
  );

  const restoreSession = useCallback(
    async (candidateSession: MobileSessionSummary, nextBaseUrl: string) =>
      hydrateSession(candidateSession, nextBaseUrl, {
        clearOnFailure: true,
      }),
    [hydrateSession]
  );

  const activateStoredSession = useCallback(
    async (candidateSession: MobileSessionSummary) =>
      hydrateSession(candidateSession, apiBaseUrl, {
        clearOnFailure: false,
        failureMessage:
          '저장된 연동 정보가 만료되었습니다. 다시 로그인하거나 앱 연동 링크를 새로 발급해 주세요.',
      }),
    [apiBaseUrl, hydrateSession]
  );

  const applyAuthenticatedSession = useCallback(
    async (
      response: {
        session: MobileSessionSummary;
        dashboardPage?: MobileEditableInvitationPageConfig | null;
        links: MobileInvitationLinks;
        page: MobilePageSummary | null;
        permissions: MobileClientEditorPermissions;
      },
      options: {
        pendingManageOnboarding?: PendingManageOnboarding | null;
        shouldApply?: () => boolean;
      } = {}
    ) => {
      const commit = sessionCommitQueueRef.current.then(async () => {
        if (options.shouldApply?.() === false) return false;
        const previousSession = activeSessionRef.current;
        await setStoredJson(SESSION_STORAGE_KEY, response.session, {
          sensitive: true,
        });
        if (options.shouldApply?.() === false) {
          // Finish restoring the previous session before another link can write.
          await setStoredJson(SESSION_STORAGE_KEY, previousSession, { sensitive: true });
          return false;
        }
        activeSessionRef.current = response.session;
        setSession(response.session);
        updateHighRiskSession(null);
        setInitialDashboardSeed({
          dashboardPage: response.dashboardPage,
          links: response.links,
          pageFallback: response.page ?? null,
          ticketCount: response.page?.ticketCount ?? 0,
          permissions: response.permissions,
        });
        setPendingManageOnboarding(options.pendingManageOnboarding ?? null);
        setAuthError(null);
        return true;
      });
      sessionCommitQueueRef.current = commit.catch(() => undefined);
      if (!(await commit)) {
        return false;
      }
      if (response.page) {
        try {
          await upsertLinkedInvitationCard(
            buildLinkedInvitationCardFromPageSummary(response.page, {
              publicUrl: response.links?.publicUrl ?? null,
              links: response.links,
              config: response.dashboardPage?.config,
              updatedAt: Date.now(),
              ticketCount: response.page.ticketCount,
              session: response.session,
            })
          );
        } catch {
          // A recent-card cache failure must not invalidate the safely persisted session.
        }
      }
      return true;
    },
    [updateHighRiskSession]
  );

  const applyCustomerAuthSession = useCallback(
    async (nextSession: MobileCustomerAuthSession, revision: number) => {
      const commit = customerSessionCommitQueueRef.current.then(async () => {
        if (revision !== customerAuthRevisionRef.current) return false;
        await setStoredJson(CUSTOMER_AUTH_STORAGE_KEY, nextSession, {
          sensitive: true,
        });
        if (revision !== customerAuthRevisionRef.current) return false;
        updateCustomerSession(nextSession);
        setCustomerAuthError(null);
        return true;
      });
      customerSessionCommitQueueRef.current = commit.catch(() => undefined);
      return commit;
    },
    [updateCustomerSession]
  );

  const refreshCustomerSession = useCallback(
    async (candidateSession: MobileCustomerAuthSession, forceRefresh = false) => {
      const revision = customerAuthRevisionRef.current;
      const isCurrent = () => revision === customerAuthRevisionRef.current &&
        (!customerSessionRef.current || customerSessionRef.current.uid === candidateSession.uid);

      if (!candidateSession.refreshToken.trim()) {
        if (isCurrent()) await clearCustomerSession();
        return null;
      }

      const inFlight = customerRefreshInFlightRef.current;
      if (inFlight &&
          inFlight.revision === revision &&
          inFlight.refreshToken === candidateSession.refreshToken) {
        return inFlight.promise;
      }

      if (!forceRefresh && !hasCustomerSessionExpired(candidateSession)) {
        if (!isCurrent()) return null;
        updateCustomerSession(candidateSession);
        return candidateSession;
      }

      setIsCustomerAuthenticating(true);
      const promise = (async (): Promise<MobileCustomerAuthSession | null> => {
        try {
          const response = await refreshMobileCustomerAuth(
            apiBaseUrl,
            candidateSession.refreshToken
          );
          if (!isCurrent()) return null;
          const nextSession = {
            ...response.session,
            email: response.session.email || candidateSession.email,
            displayName: response.session.displayName ?? candidateSession.displayName,
          };
          const committed = await applyCustomerAuthSession(nextSession, revision);
          return committed && isCurrent() ? nextSession : null;
        } catch (error) {
          if (!isCurrent()) return null;
          if (isInvalidAuthError(error)) {
            await clearCustomerSession();
          } else {
            // Retain the session for a later retry. This check must return no token.
            updateCustomerSession(candidateSession);
          }
          setCustomerAuthError(
            error instanceof Error
              ? error.message
              : '고객 로그인 정보가 만료되었습니다. 다시 로그인해 주세요.'
          );
          return null;
        } finally {
          if (isCurrent()) setIsCustomerAuthenticating(false);
        }
      })();

      customerRefreshInFlightRef.current = {
        revision,
        refreshToken: candidateSession.refreshToken,
        promise,
      };
      try {
        return await promise;
      } finally {
        if (customerRefreshInFlightRef.current?.promise === promise) {
          customerRefreshInFlightRef.current = null;
        }
      }
    },
    [
      apiBaseUrl,
      applyCustomerAuthSession,
      clearCustomerSession,
      hasCustomerSessionExpired,
      updateCustomerSession,
    ]
  );

  const getCustomerIdToken = useCallback(async ({ forceRefresh = false }: { forceRefresh?: boolean } = {}) => {
    const currentCustomerSession = customerSessionRef.current;
    if (!currentCustomerSession) return null;
    const revision = customerAuthRevisionRef.current;
    const refreshedSession = await refreshCustomerSession(currentCustomerSession, forceRefresh);
    if (!refreshedSession || revision !== customerAuthRevisionRef.current ||
        refreshedSession.uid !== customerSessionRef.current?.uid) {
      return null;
    }
    return refreshedSession.idToken;
  }, [refreshCustomerSession]);

  useEffect(() => {
    if (!isPreferencesReady) {
      return;
    }

    if (hasRestoredSessionRef.current) {
      return;
    }

    hasRestoredSessionRef.current = true;
    let mounted = true;

    const restore = async () => {
      try {
        const storedSession = await getStoredJson<MobileSessionSummary | null>(
          SESSION_STORAGE_KEY,
          null,
          { sensitive: true }
        );
        const storedCustomerSession = await getStoredJson<MobileCustomerAuthSession | null>(
          CUSTOMER_AUTH_STORAGE_KEY,
          null,
          { sensitive: true }
        );

        if (!mounted) {
          return;
        }

        if (storedSession) {
          await restoreSession(storedSession, apiBaseUrl);
        }

        if (storedCustomerSession) {
          await refreshCustomerSession(storedCustomerSession);
        }

      } catch {
        if (mounted) setAuthError('저장된 로그인 정보를 불러오지 못했습니다. 잠시 후 앱을 다시 열어 주세요.');
      } finally {
        if (mounted) setIsReady(true);
      }
    };

    void restore();

    return () => {
      mounted = false;
    };
  }, [apiBaseUrl, isPreferencesReady, refreshCustomerSession, restoreSession]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (lastApiBaseUrlRef.current === null) {
      lastApiBaseUrlRef.current = apiBaseUrl;
      return;
    }

    if (lastApiBaseUrlRef.current === apiBaseUrl) {
      return;
    }

    lastApiBaseUrlRef.current = apiBaseUrl;

    if (session) {
      void clearSession();
    }

    if (customerSessionRef.current) {
      void clearCustomerSession();
    }
  }, [apiBaseUrl, clearCustomerSession, clearSession, isReady, session]);

  useEffect(() => {
    if (!session || !highRiskSession) {
      return;
    }

    if (
      highRiskSession.pageSlug !== session.pageSlug ||
      hasHighRiskSessionExpired(highRiskSession)
    ) {
      updateHighRiskSession(null);
    }
  }, [hasHighRiskSessionExpired, highRiskSession, session, updateHighRiskSession]);

  const loginCustomer = useCallback(
    async (email: string, password: string) => {
      const normalizedEmail = email.trim();

      if (!normalizedEmail || !password) {
        setCustomerAuthError('이메일과 비밀번호를 입력해 주세요.');
        return false;
      }

      const revision = ++customerAuthRevisionRef.current;
      customerRefreshInFlightRef.current = null;
      setIsCustomerAuthenticating(true);
      setCustomerAuthError(null);

      try {
        const response = await loginMobileCustomerAuth(
          apiBaseUrl,
          normalizedEmail,
          password
        );
        if (revision !== customerAuthRevisionRef.current) return false;
        return await applyCustomerAuthSession(response.session, revision);
      } catch (error) {
        if (revision === customerAuthRevisionRef.current) {
          setCustomerAuthError(
            error instanceof MobileApiError
              ? error.message
              : '고객 계정에 로그인하지 못했습니다. 네트워크 연결을 확인하고 다시 시도해 주세요.'
          );
        }
        return false;
      } finally {
        if (revision === customerAuthRevisionRef.current) {
          setIsCustomerAuthenticating(false);
        }
      }
    },
    [apiBaseUrl, applyCustomerAuthSession]
  );

  const logoutCustomer = useCallback(async () => {
    await clearCustomerSession();
  }, [clearCustomerSession]);

  const loginWithLinkToken = useCallback(
    async (linkToken: string, options?: { signal?: AbortSignal }) => {
      const normalizedLinkToken = linkToken.trim();
      if (!normalizedLinkToken) {
        setAuthError('앱 연동 링크 정보를 다시 확인해 주세요.');
        return false;
      }

      const requestId = ++linkLoginRequestRef.current;
      setIsAuthenticating(true);
      const controller = new AbortController();
      let rejectInterrupted: (error: Error) => void = () => {};
      const interrupted = new Promise<never>((_resolve, reject) => {
        rejectInterrupted = reject;
      });
      const cancel = () => {
        controller.abort();
        rejectInterrupted(new Error('앱 연동 확인을 취소했습니다.'));
      };
      options?.signal?.addEventListener('abort', cancel, { once: true });
      const timeout = setTimeout(() => {
        controller.abort();
        rejectInterrupted(new Error('앱 연동 확인 시간이 초과되었습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.'));
      }, 30000);

      try {
        if (options?.signal?.aborted) return false;
        const response = await Promise.race([
          exchangeMobileClientEditorLinkToken(apiBaseUrl, normalizedLinkToken, controller.signal),
          interrupted,
        ]);
        if (requestId !== linkLoginRequestRef.current || controller.signal.aborted) {
          return false;
        }
        return await applyAuthenticatedSession(response, {
          shouldApply: () => requestId === linkLoginRequestRef.current && !controller.signal.aborted,
        });
      } catch (error) {
        if (requestId !== linkLoginRequestRef.current || options?.signal?.aborted) return false;
        setAuthError(
          error instanceof Error
            ? error.message
            : '앱 연동 링크를 확인하지 못했습니다. 다시 시도해 주세요.'
        );
        return false;
      } finally {
        clearTimeout(timeout);
        options?.signal?.removeEventListener('abort', cancel);
        if (requestId === linkLoginRequestRef.current) setIsAuthenticating(false);
      }
    },
    [apiBaseUrl, applyAuthenticatedSession]
  );

  const createInvitationPage = useCallback(
    async (
      input: MobileInvitationCreationInput,
      options: {
        billingPurchase?: MobileBillingPurchaseReceiptInput;
      } = {}
    ) => {
      const { billingPurchase } = options;
      const revision = customerAuthRevisionRef.current;
      const isCurrent = () => !billingPurchase || (
        revision === customerAuthRevisionRef.current &&
        billingPurchase.appUserId === customerSessionRef.current?.uid
      );
      setIsAuthenticating(true);

      try {
        const customerIdToken = await getCustomerIdToken();
        if (!customerIdToken || !isCurrent()) {
          throw new Error('결제한 고객 계정으로 다시 로그인해 주세요.');
        }

        const response = billingPurchase
          ? await fulfillMobileBillingPageCreation(apiBaseUrl, {
              purchase: billingPurchase,
              input,
              customerIdToken,
            })
          : await createMobileInvitationDraft(apiBaseUrl, input, customerIdToken);
        const applied = await applyAuthenticatedSession(response, {
          shouldApply: isCurrent,
          pendingManageOnboarding: {
            pageSlug: response.session.pageSlug,
            createdAt: Date.now(),
          },
        });
        if (!applied) {
          throw new Error('청첩장 편집 세션을 적용하지 못했습니다.');
        }
        return billingPurchase ? response : true;
      } catch (error) {
        if (billingPurchase) throw error;
        setAuthError(
          error instanceof Error
            ? error.message
            : '청첩장 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.'
        );
        return false;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [apiBaseUrl, applyAuthenticatedSession, getCustomerIdToken]
  );

  const activateOwnedInvitation = useCallback(async (pageSlug: string) => {
    const ownerUid = customerSessionRef.current?.uid;
    const revision = customerAuthRevisionRef.current;
    const isCurrent = () => revision === customerAuthRevisionRef.current &&
      Boolean(ownerUid && customerSessionRef.current?.uid === ownerUid);

    setIsAuthenticating(true);
    try {
      const token = await getCustomerIdToken();
      if (!isCurrent()) return false;
      if (!token) throw new Error('고객 계정 로그인이 필요합니다.');
      const response = await activateMobileCustomerInvitation(apiBaseUrl, token, pageSlug);
      if (!isCurrent()) return false;
      return await applyAuthenticatedSession(response, { shouldApply: isCurrent });
    } catch (error) {
      if (isCurrent()) {
        setAuthError(error instanceof Error ? error.message : '계정 청첩장을 열지 못했습니다.');
      }
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, [apiBaseUrl, applyAuthenticatedSession, getCustomerIdToken]);

  const logout = useCallback(async () => {
    setAuthError(null);
    await clearSession();
  }, [clearSession]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearPendingManageOnboarding = useCallback(() => {
    setPendingManageOnboarding(null);
  }, []);

  const consumeInitialDashboardSeed = useCallback(() => {
    setInitialDashboardSeed(null);
  }, []);

  const reportAuthError = useCallback((message: string) => {
    setAuthError(message);
  }, []);

  const closePendingHighRiskAction = useCallback(() => {
    setPendingHighRiskAction((current) => {
      current?.resolve(false);
      return null;
    });
    setHighRiskError(null);
    setHighRiskLoading(false);
  }, []);

  const runHighRiskAction = useCallback(
    (options: HighRiskActionOptions, execute: () => Promise<boolean>) => {
      if (!session) {
        setAuthError('청첩장을 연동한 뒤 다시 시도해 주세요.');
        return Promise.resolve(false);
      }

      return new Promise<boolean>((resolve) => {
        setHighRiskError(null);
        setHighRiskLoading(false);
        setPendingHighRiskAction({
          ...options,
          execute,
          resolve,
        });
      });
    },
    [session]
  );

  const handleConfirmHighRiskAction = useCallback(async () => {
    if (!pendingHighRiskAction) {
      return;
    }

    setHighRiskLoading(true);
    setHighRiskError(null);
    let activeHighRiskToken = getHighRiskToken(session?.pageSlug);

    if (!activeHighRiskToken) {
      const verification = await verifyHighRiskAccess();
      if (!verification.verified) {
        setHighRiskError(verification.error);
        setHighRiskLoading(false);
        return;
      }

      activeHighRiskToken = verification.session?.token ?? null;
    }

    if (!activeHighRiskToken) {
      setHighRiskError('재인증 정보를 확인하지 못했습니다. 다시 시도해 주세요.');
      setHighRiskLoading(false);
      return;
    }

    try {
      const completed = await pendingHighRiskAction.execute();
      pendingHighRiskAction.resolve(completed);
      setPendingHighRiskAction(null);
      setHighRiskError(null);
    } catch (error) {
      setHighRiskError(
        error instanceof Error
          ? error.message
          : '민감한 작업을 진행하지 못했습니다. 다시 시도해 주세요.'
      );
      pendingHighRiskAction.resolve(false);
      setPendingHighRiskAction(null);
    } finally {
      setHighRiskLoading(false);
    }
  }, [getHighRiskToken, pendingHighRiskAction, session?.pageSlug, verifyHighRiskAccess]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      highRiskSession,
      customerSession,
      getHighRiskToken,
      getPublicationToken,
      isAuthenticated: Boolean(session),
      isCustomerAuthenticated: Boolean(customerSession),
      isAuthenticating,
      isCustomerAuthenticating,
      isReady,
      authError,
      customerAuthError,
      pendingManageOnboarding,
      initialDashboardSeed,
      loginCustomer,
      logoutCustomer,
      getCustomerIdToken,
      activateOwnedInvitation,
      loginWithLinkToken,
      createInvitationPage,
      activateStoredSession,
      logout,
      clearAuthError,
      clearPendingManageOnboarding,
      consumeInitialDashboardSeed,
      reportAuthError,
      runHighRiskAction,
    }),
    [
      authError,
      clearAuthError,
      clearPendingManageOnboarding,
      consumeInitialDashboardSeed,
      createInvitationPage,
      activateStoredSession,
      customerAuthError,
      customerSession,
      getHighRiskToken,
      getPublicationToken,
      highRiskSession,
      initialDashboardSeed,
      isAuthenticating,
      isCustomerAuthenticating,
      isReady,
      loginCustomer,
      loginWithLinkToken,
      logout,
      logoutCustomer,
      getCustomerIdToken,
      activateOwnedInvitation,
      pendingManageOnboarding,
      reportAuthError,
      runHighRiskAction,
      session,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <HighRiskActionModal
        visible={Boolean(pendingHighRiskAction)}
        title={pendingHighRiskAction?.title ?? '민감한 작업 확인'}
        description={
          pendingHighRiskAction?.description ??
          '민감한 작업이라 로그인 세션을 다시 확인한 뒤 진행합니다.'
        }
        confirmLabel={pendingHighRiskAction?.confirmLabel ?? '확인 후 진행'}
        errorMessage={highRiskError}
        loading={highRiskLoading}
        palette={palette}
        fontScale={fontScale}
        onConfirm={() => void handleConfirmHighRiskAction()}
        onClose={closePendingHighRiskAction}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return context;
}
