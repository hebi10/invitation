import { NAVER_PLACE_HINT, normalizeNaverPlaceUrl } from '@/contracts/naverMapLink';
import { WizardField } from '../WizardFieldValidation';
import { WEDDING_MAP_PROVIDERS, WEDDING_MAP_PROVIDER_LABELS, normalizeWeddingMapProviders } from '@/lib/weddingMapProviders';
import VenueLocationPreview from './VenueLocationPreview';
import styles from '../page.module.css';
import blockStyles from './WizardVenueBlocks.module.css';
import { renderFieldMeta, type VenueStepProps } from '../pageWizardShared';

export default function VenueStep({
  formState,
  isSearchingAddress,
  onSearchAddress,
  updateForm,
}: VenueStepProps) {
  const latitude = formState.pageData?.kakaoMap?.latitude ?? 0;
  const longitude = formState.pageData?.kakaoMap?.longitude ?? 0;
  const selectedAddress = formState.pageData?.ceremonyAddress?.trim() ?? '';
  const selectedProviders = normalizeWeddingMapProviders(formState.pageData?.mapProviders);
  const naverMapUrl = formState.pageData?.naverMapUrl ?? normalizeNaverPlaceUrl(formState.pageData?.mapUrl);
  const setNaverMapUrl = (value: string) => updateForm((draft) => {
    if (draft.pageData) draft.pageData.naverMapUrl = value;
  });
  const selectedVenueName = formState.pageData?.venueName?.trim() || formState.venue.trim();
  const markerTitle =
    formState.pageData?.kakaoMap?.markerTitle?.trim() || selectedVenueName || selectedAddress;
  const isFirstBirthday = formState.eventType === 'first-birthday';
  const isGeneralEvent = formState.eventType === 'general-event';
  const venueLabel = formState.eventType === 'opening' ? '매장' : isGeneralEvent ? '행사 장소' : isFirstBirthday ? '돌잔치 장소' : '예식장';

  return (
    <div className={blockStyles.stack} data-preview-step="venue">
    <section className={blockStyles.block} aria-label="장소 안내 입력">
      <h3 className={blockStyles.title}>장소 정보</h3>
      <WizardField label={`${venueLabel} 이름`} className={styles.field}>
        {renderFieldMeta(`${venueLabel} 이름`, 'required')}
        <input
          className={styles.input}
          value={formState.venue}
          placeholder={`${venueLabel} 이름`}
          onChange={(event) =>
            updateForm((draft) => {
              const previousVenueName = draft.pageData?.venueName?.trim() ?? draft.venue.trim();
              draft.venue = event.target.value;

              if (!draft.pageData) {
                return;
              }

              draft.pageData.venueName = event.target.value;
              if (
                draft.pageData.kakaoMap &&
                (!draft.pageData.kakaoMap.markerTitle?.trim() ||
                  draft.pageData.kakaoMap.markerTitle.trim() === previousVenueName)
              ) {
                draft.pageData.kakaoMap.markerTitle = event.target.value;
              }
            })
          }
        />
      </WizardField>

      <WizardField label={'주소'} className={styles.field}>
        {renderFieldMeta(
          '주소',
          'required',
          '도로명 또는 지번 주소를 입력한 뒤 지도 위치를 확인해 주세요.',
        )}
        <input
          className={styles.input}
          value={formState.pageData?.ceremonyAddress ?? ''}
          placeholder={`${venueLabel} 주소`}
          onChange={(event) =>
            updateForm((draft) => {
              if (!draft.pageData) {
                return;
              }

              draft.pageData.ceremonyAddress = event.target.value;

              if (draft.pageData.mapUrl?.startsWith('https://map.kakao.com/link/search/') ||
                  draft.pageData.mapUrl?.startsWith('https://map.kakao.com/link/map/')) {
                draft.pageData.mapUrl = '';
              }

              if (draft.pageData.kakaoMap) {
                draft.pageData.kakaoMap = {
                  ...draft.pageData.kakaoMap,
                  latitude: 0,
                  longitude: 0,
                };
              }
            })
          }
        />
      </WizardField>

      <WizardField label={`${venueLabel} 연락처`} className={`${styles.field} ${blockStyles.contact}`}>
        {renderFieldMeta(`${venueLabel} 연락처`, 'optional')}
        <input
          className={styles.input}
          type="tel"
          inputMode="tel"
          value={formState.pageData?.ceremonyContact ?? ''}
          placeholder="02-1234-5678"
          onChange={(event) =>
            updateForm((draft) => {
              if (draft.pageData) {
                draft.pageData.ceremonyContact = event.target.value;
              }
            })
          }
        />
      </WizardField>

    </section>
    <section className={`${blockStyles.block} ${blockStyles.mapBlock}`} aria-label="지도 및 길찾기 설정">
      <h3 className={blockStyles.title}>지도 및 길찾기</h3>
      <div className={styles.inlineActions}>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={onSearchAddress}
          disabled={isSearchingAddress || !(formState.pageData?.ceremonyAddress ?? '').trim()}
        >
          {isSearchingAddress ? '위치 확인 중' : '지도 위치 확인'}
        </button>
        {!selectedAddress ? <span className={styles.autoStatusHint}>주소를 먼저 입력해 주세요.</span> : null}
      </div>

      {selectedAddress ? (
        <VenueLocationPreview
          venueName={selectedVenueName}
          address={selectedAddress}
          latitude={latitude}
          longitude={longitude}
          markerTitle={markerTitle}
          venueLabel={venueLabel}
        />
      ) : null}

      {(!formState.eventType || formState.eventType === 'wedding') ? (
        <div className={blockStyles.providerSettings} aria-label="하객에게 표시할 지도 앱">
          <p className={blockStyles.providerTitle}>하객에게 표시할 지도 앱</p>
          <p className={blockStyles.description}>주소로 지도 링크가 자동 생성됩니다. 표시할 지도만 선택해 주세요.</p>
          <div className={blockStyles.providerOptions}>
            {WEDDING_MAP_PROVIDERS.map((provider) => (
              <label className={blockStyles.providerOption} key={provider}>
                <input
                  type="checkbox"
                  checked={selectedProviders.includes(provider)}
                  onChange={(event) => updateForm((draft) => {
                    if (!draft.pageData) return;
                    draft.pageData.mapProviders = event.target.checked
                      ? WEDDING_MAP_PROVIDERS.filter((item) => item === provider || selectedProviders.includes(item))
                      : selectedProviders.filter((item) => item !== provider);
                  })}
                />
                <span>{WEDDING_MAP_PROVIDER_LABELS[provider]}</span>
              </label>
            ))}
          </div>
          {selectedProviders.includes('naver') ? (
            <WizardField label="네이버 지도 장소 링크" className={styles.field}>
              {renderFieldMeta('네이버 지도 장소 링크', 'optional', NAVER_PLACE_HINT)}
              <input
                className={styles.input}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                value={naverMapUrl}
                placeholder="https://naver.me/…"
                onPaste={(event) => {
                  const link = normalizeNaverPlaceUrl(event.clipboardData.getData('text'));
                  if (link) {
                    event.preventDefault();
                    setNaverMapUrl(link);
                  }
                }}
                onChange={(event) => setNaverMapUrl(event.target.value)}
              />
            </WizardField>
          ) : null}
          <p className={blockStyles.description}>하객 화면 미리보기</p>
          <div className={blockStyles.providerPreview}>
            {selectedAddress && selectedProviders.length > 0
              ? selectedProviders.map((provider) => <span key={provider}>{WEDDING_MAP_PROVIDER_LABELS[provider]}</span>)
              : <span>표시할 외부 지도 버튼이 없습니다.</span>}
          </div>
        </div>
      ) : null}

    </section>
    <details className={blockStyles.optional}>
      <summary className={blockStyles.summary}>
        <span>오시는 길 요약 문구 <span className={blockStyles.badge}>선택</span></span>
        <span className={blockStyles.summaryText}>{formState.pageData?.mapDescription?.trim() || '필요한 경우 짧게 안내해 주세요'}</span>
      </summary>
      <div className={blockStyles.body}>
      <WizardField label={'오시는 길 안내 문구'} className={styles.field}>
        {renderFieldMeta('오시는 길 안내 문구', 'optional')}
        <textarea
          className={styles.textarea}
          value={formState.pageData?.mapDescription ?? ''}
          placeholder={
            isGeneralEvent
              ? '행사장 주차장 또는 대중교통 안내를 입력해 주세요.'
              : isFirstBirthday
              ? '건물 내 주차장 또는 발렛 이용 안내를 입력해 주세요.'
              : '예식장 건물 뒤 주차장을 이용하실 수 있습니다.'
          }
          onChange={(event) =>
            updateForm((draft) => {
              if (draft.pageData) {
                draft.pageData.mapDescription = event.target.value;
              }
            })
          }
        />
      </WizardField>
      </div>
    </details>
    </div>
  );
}
