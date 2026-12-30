import { useEffect, useRef } from 'react';
import { type TextInput, Keyboard, Pressable, View } from 'react-native';

import {
  hasInvalidNaverPlaceUrl, NAVER_PLACE_ERROR, NAVER_PLACE_HINT, normalizeNaverPlaceUrl,
} from '../../../../../../../src/contracts/naverMapLink';
import { isValidPhone } from '../../../../../../../src/contracts/weddingContact';
import type { ReviewTarget } from '../../editorReadiness';
import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type { MobileAddressChoice } from '../../../../types/mobileInvitation';
import { APP_BUTTON_RADIUS } from '../../../../constants/uiTokens';
import { usePreferences } from '../../../../contexts/PreferencesContext';
import {
  hasValidCoordinates,
  MOBILE_MAP_PROVIDERS,
  MOBILE_MAP_PROVIDER_LABELS,
  type ManageFormState,
  type ManageFieldUpdater,
} from '../../shared';
import { WeddingGuideEditor } from '../WeddingGuideEditor';
import { GuideRowsEditor, useRowsDisclosure, type EditorRowError } from '../DelimitedRowsEditor';

export type AddressSelectionProps = {
  addressChoices?: MobileAddressChoice[];
  onChooseAddress?: (choice: MobileAddressChoice) => void;
  onCancelAddress?: () => void;
};

type LocationEditorStepProps = AddressSelectionProps & {
  form: ManageFormState;
  reviewTarget?: ReviewTarget;
  focusContact?: boolean;
  rowError?: EditorRowError;
  onPreviewDraft?: () => void;
  mapPreviewUrl: string;
  mapLatitude: number | null;
  mapLongitude: number | null;
  onUpdateField: ManageFieldUpdater;
  onSetMapProviders: (providers: ManageFormState['mapProviders']) => void;
  onSearchAddress: () => void | Promise<void>;
  onOpenMapUrl: () => void | Promise<void>;
  isSearchingAddress: boolean;
};

