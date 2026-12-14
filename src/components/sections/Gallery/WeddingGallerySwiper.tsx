'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { Swiper, SwiperSlide } from 'swiper/react';
import { A11y, EffectCreative, EffectFade } from 'swiper/modules';
import type { Swiper as SwiperInstance } from 'swiper';
import 'swiper/css';
import 'swiper/css/effect-fade';
import 'swiper/css/effect-creative';
import styles from './WeddingGallerySwiper.module.css';

export type WeddingGalleryVariant = 'simple' | 'romantic' | 'emotional' | 'classic-r' | 'gyeol';

interface Props {
  images: string[];
  previewImages?: string[];
  variant: WeddingGalleryVariant;
  showThumbnails?: boolean;
  reducedMotion: boolean;
  altPrefix: string;
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
}

export default function WeddingGallerySwiper({ images, previewImages, variant, showThumbnails = false, reducedMotion, altPrefix, onOpen }: Props) {
  const swiperRef = useRef<SwiperInstance | null>(null);
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const count = images.length;
  const activeIndex = Math.min(index, Math.max(0, count - 1));
  const strip = variant === 'emotional';
  const album = variant === 'romantic' || variant === 'gyeol';
  const companionIndexes = album
    ? Array.from({ length: Math.min(2, Math.max(0, count - 1)) }, (_, offset) => (activeIndex + offset + 1) % count)
    : [];
  const thumbnailCount = showThumbnails && count > 1 ? Math.min(3, count) : 0;
  const firstThumbnailIndex = Math.max(0, Math.min(activeIndex - 1, count - thumbnailCount));
  const thumbnailIndexes = showThumbnails
    ? Array.from({ length: thumbnailCount }, (_, offset) => firstThumbnailIndex + offset)
    : companionIndexes;
  const effect = reducedMotion ? 'slide' : variant === 'romantic' ? 'fade' : variant === 'gyeol' ? 'creative' : 'slide';
  const move = (direction: -1 | 1) => {
    const swiper = swiperRef.current;
    if (!swiper || swiper.destroyed) return;
    if (direction === 1) swiper.slideNext();
    else swiper.slidePrev();
  };

  return <div className={styles.gallery} data-gallery-variant={variant} data-gallery-thumbnails={showThumbnails || undefined}
    onKeyDown={(event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
      event.currentTarget.querySelector<HTMLElement>('.swiper')?.focus();
    }}
  >
    <div className={styles.composition} data-has-companions={companionIndexes.length > 0 ? 'true' : undefined}>
    <div className={styles.primary}>
    <Swiper
      role="region"
      key={`${variant}-${reducedMotion}-${images.join('|')}`}
      className={styles.track}
      modules={[A11y, EffectCreative, EffectFade]}
      effect={effect}
      speed={reducedMotion ? 0 : variant === 'romantic' ? 750 : 600}
      slidesPerView={count > 1 && strip ? 1.4 : 1}
      centeredSlides={strip}
      spaceBetween={strip ? 10 : 0}
      grabCursor={count > 1}
      allowTouchMove={count > 1}
      watchOverflow
      watchSlidesProgress
      fadeEffect={{ crossFade: true }}
      creativeEffect={{
        perspective: false,
        prev: { translate: [0, '-8%', 0], opacity: 0, scale: .98 },
        next: { translate: [0, '12%', 0], opacity: 0, scale: 1 },
      }}
      a11y={{ containerMessage: `${altPrefix} 슬라이드`, slideLabelMessage: '{{index}} / {{slidesLength}}', itemRoleDescriptionMessage: '사진' }}
      onSwiper={(swiper) => { swiperRef.current = swiper; setIndex(swiper.activeIndex); }}
      onSlideChange={(swiper) => setIndex(swiper.activeIndex)}
      tabIndex={0}
    >
      {images.map((image, imageIndex) => {
        const preview = previewImages?.[imageIndex] || image;
        const src = failedImages.has(preview) ? image : preview;
        return <SwiperSlide key={`${image}-${imageIndex}`} className={styles.slide}>
          {({ isActive }) => <button
            type="button"
            className={styles.photoButton}
            tabIndex={isActive ? 0 : -1}
            aria-hidden={!isActive}
            aria-label={`${altPrefix} ${imageIndex + 1}번째 사진 크게 보기`}
            data-gallery-photo-state={failedImages.has(src) ? 'error' : loadedImages.has(src) ? 'ready' : 'loading'}
            onClick={(event) => onOpen(imageIndex, event.currentTarget)}
          >
            {failedImages.has(src) ? (
              <span className={styles.error}>사진을 불러오지 못했습니다.<br />눌러서 원본 보기</span>
            ) : (
              <>
                {!loadedImages.has(src) ? (
                  <span className={styles.loading} role={isActive ? 'status' : undefined}>
                    사진을 불러오는 중
                  </span>
                ) : null}
                <Image
                  key={src}
                  unoptimized
                  className={styles.photo}
                  src={src}
                  width={1200}
                  height={1600}
                  sizes="(max-width: 700px) 90vw, 600px"
                  alt={`${altPrefix} ${imageIndex + 1}번째 사진`}
                  loading={imageIndex === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  onLoad={() => setLoadedImages((current) => new Set([...current, src]))}
                  onError={() => setFailedImages((current) => new Set([...current, src]))}
                />
              </>
            )}
          </button>}
        </SwiperSlide>;
      })}
    </Swiper>
    {count > 1 || (variant === 'gyeol' && count === 1) ? <div className={styles.controls} data-gallery-navigation>
      {count > 1 ? <button type="button" aria-label="이전 사진" disabled={activeIndex === 0} onClick={() => move(-1)}>
        <span className={`${styles.chevron} ${styles.chevronPrevious}`} aria-hidden="true" />
      </button> : null}
      <span role="status" aria-live="polite" aria-atomic="true" aria-label={`${count}장 중 ${activeIndex + 1}번째 사진`}>{String(activeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
      {count > 1 ? <button type="button" aria-label="다음 사진" disabled={activeIndex === count - 1} onClick={() => move(1)}>
        <span className={styles.chevron} aria-hidden="true" />
      </button> : null}
    </div> : null}
    </div>
    {thumbnailIndexes.length > 0 ? <div className={styles.companions} role="group" aria-label={showThumbnails ? '갤러리 사진 선택' : '다른 사진 선택'}>
      {thumbnailIndexes.map((imageIndex, slot) => {
        const image = images[imageIndex];
        const preview = previewImages?.[imageIndex] || image;
        const src = failedImages.has(preview) ? image : preview;
        return <button key={showThumbnails ? imageIndex : slot} type="button" className={styles.companion}
          aria-label={`${altPrefix} ${imageIndex + 1}번째 사진 선택`}
          aria-current={showThumbnails && imageIndex === activeIndex ? 'true' : undefined}
          onClick={() => {
            const swiper = swiperRef.current;
            if (swiper && !swiper.destroyed) swiper.slideTo(imageIndex);
          }}
        >
          {failedImages.has(src) ? <span className={styles.error}>사진 선택</span> : <Image
            key={src}
            unoptimized
            width={600} height={400} sizes={showThumbnails ? '(max-width: 480px) 30vw, 144px' : '(max-width: 700px) 45vw, 300px'}
            className={styles.photo} src={src} alt="" loading="lazy" decoding="async"
            onError={() => setFailedImages((current) => new Set([...current, src]))}
          />}
        </button>;
      })}
    </div> : null}
    </div>
    {count > 1 || (variant === 'gyeol' && count === 1) ? <>
      {variant !== 'gyeol' && variant !== 'simple' ? <div className={styles.progress} aria-hidden="true"><span style={{ width: `${((activeIndex + 1) / count) * 100}%` }} /></div> : null}
      <p className={styles.hint}>{variant === 'gyeol' ? '사진을 누르면 크게 감상하실 수 있습니다.' : '옆으로 넘겨 보세요 · 사진을 누르면 크게 볼 수 있어요'}</p>
    </> : null}
  </div>;
}
