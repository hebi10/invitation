'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  isPreviewBridgeEvent, MAX_PREVIEW_BASE64, MAX_PREVIEW_PHOTOS,
  PREVIEW_FAILED, PREVIEW_READY, PREVIEW_VISIBLE, previewPageUrl,
} from '@/contracts/mobileDraftPreview';
import { isPhotoDesign, PHOTO_RATIOS, type PhotoDesign } from '@/contracts/weddingPhoto';
import { buildMobileDraftState } from './buildMobileDraftState';
import WeddingIntroOverlay from '@/components/sections/WeddingIntro/WeddingIntroOverlay';
import AppQueryProvider from '../AppQueryProvider';
import WeddingBase from '../_components/public-invitations/wedding/WeddingBase';
import { withWeddingClosing } from '../_components/weddingPageRenderers';
import closingStyles from '../_components/WeddingClosing.module.css';
import type { WeddingPageReadyState } from '../_components/weddingPageState';

type Page = { state: WeddingPageReadyState; theme: PhotoDesign; revision: number };
type Bridge = { postMessage: (message: string) => void };
const renderers = new Map((Object.keys(PHOTO_RATIOS) as PhotoDesign[]).map(theme => [theme, withWeddingClosing(
  props => <WeddingBase {...props} theme={theme} demoComments={[]} showMap={false} />,
  { theme, canvasClassName: closingStyles.canvas },
)]));

function createPhoto(data: string) {
  const header = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(data);
  if (!header) throw new Error('지원하지 않는 사진입니다.');
  const decoded = atob(data.slice(header[0].length));
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: header[1] }));
}

const inactive = 'a:not([href^="#"]), #wedding-accounts button, #wedding-location button, button[aria-label="캘린더에 저장"]';

export default function MobileDraftPreviewClient() {
  const [page, setPage] = useState<Page | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const bridge = useRef<Bridge | undefined>(undefined);
  useEffect(() => {
    const native = (window as Window & { ReactNativeWebView?: Bridge }).ReactNativeWebView;
    const url = previewPageUrl(location.origin, process.env.NODE_ENV === 'development');
    if (!native || window.top !== window || location.href !== url) return;
    // Lock down the guest components before accepting the first draft. The app
    // already supplies all data and photos, so this document never needs an API.
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; img-src 'self' blob: data:; font-src 'self'";
    document.head.appendChild(policy);
    bridge.current = native;
    const photos = new Map<number, string>();
    let remaining = MAX_PREVIEW_BASE64;
    let ready = false;
    const receive = (event: Event) => {
      if (!(event instanceof MessageEvent) || !isPreviewBridgeEvent(event) || location.href !== url) return;
      try {
        const { type, data, index, content, design } = JSON.parse(event.data);
        if (!ready && type === 'photo' && Number.isInteger(index) && index >= 0 && index < MAX_PREVIEW_PHOTOS
          && !photos.has(index) && typeof data === 'string' && data.length <= remaining) {
          remaining -= data.length;
          photos.set(index, createPhoto(data));
        } else if (typeof design === 'string' && isPhotoDesign(design)) {
          if (type === 'draft' && !ready) {
            const state = buildMobileDraftState(content, photos);
            ready = true;
            setPage({ state, theme: design, revision: 0 });
          } else if (type === 'play' && ready) {
            setPage(previous => previous && { ...previous, theme: design, revision: previous.revision + 1 });
          }
        }
      } catch { native.postMessage(PREVIEW_FAILED); }
    };
    // Android dispatches on document. iOS dispatches on window.
    document.addEventListener('message', receive);
    window.addEventListener('message', receive);
    native.postMessage(PREVIEW_READY);
    return () => {
      bridge.current = undefined;
      policy.remove();
      document.removeEventListener('message', receive);
      window.removeEventListener('message', receive);
      photos.forEach(photo => URL.revokeObjectURL(photo));
    };
  }, []);

  useLayoutEffect(() => {
    if (!page || !surface.current) return;
    // Remove live targets before paint, including long-press/open-in-new-window actions.
    surface.current.querySelectorAll<HTMLElement>(inactive).forEach(node => {
      node.removeAttribute('href');
      node.setAttribute('aria-disabled', 'true');
      if (node instanceof HTMLButtonElement) node.disabled = true;
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
    bridge.current?.postMessage(PREVIEW_VISIBLE);
  }, [page]);

  if (!page) return <p role="status">앱의 편집 화면에서 미리보기를 열어 주세요.</p>;
  const { theme, revision, state } = page;
  const Renderer = renderers.get(theme);
  return <AppQueryProvider>
    <div key={revision} ref={surface} onContextMenu={event => event.preventDefault()} onClickCapture={event => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest(inactive)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const hash = event.target.closest('a')?.getAttribute('href');
      if (hash?.startsWith('#')) {
        event.preventDefault();
        requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
      }
    }}>
      {Renderer && <Renderer state={state} options={{ slug: state.pageConfig.slug, theme }} />}
      <WeddingIntroOverlay page={state.pageConfig} imageUrl={state.mainImageUrl} theme={theme} preview />
    </div>
  </AppQueryProvider>;
}