export function LocationEditorStep({
  form, reviewTarget, focusContact,
  rowError,
  onPreviewDraft,
  mapPreviewUrl,
  mapLatitude,
  mapLongitude,
  onUpdateField,
  onSetMapProviders,
  onSearchAddress,
  onOpenMapUrl,
  isSearchingAddress,
  addressChoices, onChooseAddress, onCancelAddress,
}: LocationEditorStepProps) {
  const { palette } = usePreferences();
  const venue = [form.venue.trim(), form.ceremonyLocation.trim()].filter(Boolean).join(' · ');
  const address = form.ceremonyAddress.trim();
  const hasPin = hasValidCoordinates(mapLatitude, mapLongitude);
  const wedding = form.weddingIntro !== undefined;
  const showNaverLink = wedding && form.mapProviders.includes('naver');
  const invalidNaverLink = showNaverLink && hasInvalidNaverPlaceUrl(form.naverMapUrl);
  const phone = useRef<TextInput>(null);
  const invalidContact = Boolean(focusContact && !isValidPhone(form.ceremonyContact));
  useEffect(() => {
    if (!invalidContact) return;
    const frame = requestAnimationFrame(() => phone.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [invalidContact]);
  const visitSummary = [
    invalidContact ? '연락처 확인 필요' : form.ceremonyContact.trim() && '연락처 입력됨',
    form.mapDescription.trim() && '안내 입력됨',
  ].filter(Boolean).join(' · ');
  const guides = useRowsDisclosure(
    Boolean(form.venueGuide.length || form.wreathGuide.length),
    rowError?.field === 'venueGuide' || rowError?.field === 'wreathGuide' ? rowError : undefined
  );

  return (
    <>
      <SectionCard title="예식장 주소" description={venue || undefined} compact>
        <TextField
          label={form.weddingIntro !== undefined ? '도로명·지번 주소 (공개 필수)' : '도로명·지번 주소'}
          value={form.ceremonyAddress}
          autoFocus={reviewTarget === 'address'}
          onChangeText={(value) => onUpdateField('ceremonyAddress', value)}
          placeholder="예: 서울특별시 강남구 테헤란로 123"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => { if (address && !isSearchingAddress) void onSearchAddress(); }}
        />
        <ActionButton
          variant="secondary"
          onPress={() => {
            Keyboard.dismiss();
            void onSearchAddress();
          }}
          accessibilityLabel="입력한 주소로 위치 검색"
          loading={isSearchingAddress}
          disabled={!address}
          fullWidth
        >
          {isSearchingAddress ? '검색 중' : '위치 검색'}
        </ActionButton>
        {addressChoices?.length ? (
          <View style={{ gap: 8 }}>
            <AppText accessibilityLiveRegion="polite">검색 결과 {addressChoices.length}개 · 예식장 주소를 선택해 주세요.</AppText>
            {addressChoices.map((choice, index) => (
              <Pressable key={choice.addressName + index}
                accessibilityRole="button" onPress={() => onChooseAddress?.(choice)}
                style={{ minHeight: 48, padding: 12, gap: 4, borderWidth: 1, borderRadius: APP_BUTTON_RADIUS, borderColor: palette.cardBorder }}>
                <AppText>{choice.roadAddress ? '도로명  ' + choice.roadAddress : choice.addressName}</AppText>
                {choice.parcelAddress ? <AppText variant="caption" color={palette.textMuted}>지번  {choice.parcelAddress}</AppText> : null}
              </Pressable>
            ))}
            <ActionButton variant="secondary" onPress={onCancelAddress} fullWidth>취소하고 입력한 주소 유지</ActionButton>
          </View>
        ) : null}
      </SectionCard>

      {mapPreviewUrl && !addressChoices?.length && !isSearchingAddress ? (
        <SectionCard title="지도 연결 확인" compact>
          <AppText variant="muted" accessibilityLiveRegion="polite">
            {hasPin ? '선택한 위치가 예식장과 일치하는지 확인해 주세요.' : '핀을 표시하려면 위치 검색을 눌러 주세요.'}
          </AppText>
          <ActionButton variant="secondary" onPress={() => void onOpenMapUrl()} fullWidth>
            {hasPin ? '지도에서 위치 확인' : '지도로 주소 열기'}
          </ActionButton>
        </SectionCard>
      ) : null}

      <Disclosure
        title="하객에게 표시할 지도 앱"
        description={form.mapProviders.map(provider => MOBILE_MAP_PROVIDER_LABELS[provider]).join(' · ') || '지도 앱 표시 안 함'}
        defaultExpanded={!wedding || invalidNaverLink}
        expandWhenPopulated
      >
        {MOBILE_MAP_PROVIDERS.map((provider) => {
          const checked = form.mapProviders.includes(provider);
          return (
            <Pressable
              key={provider}
              accessibilityRole="checkbox"
              accessibilityLabel={MOBILE_MAP_PROVIDER_LABELS[provider]}
              accessibilityState={{ checked }}
              onPress={() => onSetMapProviders(MOBILE_MAP_PROVIDERS.filter((item) =>
                item === provider ? !checked : form.mapProviders.includes(item)
              ))}
              style={{
                minHeight: 48,
                borderRadius: APP_BUTTON_RADIUS,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderWidth: 1,
                borderColor: palette.cardBorder,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <View style={{
                width: 20,
                height: 20,
                borderWidth: 1,
                borderColor: palette.text,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                {checked ? <AppText>✓</AppText> : null}
              </View>
              <AppText>{MOBILE_MAP_PROVIDER_LABELS[provider]}</AppText>
            </Pressable>
          );
        })}
        {showNaverLink ? (
          <TextField
            label="네이버 지도 장소 링크 (선택)"
            value={form.naverMapUrl}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://naver.me/…"
            onChangeText={value => onUpdateField('naverMapUrl', normalizeNaverPlaceUrl(value) || value)}
            helperText={invalidNaverLink ? undefined : NAVER_PLACE_HINT}
            errorText={invalidNaverLink ? NAVER_PLACE_ERROR : undefined}
          />
        ) : null}
        {!address ? <AppText variant="muted">주소를 입력하면 선택한 지도 앱을 하객에게 표시합니다.</AppText> : null}
      </Disclosure>

      <Disclosure title={wedding ? '예식장 연락처와 입구 안내 (선택)' : '방문 안내 (선택)'}
        description={visitSummary || undefined} defaultExpanded={!wedding || invalidContact} expandWhenPopulated>
        <TextField
          label="예식장 연락처"
          value={form.ceremonyContact}
          inputRef={phone}
          errorText={invalidContact ? '예식장 연락처 형식을 확인해 주세요.' : undefined}
          onChangeText={(value) => onUpdateField('ceremonyContact', value)}
          placeholder="예: 02-1234-5678"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="phone-pad"
        />
        <TextField
          label={wedding ? '입구·건물 안내 (선택)' : '오시는 길 안내 (선택)'}
          helperText={wedding ? '예식장 지도 아래에 표시됩니다.' : undefined}
          value={form.mapDescription}
          onChangeText={(value) => onUpdateField('mapDescription', value)}
          placeholder="예: 건물 뒤편 입구를 이용해 주세요."
          multiline
        />
      </Disclosure>

      {wedding ? (
        <WeddingGuideEditor form={form} rowError={rowError}
          onUpdateField={onUpdateField} onPreviewDraft={onPreviewDraft} />
      ) : (
        <Disclosure
          title="교통·화환 안내 (선택)"
          description="지하철, 버스, 주차 안내를 각각 추가할 수 있습니다."
          {...guides}
        >
          <GuideRowsEditor label="교통 안내"
            examples={['예: 주차', '예: 지하 주차장 2시간 무료']}
            error={rowError?.field === 'venueGuide' ? rowError : undefined}
            value={form.venueGuide} onChange={value => onUpdateField('venueGuide', value)} />
          <GuideRowsEditor label="화환 안내"
            examples={['예: 화환 배송', '예: 예식장 1층에서 접수합니다.']}
            error={rowError?.field === 'wreathGuide' ? rowError : undefined}
            value={form.wreathGuide} onChange={value => onUpdateField('wreathGuide', value)} />
        </Disclosure>
      )}
    </>
  );
}
