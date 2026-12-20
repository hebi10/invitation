import { useLayoutEffect, useMemo, useState } from 'react';
import type { MobileGuestbookComment, MobileGuestbookCommentStatus } from '../../../types/mobileInvitation';
import { GUESTBOOK_PAGE_SIZE } from '../shared';

export type GuestbookFilter = 'all' | MobileGuestbookCommentStatus;

export function useGuestbook({ scope, comments }: { scope: string; comments: MobileGuestbookComment[] }) {
  const [guestbookSearchQuery, setGuestbookSearchQuery] = useState('');
  const [filter, setFilter] = useState<GuestbookFilter>('all');
  const [page, setGuestbookPage] = useState(1);

  useLayoutEffect(() => {
    setGuestbookSearchQuery('');
    setFilter('all');
    setGuestbookPage(1);
  }, [scope]);

  useLayoutEffect(() => {
    setGuestbookPage(1);
  }, [guestbookSearchQuery, filter]);

  const { filtered, counts } = useMemo(() => {
    const query = guestbookSearchQuery.trim().toLocaleLowerCase('ko-KR');
    const counts = { all: 0, public: 0, hidden: 0, pending_delete: 0 };
    // The owner endpoint returns newest first. Count matching rows across all pages.
    const filtered = comments.filter((comment) => {
      if (query && !comment.author.toLocaleLowerCase('ko-KR').includes(query) &&
          !comment.message.toLocaleLowerCase('ko-KR').includes(query)) return false;
      counts.all++;
      counts[comment.status]++;
      return filter === 'all' || comment.status === filter;
    });
    return { filtered, counts };
  }, [comments, filter, guestbookSearchQuery]);

  const guestbookTotalPages = Math.max(1, Math.ceil(filtered.length / GUESTBOOK_PAGE_SIZE));
  const guestbookPage = Math.min(page, guestbookTotalPages);
  const start = (guestbookPage - 1) * GUESTBOOK_PAGE_SIZE;
  return {
    filter, counts, setFilter, guestbookSearchQuery, setGuestbookSearchQuery,
    guestbookPage, guestbookTotalPages, setGuestbookPage, filteredCount: filtered.length,
    guestbookPageComments: filtered.slice(start, start + GUESTBOOK_PAGE_SIZE),
  };
}
