const PRODUCTION = 'https://invite.msgnote.kr';
export const PREVIEW_READY = 'mobile-preview:ready:1';
export const PREVIEW_VISIBLE = 'mobile-preview:visible:1';
export const PREVIEW_FAILED = 'mobile-preview:failed:1';
export const MAX_PREVIEW_PHOTOS = 19; // cover and 18 gallery thumbnails
export const MAX_PREVIEW_BASE64 = 32 * 1024 * 1024;

export function previewPageUrl(base: string, allowLocal = false) {
  const origin = base.replace(/\/$/, '');
  const local = allowLocal && /^http:\/\/(?:127\.0\.0\.1|localhost|10\.0\.2\.2):300[01]$/.test(origin);
  return origin === PRODUCTION || local ? origin + '/mobile-draft-preview/' : null;
}

// Android's WebMessageListener reports sourceOrigin, legacy Android WebView and
// WKWebView report the full URL. This check never substitutes for validating onLoad.
export function isPreviewMessageSource(page: string, sender: string, android: boolean) {
  if (sender === page) return true;
  const origin = new URL(page).origin;
  return android && (sender === origin || sender === origin + '/');
}

// RN dispatches a synthetic MessageEvent with no source. Reject real window/frame messages.
export function isPreviewBridgeEvent(event: { origin: string; source: unknown; data: unknown }) {
  return event.source === null && (event.origin === '' || event.origin === 'null') && typeof event.data === 'string';
}
