import { View } from 'react-native';

import { ActionButton } from '../../../components/ActionButton';
import { manageStyles } from '../manageStyles';

type Props = {
  first: boolean;
  last: boolean;
  reviewing: boolean;
  finalLabel: string;
  busy: boolean;
  disabled: boolean;
  onBack: () => void;
  onNext: () => void;
  onFinish: () => void;
  onReturn: () => void;
};

export function EditorStepNavigation({
  first, last, reviewing, finalLabel, busy, disabled, onBack, onNext, onReturn, onFinish,
}: Props) {
  const showBack = !first && !reviewing;
  return (
    <View style={manageStyles.actionRow}>
      {showBack ? (
        <ActionButton variant="secondary" style={manageStyles.actionHalfButton}
          disabled={busy} onPress={onBack} accessibilityHint="저장 없이 이전 단계로 이동합니다.">
          이전
        </ActionButton>
      ) : null}
      <ActionButton
        fullWidth={!showBack}
        style={showBack ? manageStyles.actionHalfButton : undefined}
        labelStyle={{ width: '100%' }}
        loading={busy}
        disabled={disabled}
        accessibilityHint={reviewing ? '저장 없이 최종 확인으로 돌아갑니다.'
          : last ? undefined : '저장하고 다음 단계로 이동합니다.'}
        onPress={reviewing ? onReturn : last ? onFinish : onNext}
      >
        {reviewing ? '검토로 돌아가기' : last ? finalLabel : '저장 후 다음'}
      </ActionButton>
    </View>
  );
}
