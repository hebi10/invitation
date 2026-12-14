'use client';

import { type ReactNode, useState } from 'react';

import { copyTextToClipboard } from '@/utils';

export interface AccountInfo {
  bank: string;
  accountNumber: string;
  accountHolder: string;
}

export interface GiftInfoProps {
  groomAccounts?: AccountInfo[];
  brideAccounts?: AccountInfo[];
  message?: string;
}

interface GiftInfoThemedProps extends GiftInfoProps {
  styles: Record<string, string>;
  title: ReactNode;
  subtitle?: string;
  groomSectionTitle: string;
  brideSectionTitle: string;
  copyLabel: string;
  copiedLabel?: string;
  wrapInCard?: boolean;
  showTopDecoration?: boolean;
  showBottomDecoration?: boolean;
  collapsibleAccounts?: boolean;
  accountActionLabel?: string;
}

export default function GiftInfoThemed({
  groomAccounts = [],
  brideAccounts = [],
  message = '참석이 어려우신 분들을 위해 계좌번호를 함께 안내드립니다.',
  styles,
  title,
  subtitle,
  groomSectionTitle,
  brideSectionTitle,
  copyLabel,
  copiedLabel = '복사 완료',
  wrapInCard = false,
  showTopDecoration = false,
  showBottomDecoration = false,
  collapsibleAccounts = false,
  accountActionLabel,
}: GiftInfoThemedProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedCopyKey, setFailedCopyKey] = useState<string | null>(null);

  const handleCopy = async (accountKey: string, bank: string, accountNumber: string) => {
    const copied = await copyTextToClipboard(`${bank} ${accountNumber}`);
    if (!copied) {
      setCopiedKey(null);
      setFailedCopyKey(accountKey);
      return;
    }

    setFailedCopyKey(null);
    setCopiedKey(accountKey);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === accountKey ? null : current));
    }, 2000);
  };

  const formatMessage = (text: string) =>
    text.split('\n').map((line, index, array) => (
      <span key={`${line}-${index}`}>
        {line}
        {index < array.length - 1 && <br />}
      </span>
    ));

  const renderAccountSection = (sectionKey: 'groom' | 'bride', sectionTitle: string, accounts: AccountInfo[]) => {
    if (accounts.length === 0) {
      return null;
    }

    const accountCards = accounts.map((account, index) => {
      const accountKey = `${sectionKey}-${index}`;

      return (
        <div key={accountKey} className={styles.accountCard}>
          <div className={styles.accountInfo}>
            <div className={styles.accountRow}>
              <span className={styles.accountHolder}>{account.accountHolder}</span>
            </div>
            <div className={styles.accountRow}>
              <span className={styles.accountBank}>{account.bank}</span>
              <span className={styles.accountNumber} style={{ userSelect: 'text', WebkitUserSelect: 'text' }}>{account.accountNumber}</span>
            </div>
            {failedCopyKey === accountKey ? (
              <p className={styles.accountBank} role="status">
                복사하지 못했어요. 계좌번호를 길게 누르거나 드래그해 직접 복사해 주세요.
              </p>
            ) : null}
          </div>
          <button
            className={styles.copyButton}
            onClick={() => handleCopy(accountKey, account.bank, account.accountNumber)}
            type="button"
            aria-label={`${account.accountHolder} ${copiedKey === accountKey ? copiedLabel : copyLabel}`}
          >
            {copiedKey === accountKey ? copiedLabel : copyLabel}
          </button>
        </div>
      );
    });

    if (collapsibleAccounts) {
      return (
        <details className={styles.accountSection}>
          <summary className={styles.accountSummary}>
            {accountActionLabel ? <span>{sectionTitle}</span> : sectionTitle}
            {accountActionLabel ? <span className={styles.accountActionLabel}>{accountActionLabel}</span> : null}
          </summary>
          {accountCards}
        </details>
      );
    }

    return (
      <div className={styles.accountSection}>
        <h3 className={styles.sectionTitle}>{sectionTitle}</h3>
        {accountCards}
      </div>
    );
  };

  const content = (
    <>
      <h2 className={styles.title}>{title}</h2>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      {message && <p className={styles.message}>{formatMessage(message)}</p>}

      <div className={styles.accountsContainer}>
        {renderAccountSection('groom', groomSectionTitle, groomAccounts)}
        {renderAccountSection('bride', brideSectionTitle, brideAccounts)}
      </div>
    </>
  );

  return (
    <section className={styles.container}>
      {showTopDecoration && 'topDecoration' in styles && (
        <svg className={styles.topDecoration} viewBox="0 0 100 10">
          <path d="M 0 5 Q 25 2, 50 5 T 100 5" fill="none" stroke="var(--accent)" strokeWidth="1" />
        </svg>
      )}

      {wrapInCard && 'card' in styles ? <div className={styles.card}>{content}</div> : content}

      {showBottomDecoration && 'bottomDecoration' in styles && (
        <svg className={styles.bottomDecoration} viewBox="0 0 100 10">
          <path d="M 0 5 Q 25 8, 50 5 T 100 5" fill="none" stroke="var(--accent)" strokeWidth="1" />
        </svg>
      )}
    </section>
  );
}
