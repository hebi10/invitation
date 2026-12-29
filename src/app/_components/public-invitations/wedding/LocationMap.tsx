'use client';

import { useEffect, useRef, useState } from 'react';

import { normalizeNaverPlaceUrl } from '@/contracts/naverMapLink';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import type { KakaoMapInstance, KakaoMarkerInstance } from '@/types/kakao';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
import { buildKakaoMapPinUrl, buildKakaoMapSearchUrl, loadKakaoMapsSdk } from '@/utils/kakaoMaps';
import {
  WEDDING_MAP_PROVIDER_LABELS,
  buildWeddingMapProviderUrl,
  hasValidWeddingMapCoordinates as validCoordinates,
  normalizeWeddingMapProviders,
  type WeddingMapProvider,
} from '@/lib/weddingMapProviders';
import { normalizePublicWeddingMapUrl } from '../shared/weddingStoredContentModel';
import WeddingActionIcon from './WeddingActionIcon';

import styles from './LocationMap.module.css';

interface LocationMapProps {
  design?: InvitationThemeKey;
  appearance?: 'simple' | 'natural' | 'classic' | 'photo' | 'basic';
  address: string;
  copyAddress?: string;
  venueName: string;
  venueContact?: { href: string; label: string };
  showMap?: boolean;
  sampleMap?: boolean;
  kakaoMapConfig?: {
    latitude: number;
    longitude: number;
    level?: number;
    markerTitle?: string;
  };
  mapHref: string;
  naverMapUrl?: string;
  mapProviders?: WeddingMapProvider[];
}

function getStoredLinkProvider(url: URL): WeddingMapProvider {
  const { hostname, pathname } = url;
  if (['map.naver.com', 'naver.me', 'place.naver.com', 'm.place.naver.com'].includes(hostname)) return 'naver';
  if (hostname === 'maps.google.com' || hostname === 'maps.app.goo.gl') return 'google';
  if (['google.com', 'www.google.com', 'goo.gl'].includes(hostname) && /^\/maps(?:\/|$)/.test(pathname)) return 'google';
  return 'kakao';
}

