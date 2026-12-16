'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import FirebaseAuthLoginCard from '@/app/_components/FirebaseAuthLoginCard';
import MobileAccountReturn from '@/app/_components/MobileAccountReturn';
import { shouldRedirectCustomerToDashboard } from '@/lib/mobileAccountReturn';
import { readCustomerAuthReturnTo } from '@/lib/customerAuthReturn';
import { useAdmin } from '@/contexts';

import styles from './page.module.css';

interface CustomerAuthPageClientProps {
  title: string;
  description: string;
  authTitle: string;
  authDescription: string;
  authHelperText?: string;
  initialMode?: 'login' | 'register';
  mobileReturn?: boolean;
}

export default function CustomerAuthPageClient({
  title,
  description,
  authTitle,
  authDescription,
  authHelperText,
  initialMode = 'login',
  mobileReturn = false,
}: CustomerAuthPageClientProps) {
  const router = useRouter();
  const { authUser, isLoggedIn, isAdminLoading } = useAdmin();
  const [mode, setMode] = useState(initialMode);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [returnToReady, setReturnToReady] = useState(false);
  const mobileSignup = mobileReturn && initialMode === 'register';
  const verifiedMobileSession = mobileReturn && isLoggedIn && authUser?.emailVerified;

  useEffect(() => {
    setReturnTo(readCustomerAuthReturnTo(window.location.hash));
    setReturnToReady(true);
  }, []);

  useEffect(() => {
    if (!returnToReady || !shouldRedirectCustomerToDashboard({
      mobileReturn,
      loading: isAdminLoading,
      loggedIn: isLoggedIn,
      register: mode === 'register',
      emailVerified: authUser?.emailVerified ?? false,
    })) {
      return;
    }

    router.replace(returnTo ?? '/my-invitations');
  }, [authUser, mode, isAdminLoading, isLoggedIn, mobileReturn, returnTo, returnToReady, router]);

  if (isAdminLoading) {
    return (
      <main className={styles.page} data-operation-ui>
        <div className={`${styles.shell} ${styles.authShell}`}>
          <section className={styles.loading}>로그인 상태를 확인하는 중입니다.</section>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page} data-operation-ui>
      <div className={`${styles.shell} ${styles.authShell}`}>
        <section className={styles.authIntro}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.description}>{description}</p>
          <div className={styles.heroActions}>
            <Link className={styles.backLink} href="/">
              홈으로 돌아가기
            </Link>
          </div>
        </section>

        {verifiedMobileSession ? (
          <p className={styles.description} role="status">
            {mobileSignup
              ? '이미 이메일과 비밀번호로 가입하고 인증했다면 앱에서 같은 정보로 로그인해 주세요.'
              : '계정 확인이 완료되었습니다. 앱으로 돌아가 제작을 이어가세요.'}
          </p>
        ) : null}
        {(!verifiedMobileSession || mobileSignup) && (
          <FirebaseAuthLoginCard
            title={authTitle}
            hideTitle
            description={authDescription}
            helperText={authHelperText}
            mode={mode}
            onModeChange={setMode}
            returnTo={returnTo}
            mobileSignup={mobileSignup}
          />
        )}
        {mobileReturn ? <MobileAccountReturn /> : null}
      </div>
    </main>
  );
}
