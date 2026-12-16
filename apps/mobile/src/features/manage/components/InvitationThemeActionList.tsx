import { Image } from 'expo-image';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { InvitationEditorModalShell } from '../../../components/manage/InvitationEditorModalShell';
import { ModalFeedback } from '../../../components/ModalPrimitives';
import { themePreviewImages } from '../../../constants/themePreviewImages';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { getInvitationThemeLabel, getInvitationThemePreviewDescription, isWeddingInvitationThemeKey } from '../../../lib/invitationThemes';
import type { MobileInvitationThemeKey } from '../../../types/mobileInvitation';

type InvitationThemeActionListProps = {
  themes: readonly MobileInvitationThemeKey[];
  currentTheme: MobileInvitationThemeKey;
  busy: boolean;
  onSelect: (theme: MobileInvitationThemeKey) => void;
  selectOnly?: boolean;
};

export function InvitationThemeActionList({ themes, currentTheme, busy, onSelect, selectOnly = false }: InvitationThemeActionListProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const compactLayout = width < 360 || (width < 390 && fontScale > 1);
  return (
    <View style={styles.list}>
      <AppText variant="muted">
        {selectOnly
          ? '첫 화면을 확인할 디자인을 선택해 주세요. 기본 주소는 바뀌지 않습니다.'
          : '디자인 샘플을 누르면 저장된 사진과 내용으로 미리봅니다. 기본 주소는 바뀌지 않습니다.'}
      </AppText>
      {themes.length === 0 ? (
        <AppText variant="muted">사용 가능한 디자인이 없습니다. 청첩장 연결 정보를 확인해 주세요.</AppText>
      ) : null}
      {themes.map((theme) => {
        const isCurrentTheme = currentTheme === theme;
        const label = getInvitationThemeLabel(theme);
        const description = getInvitationThemePreviewDescription(theme);
        return (
          <Pressable
            key={theme}
            accessibilityRole="button"
            accessibilityLabel={selectOnly ? `${label} 선택` : `${label} 미리보기`}
            accessibilityHint={description}
            accessibilityState={{ selected: isCurrentTheme, disabled: busy }}
            disabled={busy}
            onPress={() => onSelect(theme)}
            style={({ pressed }) => [
              styles.item,
              compactLayout ? styles.itemCompact : null,
              {
                opacity: pressed ? 0.8 : 1,
                backgroundColor: isCurrentTheme ? palette.accentSoft : palette.surface,
                borderColor: isCurrentTheme ? palette.accent : palette.cardBorder,
              },
            ]}
          >
            {themePreviewImages[theme] ? (
              <Image
                source={themePreviewImages[theme]}
                cachePolicy="none"
                style={[
                  styles.thumbnail,
                  compactLayout ? styles.thumbnailCompact : null,
                  selectOnly && styles.thumbnailChoice,
                  { backgroundColor: palette.surfaceMuted },
                ]}
                contentFit="contain"
                contentPosition="top"
                alt=""
              />
            ) : null}
            <View style={styles.details}>
              <AppText variant="cardTitle" style={styles.name}>{label}</AppText>
              {selectOnly ? (
                isCurrentTheme ? <AppText variant="caption" color={palette.accent}>선택됨</AppText> : null
              ) : (
                <>
                  <AppText variant="caption" color={palette.textMuted}>{description}</AppText>
                  <AppText color={palette.accent} style={styles.name}>
                    {isCurrentTheme ? '선택됨 · 미리보기' : '미리보기'}
                  </AppText>
                </>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export type DesignFeedback = { tone: 'success' | 'error'; message: string };

type InvitationDesignModalProps = Omit<InvitationThemeActionListProps, 'busy'> & {
  name: string;
  pending: 'preview' | 'copy' | 'kakao' | null;
  feedback: DesignFeedback | null;
  onShare: (kind: 'copy' | 'kakao') => void;
  onClose: () => void;
};

export function InvitationDesignModal({
  name,
  themes,
  currentTheme,
  pending,
  feedback,
  onSelect,
  onShare,
  onClose,
}: InvitationDesignModalProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const compactLayout = width < 360 || (width < 390 && fontScale > 1);
  const busy = pending !== null;
  const shareable = themes.includes(currentTheme) && isWeddingInvitationThemeKey(currentTheme);
  return (
    <InvitationEditorModalShell
      visible
      onClose={onClose}
      title="디자인 · 청첩장 미리보기"
      description={name}
      palette={palette}
      fontScale={fontScale}
      closeDisabled={busy}
      contentDisabled={busy}
      closeConfirmation={(
        <View style={styles.footer}>
          {feedback ? <ModalFeedback palette={palette} tone={feedback.tone}>{feedback.message}</ModalFeedback> : null}
          <View style={styles.selection}>
            <AppText style={styles.selectionLabel} accessibilityLiveRegion="polite">
              {pending === 'preview' ? '미리보기 여는 중' : '선택한 디자인'} · {getInvitationThemeLabel(currentTheme)}
            </AppText>
            <ActionButton variant="secondary" onPress={onClose} disabled={busy}>닫기</ActionButton>
          </View>
          {shareable ? (
            <View style={styles.actions}>
              <ActionButton
                variant="secondary" style={[styles.action, !compactLayout && styles.copyAction]} disabled={busy}
                accessibilityLabel="이 디자인 링크 복사"
                loading={pending === 'copy'} onPress={() => onShare('copy')}
              >
                {compactLayout ? '이 디자인\n링크 복사' : '이 디자인 링크 복사'}
              </ActionButton>
              <ActionButton
                style={styles.action} disabled={busy} accessibilityLabel="카카오톡 카드 공유"
                loading={pending === 'kakao'} onPress={() => onShare('kakao')}
              >
                카카오톡 공유
              </ActionButton>
            </View>
          ) : null}
        </View>
      )}
    >
      <InvitationThemeActionList themes={themes} currentTheme={currentTheme} busy={busy} onSelect={onSelect} />
    </InvitationEditorModalShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  item: {
    borderWidth: 1,
    borderRadius: 0,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbnail: { width: 108, height: 156 },
  itemCompact: { padding: 10, gap: 10 },
  thumbnailCompact: { width: 84, height: 120 },
  thumbnailChoice: { width: 42, height: 56 },
  details: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 8 },
  name: { fontWeight: '700' },
  footer: { gap: 8 },
  selection: { flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  selectionLabel: { flexShrink: 1, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexBasis: 0, flexGrow: 1, paddingHorizontal: 4, justifyContent: 'center' },
  copyAction: { flexGrow: 1.35 },
});
