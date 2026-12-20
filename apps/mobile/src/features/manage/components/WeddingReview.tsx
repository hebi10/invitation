import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { SectionCard } from '../../../components/SectionCard';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { weddingReadiness } from '../editorReadiness';
import { hasValidCoordinates, parseOptionalNumber, type EditorStepKey, type ManageFormState } from '../shared';
import { PreviewImage } from './steps/PhotoFrame';

export function WeddingReview({ form, onReviewStep, onPreviewDraft, savedPublished }: {
  savedPublished?: boolean;
  form: ManageFormState;
  onReviewStep?: (key: EditorStepKey) => void;
  onPreviewDraft?: () => void;
}) {
  const { palette } = useVisualPreferences();
  const { rows, label, missing } = weddingReadiness(form);
  const hasPin = hasValidCoordinates(parseOptionalNumber(form.kakaoLatitude), parseOptionalNumber(form.kakaoLongitude));
  return (
    <>
      <View style={styles.summary}>
        <AppText variant="title" style={{ flexShrink: 1 }}>{form.displayName.trim() || '청첩장'}</AppText>
        <AppText variant="caption" color={palette.accent} style={{ backgroundColor: palette.accentSoft, padding: 6 }}>
          현재 {savedPublished ? '공개' : '비공개'}
        </AppText>
      </View>
      <SectionCard compact title={label} description={missing.length ? '빠진 항목을 눌러 입력해 주세요. 비공개로도 저장할 수 있습니다.' : '항목을 누르면 해당 단계에서 수정할 수 있습니다.'}>
        {rows.map(item => (
          <Pressable key={item.label} accessibilityRole="button" accessibilityHint="입력 단계로 이동"
            onPress={() => onReviewStep?.(item.step)} style={[styles.item, { borderBottomColor: palette.cardBorder }]}>
            <Ionicons name={item.value ? 'checkmark' : 'alert-circle-outline'} size={22}
              color={item.value ? palette.accent : palette.danger} />
            <View style={{ flex: 1, gap: 4 }}>
              <AppText variant="caption" color={palette.textMuted}>{item.label}</AppText>
              <AppText color={item.value ? palette.text : palette.danger} style={styles.value}>{item.value || '필수 · 입력하기'}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </Pressable>
        ))}
        {form.ceremonyAddress.trim() && !hasPin ? (
          <ActionButton variant="secondary" onPress={() => onReviewStep?.('location')} fullWidth>지도 핀 확인하기 (선택)</ActionButton>
        ) : null}
        {!form.coverImageUrl ? (
          <ActionButton variant="secondary" onPress={() => onReviewStep?.('images')} fullWidth>대표 사진 추가 (선택)</ActionButton>
        ) : null}
        {onPreviewDraft ? <ActionButton variant="secondary" onPress={onPreviewDraft} fullWidth>하객 화면으로 편집본 확인</ActionButton> : null}
      </SectionCard>
    </>
  );
}

export function ShareCardPreview({ form, onImages }: { form: ManageFormState; onImages?: () => void }) {
  const { palette } = useVisualPreferences();
  const image = form.kakaoCardImageThumbnailUrl || form.kakaoCardImageUrl ||
    form.sharePreviewImageThumbnailUrl || form.sharePreviewImageUrl ||
    form.coverImageThumbnailUrl || form.coverImageUrl ||
    form.galleryImageThumbnailUrls[0] || form.galleryImages[0];
  const title = form.shareTitle.trim() || form.displayName.trim() ||
    `${form.groom.name.trim() || '신랑'} · ${form.bride.name.trim() || '신부'} 결혼식 초대`;
  return (
    <View style={styles.card}>
      <AppText variant="caption" color={palette.textMuted}>카카오톡 공유 예시 · 실제 표시는 기기에 따라 달라질 수 있습니다.</AppText>
      <View style={{ backgroundColor: palette.surfaceMuted }}>
        {image ? <PreviewImage uri={image} alt="공유 카드 사진" style={styles.image} /> : null}
        <View style={styles.copy}>
          <AppText variant="title" numberOfLines={2}>{title}</AppText>
          <AppText variant="muted" numberOfLines={3}>
            {form.shareDescription.trim() || form.description.trim() || [form.venue, '소중한 분들을 모시고 저희의 새로운 시작을 함께하고자 합니다.'].filter(Boolean).join('\n')}
          </AppText>
        </View>
      </View>
      {onImages ? <ActionButton variant="secondary" onPress={onImages} fullWidth>공유 사진 선택</ActionButton> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  item: { minHeight: 54, flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  value: { fontWeight: '500' },
  card: { gap: 8 },
  image: { width: '100%', aspectRatio: 1.91 },
  copy: { gap: 4, padding: 12 },
});
