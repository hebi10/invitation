'use client';

import type { CSSProperties, ReactNode, RefObject } from 'react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Image from 'next/image';

import { useScrollAnimation } from '@/hooks';
import { useDialogLayer } from '@/hooks/useDialogLayer';

import WeddingGallerySwiper, { type WeddingGalleryVariant } from './WeddingGallerySwiper';

import { resolveGalleryOpacityTransition } from './galleryMotion';
import sharedStyles from './GalleryGridShared.module.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeToReducedMotion(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }

  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => mediaQuery.removeEventListener('change', onChange);
}

function getReducedMotionSnapshot() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

export interface GalleryGridSharedProps {
  images: string[];
  previewImages?: string[];
  photoStyles?: (CSSProperties | undefined)[];
  photoRatios?: (number | undefined)[];
  overviewIndices?: number[];
  imagesLoading?: boolean;
  title?: string;
  titleContent?: ReactNode;
  styles: Record<string, string>;
  preloadAllImages?: boolean;
  showButtonIcons?: boolean;
  imageAltPrefix?: string;
  layout?: 'grid' | 'carousel';
  swiperVariant?: WeddingGalleryVariant;
  showSwiperThumbnails?: boolean;
  gridOverview?: boolean;
  editorialOverview?: boolean;
  modernOverview?: boolean;
}

function preloadSingleImage(url?: string) {
  if (!url || typeof window === 'undefined') {
    return;
  }

  const image = new window.Image();
  image.decoding = 'async';
  image.src = url;
}

function preloadPopupImageSet(images: string[], index: number) {
  preloadSingleImage(images[index]);
  preloadSingleImage(images[index - 1]);
  preloadSingleImage(images[index + 1]);
}

function renderLoadingPlaceholder(
  styles: Record<string, string>,
  message = '이미지 로딩 중'
) {
  return (
    <div className={styles.imagePlaceholder}>
      <div className={styles.placeholderContent}>
        <div className={styles.loadingSpinner}></div>
        <span className={styles.loadingText}>{message}</span>
      </div>
    </div>
  );
}

