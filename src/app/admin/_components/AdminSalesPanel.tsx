'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getAdminSales, issueAdminSale, type AdminSale } from '@/services/adminSalesService';
import type { AdminOwnershipInviteResult } from '@/services/eventOwnershipInviteService';
import { useAdminOverlay } from './AdminOverlayProvider';
import { useAdminWorkGuard, useAdminWorkNavigation } from './AdminWorkGuard';
import { formatDateTime } from './adminPageUtils';
import ui from '../page.module.css';
import styles from './AdminSalesPanel.module.css';

const labels = {
  waiting: '연결 대기', editing: '작성 중', review: '검토 요청', published: '공개 중', ended: '이용 종료',
} satisfies Record<AdminSale['status'], string>;

type Props = {
  adminUid: string;
  eventSlugs: Set<string>;
  onClose: () => void;
  onOpen: (slug: string, detail: 'ownership' | 'overview') => void;
  onRefresh: () => void | Promise<void>;
  onIssued: (invite: AdminOwnershipInviteResult) => void;
};

export default function AdminSalesPanel({ adminUid, eventSlugs, onClose, onOpen, onRefresh, onIssued }: Props) {
  const [channel, setChannel] = useState('크몽');
  const [orderNumber, setOrderNumber] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [issuing, setIssuing] = useState(false);
  const submitLock = useRef(false);
  const mounted = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { confirm } = useAdminOverlay();
  const work = useAdminWorkNavigation();
  useAdminWorkGuard({ busy: issuing, dirty: !error && !!orderNumber.trim() });
  useEffect(() => {
    mounted.current = true;
    heading.current?.focus();
    return () => { mounted.current = false; };
  }, []);

  const queryClient = useQueryClient();
  const queryKey = ['admin-sales', adminUid] as const;
  const orders = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => getAdminSales(adminUid, pageParam, signal),
    getNextPageParam: page => page.nextCursor,
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
  });
  const rows = orders.data?.pages.flatMap(page => page.orders) ?? [];
  const term = search.trim().toLowerCase();
  const matches = rows.filter(row =>
    [row.channel, row.orderNumber, row.slug].some(value => value.toLowerCase().includes(term)));
  const refresh = () => {
    void orders.refetch();
    void onRefresh();
  };

  const issue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current || work.busy || window.matchMedia('(max-width: 767px)').matches) return;
    const order = { channel: channel.trim(), orderNumber: orderNumber.trim() };
    if (!/^[가-힣A-Za-z0-9 _-]{1,30}$/.test(order.channel)) {
      setError('판매처는 한글, 영문, 숫자, 공백, 하이픈, 밑줄로 30자까지 입력해 주세요.');
      return;
    }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(order.orderNumber)) {
      setError('주문번호는 영문, 숫자, 하이픈, 밑줄로 64자까지 입력해 주세요.');
      return;
    }
    submitLock.current = true;
    setError('');
    setIssuing(true);
    try {
      const approved = await confirm({
        title: '결제가 완료된 주문인가요?',
        description: `${order.channel} 주문 ${order.orderNumber}에 비공개 청첩장 한 개와 고객 전용 링크를 만듭니다.`,
        confirmLabel: '결제 확인 후 발급',
        cancelLabel: '취소',
      });
      if (!approved || !mounted.current || window.matchMedia('(max-width: 767px)').matches) return;
      // Keep the one-time connection URL out of query caches and browser history.
      const invite = await issueAdminSale(adminUid, order);
      if (!mounted.current) return;
      setOrderNumber('');
      setSearch('');
      onIssued(invite);
      void queryClient.resetQueries({ queryKey, exact: true });
      void onRefresh();
    } catch (cause) {
      if (!mounted.current) return;
      setError(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : '발급 결과를 확인하지 못했습니다. 판매 내역에서 주문번호를 확인해 주세요.');
      setSearch(order.orderNumber);
      refresh();
    } finally {
      submitLock.current = false;
      if (mounted.current) setIssuing(false);
    }
  };

  return (
    <section className={ui.eventWorkspace} aria-labelledby="admin-sales-title">
      <header className={ui.eventWorkspaceHeader}>
        <div>
          <h1 ref={heading} tabIndex={-1} id="admin-sales-title" className={ui.eventWorkspaceTitle}>판매용 청첩장 발급</h1>
          <p className={ui.eventWorkspaceDescription}>프리미엄 · 디자인 6종 · 발급일부터 6개월 · 관리자 승인 후 공개</p>
        </div>
        <button type="button" className="admin-button admin-button-secondary" disabled={work.busy}
          onClick={() => work.request(onClose)}>이벤트 목록</button>
      </header>

      <form className={styles.issue} onSubmit={issue} aria-busy={issuing} autoComplete="off">
        <label className="admin-field"><span className="admin-field-label">판매처</span>
          <input className="admin-input" maxLength={30} required value={channel} disabled={issuing}
            onChange={event => { setChannel(event.target.value); setError(''); }} />
        </label>
        <label className="admin-field"><span className="admin-field-label">주문번호</span>
          <input className="admin-input" maxLength={64} required placeholder="결제한 주문번호" value={orderNumber}
            disabled={issuing} onChange={event => { setOrderNumber(event.target.value); setError(''); }} />
        </label>
        <button type="submit" className="admin-button admin-button-primary" disabled={issuing || work.busy}>
          {issuing ? '발급 처리 중' : '고객 전용 링크 생성'}
        </button>
        <p className={styles.note}>링크는 7일간 한 번만 사용할 수 있습니다. 결제한 고객에게만 전달해 주세요.</p>
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      </form>

      <div className={styles.toolbar}>
        <h2>판매 내역</h2>
        <label className={styles.search}>
          불러온 주문 내 검색
          <input className="admin-input" type="search" value={search} placeholder="판매처, 주문번호, 주소"
            onChange={event => setSearch(event.target.value)} />
        </label>
        <button type="button" className="admin-button admin-button-secondary" onClick={refresh}
          disabled={issuing || orders.isFetching}>새로고침</button>
      </div>
      {orders.isError ? (
        <p role="alert" className={styles.error}>판매 내역을 불러오지 못했습니다. {rows.length ? '이전 내역이 표시됩니다. ' : ''}새로고침해 주세요.</p>
      ) : null}
      <p role="status" className={styles.note}>
        {orders.isPending ? '판매 내역을 불러오고 있습니다.' : orders.isError && !rows.length ? '' :
          !rows.length ? '아직 발급한 주문이 없습니다.' :
          `불러온 ${rows.length}건 중 ${matches.length}건 표시${orders.hasNextPage ? ' · 이전 주문은 더 보기를 눌러 확인하세요.' : ''}`}
      </p>
      {matches.length ? (
        <table aria-label="판매용 청첩장 내역" className={styles.table}>
          <thead><tr><th>판매처 · 주문번호</th><th>발급 일시</th><th>진행 상태</th><th>관리</th></tr></thead>
          <tbody>
            {matches.map(order => {
              const waiting = order.status === 'waiting';
              const label = waiting ? '고객 연결' : order.status === 'review' ? '공개 검토' : '상세 보기';
              return <tr key={order.slug}>
                <td><strong>{order.channel} · {order.orderNumber}</strong><span>/{order.slug}</span></td>
                <td><time dateTime={order.issuedAt}>{formatDateTime(new Date(order.issuedAt))}</time></td>
                <td data-status={order.status}>{labels[order.status]}
                  {waiting && order.inviteExpired ? <span>링크 만료</span> : null}
                </td>
                <td>{eventSlugs.has(order.slug) ? (
                  <button type="button" className="admin-button admin-button-secondary"
                    disabled={work.busy} data-event-slug={order.slug} aria-label={`${order.channel} ${order.orderNumber} ${label}`}
                    onClick={() => work.request(() => onOpen(order.slug, waiting ? 'ownership' : 'overview'))}>
                    {label}
                  </button>
                ) : order.status === 'ended' ? '관리 종료' : '목록 새로고침 필요'}</td>
              </tr>;
            })}
          </tbody>
        </table>
      ) : null}
      {orders.hasNextPage ? <button type="button" className={`admin-button admin-button-secondary ${styles.more}`}
        disabled={orders.isFetching || issuing} onClick={() => void orders.fetchNextPage()}>
        {orders.isFetchingNextPage ? '불러오는 중' : '더 보기'}
      </button> : null}
    </section>
  );
}
