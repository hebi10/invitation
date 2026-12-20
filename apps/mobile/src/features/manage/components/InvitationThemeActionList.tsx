import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { InvitationEditorModalShell } from '../../../components/manage/InvitationEditorModalShell';
import { ModalFeedback } from '../../../components/ModalPrimitives';
import { APP_BUTTON_RADIUS } from '../../../constants/uiTokens';
import { themePreviewImages } from '../../../constants/themePreviewImages';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { getInvitationThemeLabel, getInvitationThemePreviewDescription, isWeddingInvitationThemeKey } from '../../../lib/invitationThemes';
import type { MobileInvitationThemeKey } from '../../../types/mobileInvitation';
import { isPhotoDesign } from '../../../lib/weddingPhoto';
import type { InvitationSendCover } from '../hooks/useInvitationSendCover';
import { InvitationCoverCard } from './InvitationCoverCard';

type InvitationThemeActionListProps = {
  themes: readonly MobileInvitationThemeKey[];
  currentTheme: MobileInvitationThemeKey;
  busy: boolean;
  onSelect: (theme: MobileInvitationThemeKey) => void;
  selectOnly?: boolean;
  name?: string;
  dateLabel?: string;
  cover?: InvitationSendCover | null;
  coverMessage?: string;
};

export function InvitationThemeActionList({
  themes, currentTheme, busy, onSelect, selectOnly = false, name, dateLabel, cover, coverMessage,
}: InvitationThemeActionListProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width, height } = useWindowDimensions();
  const shortSheet = !selectOnly && height < 800;
  const compactLayout = width < 360 || (width < 390 && fontScale > 1);
  const current = themes.includes(currentTheme) && isPhotoDesign(currentTheme) ? currentTheme : null;
  const heroWidth = shortSheet ? Math.max(94, Math.min(142, Math.round((height - 525) / 1.65)))
    : compactLayout ? 138 : Math.min(176, Math.round(width * 0.45));
  const rail = useRef<ScrollView>(null);
  const [railWidth, setRailWidth] = useState(0);
  const selectedIndex = themes.indexOf(currentTheme);
  useEffect(() => {
    if (selectOnly || !railWidth || selectedIndex < 0) return;
    const itemWidth = compactLayout ? styles.smallTile.width : styles.tile.width;
    const center = selectedIndex * (itemWidth + styles.rail.gap) + itemWidth / 2;
    rail.current?.scrollTo({ x: Math.max(0, center - railWidth / 2), animated: false });
  }, [compactLayout, railWidth, selectedIndex, selectOnly]);
  return (
    <View style={[styles.list, shortSheet && styles.shortList]}>
      {selectOnly ? (
        <AppText variant="muted">첫 화면을 확인할 디자인을 선택해 주세요. 기본 주소는 바뀌지 않습니다.</AppText>
      ) : current ? (
        <InvitationCoverCard design={current} cover={cover} name={name} dateLabel={dateLabel} width={heroWidth} />
      ) : null}
      {coverMessage ? <AppText variant="caption" color={palette.textMuted} accessibilityLiveRegion="polite">
        {coverMessage}
      </AppText> : null}
      {themes.length === 0 ? (
        <AppText variant="muted">사용 가능한 디자인이 없습니다. 청첩장 연결 정보를 확인해 주세요.</AppText>
      ) : !selectOnly ? (
        <View style={styles.row}>
          <AppText variant="cardTitle">보낼 디자인</AppText>
          <AppText variant="caption" color={palette.textMuted}>옆으로 넘겨 보기 · {themes.length}종</AppText>
        </View>
      ) : null}
      <ScrollView ref={rail} onLayout={event => setRailWidth(event.nativeEvent.layout.width)}
        horizontal={!selectOnly} scrollEnabled={!selectOnly} showsHorizontalScrollIndicator={false}
        contentContainerStyle={selectOnly ? styles.list : styles.rail} nestedScrollEnabled>
        {themes.map((theme) => {
          const isCurrentTheme = currentTheme === theme;
          const label = getInvitationThemeLabel(theme);
          return (
            <Pressable
              key={theme}
              accessibilityRole="button"
              accessibilityLabel={`${label} 선택`}
              accessibilityHint={getInvitationThemePreviewDescription(theme)}
              accessibilityState={{ selected: isCurrentTheme, disabled: busy }}
              disabled={busy}
              onPress={() => onSelect(theme)}
              style={({ pressed }) => [
                styles.item, shortSheet && styles.compactItem,
                selectOnly ? styles.choice : compactLayout ? styles.smallTile : styles.tile,
                {
                  opacity: pressed ? 0.8 : 1,
                  backgroundColor: isCurrentTheme ? palette.accentSoft : palette.surface,
                  borderColor: isCurrentTheme ? palette.accent : palette.cardBorder,
                },
              ]}
            >
              {selectOnly && themePreviewImages[theme] ? (
                <Image source={themePreviewImages[theme]} cachePolicy="none" style={styles.thumbnailChoice}
                  contentFit="contain" contentPosition="top" alt="" />
              ) : !selectOnly && isPhotoDesign(theme) ? (
                <View pointerEvents="none" style={[styles.thumbnail, compactLayout ? styles.thumbnailCompact : null]}>
                  <InvitationCoverCard design={theme} cover={cover} name={name} dateLabel={dateLabel}
                    width={compactLayout ? styles.thumbnailCompact.width : styles.thumbnail.width} />
                </View>
              ) : null}
              <AppText variant={selectOnly ? 'cardTitle' : 'caption'} style={styles.name}
                color={isCurrentTheme ? palette.accent : palette.text}>{label}</AppText>
              {isCurrentTheme ? <AppText variant="caption" color={shortSheet ? palette.surface : palette.accent}
                style={shortSheet ? [styles.checked, { backgroundColor: palette.accent }] : undefined}>
                {shortSheet ? '✓' : '✓ 선택됨'}
              </AppText> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export type DesignFeedback = { tone: 'success' | 'error'; message: string };

type InvitationDesignModalProps = Omit<InvitationThemeActionListProps, 'busy' | 'selectOnly'> & {
  name: string;
  dateLabel?: string;
  visibility: { isPublic: boolean; label: string };
  onEdit?: (step: 'images' | 'settings') => void;
  pending: 'preview' | 'copy' | 'kakao' | null;
  feedback: DesignFeedback | null;
  onPreview: () => void;
  onShare: (kind: 'copy' | 'kakao') => void;
  onClose: () => void;
};

export function InvitationDesignModal({
  name,
  dateLabel,
  visibility,
  onEdit,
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
  const shortSheet = useWindowDimensions().height < 800;
  const busy = pending !== null;
  const hasSelection = themes.includes(currentTheme);
  const shareable = visibility.isPublic && hasSelection && isWeddingInvitationThemeKey(currentTheme);
  const selectedLabel = hasSelection ? getInvitationThemeLabel(currentTheme) : '없음';
  return (
    <InvitationEditorModalShell
      visible
      onClose={onClose}
      title="청첩장 보내기"
      description={shortSheet ? name : [name, dateLabel].filter(Boolean).join('  ·  ')}
      cardStyle={styles.sheet}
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
                {cover ? '링크 복사' : '주소로 공유'}
              </ActionButton>
              <ActionButton
                style={styles.action} disabled={busy} accessibilityLabel="카카오톡 카드 공유"
                backgroundColor="#FEE500" labelColor="#251D10"
                loading={pending === 'kakao'} onPress={() => onShare('kakao')}
              >
                카카오톡 공유
              </ActionButton>
            </View>
          ) : null}
        </View>
      )}
    >
      <View style={styles.status}>
        <View style={styles.row}>
          <AppText variant="caption" color={visibility.isPublic ? palette.success : palette.notice}>
            ● {visibility.label}
          </AppText>
          {shortSheet && dateLabel ? <AppText variant="caption" color={palette.textMuted}>{dateLabel}</AppText> : null}
        </View>
        {!visibility.isPublic ? (
          <AppText variant="muted">
            {visibility.label === '비공개'
              ? '최종 확인과 공개에서 하객에게 공개한 뒤 보낼 수 있습니다.'
              : '공개 상태와 이용 기간을 확인해 주세요. 공개 중에만 링크를 보낼 수 있습니다.'}
          </AppText>
        ) : null}
        {onEdit && visibility.label === '비공개' ? (
          <ActionButton variant="secondary" disabled={busy} onPress={() => onEdit('settings')}>공개 설정 확인</ActionButton>
        ) : null}
        {onEdit && !cover && coverMessage === '저장된 대표 사진이 없습니다.' ? (
          <ActionButton variant="secondary" disabled={busy} onPress={() => onEdit('images')}>사진 추가</ActionButton>
        ) : null}
      </View>
      <InvitationThemeActionList
        themes={themes} currentTheme={currentTheme} busy={busy} onSelect={onSelect}
        name={name} dateLabel={dateLabel} cover={cover} coverMessage={coverMessage}
      />
    </InvitationEditorModalShell>
  );
}

const styles = StyleSheet.create({
  sheet: { borderRadius: 18 },
  status: { gap: 6, marginBottom: 8 },
  list: { gap: 12 },
  shortList: { gap: 6 },
  compactItem: { paddingVertical: 4, gap: 2 },
  checked: { position: 'absolute', right: 2, top: 2, minWidth: 18, borderRadius: 12, textAlign: 'center', fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  rail: { gap: 8, paddingBottom: 4 },
  item: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10, padding: 6, gap: 4 },
  choice: { flexDirection: 'row', padding: 12, gap: 12, borderRadius: APP_BUTTON_RADIUS },
  tile: { width: 96 },
  smallTile: { width: 82, paddingHorizontal: 2 },
  thumbnail: { width: 62 },
  thumbnailCompact: { width: 52 },
  thumbnailChoice: { width: 42, height: 56 },
  name: { fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  footer: { gap: 8 },
  selection: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  selectionLabel: { flexGrow: 1, flexBasis: 84, minWidth: 0, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexBasis: 98, flexGrow: 1, paddingHorizontal: 4, justifyContent: 'center', borderRadius: 9 },
});
