import { useId, useState } from 'react';

import { resolveInvitationFeatures } from '@/lib/invitationProducts';
import type { SingleImageCardProps } from './ImagesStep';
import ExistingImagePicker from './ExistingImagePicker';
import styles from './ShareImagePreview.module.css';

export const SHARE_PRESETS = [
  { url: '/images/share-defaults/ivory-flowers.webp', label: '아이보리 꽃' },
  { url: '/images/share-defaults/rings-ribbon.webp', label: '반지와 리본' },
];

function PhotoChoice({
  label, src, selected, disabled, onClick, loading, hasImage = true, actionLabel,
}: {
  label: string;
  src: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
  loading?: boolean;
  hasImage?: boolean;
  actionLabel?: string;
}) {
  const [failedUrl, setFailedUrl] = useState('');
  return (
    <button className={styles.photoChoice} type="button" aria-pressed={selected}
      aria-label={actionLabel} disabled={disabled} onClick={onClick}>
      {src && src !== failedUrl
        ? <img src={src} alt="" onError={() => setFailedUrl(src)} />
        : <span className={styles.noPhoto}>{loading ? '불러오는 중' : hasImage ? '사진 확인 필요' : <span aria-hidden="true">{label === '사진 없음' ? '—' : '+'}</span>}</span>}
      <span>{label}{selected ? <strong>선택됨</strong> : null}</span>
    </button>
  );
}

export default function ShareImageField({
  title,
  shareConfig,
  imageUrl,
  fallbackImage = '',
  uploadKind,
  canUploadImages,
  isUploading,
  inputRef,
  onTriggerPicker,
  onUpload,
  onRemove,
  onPresetSelect,
  imageLibraryPageSlug,
  libraryDisabled,
  onLibrarySelect,
  resolveImageDisplayUrl = value => value,
  protectedMediaLoading,
}: SingleImageCardProps) {
  const radioGroup = useId();
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  const [previousKakao, setPreviousKakao] = useState('');
  const [previousUpload, setPreviousUpload] = useState('');
  const kakao = uploadKind === 'kakaoCard';
  const separate = Boolean(imageUrl) || choosingPhoto;
  const disabled = !canUploadImages || isUploading || Boolean(libraryDisabled);
  const customImage = SHARE_PRESETS.some(preset => preset.url === imageUrl) ? '' : imageUrl;
  const { shareMode } = resolveInvitationFeatures(shareConfig?.productTier, shareConfig?.features);

  function handleUseLinkPhoto() {
    if (disabled) return;
    setChoosingPhoto(false);
    if (imageUrl) {
      // 빈 참조는 이후 링크 사진 변경도 따라간다. 사진 자체는 삭제하지 않는다.
      setPreviousKakao(imageUrl);
      onRemove();
    }
  }

  function chooseSeparatePhoto() {
    if (disabled) return;
    setChoosingPhoto(true);
    if (previousKakao) onPresetSelect?.(previousKakao);
  }

  function selectPhoto(url: string) {
    if (disabled || imageUrl === url) return;
    if (customImage) setPreviousUpload(customImage);
    if (url) onPresetSelect?.(url);
    else onRemove();
  }

  if (kakao && shareMode !== 'card') {
    return <p className={styles.caption}>{shareMode === 'none'
      ? '이 청첩장에는 카카오톡 공유 버튼이 표시되지 않습니다.'
      : '이 청첩장의 카카오톡 공유 버튼은 사진 없이 문구와 링크만 보냅니다.'}</p>;
  }

  return (
    <section className={styles.imageField} aria-label={kakao ? '카카오톡 공유 사진' : '링크 공유 사진'}>
      {kakao ? (
        <>
          <h3>② 청첩장 내 카카오톡 공유 버튼</h3>
          <div className={styles.radioGroup} role="radiogroup" aria-label="카카오톡 사진 사용 방식">
            <label>
              <input type="radio" name={radioGroup} checked={!separate} disabled={disabled} onChange={handleUseLinkPhoto} />
              링크 사진과 동일 (권장)
            </label>
            <label>
              <input type="radio" name={radioGroup} checked={separate} disabled={disabled} onChange={chooseSeparatePhoto} />
              카톡 전용 사진 따로 올리기
            </label>
          </div>
          {!imageUrl ? <p className={styles.caption}>
            {choosingPhoto ? '전용 사진을 선택하기 전까지는 ' : ''}
            {fallbackImage ? '링크 사진을 사용합니다.' : shareConfig?.pageData?.galleryImages?.some(url => url.trim())
              ? '링크 사진이 없어 갤러리 첫 사진을 사용합니다.' : '사진 없이 문구와 링크만 보냅니다.'}
          </p> : null}
        </>
      ) : null}
      {!kakao || separate ? (
        <fieldset className={styles.picker}>
          <legend>{kakao ? '카톡 전용 사진' : '공유 대표 이미지'}</legend>
          <div className={styles.choices}>
            {!kakao ? (
              <PhotoChoice
                label={fallbackImage ? '대표 사진' : '사진 없음'}
                src={fallbackImage ? resolveImageDisplayUrl(fallbackImage) : ''}
                hasImage={Boolean(fallbackImage)}
                loading={protectedMediaLoading && Boolean(fallbackImage)}
                selected={!imageUrl}
                disabled={disabled}
                onClick={() => selectPhoto('')}
              />
            ) : null}
            {SHARE_PRESETS.map(preset => (
              <PhotoChoice
                key={preset.url}
                label={preset.label}
                src={preset.url}
                selected={imageUrl === preset.url}
                disabled={disabled}
                onClick={() => selectPhoto(imageUrl === preset.url ? previousUpload : preset.url)}
              />
            ))}
            <PhotoChoice
              label={customImage ? '사진 변경' : '사진 올리기'}
              actionLabel={`${kakao ? '카톡 전용' : '링크'} 사진 ${customImage ? '변경' : '올리기'}`}
              src={customImage ? resolveImageDisplayUrl(customImage) : ''}
              hasImage={Boolean(customImage)}
              loading={protectedMediaLoading && Boolean(customImage)}
              selected={Boolean(customImage)}
              disabled={disabled}
              onClick={() => { if (!disabled) onTriggerPicker(uploadKind); }}
            />
          </div>
          <input type="file" hidden ref={inputRef} accept="image/*" disabled={disabled}
            aria-label={kakao ? '카톡 전용 사진 올리기' : '링크 사진 올리기'} onChange={onUpload} />
          {isUploading ? <p className={styles.caption} role="status">사진 업로드 중입니다.</p> : null}
          <div className={styles.actions}>
            {imageLibraryPageSlug && onLibrarySelect ? (
              <ExistingImagePicker key={imageLibraryPageSlug} pageSlug={imageLibraryPageSlug} title={title}
                selectedUrls={imageUrl ? [imageUrl] : []} disabled={disabled}
                onSelect={url => { setPreviousUpload(''); onLibrarySelect(url); }} />
            ) : null}
            {previousUpload && !customImage ? (
              <button type="button" disabled={disabled} onClick={() => selectPhoto(previousUpload)}>이전 사진으로 복원</button>
            ) : null}
            {imageUrl ? (
              <button type="button" disabled={disabled} onClick={kakao ? handleUseLinkPhoto : () => selectPhoto('')}>
                {kakao ? '전용 사진 해제' : '공유 사진 해제'}
              </button>
            ) : null}
          </div>
        </fieldset>
      ) : null}
    </section>
  );
}
