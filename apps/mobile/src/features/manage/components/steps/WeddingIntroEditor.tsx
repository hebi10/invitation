import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { APP_SPACING } from '../../../../constants/uiTokens';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { getInvitationThemeLabel } from '../../../../lib/invitationThemes';
import {
  describeWeddingIntro,
  isWeddingIntroDesign,
  WEDDING_INTRO_DESIGNS,
  WEDDING_INTRO_LABELS,
  type WeddingIntroChoice,
  type WeddingIntroDesign,
  type WeddingIntroSettings,
} from '../../../../lib/weddingIntro';
import { manageStyles } from '../../manageStyles';
import { InvitationThemeActionList } from '../InvitationThemeActionList';

export type WeddingIntroEditorProps = {
  initialDesign: WeddingIntroDesign;
  onChangeDesign?: (design: WeddingIntroDesign) => void;
  draft?: WeddingIntroSettings | null;
  saved?: WeddingIntroSettings | null;
  onChange: (settings: WeddingIntroSettings) => void;
  onPreview: (design: WeddingIntroDesign, choice: WeddingIntroChoice) => Promise<void>;
};

export function WeddingIntroEditor({
  initialDesign, onChangeDesign, draft, saved, onChange, onPreview,
}: WeddingIntroEditorProps) {
  const { palette } = useVisualPreferences();
  const [design, setDesign] = useState(initialDesign);
  const [panel, setPanel] = useState<'design' | 'options' | null>(null);
  const [previewing, setPreviewing] = useState(false);
  if (!draft || !saved) {
    return (
      <Disclosure title="첫 화면 연출" description="앱 업데이트 필요">
        <AppText variant="muted">새 버전에서 저장한 연출입니다. 다른 내용을 저장해도 기존 연출은 유지됩니다.</AppText>
      </Disclosure>
    );
  }

  const changedHere = draft.enabled !== saved.enabled || draft.byDesign[design] !== saved.byDesign[design];
  const changedElsewhere = WEDDING_INTRO_DESIGNS.filter(key =>
    key !== design && draft.byDesign[key] !== saved.byDesign[key]
  );
  const changed = changedHere || changedElsewhere.length > 0;
  const label = getInvitationThemeLabel(design);
  const active = draft.enabled ? draft.byDesign[design] : 'none';
  const isEnvelope = active === 'envelope-auto' || active === 'envelope-tap';
  const current = describeWeddingIntro(design, active);
  const savedLabel = saved.enabled ? describeWeddingIntro(design, saved.byDesign[design]) : '사용 안 함';
  const summary = draft.enabled ? '디자인에 맞춤' : '사용 안 함';
  const choose = (choice: WeddingIntroChoice) => {
    if (draft.byDesign[design] === choice) return;
    onChange({ ...draft, byDesign: { ...draft.byDesign, [design]: choice } });
  };
  const preview = async () => {
    setPreviewing(true);
    try {
      await onPreview(design, active);
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <Disclosure title="첫 화면 연출" description={`${summary} · ${changed ? '저장 전' : '적용 중'}`}>
      <AppText variant="muted">
        {draft.enabled
          ? '공유한 디자인에 맞춰 첫 화면이 달라집니다.'
          : '모든 링크가 표지부터 열립니다. 다시 켜면 디자인별 설정이 복원됩니다.'}
      </AppText>
      <View style={styles.row}>
        {[true, false].map(enabled => (
          <ActionButton
            key={String(enabled)}
            style={styles.option}
            variant={draft.enabled === enabled ? 'primary' : 'secondary'}
            accessibilityState={{ selected: draft.enabled === enabled }}
            onPress={() => {
              if (draft.enabled !== enabled) onChange({ ...draft, enabled });
              setPanel(null);
            }}
          >
            {enabled ? '디자인에 맞춤' : '사용 안 함'}
          </ActionButton>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${current}, 디자인 선택`}
        accessibilityState={{ expanded: panel === 'design' }}
        onPress={() => setPanel(panel === 'design' ? null : 'design')}
        style={[manageStyles.dropdownButton, { backgroundColor: palette.buttonSecondary, borderColor: palette.buttonSecondary }]}
      >
        <View style={styles.summary}>
          <AppText variant="cardTitle">{label}</AppText>
          <AppText accessibilityLiveRegion="polite">{current}</AppText>
        </View>
        <Ionicons name={panel === 'design' ? 'chevron-up' : 'chevron-down'} color={palette.accent} size={18} />
      </Pressable>
      {panel === 'design' ? (
        <InvitationThemeActionList
          selectOnly
          themes={WEDDING_INTRO_DESIGNS}
          currentTheme={design}
          busy={previewing}
          onSelect={theme => {
            if (isWeddingIntroDesign(theme)) {
              setDesign(theme);
              onChangeDesign?.(theme);
            }
            setPanel(null);
          }}
        />
      ) : null}
      {changedHere ? (
        <AppText variant="muted" accessibilityLiveRegion="polite">
          마지막 저장값 · {label} · {savedLabel}
        </AppText>
      ) : null}
      {changedElsewhere.length > 0 ? (
        <AppText variant="muted">함께 저장할 디자인 · {changedElsewhere.map(getInvitationThemeLabel).join(', ')}</AppText>
      ) : null}
      <ActionButton fullWidth variant="secondary" loading={previewing} onPress={() => void preview()}>
        예시 정보로 미리보기
      </ActionButton>
      {draft.enabled ? (
        <>
          <ActionButton
            fullWidth
            variant="secondary"
            accessibilityState={{ expanded: panel === 'options' }}
            onPress={() => setPanel(panel === 'options' ? null : 'options')}
          >
            {panel === 'options' ? '디자인별 설정 접기' : '디자인별 설정'}
          </ActionButton>
          {panel === 'options' ? (
            <View style={styles.options}>
              <AppText variant="muted">{label} 링크에만 적용됩니다.</AppText>
              <View style={styles.row}>
                {(['auto', 'none', 'type', 'envelope-auto'] as const).map(choice => {
                  const selected = choice === 'envelope-auto' ? isEnvelope : active === choice;
                  return (
                    <ActionButton
                      key={choice}
                      style={styles.option}
                      variant={selected ? 'primary' : 'secondary'}
                      accessibilityState={{ selected }}
                      onPress={() => { if (!selected) choose(choice); }}
                    >
                      {choice === 'envelope-auto' ? '봉투 열기' : WEDDING_INTRO_LABELS[choice]}
                    </ActionButton>
                  );
                })}
              </View>
              {isEnvelope ? (
                <View style={styles.row}>
                  {(['envelope-auto', 'envelope-tap'] as const).map(choice => (
                    <ActionButton
                      key={choice}
                      style={styles.option}
                      variant={active === choice ? 'primary' : 'secondary'}
                      accessibilityLabel={WEDDING_INTRO_LABELS[choice]}
                      accessibilityState={{ selected: active === choice }}
                      onPress={() => choose(choice)}
                    >
                      {choice === 'envelope-auto' ? '자동' : '터치 우선'}
                    </ActionButton>
                  ))}
                </View>
              ) : null}
              {active === 'envelope-tap' ? (
                <AppText variant="muted">봉투를 누르면 곧바로 열립니다. 누르지 않아도 3초 안에 표지가 보입니다.</AppText>
              ) : null}
              <ActionButton variant="secondary" disabled={active === 'auto'} onPress={() => choose('auto')}>
                추천값으로 되돌리기
              </ActionButton>
            </View>
          ) : null}
        </>
      ) : null}
    </Disclosure>
  );
}

const styles = StyleSheet.create({
  summary: { flex: 1, gap: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: APP_SPACING.xs },
  option: { flexBasis: 120, flexGrow: 1, justifyContent: 'center', paddingHorizontal: APP_SPACING.xs },
  options: { gap: APP_SPACING.sm },
});
