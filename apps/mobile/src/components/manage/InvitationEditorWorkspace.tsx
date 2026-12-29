import { Ionicons } from '@expo/vector-icons';
import { createContext, useCallback, useEffect, useRef, useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, type LayoutChangeEvent, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_BUTTON_RADIUS, APP_CONTROL_MIN_HEIGHT, APP_SPACING } from '../../constants/uiTokens';
import { useVisualPreferences } from '../../contexts/PreferencesContext';
import { ActionButton } from '../ActionButton';
import { AppText } from '../AppText';
import { TextFieldFocusContext } from '../TextField';

export const EditorScrollContext = createContext<((anchor: View) => void) | null>(null);

type InvitationEditorWorkspaceProps = PropsWithChildren<{
  visible: boolean;
  onClose: () => void;
  title: string;
  description: string;
  status: string;
  statusTone: 'neutral' | 'success' | 'notice' | 'danger';
  publicationLabel: string;
  steps: readonly { key: string; title: string }[];
  activeStepIndex: number;
  onSelectStep: (index: number) => void;
  onPreview: () => void;
  onPreviewDraft?: () => void;
  focusOnRowError?: boolean;
  completionLabel?: string;
  published?: boolean;
  pendingPrivate?: boolean;
  onSaveCurrent?: () => void;
  saveDisabled?: boolean;
  busy: boolean;
  footer: ReactNode;
  compactFooter: ReactNode;
  reviewing?: boolean;
  stepSummaries?: Partial<Record<string, string>>;
  confirmation?: ReactNode;
}>;

type EditorToolProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  label?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

function EditorTool({
  icon, label, accessibilityLabel, accessibilityHint, expanded, disabled, onPress,
}: EditorToolProps) {
  const { palette } = useVisualPreferences();
  const menu = expanded !== undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tool, menu ? styles.menuTool : label ? styles.actionTool : null,
        { backgroundColor: expanded ? palette.accentSoft : palette.buttonSecondary,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
      ]}
    >
      <Ionicons name={icon} color={palette.text} size={menu ? 16 : label ? 20 : 24} accessible={false} />
      {label ? (
        <AppText variant={menu ? 'body' : 'caption'} style={[styles.toolLabel, !menu && styles.actionLabel]}>
          {label}
        </AppText>
      ) : null}
    </Pressable>
  );
}

