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
  const selectedVenueName = formState.pageData?.venueName?.trim() || formState.venue.trim();
  const markerTitle =
    formState.pageData?.kakaoMap?.markerTitle?.trim() || selectedVenueName || selectedAddress;
  const isFirstBirthday = formState.eventType === 'first-birthday';
  const isGeneralEvent = formState.eventType === 'general-event';
  const venueLabel = formState.eventType === 'opening' ? '매장' : isGeneralEvent ? '행사 장소' : isFirstBirthday ? '돌잔치 장소' : '예식장';

  const isWedding = !formState.eventType || formState.eventType === 'wedding';

  return (
    <div className={blockStyles.stack} data-preview-step="venue">
      <section className={blockStyles.block} aria-label="장소 안내 입력">
        {!isWedding && <h3 className={blockStyles.title}>장소 정보</h3>}
        <div className={blockStyles.inlineFields}>
          <WizardField label={`${venueLabel} 이름`} className={styles.field}>
            {renderFieldMeta(`${venueLabel} 이름`, 'required')}
            <input
              className={styles.input}
              value={formState.venue}
              aria-required="true"
              placeholder={isWedding ? '예: 더봄 웨딩홀' : `${venueLabel} 이름`}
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
          <WizardField label={`${venueLabel} 연락처`} className={styles.field}>
            {renderFieldMeta(`${venueLabel} 연락처`, 'optional')}
            <input
              className={styles.input}
              type="tel"
              inputMode="tel"
              value={formState.pageData?.ceremonyContact ?? ''}
              placeholder="예: 02-1234-5678"
              onChange={(event) =>
                updateForm((draft) => {
                  if (draft.pageData) {
                    draft.pageData.ceremonyContact = event.target.value;
                  }
                })
              }
            />
          </WizardField>
        </div>
        <div className={blockStyles.addressFields}>
          <WizardField label={'주소'} className={styles.field}>
            {renderFieldMeta('주소', 'required')}
            <input
              className={styles.input}
              value={formState.pageData?.ceremonyAddress ?? ''}
              aria-required="true"
              placeholder={isWedding ? '예: 서울 강남구 테헤란로 123' : `${venueLabel} 주소`}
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
          <button type="button" className={blockStyles.searchButton} onClick={onSearchAddress}
            disabled={isSearchingAddress || !selectedAddress}>
            {isSearchingAddress ? '위치 확인 중' : '지도 위치 확인'}
          </button>
        </div>
        {!selectedAddress && (
          <p className={blockStyles.description}>도로명 또는 지번 주소를 입력한 뒤 지도 위치를 확인해 주세요.</p>
        )}
      </section>

      {selectedAddress && (
        <div className={blockStyles.mapBlock}>
          <VenueLocationPreview
            venueName={selectedVenueName}
            address={selectedAddress}
            latitude={latitude}
            longitude={longitude}
            markerTitle={markerTitle}
            venueLabel={venueLabel}
            compact={isWedding}
          />
        </div>
      )}

      {isWedding ? (
        <fieldset className={blockStyles.providerSettings}>
          <legend className={blockStyles.providerTitle}>하객에게 표시할 지도 앱</legend>
          <div className={blockStyles.providerOptions}>
            {WEDDING_MAP_PROVIDERS.map(provider => (
              <label className={blockStyles.providerOption} key={provider}>
                <input type="checkbox" checked={selectedProviders.includes(provider)}
                  onChange={event => {
                    const checked = event.target.checked;
                    updateForm(draft => {
                      draft.pageData ??= {};
                      draft.pageData.mapProviders = checked
                        ? WEDDING_MAP_PROVIDERS.filter(item => item === provider || selectedProviders.includes(item))
                        : selectedProviders.filter(item => item !== provider);
                    });
                  }} />
                <span>{WEDDING_MAP_PROVIDER_LABELS[provider]}</span>
              </label>
            ))}
          </div>
          <p className={blockStyles.description} role="status">
            {selectedProviders.length === 0
              ? '하객에게 외부 지도 버튼을 표시하지 않습니다.'
              : '입력한 주소로 선택한 앱의 길찾기 링크를 만듭니다.'}
          </p>
        </fieldset>
      ) : (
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
      )}
    </div>
  );
}
