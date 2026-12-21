import { useContext, useRef } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ActionButton } from '../../../../components/ActionButton';
import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { EditorScrollContext } from '../../../../components/manage/InvitationEditorWorkspace';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type { ManageFieldUpdater, ManageFormState } from '../../shared';
import { AccountRowsEditor, useRowsDisclosure, type EditorRowError } from '../DelimitedRowsEditor';

type GreetingEditorStepProps = {
  form: ManageFormState;
  rowError?: EditorRowError;
  onUpdateField: ManageFieldUpdater;
};

export function GreetingEditorStep({ form, rowError, onUpdateField }: GreetingEditorStepProps) {
  const { width } = useWindowDimensions();
  // Match the simple invitation's page width and horizontal gutters in WeddingBase.module.css.
  const gutter = Math.min(24, Math.max(18, width * 0.052));
  const previewWidth = Math.min(width, 430) - gutter * 2;
  const message = form.greetingMessage.replace(/<br\s*\/?>/gi, '\n').trim();
  const author = form.greetingAuthor.trim();
  const isWedding = form.weddingIntro !== undefined;
  const reveal = useContext(EditorScrollContext);
  const accountSection = useRef<View>(null);
  const accounts = useRowsDisclosure(
    isWedding || Boolean(form.giftMessage.trim() || form.groomAccounts.length || form.brideAccounts.length),
    rowError?.field === 'groomAccounts' || rowError?.field === 'brideAccounts' ? rowError : undefined
  );
  const showAccounts = () => {
    Keyboard.dismiss();
    accounts.onExpandedChange(true);
    requestAnimationFrame(() => {
      if (accountSection.current) reveal?.(accountSection.current);
    });
  };

  return (
    <>
      <SectionCard title="하객에게 전할 인사말" compact
        headerAction={isWedding && reveal ? (
          <ActionButton variant="secondary" onPress={showAccounts} accessibilityHint="축의금 계좌 입력란으로 이동합니다">
            계좌번호 입력
          </ActionButton>
        ) : undefined}
      >
        <TextField
          label="인사말"
          value={form.greetingMessage}
          onChangeText={(value) => onUpdateField('greetingMessage', value)}
          placeholder="하객분들께 전하고 싶은 인사말을 입력해 주세요"
          helperText="원하는 곳에서 줄을 바꾸면 아래에 바로 반영됩니다."
          multiline
        />
        <TextField
          label="인사말 서명 (선택)"
          value={form.greetingAuthor}
          onChangeText={(value) => onUpdateField('greetingAuthor', value)}
          placeholder="예: 신랑 박준호 신부 김소민"
        />
      </SectionCard>

      {message || author ? (
        <View style={[styles.preview, { width: previewWidth }]}>
          <AppText variant="caption" accessibilityRole="header" style={styles.center}>
            기본형 줄바꿈 미리보기
          </AppText>
          {message ? <AppText style={styles.message}>{message}</AppText> : null}
          {author ? <AppText variant="muted" style={styles.center}>{author}</AppText> : null}
        </View>
      ) : null}

      <View ref={accountSection} collapsable={false}>
        <Disclosure
          title="축의금·계좌 정보 (선택)"
          description="하객에게 공개할 계좌만 입력해 주세요."
          {...accounts}
        >
          <AccountRowsEditor label="신랑측 계좌" showFirstRow={isWedding}
            error={rowError?.field === 'groomAccounts' ? rowError : undefined}
            value={form.groomAccounts} onChange={value => onUpdateField('groomAccounts', value)} />
          <AccountRowsEditor label="신부측 계좌" showFirstRow={isWedding}
            error={rowError?.field === 'brideAccounts' ? rowError : undefined}
            value={form.brideAccounts} onChange={value => onUpdateField('brideAccounts', value)} />
          <TextField
            label="축의금 안내 문구 (선택)"
            value={form.giftMessage}
            onChangeText={(value) => onUpdateField('giftMessage', value)}
            placeholder="계좌 앞에 보여줄 안내 문구를 입력해 주세요"
            multiline
          />
        </Disclosure>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { maxWidth: '100%', alignSelf: 'center', gap: 16, paddingVertical: 16 },
  center: { textAlign: 'center' },
  message: { textAlign: 'center', fontSize: 15, lineHeight: 28.5 },
});
