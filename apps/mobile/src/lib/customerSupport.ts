import type { PlayUpdateState } from './playUpdates/session';

export function describeManualUpdate(state: PlayUpdateState | 'unknown') {
  switch (state) {
    case 'available':
    case 'store':
      return { available: true, label: 'Google Play에서 업데이트할 수 있습니다.' };
    case 'ready':
      return { available: false, label: '설치 준비가 끝났습니다. 홈에서 설치를 진행해 주세요.' };
    case 'downloading':
      return { available: false, label: '업데이트를 다운로드하고 있습니다.' };
    case 'none':
      return { available: false, label: '현재 이용 가능한 최신 버전입니다.' };
    default:
      return { available: false, label: '업데이트를 확인하지 못했습니다. 연결과 Google Play 설치 상태를 확인해 주세요.' };
  }
}

// Error messages, stack traces and custom error names may contain form values and private URLs.
export function screenErrorReport(error: unknown, version?: string | null, build?: string | null) {
  const kind = error instanceof TypeError ? 'TypeError' : error instanceof RangeError ? 'RangeError'
    : error instanceof ReferenceError ? 'ReferenceError' : error instanceof SyntaxError ? 'SyntaxError' : 'Error';
  return { kind, version: version || 'unknown', build: build || 'unknown' };
}