export default function GalleryGridShared({
  images,
  previewImages,
  photoStyles,
  photoRatios,
  overviewIndices,
  imagesLoading = false,
  title = '소중한 순간들',
  titleContent,
  styles,
  preloadAllImages = false,
  showButtonIcons = false,
  imageAltPrefix,
  layout = 'grid',
  swiperVariant,
  showSwiperThumbnails,
  gridOverview = false,
  editorialOverview = false,
  modernOverview = false,
}: GalleryGridSharedProps) {
  const { elementRef, isVisible } = useScrollAnimation({
    threshold: 0,
    rootMargin: '700px 0px',
    triggerOnce: true,
  });
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isFullGalleryOpen, setIsFullGalleryOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(6);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [failedThumbnailImages, setFailedThumbnailImages] = useState<Set<string>>(new Set());
  const [loadedPopupImages, setLoadedPopupImages] = useState<Set<string>>(new Set());
  const [isPopupImageLoading, setIsPopupImageLoading] = useState(false);
  const [popupImageError, setPopupImageError] = useState<string | null>(null);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const popupContentRef = useRef<HTMLDivElement | null>(null);
  const popupCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const listPhotoRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const returnToPhotoRef = useRef<number | null>(null);
  const listScrollTopRef = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number; identifier: number } | null>(null);

  const lastIndex = Math.max(0, images.length - 1);
  if (carouselIndex > lastIndex) {
    setCarouselIndex(lastIndex);
  }
  if (selectedIndex !== null && (images.length === 0 || selectedIndex > lastIndex)) {
    setSelectedIndex(images.length === 0 ? null : lastIndex);
  }
  if (isFullGalleryOpen && images.length === 0) {
    setIsFullGalleryOpen(false);
  }
  const isCarousel = layout === 'carousel';

  const isGridOverview = gridOverview && !isCarousel && !swiperVariant;
  const isEditorialOverview = editorialOverview && !isCarousel && !swiperVariant;
  const isModernOverview = modernOverview && !isCarousel && !swiperVariant;
  const isCuratedOverview = overviewIndices !== undefined && !isCarousel && !swiperVariant;
  const supportsThumbnailFallback = isEditorialOverview || isModernOverview || isGridOverview;
  const thumbnailCount = isGridOverview ? 4 : isEditorialOverview || isModernOverview ? 6 : visibleCount;
  const shouldRenderImages = supportsThumbnailFallback || isGridOverview || isCuratedOverview || isVisible || selectedIndex !== null;
  const displayIndices = useMemo(() => {
    if (!isCuratedOverview) {
      return images.slice(0, thumbnailCount).map((_, index) => index);
    }

    return [...new Set(overviewIndices)].filter(
      (index) => Number.isInteger(index) && index >= 0 && index < images.length
    );
  }, [images, isCuratedOverview, overviewIndices, thumbnailCount]);
  const hasMoreImages = images.length > visibleCount;
  const remainingCount = images.length - visibleCount;
  const selectedImage = selectedIndex === null ? null : images[selectedIndex];
  const activeIndex = selectedIndex ?? 0;
  const hasImages = images.length > 0;
  const isPopupBusy = isPopupImageLoading;
  const isPopupOpen = isFullGalleryOpen || selectedIndex !== null;
  const showFullGallery = isFullGalleryOpen && selectedIndex === null;
  const resolvedImageAltPrefix = imageAltPrefix?.trim() || title.trim() || '웨딩 갤러리';

  const getImageAlt = useCallback(
    (index: number) => `${resolvedImageAltPrefix} ${index + 1}번째 사진`,
    [resolvedImageAltPrefix]
  );

  useEffect(() => {
    if (!shouldRenderImages || !preloadAllImages) {
      return;
    }

    const targets = (previewImages ?? images).slice(0, Math.min(visibleCount + 3, images.length));
    targets.forEach(preloadSingleImage);
  }, [images, preloadAllImages, previewImages, shouldRenderImages, visibleCount]);

  useEffect(() => {
    if (!selectedImage || selectedIndex === null) {
      return;
    }

    setPopupImageError(null);
    setIsPopupImageLoading(!loadedPopupImages.has(selectedImage));

    preloadPopupImageSet(images, selectedIndex);
  }, [images, loadedPopupImages, selectedImage, selectedIndex]);

  const closePopup = useCallback(() => {
    setSelectedIndex(null);
    setIsFullGalleryOpen(false);
    setIsPopupImageLoading(false);
    setPopupImageError(null);
    returnToPhotoRef.current = null;
    listScrollTopRef.current = 0;
    touchStartRef.current = null;
  }, []);

  useDialogLayer(popupContentRef, { open: isPopupOpen, onClose: closePopup });

  useEffect(() => {
    if (!showFullGallery || returnToPhotoRef.current === null) return;

    const index = Math.min(returnToPhotoRef.current, images.length - 1);
    listPhotoRefs.current[index]?.focus({ preventScroll: true });
    if (listRef.current) listRef.current.scrollTop = listScrollTopRef.current;
    listPhotoRefs.current[index]?.scrollIntoView({ block: 'nearest' });
    returnToPhotoRef.current = null;
  }, [images.length, showFullGallery]);

  const goToPrevImage = useCallback(() => {
    if (selectedIndex === null || selectedIndex <= 0) {
      return;
    }

    const nextIndex = selectedIndex - 1;
    preloadPopupImageSet(images, nextIndex);
    setSelectedIndex(nextIndex);
  }, [images, selectedIndex]);

  const goToNextImage = useCallback(() => {
    if (selectedIndex === null || selectedIndex >= images.length - 1) {
      return;
    }

    const nextIndex = selectedIndex + 1;
    preloadPopupImageSet(images, nextIndex);
    setSelectedIndex(nextIndex);
  }, [images, selectedIndex]);

  useEffect(() => {
    if (selectedIndex === null) {
      return;
    }

    preloadPopupImageSet(images, selectedIndex);

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="dialog"]') !== popupContentRef.current) return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToPrevImage();
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToNextImage();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);

    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
    };
  }, [goToNextImage, goToPrevImage, images, selectedIndex]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('no-scroll');
    };
  }, []);

  const openPopup = (index: number, trigger: HTMLButtonElement) => {
    if (!images[index]) return;
    if (!isPopupOpen) {
      triggerRef.current = trigger;
      triggerRef.current.focus();
    } else {
      listScrollTopRef.current = listRef.current?.scrollTop ?? 0;
      popupCloseButtonRef.current?.focus();
    }
    preloadPopupImageSet(images, index);
    setSelectedIndex(index);
    setPopupImageError(null);
    setIsPopupImageLoading(!loadedPopupImages.has(images[index]));
  };

  const openFullGallery = (trigger?: HTMLButtonElement) => {
    if (!hasImages) return;
    if (!isPopupOpen && trigger) {
      triggerRef.current = trigger;
      triggerRef.current.focus();
    }
    returnToPhotoRef.current = selectedIndex;
    setIsFullGalleryOpen(true);
    setSelectedIndex(null);
    setIsPopupImageLoading(false);
    setPopupImageError(null);
    touchStartRef.current = null;
  };

  if (!hasImages && !imagesLoading) {
    return null;
  }

  return (
    <>
      <section ref={elementRef as RefObject<HTMLElement>} className={styles.container}>
        <h2 className={styles.title}>{titleContent ?? title}</h2>

        {swiperVariant && hasImages ? (
          <WeddingGallerySwiper
            images={images}
            previewImages={previewImages}
            photoStyles={photoStyles}
            photoRatios={photoRatios}
            variant={swiperVariant}
            showThumbnails={showSwiperThumbnails}
            reducedMotion={prefersReducedMotion}
            altPrefix={resolvedImageAltPrefix}
            onOpen={openPopup}
          />
        ) : shouldRenderImages && hasImages ? (
          <div className={isCarousel ? styles.carousel : styles.imageGrid} data-photo-count={displayIndices.length}
            style={isGridOverview && displayIndices.some(index => photoRatios?.[index]) ? { alignItems: 'center' } : undefined}>
            {(isCarousel ? [carouselIndex] : displayIndices).map((index, offset) => {
              const image = images[index];
              const aspectRatio = photoRatios?.[index];
              const previewImage = previewImages?.[index] ?? image;
              const thumbnailImage = supportsThumbnailFallback && failedThumbnailImages.has(previewImage) ? image : previewImage;
              const thumbnailFailed = supportsThumbnailFallback && failedThumbnailImages.has(thumbnailImage);
              const isLargeNaturalPhoto = isGridOverview && (offset === 0 || offset === 3 || displayIndices.length === 2);

              return (
                <div key={isCarousel ? 'carousel-image' : `${image}-${index}`} className={styles.imageWrapper} data-photo-position={offset + 1}
                  style={aspectRatio ? { aspectRatio: 'auto', alignSelf: 'center', borderRadius: 0 } : undefined}>
                  <button
                    type="button"
                    className={styles.imageContainer}
                    style={aspectRatio ? { aspectRatio, height: 'auto', overflow: 'hidden' } : undefined}
                    aria-label={`${resolvedImageAltPrefix} ${index + 1}번째 사진 크게 보기`}
                    onClick={(event) => openPopup(index, event.currentTarget)}
                    onMouseEnter={() => {
                      preloadPopupImageSet(images, index);
                    }}
                    onTouchStart={() => {
                      preloadPopupImageSet(images, index);
                    }}
                  >
                    {thumbnailFailed ? <span className={styles.photoUnavailable}>사진을 불러오지 못했습니다.<br />눌러서 원본 보기</span> : <Image
                      key={thumbnailImage}
                      className={styles.imageItem}
                      data-photo-fit={photoStyles?.[index]?.objectFit}
                      src={thumbnailImage}
                      alt={getImageAlt(index)}
                      fill
                      sizes={isLargeNaturalPhoto ? '(max-width: 700px) 80vw, 346px' : isCarousel || (isEditorialOverview && (offset === 0 || (displayIndices.length % 2 === 0 && offset === displayIndices.length - 1))) ? '(max-width: 700px) 90vw, 600px' : '(max-width: 700px) 50vw, 33vw'}
                      quality={60}
                      loading="lazy"
                      onLoad={() =>
                        setLoadedImages((current) => new Set([...current, thumbnailImage]))
                      }
                      onError={supportsThumbnailFallback ? () => setFailedThumbnailImages(current => new Set([...current, thumbnailImage])) : undefined}
                      style={{
                        objectFit: isCarousel || isGridOverview ? 'contain' : 'cover',
                        ...photoStyles?.[index],
                        opacity: supportsThumbnailFallback || loadedImages.has(previewImage) ? 1 : 0,
                        transition: resolveGalleryOpacityTransition(
                          prefersReducedMotion,
                          220
                        ),
                      }}
                    />}
                  </button>
                  {isModernOverview ? <span className={styles.photoNumber} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span> : null}
                  {!supportsThumbnailFallback && !loadedImages.has(previewImage)
                    ? renderLoadingPlaceholder(styles)
                    : null}
                </div>
              );
            })}
            {isGridOverview || isEditorialOverview || isModernOverview || isCuratedOverview ? (
              <button
                type="button"
                className={styles.overviewCard}
                aria-label={`전체 사진 ${images.length}장 보기`}
                onClick={(event) => openFullGallery(event.currentTarget)}
              >
                <span>전체 사진 보기</span>
                <span className={styles.overviewCount}>{isModernOverview ? `${String(displayIndices.length).padStart(2, '0')} / ${String(images.length).padStart(2, '0')}` : `${images.length}장`}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className={isCarousel ? styles.carousel : styles.imageGrid} aria-hidden="true">
            {Array.from({ length: isCarousel ? 1 : Math.min(6, Math.max(images.length, 3)) }).map((_, index) => (
              <div key={index} className={styles.imageWrapper}>
                {renderLoadingPlaceholder(styles)}
              </div>
            ))}
          </div>
        )}

        {!swiperVariant && isCarousel && hasImages && (
          <div className={styles.carouselControls}>
            <button
              type="button"
              className={styles.carouselButton}
              style={{ minWidth: 44, minHeight: 44 }}
              disabled={carouselIndex === 0}
              onClick={() => {
                const nextIndex = Math.max(0, carouselIndex - 1);
                preloadPopupImageSet(images, nextIndex);
                setCarouselIndex(nextIndex);
              }}
            >
              이전 사진
            </button>
            <span className={styles.carouselCounter} aria-live="polite" aria-atomic="true">
              {carouselIndex + 1} / {images.length}
            </span>
            <button
              type="button"
              className={styles.carouselButton}
              style={{ minWidth: 44, minHeight: 44 }}
              disabled={carouselIndex >= images.length - 1}
              onClick={() => {
                const nextIndex = Math.min(images.length - 1, carouselIndex + 1);
                preloadPopupImageSet(images, nextIndex);
                setCarouselIndex(nextIndex);
              }}
            >
              다음 사진
            </button>
          </div>
        )}

        {!swiperVariant && !isCarousel && !isGridOverview && !isEditorialOverview && !isModernOverview && !isCuratedOverview && images.length > 6 && (
          <div className={styles.buttonContainer}>
            {hasMoreImages && (
              <button
                className={styles.moreButton}
                onClick={() => setVisibleCount((current) => Math.min(current + 6, images.length))}
                type="button"
              >
                {showButtonIcons && 'buttonIcon' in styles ? (
                  <span className={styles.buttonIcon}>+</span>
                ) : null}
                더보기({remainingCount}장)
              </button>
            )}

            {visibleCount > 6 && (
              <button
                className={styles.lessButton}
                onClick={() => setVisibleCount(6)}
                type="button"
              >
                {showButtonIcons && 'buttonIcon' in styles ? (
                  <span className={styles.buttonIcon}>-</span>
                ) : null}
                접기
              </button>
            )}
          </div>
        )}
      </section>

      {isPopupOpen && (
        <div
          className={styles.popup}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closePopup();
            }
          }}
        >
          <div
            ref={popupContentRef}
            className={`${styles.popupContent} ${showFullGallery ? sharedStyles.listDialog : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={`${resolvedImageAltPrefix} ${showFullGallery ? '전체 사진' : '크게 보기'}`}
            aria-busy={isPopupBusy}
          >
            <button
              ref={popupCloseButtonRef}
              data-dialog-initial-focus
              className={`${styles.closeButton} ${showFullGallery ? sharedStyles.listCloseButton : ''}`}
              onClick={closePopup}
              type="button"
              aria-label="갤러리 크게 보기 닫기"
            >
              <span aria-hidden="true">×</span>
            </button>

            {isFullGalleryOpen ? (
              <>
                <h3 className={sharedStyles.listTitle} hidden={!showFullGallery}>전체 사진 {images.length}장</h3>
                <ul ref={listRef} className={sharedStyles.photoList} role="list" aria-label="전체 사진 목록" hidden={!showFullGallery}>
                  {images.map((image, index) => {
                    const preview = previewImages?.[index] ?? image;
                    const thumbnail = failedThumbnailImages.has(preview) ? image : preview;
                    return (
                      <li key={`${image}-${index}`}>
                        <button
                          ref={(element) => { listPhotoRefs.current[index] = element; }}
                          type="button"
                          className={sharedStyles.listPhoto}
                          style={{ aspectRatio: photoRatios?.[index] }}
                          aria-label={`${resolvedImageAltPrefix} ${index + 1}번째 사진 크게 보기`}
                          onClick={(event) => openPopup(index, event.currentTarget)}
                        >
                          {failedThumbnailImages.has(thumbnail) ? (
                            <span className={sharedStyles.listPhotoUnavailable}>사진을 불러오지 못했습니다.<br />눌러서 원본 보기</span>
                          ) : (
                            <Image src={thumbnail} alt={getImageAlt(index)} fill sizes="(max-width: 700px) 30vw, 210px" quality={60} loading="lazy"
                              onError={() => setFailedThumbnailImages((current) => new Set([...current, thumbnail]))}
                              style={{ objectFit: 'cover', ...photoStyles?.[index] }} />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : null}

            {selectedImage ? <>
            <button type="button" className={sharedStyles.backToList} aria-label="전체 사진 목록으로 돌아가기" onClick={() => openFullGallery()}>
              전체 사진 목록
            </button>

            <div
              className={`${styles.popupImageWrapper} ${
                isPopupBusy ? styles.popupImageWrapperLoading : ''
              }`}
              style={{ touchAction: 'pan-y pinch-zoom' }}
              onTouchStart={(event) => {
                const touch = event.touches[0];
                touchStartRef.current = event.touches.length === 1 && touch
                  ? { x: touch.clientX, y: touch.clientY, identifier: touch.identifier }
                  : null;
              }}
              onTouchMove={(event) => {
                if (event.touches.length !== 1) touchStartRef.current = null;
              }}
              onTouchCancel={() => { touchStartRef.current = null; }}
              onTouchEnd={(event) => {
                const start = touchStartRef.current;
                touchStartRef.current = null;
                if (!start || event.touches.length > 0) return;
                const end = Array.from(event.changedTouches).find((touch) => touch.identifier === start.identifier);
                if (!end) return;
                const deltaX = end.clientX - start.x;
                const deltaY = end.clientY - start.y;
                if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;
                if (deltaX < 0) goToNextImage();
                else goToPrevImage();
              }}
            >
              {isPopupImageLoading ? (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'rgba(20, 20, 20, 0.75)',
                    borderRadius: '12px',
                    zIndex: 2,
                  }}
                >
                  <div className={styles.popupLoadingContent}>
                    <div className={styles.loadingSpinner}></div>
                    <span className={styles.popupLoadingText}>이미지를 불러오는 중...</span>
                  </div>
                </div>
              ) : null}

              {popupImageError ? (
                <div
                  role="alert"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'rgba(20, 20, 20, 0.75)',
                    borderRadius: '12px',
                    zIndex: 2,
                    color: '#f3f4f6',
                    fontSize: '0.95rem',
                  }}
                >
                  이미지를 불러오지 못했습니다.
                </div>
              ) : null}

              <Image
                key={selectedImage}
                src={selectedImage}
                alt={getImageAlt(activeIndex)}
                width={1600}
                height={1067}
                sizes="(max-width: 767px) 92vw, 86vw"
                quality={75}
                priority
                fetchPriority="high"
                className={styles.popupImage}
                onLoad={() => {
                  setLoadedPopupImages((current) => new Set([...current, selectedImage]));
                  setIsPopupImageLoading(false);
                  setPopupImageError(null);
                }}
                onError={() => {
                  setIsPopupImageLoading(false);
                  setPopupImageError('load-failed');
                }}
                style={{
                  objectFit: 'contain',
                  width: 'auto',
                  height: 'auto',
                  maxWidth: '92vw',
                  maxHeight: 'var(--gallery-popup-image-max-height, 78dvh)',
                  opacity: isPopupImageLoading || Boolean(popupImageError) ? 0 : 1,
                  transition: resolveGalleryOpacityTransition(
                    prefersReducedMotion,
                    180
                  ),
                }}
              />
            </div>

            <div
              className={`${styles.navigationBar} ${
                isPopupBusy ? styles.navigationBarHidden : ''
              }`}
            >
              <button
                className={`${styles.navArrow} ${styles.prevArrow}`}
                aria-label="이전 이미지"
                onClick={goToPrevImage}
                disabled={selectedIndex === null || selectedIndex <= 0}
                type="button"
              >
                {'<'}
              </button>

              <span className={styles.imageCounter} aria-live="polite" aria-atomic="true">
                {activeIndex + 1} / {images.length}
              </span>

              <button
                className={`${styles.navArrow} ${styles.nextArrow}`}
                aria-label="다음 이미지"
                onClick={goToNextImage}
                disabled={selectedIndex === null || selectedIndex >= images.length - 1}
                type="button"
              >
                {'>'}
              </button>
            </div>
            </> : null}
          </div>
        </div>
      )}
    </>
  );
}
