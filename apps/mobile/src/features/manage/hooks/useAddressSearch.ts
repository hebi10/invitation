import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { fetchMobileKakaoAddressSearch } from '../../../lib/api';
import type { MobileAddressChoice } from '../../../types/mobileInvitation';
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

  const [choices, setChoices] = useState<MobileAddressChoice[]>([]);
  const selection = useRef<{ query: string; items: MobileAddressChoice[] } | null>(null);

  // A rapid Save can run before React renders the loading state.
  const pendingRequest = useRef<symbol | null>(null);
  const hasPendingSearch = useCallback(() => pendingRequest.current !== null, []);
  const cancelSearch = useCallback(() => {
    selection.current = null;
    setChoices([]);
    pendingRequest.current = null;
    setIsSearchingAddress(false);
  }, []);
  useLayoutEffect(() => cancelSearch, [address, editorSlug, apiBaseUrl, cancelSearch]);

  const applyAddress = useCallback((query: string, result: MobileAddressChoice) => {
    setForm(current => current.ceremonyAddress.trim() !== query ? current : ({
      ...current,
      ceremonyAddress: result.addressName,
      naverMapUrl: result.addressName.trim() === query ? current.naverMapUrl : '',
      mapUrl: buildKakaoMapSearchUrl(result.addressName),
      kakaoLatitude: String(result.latitude),
      kakaoLongitude: String(result.longitude),
    }));
    setNotice('주소를 적용했습니다. 지도에서 예식장 위치를 확인해 주세요.');
  }, [setForm, setNotice]);

  const chooseAddress = useCallback((item: MobileAddressChoice) => {
    const current = selection.current;
    if (!current?.items.includes(item)) return;
    cancelSearch();
    applyAddress(current.query, item);
  }, [applyAddress, cancelSearch]);

  const handleSearchAddress = useCallback(
    async (query: string) => {
      const normalizedQuery = query.trim();
      if (!normalizedQuery) {
        setNotice('예식장 주소를 먼저 입력해 주세요.');
        return;
      }

      cancelSearch();
      const id = Symbol();
      pendingRequest.current = id;
      setIsSearchingAddress(true);

      try {
        const result = await fetchMobileKakaoAddressSearch(apiBaseUrl, normalizedQuery);
        if (pendingRequest.current !== id) return;
        if (result.candidates && result.candidates.length > 1) {
          selection.current = { query: normalizedQuery, items: result.candidates };
          setChoices(result.candidates);
        } else {
          applyAddress(normalizedQuery, result);
        }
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
    [apiBaseUrl, applyAddress, cancelSearch, setNotice]
  );

  return {
    choices,
    chooseAddress,
    cancelSearch,
    isSearchingAddress,
    hasPendingSearch,
    handleSearchAddress,
  };
}