export function InvitationEditorWorkspace({
  visible, onClose, title, status, statusTone, publicationLabel,
  steps, activeStepIndex, onSelectStep, onPreview, onSaveCurrent, busy, footer, compactFooter,
  stepSummaries, reviewing, confirmation, children, onPreviewDraft,
  focusOnRowError, completionLabel, published, pendingPrivate, saveDisabled,
}: InvitationEditorWorkspaceProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width, height, fontScale: systemFontScale } = useWindowDimensions();
  const textScale = Math.max(1, fontScale * systemFontScale);
  // Keep the actions together when large text needs a separate row.
  const wrapTools = width < 280 * textScale;
  const stepKey = steps[activeStepIndex]?.key;
  const insets = useSafeAreaInsets();
  const compactLayout = width < 360 || (width < 390 && fontScale > 1)
    || (height < 680 && (stepKey === 'images' || stepKey === 'music'));
  const isLastStep = activeStepIndex === steps.length - 1;
  const position = (activeStepIndex + 1) + '/' + steps.length;
  const shortTitle = stepKey === 'settings' ? '최종 확인'
    : stepKey === 'greeting' ? '인사·계좌'
    : stepKey === 'music' && title !== '배경음악' ? '연출·음악' : title;
  const compactPublicationLabel = publicationLabel.replace(/^현재 저장 상태\s*·\s*/, '');
  const scrollRef = useRef<ScrollView>(null);
  // ScrollView types require a non-null innerViewRef. Check it again after layout.
  const contentRef = useRef<View>(null!);
  const viewport = useRef({ offset: 0, height: 0 });
  const reveal = useCallback((anchor: View) => {
    if (!contentRef.current) return;
    anchor.measureLayout(contentRef.current, (_, y) => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - APP_SPACING.xs), animated: true });
    });
  }, []);
  const focused = useRef<View | null>(null);
  const [nextField, setNextField] = useState<(() => void) | undefined>();
  const revealFocusedField = (event?: LayoutChangeEvent) => {
    if (event) viewport.current.height = event.nativeEvent.layout.height;
    const field = focused.current;
    if (!field || !contentRef.current || !Keyboard.isVisible()) return;
    field.measureLayout(contentRef.current, (_, y, _width, fieldHeight) => {
      if (field !== focused.current) return;
      const { offset, height: available } = viewport.current;
      const bottom = offset + available - APP_SPACING.xs;
      if (y >= offset && y + fieldHeight <= bottom) return;
      const target = Math.min(y - APP_SPACING.xs, y + fieldHeight - available + APP_SPACING.xs);
      scrollRef.current?.scrollTo({
        y: Math.max(0, y < offset ? y - APP_SPACING.xs : target),
        animated: true,
      });
    });
  };
  const fieldFocus = {
    focus: (anchor: View, next?: () => void) => {
      focused.current = anchor;
      setNextField(() => next);
      revealFocusedField();
    },
    blur: (anchor: View) => {
      if (focused.current === anchor) {
        focused.current = null;
        setNextField(undefined);
      }
    },
  };
  const [contentsOpen, setContentsOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const showFullTitle = keyboardVisible || wrapTools || (!compactLayout && width >= 430 * textScale);
  const titleSeparator = !keyboardVisible && !wrapTools && width <= 320 * textScale ? '\n' : ' ';

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { setKeyboardVisible(true); setContentsOpen(false); });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (visible) {
      setContentsOpen(false);
      setNextField(undefined);
      viewport.current.offset = 0;
      focused.current = null;
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    else { setContentsOpen(false); setKeyboardVisible(false); }
  }, [activeStepIndex, visible]);

  useEffect(() => {
    if (visible && !focusOnRowError && statusTone === 'danger') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [statusTone, visible, focusOnRowError]);

  const statusColor = statusTone === 'neutral' ? palette.textMuted : palette[statusTone];
  const requestClose = () => {
    if (keyboardVisible) Keyboard.dismiss();
    else if (contentsOpen) setContentsOpen(false);
    else onClose();
  };
  const keyboardActions = (
    <View style={styles.topRow}>
      {nextField ? (
        <ActionButton variant="secondary" onPress={nextField} disabled={busy}>다음 칸</ActionButton>
      ) : null}
      <View style={styles.fill}>{reviewing ? footer : compactFooter}</View>
    </View>
  );

  // Lay out under the Android system bars and apply the safe area in the content.
  return (
    <Modal
      visible={visible}
      presentationStyle="fullScreen"
      animationType="none"
      onRequestClose={requestClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.screen, { backgroundColor: palette.background, paddingTop: insets.top }]}
      >
        <View style={[styles.header, compactLayout ? styles.headerNarrow : null, { backgroundColor: palette.surface }]}>
          <View style={[styles.topRow, wrapTools && styles.wrapTools]}>
            <EditorTool icon="close" accessibilityLabel="닫기" onPress={requestClose} disabled={busy} />
            <AppText variant="body" accessibilityRole="header" accessibilityLabel={'청첩장 편집 ' + position + ' ' + title}
              style={styles.heading}>
              {position + titleSeparator + (showFullTitle ? title : shortTitle)}
            </AppText>
            {!keyboardVisible ? (
              <View style={[styles.toolGroup, wrapTools ? styles.fullGroup : { maxWidth: 176 * textScale }]}>
                <EditorTool icon="eye-outline" label={onPreviewDraft ? '미리보기' : '저장본 보기'}
                  accessibilityLabel={onPreviewDraft ? '편집본 미리보기' : '저장본 미리보기'}
                  onPress={onPreviewDraft ?? onPreview} disabled={busy} />
                {onSaveCurrent ? (
                  <EditorTool icon="save-outline" label={isLastStep ? '내용만 저장' : '내용 저장'}
                    accessibilityHint="공개 설정은 바꾸지 않고 현재 내용을 저장합니다."
                    onPress={onSaveCurrent} disabled={busy || saveDisabled} />
                ) : null}
              </View>
            ) : null}
          </View>
          {!keyboardVisible ? (
            <>
              <View style={styles.statusRow}>
                <AppText variant="caption" color={statusColor} style={styles.statusFlag} accessibilityLiveRegion="polite">
                  {published ? '공개 중 · 저장 즉시 반영' : compactPublicationLabel} · {status}
                </AppText>
                <EditorTool icon={contentsOpen ? 'chevron-up' : 'chevron-down'} label="목차"
                  expanded={contentsOpen} disabled={busy} onPress={() => setContentsOpen(!contentsOpen)} />
              </View>
              <View accessibilityRole="progressbar" accessibilityLabel="청첩장 편집 진행 단계"
                accessibilityValue={{ min: 1, max: steps.length, now: activeStepIndex + 1 }}
                style={styles.progressTrack}>
                {steps.map((step, index) => (
                  <View key={step.key} style={[styles.progressFill, {
                    backgroundColor: index <= activeStepIndex ? palette.accent : palette.cardBorder,
                  }]} />
                ))}
              </View>
            </>
          ) : null}
        </View>

        <View style={styles.scroll}>
          <ScrollView
            ref={scrollRef} innerViewRef={contentRef} style={styles.scroll}
            testID="invitation-editor-body"
            onScroll={event => { viewport.current.offset = event.nativeEvent.contentOffset.y; }}
            scrollEventThrottle={32}
            onLayout={revealFocusedField}
            importantForAccessibility={contentsOpen ? 'no-hide-descendants' : 'auto'}
            accessibilityElementsHidden={contentsOpen}
            contentContainerStyle={[styles.scrollContent, compactLayout ? styles.scrollContentNarrow : null]}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          >
            <EditorScrollContext.Provider value={reveal}>
              <TextFieldFocusContext.Provider value={fieldFocus}>
                <View pointerEvents={busy ? 'none' : 'auto'} style={styles.fields}>{children}</View>
              </TextFieldFocusContext.Provider>
            </EditorScrollContext.Provider>
          </ScrollView>
          {contentsOpen ? (
            <ScrollView style={[StyleSheet.absoluteFill, { backgroundColor: palette.surface }]}
              contentContainerStyle={styles.contents}>
              <AppText variant="caption" color={palette.textMuted}>
                {completionLabel ? completionLabel + ' · ' : ''}저장 없이 이동합니다. 단계를 옮겨도 입력값은 유지됩니다. 기기 임시본은 이 청첩장에 반영되지 않습니다.
              </AppText>
              {steps.map((step, index) => (
                <ActionButton key={step.key} variant={index === activeStepIndex ? 'primary' : 'secondary'}
                  accessibilityState={{ selected: index === activeStepIndex }}
                  onPress={() => { setContentsOpen(false); if (index !== activeStepIndex) onSelectStep(index); }}
                  disabled={busy} fullWidth>
                  {index + 1}. {step.title}{stepSummaries?.[step.key] ? ' · ' + stepSummaries[step.key] : ''}
                </ActionButton>
              ))}
              {onPreviewDraft ? (
                <ActionButton variant="secondary" onPress={onPreview} disabled={busy} fullWidth>저장본 미리보기</ActionButton>
              ) : null}
            </ScrollView>
          ) : null}
        </View>

        <View
          style={[
            styles.footer,
            compactLayout ? styles.footerNarrow : null,
            {
              backgroundColor: palette.surface,
              borderColor: palette.cardBorder,
              paddingBottom: keyboardVisible ? APP_SPACING.xs : Math.max(insets.bottom, APP_SPACING.xs),
            },
          ]}
        >
          {!confirmation && published && !reviewing && (
            <AppText variant="caption" color={palette.notice} accessibilityLiveRegion="polite">
              {pendingPrivate && isLastStep && !keyboardVisible
                ? '‘비공개로 저장’을 눌러야 하객에게 보이지 않습니다.'
                : '저장하면 하객에게 바로 보입니다.'}
            </AppText>
          )}
          {pendingPrivate && !reviewing && !confirmation && !keyboardVisible && activeStepIndex !== steps.length - 1 ? (
            <ActionButton variant="secondary" onPress={() => onSelectStep(steps.length - 1)} disabled={busy} fullWidth>
              7단계에서 비공개 먼저 적용하기
            </ActionButton>
          ) : null}
          {contentsOpen && !confirmation
            ? <ActionButton variant="secondary" fullWidth onPress={() => setContentsOpen(false)}>목차 닫기</ActionButton>
            : confirmation ?? (keyboardVisible ? keyboardActions : footer)}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: APP_SPACING.md, gap: 3,
  },
  headerNarrow: { paddingHorizontal: APP_SPACING.xs, gap: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: APP_SPACING.xs },
  wrapTools: { flexWrap: 'wrap' },
  heading: { flex: 1, minWidth: 0, fontWeight: '700', textAlign: 'center' },
  toolGroup: { flexDirection: 'row', width: '50%', gap: APP_SPACING.xs },
  fullGroup: { width: '100%' },
  tool: {
    minWidth: APP_CONTROL_MIN_HEIGHT, minHeight: APP_CONTROL_MIN_HEIGHT,
    alignItems: 'center', justifyContent: 'center', paddingVertical: 4, borderRadius: APP_BUTTON_RADIUS,
  },
  actionTool: { flex: 1, paddingHorizontal: 2 },
  menuTool: { flexDirection: 'row-reverse', gap: 4, paddingHorizontal: APP_SPACING.sm },
  toolLabel: { fontWeight: '600', textAlign: 'center' },
  actionLabel: { width: '100%' },
  fill: { flex: 1, minWidth: 0 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: APP_SPACING.xs },
  statusFlag: { flex: 1 },
  progressTrack: { height: 3, flexDirection: 'row', gap: 4 },
  progressFill: { flex: 1, height: '100%' },
  scroll: { flex: 1 },
  scrollContent: {
    width: '100%', maxWidth: 720, alignSelf: 'center', padding: APP_SPACING.md,
  },
  scrollContentNarrow: { paddingVertical: APP_SPACING.sm },
  contents: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: APP_SPACING.md, gap: APP_SPACING.xs },
  fields: { gap: APP_SPACING.md },
  footerNarrow: { paddingHorizontal: APP_SPACING.sm },
  footer: {
    width: '100%', maxWidth: 720, alignSelf: 'center', borderWidth: 1,
    paddingTop: APP_SPACING.xs, paddingHorizontal: APP_SPACING.md, gap: APP_SPACING.xs,
  },
});
