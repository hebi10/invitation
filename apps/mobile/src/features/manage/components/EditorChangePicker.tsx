import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ActionButton } from '../../../components/ActionButton';
import { AppModalFrame } from '../../../components/AppModalFrame';
import { AppText } from '../../../components/AppText';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { chooseEditorChanges, editorChanges } from '../editorDraft';
import type { ManageFormState } from '../shared';
import { PreviewImage } from './steps/PhotoFrame';

type Props = {
  latest: ManageFormState;
  proposed: ManageFormState;
  recovery?: boolean;
  skipped?: string[];
  onApply: (form: ManageFormState) => void;
};

function ChangedPhotos({ id, form }: { id: string; form: ManageFormState }) {
  const photos = id === 'coverImageUrl'
    ? [form.coverImageThumbnailUrl || form.coverImageUrl, ...form.galleryImages.map((image, index) =>
      form.galleryImageThumbnailUrls[index] || image)]
    : id === 'sharePreviewImageUrl' ? [form.sharePreviewImageThumbnailUrl || form.sharePreviewImageUrl]
    : id === 'kakaoCardImageUrl' ? [form.kakaoCardImageThumbnailUrl || form.kakaoCardImageUrl] : [];
  if (!photos.some(Boolean)) return null;
  return (
    <View style={styles.photos}>
      {photos.map((uri, index) => uri ? <PreviewImage key={index} uri={uri} style={styles.photo}
        fit="contain" alt={index ? '갤러리 사진 ' + index : '대표 사진'} /> : null)}
    </View>
  );
}

export function EditorChangePicker({ latest, proposed, recovery, skipped, onApply }: Props) {
  const { palette } = useVisualPreferences();
  const [visible, setVisible] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const changes = useMemo(() => editorChanges(latest, proposed), [latest, proposed]);
  const apply = () => {
    setVisible(false);
    onApply(chooseEditorChanges(latest, changes, selected));
  };

  return (
    <>
      <ActionButton fullWidth onPress={() => { setSelected([]); setVisible(true); }}>
        {recovery ? '임시본 비교하고 이어서 작성' : '변경 항목 비교하기'}
      </ActionButton>
      {visible ? (
        <AppModalFrame visible onClose={() => setVisible(false)} title="수정한 항목 비교"
          description="선택한 항목만 편집창으로 가져옵니다. 저장 전에는 하객 화면이 바뀌지 않습니다."
          footer={<View style={styles.footer}>
            <ActionButton variant="secondary" onPress={() => setVisible(false)}>취소</ActionButton>
            <ActionButton style={{ flex: 1 }} onPress={apply} disabled={Boolean(recovery && changes.length && !selected.length)}>
              {selected.length ? selected.length + '개 적용' : '최신본 유지'}
            </ActionButton>
          </View>}>
          {skipped?.length ? (
            <AppText color={palette.notice}>이전 임시본에서 연결 정보를 확인할 수 없어 최신본을 유지합니다. {skipped.join(', ')}</AppText>
          ) : null}
          {!changes.length ? <AppText>적용할 변경사항이 없습니다.</AppText> : null}
          {changes.map(item => {
            const checked = selected.includes(item.id);
            return (
              <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked }}
                onPress={() => setSelected(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id])}
                style={[styles.item, { borderColor: checked ? palette.accent : palette.cardBorder,
                  backgroundColor: checked ? palette.accentSoft : palette.surface }]}>
                <View style={styles.heading}>
                  <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={palette.accent} />
                  <AppText variant="cardTitle" style={{ flexShrink: 1 }}>{item.label}</AppText>
                </View>
                <AppText variant="caption" color={palette.textMuted}>최신 저장본</AppText>
                <AppText>{item.current || '비어 있음'}</AppText>
                <ChangedPhotos form={latest} id={item.id} />
                <AppText variant="caption" color={palette.accent}>{recovery ? '기기 임시본' : '내 입력'}</AppText>
                <AppText>{item.mine || '비어 있음'}</AppText>
                <ChangedPhotos form={proposed} id={item.id} />
              </Pressable>
            );
          })}
        </AppModalFrame>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  item: { padding: 12, gap: 6, borderWidth: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: { flexDirection: 'row', gap: 8 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  photo: { width: 60, height: 72 },
});
