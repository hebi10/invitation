import { Image } from 'expo-image';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { InvitationEditorModalShell } from '../../../components/manage/InvitationEditorModalShell';
import { ModalFeedback } from '../../../components/ModalPrimitives';
import { APP_BUTTON_RADIUS } from '../../../constants/uiTokens';
import { themePreviewImages } from '../../../constants/themePreviewImages';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { getInvitationThemeLabel, getInvitationThemePreviewDescription, isWeddingInvitationThemeKey } from '../../../lib/invitationThemes';
import type { MobileInvitationThemeKey } from '../../../types/mobileInvitation';
import { isPhotoDesign, resolvePhotoCrop } from '../../../lib/weddingPhoto';
import type { InvitationSendCover } from '../hooks/useInvitationSendCover';
import { PhotoFrame } from './steps/PhotoFrame';

type InvitationThemeActionListProps = {
  themes: readonly MobileInvitationThemeKey[];
  currentTheme: MobileInvitationThemeKey;
  busy: boolean;
  onSelect: (theme: MobileInvitationThemeKey) => void;
  selectOnly?: boolean;
  cover?: InvitationSendCover | null;
  coverMessage?: string;
};

export function InvitationThemeActionList({
  themes, currentTheme, busy, onSelect, selectOnly = false, cover, coverMessage,
}: InvitationThemeActionListProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const compactLayout = width < 360 || (width < 390 && fontScale > 1);
  return (
    <View style={styles.list}>
      <AppText variant="muted">
        {selectOnly
          ? '첫 화면을 확인할 디자인을 선택해 주세요. 기본 주소는 바뀌지 않습니다.'
          : '디자인을 선택하고 미리보기를 눌러 저장한 청첩장을 확인하세요.'}
      </AppText>
      {coverMessage ? <AppText variant="caption" color={palette.textMuted} accessibilityLiveRegion="polite">
        {coverMessage}
      </AppText> : null}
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
            accessibilityLabel={`${label} 선택`}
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
            {selectOnly && themePreviewImages[theme] ? (
              <Image
                source={themePreviewImages[theme]}
                cachePolicy="none"
                style={[styles.thumbnailChoice, { backgroundColor: palette.surfaceMuted }]}
                contentFit="contain"
                contentPosition="top"
                alt=""
              />
            ) : !selectOnly && cover && isPhotoDesign(theme) ? (
              <View pointerEvents="none" style={[styles.thumbnail, compactLayout ? styles.thumbnailCompact : null]}>
                <PhotoFrame
                  thumbnail
                  uri={cover.uri}
                  alt=""
                  design={theme}
                  crop={resolvePhotoCrop(cover.form.photoLayout?.cover, theme, cover.fallback)}
                  cover={{ form: cover.form, textPosition: cover.textPosition }}
                />
              </View>
            ) : null}
            <View style={styles.details}>
              <AppText variant="cardTitle" style={styles.name}>{label}</AppText>
              {!selectOnly ? <AppText variant="caption" color={palette.textMuted}>{description}</AppText> : null}
              {isCurrentTheme ? <AppText variant="caption" color={palette.accent}>선택됨</AppText> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export type DesignFeedback = { tone: 'success' | 'error'; message: string };

type InvitationDesignModalProps = Omit<InvitationThemeActionListProps, 'busy' | 'selectOnly'> & {
  name: string;
  pending: 'preview' | 'copy' | 'kakao' | null;
  feedback: DesignFeedback | null;
  onPreview: () => void;
  onShare: (kind: 'copy' | 'kakao') => void;
  onClose: () => void;
};

export function InvitationDesignModal({
  name,
  themes,
  currentTheme,
  pending,
  feedback,
  cover,
  coverMessage,
  onSelect,
  onPreview,
  onShare,
  onClose,
}: InvitationDesignModalProps) {
  const { palette, fontScale } = useVisualPreferences();
  const busy = pending !== null;
  const hasSelection = themes.includes(currentTheme);
  const shareable = hasSelection && isWeddingInvitationThemeKey(currentTheme);
  const selectedLabel = hasSelection ? getInvitationThemeLabel(currentTheme) : '없음';
  return (
    <InvitationEditorModalShell
      visible
      onClose={onClose}
      title="청첩장 보내기"
      description={name}
      palette={palette}
      fontScale={fontScale}
      closeDisabled={busy}
      contentDisabled={busy}
      closeConfirmation={(
        <View style={styles.footer}>
          {feedback ? <ModalFeedback palette={palette} tone={feedback.tone}>{feedback.message}</ModalFeedback> : null}
          <View style={styles.selection}>
            <View style={styles.selectionLabel} accessible accessibilityLiveRegion="polite"
              accessibilityLabel={`선택한 디자인, ${selectedLabel}`}>
              <AppText variant="caption" color={palette.textMuted}>선택한 디자인</AppText>
              <AppText style={styles.name}>{selectedLabel}</AppText>
            </View>
            <ActionButton
              variant="secondary" disabled={busy || !hasSelection}
              accessibilityLabel="미리보기" loading={pending === 'preview'} onPress={onPreview}
            >
              미리보기
            </ActionButton>
            <ActionButton variant="secondary" onPress={onClose} disabled={busy}>닫기</ActionButton>
          </View>
          {shareable ? (
            <View style={styles.actions}>
              <ActionButton
                variant="secondary" style={styles.action} disabled={busy}
                accessibilityLabel="이 디자인 링크 복사"
                loading={pending === 'copy'} onPress={() => onShare('copy')}
              >
                링크 복사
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
      <InvitationThemeActionList
        themes={themes} currentTheme={currentTheme} busy={busy} onSelect={onSelect}
        cover={cover} coverMessage={coverMessage}
      />
    </InvitationEditorModalShell>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  item: {
    borderWidth: 1,
    borderRadius: APP_BUTTON_RADIUS,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbnail: { width: 108 },
  itemCompact: { padding: 10, gap: 10 },
  thumbnailCompact: { width: 84 },
  thumbnailChoice: { width: 42, height: 56 },
  details: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 8 },
  name: { fontWeight: '700' },
  footer: { gap: 8 },
  selection: { flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  selectionLabel: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexBasis: 0, flexGrow: 1, paddingHorizontal: 4, justifyContent: 'center' },
});
