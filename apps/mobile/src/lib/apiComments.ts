import type { MobileGuestbookComment, MobileGuestbookCommentAction } from '../types/mobileInvitation';
import { buildApiUrl, createHeaders, fetchWithRetry, readJsonResponse } from './apiCore';
import { MobileApiError } from './apiErrors';

export type GuestbookChange = { commentId: string; action: MobileGuestbookCommentAction };

// One instance per open account card. Never use the active editor's device credentials here.
export function createOwnerGuestbookSession(
  baseUrl: string,
  slug: string,
  getCustomerIdToken: () => Promise<string | null>
) {
  const eventPath = `/api/customer/events/${encodeURIComponent(slug)}`;
  const path = `${eventPath}/comments`;
  let disposed = false;
  let busy = false;

  const controllers = new Set<AbortController>();

  // Bound token refresh, response headers and body reads together. A late token must never send a write.
  async function request<T>(endpoint: string, method: 'GET' | 'PATCH' | 'DELETE', body?: string) {
    const controller = new AbortController();
    const { signal } = controller;
    controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const cancelled = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('방명록 요청 시간이 초과되었습니다.')), { once: true });
      });
      const execute = async () => {
        const token = await getCustomerIdToken();
        if (signal.aborted || disposed) throw new Error('방명록 요청이 종료되었습니다.');
        if (!token) throw new MobileApiError('소유 계정으로 다시 로그인해 주세요.', 401);
        const credential = createHeaders(token);
        const headers = method === 'GET' ? { ...credential, 'Cache-Control': 'no-store' }
          : { ...credential, 'Content-Type': 'application/json' };
        const response = await fetchWithRetry(buildApiUrl(baseUrl, endpoint), { method, headers, body, signal });
        return readJsonResponse<T>(response);
      };
      return await Promise.race([execute(), cancelled]);
    } finally {
      clearTimeout(timeout);
      controllers.delete(controller);
    }
  }

  async function run(change?: GuestbookChange): Promise<MobileGuestbookComment[] | null> {
    if (disposed || busy) return null;
    busy = true;
    try {
      if (change) {
        const deleting = change.action === 'scheduleDelete';
        const result = await request<{ success: boolean }>(
          `${path}/${encodeURIComponent(change.commentId)}`,
          deleting ? 'DELETE' : 'PATCH',
          deleting ? undefined : JSON.stringify({ action: change.action })
        );
        if (disposed) return null;
        if (!result?.success) throw new Error('방명록 변경 결과를 확인하지 못했습니다.');
      }

      const result = await request<{ success: boolean; comments: MobileGuestbookComment[] }>(path, 'GET');
      if (disposed) return null;
      if (!result?.success || !Array.isArray(result.comments) ||
          result.comments.some((row) => row?.pageSlug !== slug || typeof row.id !== 'string' ||
            typeof row.author !== 'string' || typeof row.message !== 'string' ||
            !['public', 'hidden', 'pending_delete'].includes(row.status))) {
        throw new Error('방명록을 확인할 수 없습니다.');
      }
      return result.comments;
    } catch (error) {
      if (disposed) return null;
      throw error;
    } finally {
      busy = false;
    }
  }

  async function stillOwned(eventId: string) {
    if (disposed) return false;
    const result = await request<{
      success: boolean; status: string; summary?: { eventId: string; slug: string };
    }>(`${eventPath}/ownership`, 'GET');
    return !disposed && result?.success && result.status === 'owner' &&
      result.summary?.eventId === eventId && result.summary.slug === slug;
  }

  function dispose() {
    disposed = true;
    controllers.forEach(controller => controller.abort());
  }

  return { run, stillOwned, isBusy: () => busy, dispose };
}
