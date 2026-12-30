'use client';

import { useState } from 'react';
import { getEventTypeDisplayLabel } from '@/lib/eventTypes';

import {
  ADMIN_EVENT_PAGE_SIZE_OPTIONS,
  ADMIN_EVENT_REVIEW_LABELS,
  ADMIN_EVENT_VISIBILITY_LABELS,
  ADMIN_EVENT_TYPE_OPTIONS,
  getAdminEventFilterResetQuery,
  type AdminEventPageSize,
  type AdminEventFilters as AdminEventFiltersState,
} from './adminEventWorkspaceModel';
import styles from './AdminEventList.module.css';

interface AdminEventFiltersProps {
  filters: AdminEventFiltersState;
  pageSize: AdminEventPageSize;
  onQueryChange: (updates: Record<string, string | null>) => void;
}

export default function AdminEventFilters({
  filters,
  pageSize,
  onQueryChange,
}: AdminEventFiltersProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const visibility = filters.visibility ?? 'all';
  const review = filters.review ?? 'all';
  const advancedFilterLabels = [
    visibility === 'all' ? null : ADMIN_EVENT_VISIBILITY_LABELS[visibility],
    review === 'all' ? null : ADMIN_EVENT_REVIEW_LABELS[review],
    filters.sort === 'updated' ? null : filters.sort === 'event-date' ? '행사일순' : '이름순',
    pageSize === ADMIN_EVENT_PAGE_SIZE_OPTIONS[0] ? null : `페이지당 ${pageSize}개`,
  ].filter(Boolean);
  const resetFilters = () => {
    onQueryChange(getAdminEventFilterResetQuery());
  };

  return (
    <form
      className={styles.eventFilters}
      role="search"
      aria-label="이벤트 검색 및 필터"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className={styles.eventPrimaryFilters}>
        <label className={styles.eventSearchField}>
          <span className={styles.eventFilterLabel}>검색</span>
          <input
            className="admin-input"
            type="search"
            value={filters.query}
            placeholder="이벤트명·공개 주소·고객 이름·이메일"
            onChange={(event) =>
              onQueryChange({ pageQ: event.currentTarget.value || null, event: null, page: '1' })
            }
          />
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>공개 설정</span>
          <select
            className="admin-select"
            value={filters.published}
            onChange={(event) =>
              onQueryChange({ published: event.currentTarget.value, event: null, page: '1' })
            }
          >
            <option value="all">공개 설정 전체</option>
            <option value="published">공개</option>
            <option value="private">비공개</option>
          </select>
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>유형</span>
          <select
            className="admin-select"
            value={filters.eventType}
            onChange={(event) =>
              onQueryChange({ pageType: event.currentTarget.value, pageCategory: null, event: null, page: '1' })
            }
          >
            <option value="all">전체 유형</option>
            {ADMIN_EVENT_TYPE_OPTIONS.map((eventType) => (
              <option key={eventType} value={eventType}>
                {getEventTypeDisplayLabel(eventType, 'admin')}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>고객 연결</span>
          <select
            className="admin-select"
            value={filters.ownership}
            onChange={(event) =>
              onQueryChange({ ownership: event.currentTarget.value, event: null, page: '1' })
            }
          >
            <option value="all">고객 연결 전체</option>
            <option value="unlinked">고객 미연결</option>
            <option value="customer">고객 연결</option>
            <option value="admin">관리자 소유</option>
            <option value="unassigned">소유자 없음</option>
          </select>
        </label>
        <button type="button" className={styles.eventAdvancedToggle} aria-expanded={advancedOpen}
          aria-controls="admin-event-advanced-filters" onClick={() => setAdvancedOpen((open) => !open)}>
          {advancedOpen ? '상세 필터 접기' : '상세 필터'}{advancedFilterLabels.length ? ` (${advancedFilterLabels.length})` : ''}
        </button>
        <button type="button" className={styles.eventFilterReset} onClick={resetFilters}>초기화</button>
      </div>
      {!advancedOpen && advancedFilterLabels.length > 0 ? (
        <p className={styles.eventAppliedFilters}>적용 중 · {advancedFilterLabels.join(' · ')}</p>
      ) : null}
      <div id="admin-event-advanced-filters" className={styles.eventAdvancedFilterGrid} hidden={!advancedOpen}>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>하객 노출</span>
          <select className="admin-select" value={visibility} onChange={(event) => onQueryChange({ visibility: event.currentTarget.value, event: null, page: '1' })}>
            <option value="all">전체</option>
            {Object.entries(ADMIN_EVENT_VISIBILITY_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>공개 검토</span>
          <select className="admin-select" value={review} onChange={(event) => onQueryChange({ review: event.currentTarget.value, event: null, page: '1' })}>
            <option value="all">전체</option>
            {Object.entries(ADMIN_EVENT_REVIEW_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>정렬</span>
          <select
            className="admin-select"
            value={filters.sort}
            onChange={(event) =>
              onQueryChange({ pageSort: event.currentTarget.value, event: null, page: '1' })
            }
          >
            <option value="updated">최근 수정순</option>
            <option value="event-date">행사일순</option>
            <option value="name">이름순</option>
          </select>
        </label>
        <label className={styles.eventFilterField}>
          <span className={styles.eventFilterLabel}>페이지당 개수</span>
          <select
            className="admin-select"
            value={String(pageSize)}
            onChange={(event) =>
              onQueryChange({
                pageSize: event.currentTarget.value,
                page: '1',
                event: null,
              })
            }
          >
            {ADMIN_EVENT_PAGE_SIZE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}개
              </option>
            ))}
          </select>
        </label>
      </div>
    </form>
  );
}
