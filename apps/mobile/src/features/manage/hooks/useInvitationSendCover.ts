import { fetch as expoFetch } from 'expo/fetch';
import { useEffect, useState } from 'react';

import { fetchMobileInvitationDashboard } from '../../../lib/api';
import { formatWeddingDateTimeLabel, isValidWeddingDateTime } from '../../../../../../src/contracts/weddingDateTime';
import { getInvitationVisibility } from '../invitationVisibility';
import { editorSessionExpiryMs } from '../../../lib/editorSession';
import type { LinkedInvitationCard } from '../../../lib/linkedInvitationCards';
import { isLegacyWeddingThemeKey, isWeddingInvitationThemeKey } from '../../../lib/invitationThemes';
import { getOrCreateMobileDeviceId } from '../../../lib/storage';
import type { PhotoCrop } from '../../../lib/weddingPhoto';
import type { MobileInvitationDashboard, MobileSessionSummary } from '../../../types/mobileInvitation';
import type { CoverTextPosition } from '../components/steps/PhotoFrame';
import { readPreviewPhoto } from '../liveDraftPreview';
import { buildManageFormFromDashboard, type ManageFormState } from '../shared';
import { getEditorPageData } from '../weddingPageData';

export type InvitationSendCover = {
  uri: string;
  caption?: string;
  form: ManageFormState;
  fallback: PhotoCrop;
  textPosition?: CoverTextPosition;
};

type LoadedCover = {
  session: MobileSessionSummary;
  baseUrl: string;
  saved: MobileInvitationDashboard | null;
  status?: { isPublic: boolean; label: string };
  dateLabel?: string;
  cover: InvitationSendCover | null;
  message?: string;
};

// Read one saved photo for all designs. A linked invitation can have a different owner session.
export function useInvitationSendCover(
  baseUrl: string, card: LinkedInvitationCard | null, dashboard: MobileInvitationDashboard | null,
) {
  const [loaded, setLoaded] = useState<LoadedCover | null>(null);
  const wedding = card && (isWeddingInvitationThemeKey(card.defaultTheme) || isLegacyWeddingThemeKey(card.defaultTheme));
  const session = wedding && card.session?.pageSlug === card.slug ? card.session : null;
  const saved = session && dashboard?.page.slug === session.pageSlug ? dashboard : null;

  useEffect(() => {
    setLoaded(null);
    if (!session) return;
    const { pageSlug: slug, token } = session;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    let status: LoadedCover['status'];
    let dateLabel: string | undefined;
    const finish = (cover: InvitationSendCover | null, message?: string) => {
      if (active) setLoaded({ session, baseUrl, saved, cover, message, status, dateLabel });
    };
    void (async () => {
      try {
        if (!token || editorSessionExpiryMs(session.expiresAt) <= Date.now()) throw new Error();
        const source = saved ?? await fetchMobileInvitationDashboard(baseUrl, slug, token);
        if (signal.aborted || !source.permissions.canViewDashboard ||
            source.page.slug !== slug || source.page.config.slug !== slug) throw new Error();
        status = source.page.features.shareMode === 'none'
          ? { isPublic: false, label: '공유 제한' }
          : getInvitationVisibility(source.page.published, source.displayPeriod);
        const schedule = source.page.config.weddingDateTime;
        dateLabel = isValidWeddingDateTime(schedule) ? formatWeddingDateTimeLabel(schedule) : source.page.config.date;
        const form = buildManageFormFromDashboard(source);
        if (!form.coverImageUrl) return finish(null, '저장된 대표 사진이 없습니다.');
        const deviceId = await getOrCreateMobileDeviceId();
        const read = (reference: string) => readPreviewPhoto({
          reference, slug, baseUrl, token, deviceId, signal, allowLocal: __DEV__,
        }, (url, init) => expoFetch(url, init));
        const thumbnail = form.coverImageThumbnailUrl || form.coverImageUrl;
        const uri = await read(thumbnail).catch(error => {
          if (signal.aborted || thumbnail === form.coverImageUrl) throw error;
          return read(form.coverImageUrl);
        });
        if (signal.aborted || editorSessionExpiryMs(session.expiresAt) <= Date.now()) throw new Error();
        const cover = getEditorPageData(source.page.config).weddingCover;
        finish({
          form, uri, caption: [form.groom.name, form.bride.name].filter(Boolean).join(' · ') || form.displayName,
          textPosition: cover?.textPosition,
          fallback: { x: cover?.focusX ?? 50, y: cover?.focusY ?? 50, zoom: 1, fit: 'cover' },
        });
      } catch {
        finish(null, '대표 사진을 불러오지 못했습니다. 미리보기에서 청첩장을 확인해 주세요.');
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [baseUrl, session, saved]);

  const info = loaded?.session === session && loaded?.baseUrl === baseUrl && loaded.saved === saved
    ? loaded : null;
  return {
    cover: info?.cover ?? null,
    dateLabel: info?.dateLabel,
    visibility: info?.status ?? { isPublic: false, label: info || !session ? '공개 확인 필요' : '확인 중' },
    message: info ? info.message : session ? '대표 사진을 불러오는 중입니다.' : '청첩장을 다시 연결해 주세요.',
  };
}
