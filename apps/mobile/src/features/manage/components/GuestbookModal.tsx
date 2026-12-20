import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { APP_CONTROL_MIN_HEIGHT, getScaledTypography } from '../../../constants/uiTokens';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import type { MobileGuestbookComment, MobileGuestbookCommentAction } from '../../../types/mobileInvitation';
import type { GuestbookFilter } from '../hooks/useGuestbook';

type GuestbookModalProps = {
  visible: boolean;
  invitationName?: string;
  eventDate?: string | null;
  loading?: boolean;
  saving?: boolean;
  notice?: string;
  error?: string;
  totalCount: number;
  filteredCount: number;
  comments: MobileGuestbookComment[];
  searchQuery: string;
  filter?: GuestbookFilter;
  counts?: Record<GuestbookFilter, number>;
  onChangeFilter?: (filter: GuestbookFilter) => void;
  page: number;
  totalPages: number;
  canRefresh: boolean;
  onClose: () => void;
  onChangeSearchQuery: (value: string) => void;
  onChangePage: (value: number) => void;
  onHideComment: (commentId: string) => void | Promise<void>;
  onScheduleDeleteComment: (commentId: string) => void | Promise<void>;
  onRestoreComment: (commentId: string) => void | Promise<void>;
  onRefresh: () => void | Promise<void>;
};

const filters = ['all', 'public', 'hidden', 'pending_delete'] as const;
const labels = { all: '전체', public: '공개', hidden: '숨김', pending_delete: '삭제 예정' };
const confirmation = {
  hide: '이 글을 하객 화면에서 숨길까요? 나중에 다시 공개할 수 있습니다.',
  restore: '이 글을 다시 공개할까요? 공개 중인 청첩장에서 하객이 볼 수 있습니다.',
  scheduleDelete: '이 글을 삭제 예정으로 옮길까요? 즉시 숨겨지며 30일 안에 복구할 수 있습니다.',
};

function seoulTime(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}

