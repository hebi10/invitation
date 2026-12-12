import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { fetchMobileKakaoAddressSearch } from '../../../lib/api';
import { buildKakaoMapSearchUrl, type ManageFormState } from '../shared';

type UseAddressSearchOptions = {
  apiBaseUrl: string;
  editorSlug: string | null;
  address: string;
  setForm: Dispatch<SetStateAction<ManageFormState>>;
  setNotice: (message: string) => void;
};

export function useAddressSearch({
  apiBaseUrl,
  editorSlug,
  address,
  setForm,
  setNotice,
}: UseAddressSearchOptions) {
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);

  const requestId = useRef(0);
  useLayoutEffect(() => () => {
    requestId.current += 1;
    setIsSearchingAddress(false);
  }, [address, editorSlug, apiBaseUrl]);

  const handleSearchAddress = useCallback(
    async (query: string) => {
      const normalizedQuery = query.trim();
      if (!normalizedQuery) {
        setNotice('예식장 주소를 먼저 입력해 주세요.');
        return;
      }

      const id = ++requestId.current;
      setIsSearchingAddress(true);

      try {
        const result = await fetchMobileKakaoAddressSearch(apiBaseUrl, normalizedQuery);
        if (requestId.current !== id) return;
        setForm((current) => current.ceremonyAddress.trim() !== normalizedQuery ? current : ({
          ...current,
          ceremonyAddress: result.addressName,
          mapUrl: buildKakaoMapSearchUrl(result.addressName),
          kakaoLatitude: String(result.latitude),
          kakaoLongitude: String(result.longitude),
          kakaoMarkerTitle:
            current.kakaoMarkerTitle.trim() || current.venue.trim() || result.addressName,
        }));
        setNotice('카카오 주소 검색으로 좌표를 자동 입력했습니다.');
      } catch (error) {
        if (requestId.current !== id) return;
        setNotice(error instanceof Error ? error.message : '주소 검색에 실패했습니다.');
      } finally {
        if (requestId.current === id) setIsSearchingAddress(false);
      }
    },
    [apiBaseUrl, setForm, setNotice]
  );

  return {
    isSearchingAddress,
    handleSearchAddress,
  };
}