export default function LocationMap({
  address,
  copyAddress = '',
  venueName,
  venueContact,
  showMap = true,
  sampleMap = false,
  kakaoMapConfig,
  mapHref,
  naverMapUrl,
  mapProviders,
  appearance,
  design,
}: LocationMapProps) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<KakaoMapInstance | null>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [controlsEnabled, setControlsEnabled] = useState(false);
  const [resolvedCoordinates, setResolvedCoordinates] = useState<{ address: string; latitude: number; longitude: number } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<{ address: string; copied: boolean } | null>(null);
  const latitude = kakaoMapConfig?.latitude;
  const longitude = kakaoMapConfig?.longitude;
  const level = kakaoMapConfig?.level;
  const selectedProviders = normalizeWeddingMapProviders(mapProviders);
  const geocoded = resolvedCoordinates?.address === address ? resolvedCoordinates : null;
  const hasSavedCoordinates = latitude !== undefined && longitude !== undefined && validCoordinates(latitude, longitude);
  const hasVenueCard = appearance === 'simple';
  const showViewport = showMap && (!hasVenueCard || hasSavedCoordinates || Boolean(address.trim()));
  const safeMapHref = normalizePublicWeddingMapUrl(mapHref);
  const legacyNaverPlace = normalizeNaverPlaceUrl(safeMapHref);
  const destination = {
    venueName,
    naverMapUrl: naverMapUrl ?? legacyNaverPlace,
    address,
    latitude: hasSavedCoordinates ? latitude : geocoded?.latitude,
    longitude: hasSavedCoordinates ? longitude : geocoded?.longitude,
  };
  const providerLinks = selectedProviders.map((provider) => ({
    provider,
    label: WEDDING_MAP_PROVIDER_LABELS[provider],
    href: buildWeddingMapProviderUrl(provider, destination),
  })).filter((link) => Boolean(link.href));
  // A custom destination remains available under its enabled provider. Older
  // links outside these provider domains were stored as the Kakao fallback.
  const generatedPinHref = latitude !== undefined && longitude !== undefined
    ? normalizePublicWeddingMapUrl(buildKakaoMapPinUrl(kakaoMapConfig?.markerTitle?.trim() || venueName.trim() || '위치', latitude, longitude))
    : '';
  const savedLinkHref = safeMapHref && !legacyNaverPlace && selectedProviders.includes(getStoredLinkProvider(new URL(safeMapHref)))
    && (!showViewport || safeMapHref !== buildKakaoMapSearchUrl(address || venueName.trim()))
    && safeMapHref !== generatedPinHref
    && !providerLinks.some(link => link.href === safeMapHref)
    ? safeMapHref : '';

  useEffect(() => {
    if (!showViewport) return;
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }
    let loaded = false;
    let observer: IntersectionObserver | null = null;
    const beginLoading = () => {
      if (loaded) return;
      loaded = true;
      setShouldLoad(true);
      observer?.disconnect();
      window.removeEventListener('scroll', checkWithinRange);
      window.removeEventListener('resize', checkWithinRange);
    };
    const checkWithinRange = () => {
      const bounds = section.getBoundingClientRect();
      if (bounds.top <= window.innerHeight + 300 && bounds.bottom >= -300) {
        beginLoading();
      }
    };
    observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) beginLoading();
    }, { rootMargin: '300px 0px' });
    observer.observe(section);
    window.addEventListener('scroll', checkWithinRange, { passive: true });
    window.addEventListener('resize', checkWithinRange);
    checkWithinRange();
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', checkWithinRange);
      window.removeEventListener('resize', checkWithinRange);
    };
  }, [showViewport]);

  useEffect(() => {
    if (!showViewport || !shouldLoad) return;
    let cancelled = false;
    let marker: KakaoMarkerInstance | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const container = containerRef.current;
    setStatus('loading');
    setControlsEnabled(false);
    setResolvedCoordinates(null);

    const fail = () => {
      if (cancelled) return;
      cancelled = true;
      marker?.setMap(null);
      resizeObserver?.disconnect();
      instanceRef.current = null;
      container?.replaceChildren();
      setStatus('failed');
    };
    // SDK or address requests can remain pending when blocked by the browser.
    const timeout = window.setTimeout(fail, 12000);

    void (async () => {
      try {
        const kakao = await loadKakaoMapsSdk();
        if (cancelled || !container) return;
        let lat = latitude;
        let lng = longitude;
        if (lat === undefined || lng === undefined || !validCoordinates(lat, lng)) {
          if (!address.trim()) throw new Error('Missing map address');
          const coordinates = await new Promise<{ lat: number; lng: number }>((resolve, reject) => {
            new kakao.maps.services.Geocoder().addressSearch(address.trim(), (results, resultStatus) => {
              const result = results?.[0];
              if (resultStatus !== kakao.maps.services.Status.OK || !result
                || !validCoordinates(Number(result.y), Number(result.x))) {
                reject(new Error('Address coordinates unavailable'));
                return;
              }
              resolve({ lat: Number(result.y), lng: Number(result.x) });
            });
          });
          lat = coordinates.lat;
          lng = coordinates.lng;
        }
        if (cancelled) return;
        const position = new kakao.maps.LatLng(lat, lng);
        const map = new kakao.maps.Map(container, {
          center: position,
          level: level !== undefined && Number.isFinite(level) ? Math.min(14, Math.max(1, level)) : 3,
        });
        map.setZoomable(false);
        map.setDraggable(false);
        marker = new kakao.maps.Marker({ map, position });
        instanceRef.current = map;
        setResolvedCoordinates({ address, latitude: lat, longitude: lng });
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (cancelled) return;
            map.relayout();
            map.setCenter(position);
          });
          resizeObserver.observe(container);
        }
        window.clearTimeout(timeout);
        setStatus('ready');
      } catch {
        window.clearTimeout(timeout);
        fail();
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      resizeObserver?.disconnect();
      marker?.setMap(null);
      instanceRef.current = null;
      container?.replaceChildren();
    };
  }, [address, latitude, longitude, level, shouldLoad, showViewport, venueName]);

  const toggleControls = () => {
    const map = instanceRef.current;
    if (!map) return;
    const next = !controlsEnabled;
    map.setZoomable(next);
    map.setDraggable(next);
    setControlsEnabled(next);
  };

  const copyVenueAddress = async () => {
    const copied = await copyTextToClipboard(copyAddress);
    setCopyFeedback({ address: copyAddress, copied });
  };
  const copyMessage = copyFeedback?.address === copyAddress
    ? (copyFeedback.copied ? '주소를 복사했습니다.' : '복사하지 못했습니다. 주소를 선택해 직접 복사해 주세요.')
    : '';

  const copyButton = copyAddress ? (
    <button type="button" className={styles.copyButton} onClick={copyVenueAddress}>주소 복사</button>
  ) : null;
  const copyStatus = copyAddress ? <span role="status" className={styles.copyStatus}>{copyMessage}</span> : null;
  const mapActions = sampleMap && !showMap && design !== 'simple' && selectedProviders.length ? (
    <div className={styles.actions} data-count={selectedProviders.length} aria-label="지도 앱 표시 예시">
      {selectedProviders.map(provider => <span key={provider}>{WEDDING_MAP_PROVIDER_LABELS[provider]}</span>)}
    </div>
  ) : showMap && providerLinks.length > 0 ? (
    <nav className={styles.actions} aria-label="지도 바로가기" data-count={providerLinks.length}>
      {providerLinks.map((link) => (
        <a key={link.provider} href={link.href} target="_blank" rel="noopener noreferrer">
          <WeddingActionIcon kind={link.provider === 'kakao' ? 'route' : 'pin'} />
          <span>{link.label}</span>
        </a>
      ))}
    </nav>
  ) : null;
  const savedLink = showMap && savedLinkHref ? (
    <a className={styles.savedLink} href={savedLinkHref} target="_blank" rel="noopener noreferrer">지도에서 위치 보기</a>
  ) : null;
  const mapViewport = sampleMap && !showMap ? (
    <div className={styles.sampleMap} role="img" aria-label="디자인 확인용 가상 지도">
      <span><WeddingActionIcon kind="pin" />예시 지도</span>
    </div>
  ) : showViewport ? (
    <div className={styles.viewport}>
      <div
        ref={containerRef}
        className={`${styles.map} ${controlsEnabled ? styles.interactive : ''}`}
        role="img"
        aria-label={`${kakaoMapConfig?.markerTitle || venueName} 위치 지도`}
        aria-hidden={status !== 'ready'}
        style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }}
      />
      {status !== 'ready' ? (
        <div className={styles.message} role="status">
          <p>{status === 'failed' ? '지도를 불러오지 못했습니다.' : '지도를 불러오는 중입니다.'}</p>
        </div>
      ) : (
        <button
          type="button"
          className={styles.mapControl}
          onClick={toggleControls}
          aria-pressed={controlsEnabled}
        >
          <WeddingActionIcon kind="move" />
          <span>{controlsEnabled ? '지도 조작 마치기' : '지도 확대·이동'}</span>
        </button>
      )}
    </div>
  ) : null;
  const mapHint = showViewport && status === 'ready' ? (
    <p className={styles.mapHint} aria-live="polite">
      {controlsEnabled
        ? '지도를 조작 중입니다. 스크롤하려면 지도 조작을 마쳐 주세요.'
        : '지도를 움직이려면 확대·이동 버튼을 눌러 주세요.'}
    </p>
  ) : null;

  return (
    <div
      ref={sectionRef}
      className={styles.locationMap}
      data-map-design={design}
      data-appearance={appearance ?? 'basic'}
      data-map-status={showViewport ? status : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && controlsEnabled) {
          event.stopPropagation();
          toggleControls();
        }
      }}
    >
      {hasVenueCard ? (
        <>
          {venueName || copyAddress || venueContact ? (
            <div className={styles.venueCard}>
              <div className={styles.venueDetails}>
                {venueName ? <p className={styles.venueName}>{venueName}</p> : null}
                {copyAddress ? <address className={styles.venueAddress}>{copyAddress}</address> : null}
                {venueContact ? <a className={styles.venuePhone} href={venueContact.href} aria-label="예식장에 전화하기">{venueContact.label}</a> : null}
              </div>
              {copyButton}
              {copyStatus}
            </div>
          ) : null}
          {mapViewport}
          {mapActions}
          {savedLink}
        </>
      ) : (
        <>
          {copyButton ? <div className={styles.copyRow}>{copyButton}{copyStatus}</div> : null}
          {mapActions}
          {savedLink}
          {mapViewport}
        </>
      )}
      {mapHint}
    </div>
  );
}