export function GuestbookModal({
  visible, invitationName, eventDate, loading, saving, notice, error,
  totalCount, filteredCount, comments, searchQuery, filter = 'all', counts, onChangeFilter,
  page, totalPages, canRefresh, onClose, onChangeSearchQuery, onChangePage,
  onHideComment, onScheduleDeleteComment, onRestoreComment, onRefresh,
}: GuestbookModalProps) {
  const { palette, fontScale } = useVisualPreferences();
  const insets = useSafeAreaInsets();
  const list = useRef<ScrollView>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: MobileGuestbookCommentAction } | null>(null);
  const busy = Boolean(loading || saving);
  const dismiss = () => {
    if (confirm) setConfirm(null);
    else if (!saving) onClose();
  };
  const reset = () => {
    setConfirm(null);
    list.current?.scrollTo({ y: 0, animated: false });
  };
  const refresh = () => { reset(); void onRefresh(); };
  const tones = {
    public: [palette.success, palette.successSoft],
    hidden: [palette.textMuted, palette.surfaceMuted],
    pending_delete: [palette.danger, palette.dangerSoft],
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={dismiss}>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: palette.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        accessibilityViewIsModal onAccessibilityEscape={dismiss}
      >
        <View style={styles.bar}>
          <Pressable accessibilityLabel="방명록 관리 닫기" accessibilityRole="button"
            disabled={saving} onPress={dismiss} style={styles.icon}>
            <Ionicons name="arrow-back" size={25} color={palette.text} />
          </Pressable>
          <AppText variant="title" accessibilityRole="header">방명록 관리</AppText>
          <Pressable accessibilityLabel="방명록 새로고침" accessibilityRole="button"
            disabled={!canRefresh || busy} onPress={refresh} style={styles.icon}>
            {busy ? <ActivityIndicator color={palette.success} />
              : <Ionicons name="refresh" size={24} color={palette.text} />}
          </Pressable>
        </View>
        {invitationName ? <View style={styles.heading}>
          <AppText variant="cardTitle" numberOfLines={2}>{invitationName}</AppText>
          <AppText variant="muted">{eventDate ? `예식일 ${eventDate}` : '예식일 미입력'}</AppText>
        </View> : null}
        <ScrollView ref={list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}>
          <View style={[styles.search, { borderColor: palette.cardBorder, backgroundColor: palette.surface }]}>
            <Ionicons name="search" size={19} color={palette.textMuted} />
            <TextInput value={searchQuery} accessibilityLabel="방명록 검색" placeholder="이름 또는 내용 검색"
              placeholderTextColor={palette.textMuted} autoCorrect={false} returnKeyType="search"
              onChangeText={value => { reset(); onChangeSearchQuery(value); }}
              style={[styles.input, getScaledTypography('body', fontScale), { color: palette.text }]} />
            {searchQuery ? <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" style={styles.icon}
              onPress={() => { reset(); onChangeSearchQuery(''); }}>
              <Ionicons name="close-circle" size={19} color={palette.textMuted} />
            </Pressable> : null}
          </View>
          {loading ? <AppText variant="muted" accessibilityLiveRegion="polite">방명록을 불러오는 중입니다.</AppText>
            : error ? <View style={styles.feedback}>
              <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText>
              <ActionButton variant="secondary" onPress={refresh}>다시 시도</ActionButton>
            </View> : <>
              <View style={styles.filters}>
                {filters.map(key => {
                  const selected = filter === key;
                  const count = counts?.[key] ?? (key === 'all' ? totalCount : comments.filter(c => c.status === key).length);
                  return (
                    <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected }}
                      onPress={() => { reset(); onChangeFilter?.(key); }} style={styles.filterTarget}>
                      <View style={[styles.chip, { backgroundColor: selected ? palette.success : palette.surfaceMuted }]}>
                        <AppText variant="caption" color={selected ? palette.surface : palette.textMuted} style={styles.bold}>
                          {labels[key]} {count}
                        </AppText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              {notice || saving ? <AppText accessibilityLiveRegion="polite" color={palette.success}>
                {saving ? '처리 중입니다.' : notice}
              </AppText> : null}
              {!filteredCount ? <AppText variant="muted" accessibilityLiveRegion="polite">
                {!totalCount ? '등록된 방명록이 없습니다' : searchQuery.trim() ? '검색 결과가 없습니다' : '선택한 상태의 방명록이 없습니다'}
              </AppText> : null}
              {comments.map(comment => {
                const pending = comment.status === 'pending_delete';
                const hidden = comment.status === 'hidden';
                const [color, backgroundColor] = tones[comment.status];
                const restoreLabel = pending ? '복구 후 공개' : '다시 공개';
                const deadline = pending && seoulTime(comment.scheduledDeleteAt);
                const action = confirm?.id === comment.id ? confirm.action : null;
                const confirmLabel = action === 'restore' ? restoreLabel : action === 'hide' ? '숨김' : '삭제 예정';
                return (
                  <View key={comment.id} style={[styles.entry, { borderColor: palette.cardBorder }]}>
                    <View style={styles.row}>
                      <AppText style={styles.author}>{comment.author}</AppText>
                      <AppText variant="caption" color={color} style={[styles.badge, { backgroundColor }]}>
                        {labels[comment.status]}
                      </AppText>
                      <AppText variant="caption" color={palette.textMuted}>{seoulTime(comment.createdAt)}</AppText>
                    </View>
                    <AppText>{comment.message}</AppText>
                    {pending ? <AppText variant="caption" color={palette.danger}>
                      {deadline ? `${deadline} (한국 시간) 전까지 복구할 수 있습니다.` : '삭제 예정으로 옮긴 날부터 30일 안에 복구할 수 있습니다.'}
                    </AppText> : null}
                    {action ? <View style={styles.feedback}>
                      <AppText accessibilityRole="alert">{confirmation[action]}</AppText>
                      <View style={styles.row}>
                        <ActionButton variant="secondary" disabled={busy} onPress={() => setConfirm(null)}>취소</ActionButton>
                        <ActionButton variant={action === 'scheduleDelete' ? 'danger' : 'primary'} disabled={busy}
                          accessibilityLabel={`${comment.author} 방명록 ${confirmLabel} 확인`}
                          onPress={() => {
                            setConfirm(null);
                            if (action === 'hide') void onHideComment(comment.id);
                            else if (action === 'scheduleDelete') void onScheduleDeleteComment(comment.id);
                            else void onRestoreComment(comment.id);
                          }}>{confirmLabel}</ActionButton>
                      </View>
                    </View> : <View style={styles.row}>
                      <Pressable style={styles.action} disabled={busy} accessibilityRole="button"
                        accessibilityLabel={`${comment.author} 방명록 ${pending || hidden ? restoreLabel : '숨김'}`}
                        onPress={() => setConfirm({ id: comment.id, action: pending || hidden ? 'restore' : 'hide' })}>
                        <AppText style={styles.bold} color={pending || hidden ? palette.success : palette.textMuted}>
                          {pending || hidden ? restoreLabel : '숨김'}
                        </AppText>
                      </Pressable>
                      {!pending ? <Pressable style={styles.action} disabled={busy} accessibilityRole="button"
                        accessibilityLabel={`${comment.author} 방명록 삭제 예정으로 변경`}
                        onPress={() => setConfirm({ id: comment.id, action: 'scheduleDelete' })}>
                        <AppText style={styles.bold} color={palette.danger}>삭제 예정</AppText>
                      </Pressable> : null}
                    </View>}
                  </View>
                );
              })}
              {totalPages > 1 ? <View style={styles.bar}>
                <ActionButton variant="secondary" disabled={busy || page <= 1}
                  onPress={() => { reset(); onChangePage(Math.max(1, page - 1)); }}>이전</ActionButton>
                <AppText variant="caption" accessibilityLiveRegion="polite">{page} / {totalPages}</AppText>
                <ActionButton variant="secondary" disabled={busy || page >= totalPages}
                  onPress={() => { reset(); onChangePage(Math.min(totalPages, page + 1)); }}>다음</ActionButton>
              </View> : null}
            </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  icon: { width: APP_CONTROL_MIN_HEIGHT, height: APP_CONTROL_MIN_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  heading: { paddingHorizontal: 20, paddingVertical: 12, gap: 4 },
  content: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 28, gap: 10 },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, gap: 8, paddingLeft: 12 },
  input: { minHeight: APP_CONTROL_MIN_HEIGHT, flex: 1, paddingVertical: 8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6 },
  filterTarget: { minHeight: APP_CONTROL_MIN_HEIGHT, justifyContent: 'center' },
  chip: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 20 },
  bold: { fontWeight: '600' },
  feedback: { gap: 10, paddingVertical: 8 },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 15, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  author: { flexShrink: 1, fontWeight: '700' },
  badge: { borderRadius: 10, paddingVertical: 3, paddingHorizontal: 8, overflow: 'hidden' },
  action: { minHeight: APP_CONTROL_MIN_HEIGHT, minWidth: APP_CONTROL_MIN_HEIGHT, justifyContent: 'center', paddingRight: 8 },
});
