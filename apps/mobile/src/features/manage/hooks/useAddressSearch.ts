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

  // A rapid Save can run before React renders the loading state.
  const pendingRequest = useRef<symbol | null>(null);
  const hasPendingSearch = useCallback(() => pendingRequest.current !== null, []);
  useLayoutEffect(() => () => {
    pendingRequest.current = null;
    setIsSearchingAddress(false);
  }, [address, editorSlug, apiBaseUrl]);

  const handleSearchAddress = useCallback(
    async (query: string) => {
      const normalizedQuery = query.trim();
      if (!normalizedQuery) {
        setNotice('예식장 주소를 먼저 입력해 주세요.');
        return;
      }

      const id = Symbol();
      pendingRequest.current = id;
      setIsSearchingAddress(true);

      try {
        const result = await fetchMobileKakaoAddressSearch(apiBaseUrl, normalizedQuery);
        if (pendingRequest.current !== id) return;
        setForm((current) => current.ceremonyAddress.trim() !== normalizedQuery ? current : ({
          ...current,
          ceremonyAddress: result.addressName,
          mapUrl: buildKakaoMapSearchUrl(result.addressName),
          kakaoLatitude: String(result.latitude),
          kakaoLongitude: String(result.longitude),
        }));
        setNotice('카카오 주소 검색으로 좌표를 자동 입력했습니다.');
      } catch (error) {
        if (pendingRequest.current !== id) return;
        setNotice(error instanceof Error ? error.message : '주소 검색에 실패했습니다.');
      } finally {
        if (pendingRequest.current === id) {
          pendingRequest.current = null;
          setIsSearchingAddress(false);
        }
      }
    },
    [apiBaseUrl, setForm, setNotice]
  );

  return {
    isSearchingAddress,
    hasPendingSearch,
    handleSearchAddress,
  };
}
