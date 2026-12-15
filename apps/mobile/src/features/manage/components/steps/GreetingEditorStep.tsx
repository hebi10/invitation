import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type { ManageFormState, ManageStringFieldKey } from '../../shared';
import { DelimitedRowsEditor, useRowsDisclosure, type EditorRowError } from '../DelimitedRowsEditor';

type GreetingEditorStepProps = {
  form: ManageFormState;
  rowError?: EditorRowError;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
};

export function GreetingEditorStep({ form, rowError, onUpdateField }: GreetingEditorStepProps) {
  const { width } = useWindowDimensions();
  // Match the simple invitation's page width and horizontal gutters in WeddingBase.module.css.
  const gutter = Math.min(24, Math.max(18, width * 0.052));
  const previewWidth = Math.min(width, 430) - gutter * 2;
  const message = form.greetingMessage.replace(/<br\s*\/?>/gi, '\n').trim();
  const author = form.greetingAuthor.trim();
  const accounts = useRowsDisclosure(
    Boolean(form.giftMessage.trim() || form.groomAccountsText.trim() || form.brideAccountsText.trim()),
    rowError?.field === 'groomAccountsText' || rowError?.field === 'brideAccountsText' ? rowError : undefined
  );

  return (
    <>
      <SectionCard title="하객에게 전할 인사말" compact>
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

      <Disclosure
        title="축의금·계좌 정보 (선택)"
        description="하객에게 공개할 계좌만 입력해 주세요."
        {...accounts}
      >
        <TextField
          label="축의금 안내 문구"
          value={form.giftMessage}
          onChangeText={(value) => onUpdateField('giftMessage', value)}
          placeholder="예: 계좌번호 안내가 필요하신 분들을 위해 준비했습니다"
          multiline
        />
        <DelimitedRowsEditor label="신랑측 계좌" fields={['은행', '계좌번호', '예금주']}
          error={rowError?.field === 'groomAccountsText' ? rowError : undefined}
          value={form.groomAccountsText} onChange={value => onUpdateField('groomAccountsText', value)} />
        <DelimitedRowsEditor label="신부측 계좌" fields={['은행', '계좌번호', '예금주']}
          error={rowError?.field === 'brideAccountsText' ? rowError : undefined}
          value={form.brideAccountsText} onChange={value => onUpdateField('brideAccountsText', value)} />
      </Disclosure>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { maxWidth: '100%', alignSelf: 'center', gap: 16, paddingVertical: 16 },
  center: { textAlign: 'center' },
  message: { textAlign: 'center', fontSize: 15, lineHeight: 28.5 },
});
