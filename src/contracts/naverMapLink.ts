// A Naver share may contain the venue name and address before the link.
// Never resolve short URLs on our server or derive a Naver pin from another map.
export function normalizeNaverPlaceUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return '';
  const text = value.trim();
  if (text.match(/https?:\/\//gi)?.length !== 1) return '';
  const link = text.split(/\s+/).pop()?.split(/[?#]/, 1)[0];
  if (!link) return '';

  if (/^https:\/\/naver\.me\/[a-zA-Z0-9_-]{5,64}\/?$/.test(link)) return link;
  if (/^https:\/\/map\.naver\.com\/p\/entry\/(place|subway-station)\/\d+\/?$/.test(link)) return link;
  const result = link.match(/^https:\/\/map\.naver\.com\/p\/search\/[^/]+\/place\/(\d+)\/?$/);
  if (result) return 'https://map.naver.com/p/entry/place/' + result[1];
  if (/^https:\/\/(?:m\.)?place\.naver\.com\/[a-z]+\/\d+(?:\/home)?\/?$/.test(link)) return link;
  return '';
}

export const NAVER_PLACE_HINT = '네이버 지도에서 예식장 공유 링크를 복사해 붙여넣으세요. 비워 두면 주소로 검색합니다.';
export const NAVER_PLACE_ERROR = '네이버 지도 장소 링크를 다시 복사하거나 입력칸을 비워 주세요.';

export function hasInvalidNaverPlaceUrl(value?: string) {
  return typeof value === 'string' && Boolean(value.trim()) && !normalizeNaverPlaceUrl(value);
}
