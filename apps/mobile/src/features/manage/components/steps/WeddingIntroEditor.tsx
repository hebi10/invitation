import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useContext, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { EditorScrollContext } from '../../../../components/manage/InvitationEditorWorkspace';
import { SectionCard } from '../../../../components/SectionCard';
import { APP_BUTTON_RADIUS, APP_CONTROL_MIN_HEIGHT, APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { getInvitationThemeLabel } from '../../../../lib/invitationThemes';
import {
  describeWeddingIntro,
  isWeddingIntroDesign,
  isWeddingVideoChoice,
  getWeddingIntroOption,
  WEDDING_INTRO_CHOICES,
  WEDDING_INTRO_DESIGNS,
  type WeddingIntroChoice,
  type WeddingIntroDesign,
  type WeddingIntroSettings,
} from '../../../../lib/weddingIntro';
import { manageStyles } from '../../manageStyles';
import { InvitationThemeActionList } from '../InvitationThemeActionList';

export type WeddingIntroEditorProps = {
  initialDesign: WeddingIntroDesign;
  introAssetBaseUrl: string;
  onChangeDesign?: (design: WeddingIntroDesign) => void;
  draft?: WeddingIntroSettings | null;
  saved?: WeddingIntroSettings | null;
  onChange: (settings: WeddingIntroSettings) => void;
  onPreview: (design: WeddingIntroDesign, choice: WeddingIntroChoice) => Promise<void>;
};

export function WeddingIntroEditor({
  initialDesign, introAssetBaseUrl, onChangeDesign, draft, saved, onChange, onPreview,
}: WeddingIntroEditorProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const narrow = width < 350 || fontScale > 1;
  const reveal = useContext(EditorScrollContext);
  const tabs = useRef<View>(null);
  const showTabs = () => {
    requestAnimationFrame(() => {
      if (tabs.current) reveal?.(tabs.current);
    });
  };
  const [design, setDesign] = useState(initialDesign);
  const [tab, setTab] = useState<'basic' | 'video' | null>(null);
  const [panel, setPanel] = useState<'design' | 'basic' | null>(null);
  const [previewing, setPreviewing] = useState<WeddingIntroChoice | null>(null);
  const [failedPosters, setFailedPosters] = useState<Partial<Record<WeddingIntroChoice, boolean>>>({});
  if (!draft || !saved) {
    return (
      <SectionCard title="인트로" badge="앱 업데이트 필요">
        <AppText variant="muted">새 버전에서 저장한 인트로입니다. 다른 내용을 저장해도 기존 인트로는 유지됩니다.</AppText>
      </SectionCard>
    );
  }

  const label = getInvitationThemeLabel(design);
  const active = draft.byDesign[design];
  const video = isWeddingVideoChoice(active);
  // Browsing or previewing a different group must leave the draft untouched.
  const currentTab = tab ?? (video ? 'video' : 'basic');
  const videoTab = currentTab === 'video';
  const collapsed = !videoTab && !video && panel !== 'basic';
  const choices = WEDDING_INTRO_CHOICES.filter(choice => isWeddingVideoChoice(choice) === videoTab);
  const changedHere = draft.enabled !== saved.enabled || active !== saved.byDesign[design];
  const changedElsewhere = WEDDING_INTRO_DESIGNS.filter(key =>
    key !== design && draft.byDesign[key] !== saved.byDesign[key]
  );
  const savedLabel = saved.enabled ? describeWeddingIntro(design, saved.byDesign[design]) : '전체 꺼짐';
  const choose = (choice: WeddingIntroChoice) => {
    const apply = () => {
      if (!draft.enabled || active !== choice) {
        onChange({ ...draft, enabled: true, byDesign: { ...draft.byDesign, [design]: choice } });
      }
      setPanel(null);
      setTab(null);
    };
    if (!draft.enabled) {
      Alert.alert('인트로를 켤까요?', `${label}에는 선택한 인트로가 적용되고, 다른 디자인은 기존 설정으로 다시 켜집니다.`, [
        { text: '취소', style: 'cancel' }, { text: '켜고 선택', onPress: apply },
      ]);
      return;
    }
    apply();
  };
  const preview = async (choice: WeddingIntroChoice) => {
    if (previewing !== null) return;
    setPreviewing(choice);
    try {
      await onPreview(design, choice);
    } finally {
      setPreviewing(null);
    }
  };
  const previewButton = (choice: WeddingIntroChoice, title: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} 미리보기`}
      accessibilityHint="선택을 바꾸지 않고 예시 정보로 미리보기"
      accessibilityState={{ disabled: previewing !== null, busy: previewing === choice }}
      disabled={previewing !== null}
      style={({ pressed }) => [styles.preview, { backgroundColor: palette.buttonSecondary, opacity: pressed ? 0.65 : 1 }]}
      onPress={() => void preview(choice)}
    >
      {!narrow ? <Ionicons name={previewing === choice ? 'time-outline' : 'play'} size={13} color={palette.text} /> : null}
      <AppText variant="caption" style={styles.strong}>{previewing === choice ? '여는 중' : '미리보기'}</AppText>
    </Pressable>
  );

  return (
    <SectionCard
      compact title="인트로"
      headerAction={(
        <View style={styles.toggle}>
          <AppText variant="caption" color={palette.textMuted}>모든 디자인</AppText>
          <Switch
            accessibilityLabel="모든 디자인의 인트로 사용"
            hitSlop={10}
            value={draft.enabled}
            trackColor={{ false: palette.cardBorder, true: palette.buttonPrimary }}
            thumbColor={palette.surface}
            onValueChange={enabled => onChange({ ...draft, enabled })}
          />
        </View>
      )}
    >
      <View style={styles.stack}>
        <View ref={tabs} collapsable={false} accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: palette.buttonSecondary }]}>
          {(['basic', 'video'] as const).map(group => {
            const selected = currentTab === group;
            const color = selected ? palette.surface : palette.text;
            const title = group === 'basic' ? '일반' : '동영상';
            return (
              <Pressable key={group} accessibilityRole="tab" accessibilityLabel={title}
                accessibilityState={{ selected }}
                onPress={() => {
                  setTab(group);
                  setPanel(group === 'basic' ? 'basic' : null);
                  showTabs();
                }}
                style={[styles.tab, selected && { backgroundColor: palette.buttonPrimary }]}>
                <AppText color={color} style={styles.strong}>{title}</AppText>
                {selected ? <Ionicons name="checkmark" size={16} color={color} /> : null}
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`적용 디자인, ${label}, 디자인 선택`}
          accessibilityState={{ expanded: panel === 'design' }}
          onPress={() => setPanel(panel === 'design' ? null : 'design')}
          style={[manageStyles.dropdownButton, styles.design, { borderColor: palette.cardBorder }]}
        >
          <AppText variant="caption" color={palette.textMuted}>연출 선택</AppText>
          <AppText style={styles.designLabel}>{label}에 적용</AppText>
          <Ionicons name={panel === 'design' ? 'chevron-up' : 'chevron-down'} color={palette.text} size={16} />
        </Pressable>
        {panel === 'design' ? (
          <InvitationThemeActionList
            selectOnly
            themes={WEDDING_INTRO_DESIGNS}
            currentTheme={design}
            busy={previewing !== null}
            onSelect={theme => {
              if (isWeddingIntroDesign(theme)) {
                setDesign(theme);
                setTab(null);
                onChangeDesign?.(theme);
                showTabs();
              }
              setPanel(null);
            }}
          />
        ) : null}
        {!draft.enabled ? (
          <AppText variant="caption" color={palette.textMuted}>모든 인트로가 꺼져 있어요. 미리보기는 가능합니다.</AppText>
        ) : video !== videoTab ? (
          <AppText variant="caption" color={palette.textMuted}>
            현재 선택 · {describeWeddingIntro(design, active)}
          </AppText>
        ) : null}
        {collapsed ? (
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`일반 인트로 선택, ${describeWeddingIntro(design, active)}`}
              accessibilityState={{ expanded: false }}
              style={[styles.choice, styles.basic, { backgroundColor: palette.surfaceMuted }]}
              onPress={() => {
                setPanel('basic');
                showTabs();
              }}
            >
              <AppText style={styles.fill}>{describeWeddingIntro(design, active)}</AppText>
              <Ionicons name="chevron-down" size={16} color={palette.text} />
            </Pressable>
            {previewButton(active, getWeddingIntroOption(design, active).label)}
          </View>
        ) : (
          <View accessibilityRole="radiogroup" accessibilityLabel={`${label} 인트로`} style={styles.stack}>
            {choices.map(choice => {
              const selected = draft.enabled && choice === active;
              const { opening, label: title, detail } = getWeddingIntroOption(design, choice);
              return (
                <View key={choice} style={[styles.row, styles.item, {
                  backgroundColor: selected ? palette.surfaceMuted : palette.surface,
                  borderColor: selected ? palette.buttonPrimary : palette.cardBorder,
                }]}>
                  <Pressable style={styles.choice} accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${title} ${detail}`.trim()} onPress={() => choose(choice)}>
                    <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={19} color={selected ? palette.buttonPrimary : palette.textMuted} />
                    {opening.kind === 'video' ? (
                      <View style={[styles.poster, narrow && styles.posterNarrow, { backgroundColor: palette.surfaceMuted }]}>
                        {failedPosters[choice] ? (
                          <Ionicons name="film-outline" color={palette.textMuted} size={20} />
                        ) : (
                          <Image source={{ uri: new URL(opening.poster, new URL(introAssetBaseUrl).origin).toString() }}
                            style={StyleSheet.absoluteFill} contentFit="cover" alt=""
                            onError={() => setFailedPosters(current => ({ ...current, [choice]: true }))} />
                        )}
                      </View>
                    ) : null}
                    <View style={styles.fill}>
                      <AppText style={styles.strong}>{title}</AppText>
                      {detail ? (
                        <AppText variant="caption" color={palette.textMuted}>
                          {detail}{selected ? ' · 선택됨' : ''}
                        </AppText>
                      ) : null}
                    </View>
                  </Pressable>
                  {previewButton(choice, title)}
                </View>
              );
            })}
          </View>
        )}
        {!videoTab && active === 'envelope-tap' ? (
          <AppText variant="caption">봉투를 누르면 곧바로 열립니다. 누르지 않아도 3초 안에 표지가 보입니다.</AppText>
        ) : null}
        {changedHere ? (
          <AppText variant="caption" color={palette.textMuted} accessibilityLiveRegion="polite">
            저장 전 · {label} {draft.enabled ? describeWeddingIntro(design, active) : '전체 꺼짐'}{'\n'}기존 설정 · {savedLabel}
          </AppText>
        ) : null}
        {changedElsewhere.length > 0 ? (
          <AppText variant="caption">함께 저장할 디자인 · {changedElsewhere.map(getInvitationThemeLabel).join(', ')}</AppText>
        ) : null}
        {draft.enabled && active !== 'auto' ? (
          <ActionButton fullWidth variant="secondary" onPress={() => choose('auto')}>추천값으로 되돌리기</ActionButton>
        ) : null}
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  strong: { fontWeight: '600' },
  stack: { gap: APP_SPACING.xs },
  toggle: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  tabs: { flexDirection: 'row', borderRadius: APP_BUTTON_RADIUS, padding: 3 },
  tab: {
    flex: 1, minHeight: APP_CONTROL_MIN_HEIGHT, borderRadius: APP_BUTTON_RADIUS - 2,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  design: { paddingVertical: 6, paddingHorizontal: APP_SPACING.sm },
  designLabel: { flex: 1, fontWeight: '600', textAlign: 'right' },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  item: { padding: 6, borderWidth: 1, borderRadius: APP_BUTTON_RADIUS },
  choice: { flex: 1, minHeight: APP_CONTROL_MIN_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 6 },
  basic: { paddingHorizontal: APP_SPACING.xs, borderRadius: APP_BUTTON_RADIUS },
  poster: { width: 38, height: 66, borderRadius: 5, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  posterNarrow: { width: 32, height: 54 },
  preview: {
    minHeight: APP_CONTROL_MIN_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 2, paddingHorizontal: 6, borderRadius: APP_BUTTON_RADIUS - 2,
  },
});
