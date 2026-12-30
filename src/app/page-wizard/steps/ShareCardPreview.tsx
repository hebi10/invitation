import { useState } from 'react';

import { getEventThemeDefinition } from '@/app/_components/eventPageThemes';
import { createInvitationPageFromSeed } from '@/config/weddingPages';
import { PUBLIC_SITE_URL } from '@/lib/invitationMetadata';
import { resolveInvitationFeatures } from '@/lib/invitationProducts';
import { isStableInvitationImageReference } from '@/lib/invitationStableMedia';
import { resolveWeddingPageForRoute } from '@/lib/invitationThemePageData';
import { BASE_WEDDING_THEME } from '@/lib/invitationThemes';
import type { InvitationPageSeed } from '@/types/invitationPage';

import styles from './ShareImagePreview.module.css';

type PreviewProps = {
  previewFormState: InvitationPageSeed;
  resolveImageDisplayUrl?: (url: string) => string;
  protectedMediaLoading?: boolean;
  protectedMediaError?: string;
  linkOnly?: boolean;
};

function PreviewCard({
  title, description, image, fallback = '', hasPhoto, loading, kakao = false, linkOnly = false,
}: {
  title: string;
  description: string;
  image: string;
  fallback?: string;
  hasPhoto: boolean;
  loading?: boolean;
  kakao?: boolean;
  linkOnly?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const source = [image, fallback].find(url => url && !failed.includes(url));

  return (
    <div className={styles.card}>
      {source ? (
        <img className={styles.image} src={source} alt={kakao ? '카카오톡 공유 사진' : '링크 공유 사진'}
          onError={() => setFailed(previous => [...previous, source])} />
      ) : hasPhoto ? (
        <div className={styles.empty} role={loading ? 'status' : 'alert'}>
          {loading ? '공유 사진을 불러오는 중입니다.' : '사진을 불러오지 못했습니다. 공유 카드 설정에서 사진을 확인해 주세요.'}
        </div>
      ) : linkOnly ? <div className={styles.empty}>사진 단계에서 대표 이미지를 등록하면 여기에 표시됩니다.</div> : null}
      <div className={styles.copy}>
        <strong>{title}</strong>
        <p>{description}</p>
        {!kakao ? <span>{linkOnly ? '초대장 링크' : PUBLIC_SITE_URL.host}</span> : null}
      </div>
      {kakao ? <div className={styles.cardAction}>초대장 보기</div> : null}
    </div>
  );
}

export default function ShareCardPreview({
  previewFormState: draft,
  resolveImageDisplayUrl = value => isStableInvitationImageReference(value) ? '' : value,
  protectedMediaLoading,
  protectedMediaError,
  linkOnly = false,
}: PreviewProps) {
  const { metadata } = draft;
  const linkPhoto = metadata.images.social?.trim() || metadata.images.wedding?.trim() || '';
  const linkImage = linkPhoto ? resolveImageDisplayUrl(linkPhoto) : '';
  const linkCard = (
    <PreviewCard
      key={linkImage}
      linkOnly={linkOnly}
      title={metadata.openGraph.title || metadata.title || draft.displayName || (linkOnly ? '초대합니다' : '')}
      description={metadata.openGraph.description || metadata.description || draft.description
        || (linkOnly ? [draft.date, draft.venue].filter(Boolean).join(' · ') || '소중한 날 함께해 주세요.' : '')}
      image={linkImage}
      hasPhoto={Boolean(linkPhoto)}
      loading={protectedMediaLoading}
    />
  );
  if (linkOnly) return linkCard;

  // 공개 페이지에서 사용하는 제목·설명과 사진 우선순위를 그대로 따른다.
  const page = resolveWeddingPageForRoute(createInvitationPageFromSeed(draft, { published: false }));
  const { shareMode } = resolveInvitationFeatures(page.productTier, page.features);
  const theme = getEventThemeDefinition(BASE_WEDDING_THEME);
  const fallbackPhoto = linkPhoto || page.pageData?.galleryImages?.find(url => url.trim())?.trim() || '';
  const customPhoto = metadata.images.kakaoCard?.trim() || '';
  const kakaoPhoto = shareMode === 'card' ? customPhoto || fallbackPhoto : '';
  const kakaoImage = kakaoPhoto ? resolveImageDisplayUrl(kakaoPhoto) : '';
  const fallback = kakaoImage && customPhoto && fallbackPhoto ? resolveImageDisplayUrl(fallbackPhoto) : '';

  return (
    <div className={styles.examples}>
      {protectedMediaError ? <p role="alert" className={styles.error}>{protectedMediaError}</p> : null}
      <figure>
        <figcaption>URL 붙여넣기 예시</figcaption>
        {linkCard}
      </figure>
      <figure>
        <figcaption>카톡 공유 버튼 예시</figcaption>
        {shareMode === 'none' ? <p className={styles.caption}>이 청첩장에는 공유 버튼이 표시되지 않습니다.</p> : (
          <PreviewCard
            key={JSON.stringify([kakaoImage, fallback])}
            title={theme.getShareTitle(page)}
            description={theme.getShareDescription(page)}
            image={kakaoImage}
            fallback={fallback}
            hasPhoto={Boolean(kakaoPhoto)}
            loading={protectedMediaLoading}
            kakao
          />
        )}
      </figure>
      <p className={styles.caption}>사용하는 앱에 따라 사진이 잘리거나 문구 배치가 달라질 수 있습니다.</p>
    </div>
  );
}
