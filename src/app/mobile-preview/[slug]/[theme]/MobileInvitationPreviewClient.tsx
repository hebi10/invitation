'use client';

import { useCallback, useEffect, useState } from 'react';
import AppQueryProvider from '@/app/AppQueryProvider';
import { AnonymousAdminProvider } from '@/contexts';
import { useProtectedInvitationPreviewMedia } from '@/hooks/useProtectedInvitationPreviewMedia';
import { EventInvitationRoutePage } from '@/app/_components/EventInvitationPage';
import type { InvitationPage, InvitationThemeKey } from '@/types/invitationPage';
import { getEventPreviewThemeKeys } from '@/lib/eventPreviewLinks';

export default function MobileInvitationPreviewClient({ slug, theme }: { slug: string; theme: InvitationThemeKey }) {
  const [loaded, setLoaded] = useState<{ slug: string; token: string; page: InvitationPage } | null>(null);
  const [error, setError] = useState('');
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token');
    window.history.replaceState(null, '', window.location.pathname);
    setToken(current => current ?? value ?? '');
  }, []);
  useEffect(() => {
    if (token === null) return;
    if (!token) { setError('앱의 미리보기 버튼으로 다시 열어 주세요.'); return; }
    let active = true;
    const controller = new AbortController();
    void fetch(`/api/mobile/client-editor/pages/${encodeURIComponent(slug)}/preview`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal,
    }).then(async response => {
      const data = await response.json();
      if (!response.ok || data.page?.slug !== slug) throw new Error(data.error || '미리보기를 불러오지 못했습니다.');
      if (active) setLoaded({ slug, token, page: data.page });
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '다시 시도해 주세요.'); });
    return () => { active = false; controller.abort(); };
  }, [slug, token]);
  const readMediaToken = useCallback(async () => token || null, [token]);
  const media = useProtectedInvitationPreviewMedia(loaded?.slug === slug && loaded.token === token ? loaded.page : null, slug, 'mobile', slug, readMediaToken);
  const page = media.page;
  const hasTheme = !page || getEventPreviewThemeKeys({ eventType: page.eventType }).includes(theme);
  const message = error || media.error || (!hasTheme ? '이 초대장에서 지원하지 않는 디자인입니다.' : '');
  return <>
    <div role="status" style={{ padding: 16, background: '#f4f4f4', color: '#222', textAlign: 'center', fontSize: 14 }}>
      {message || '편집자 미리보기입니다. 확인 후 브라우저를 닫고 앱에서 공개·공유해 주세요.'}
    </div>
    {page && !message ? <AnonymousAdminProvider>
      <AppQueryProvider key={`${slug}:${theme}`}>
        <EventInvitationRoutePage slug={slug} theme={theme} initialPageConfig={page}
          pageLoader={async () => page} queryScope="experience" showGuestbook={false} allowStorageImages={media.protectedMedia ? false : undefined}
          externalShareEnabled={false} />
      </AppQueryProvider>
    </AnonymousAdminProvider>
      : !message ? <p role="status">청첩장을 불러오는 중입니다.</p> : null}
  </>;
}
