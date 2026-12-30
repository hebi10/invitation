import { ActionButton } from '../../../components/ActionButton';
import { TextField } from '../../../components/TextField';
import type { ManageFormState, ManageStringFieldKey } from '../shared';
import { WeddingDateTimeFields } from './WeddingDateTimeFields';

type OnboardingStepContentProps = {
  stepIndex: number;
  form: ManageFormState;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
  onUpdatePersonName: (role: 'groom' | 'bride', value: string) => void;
  onSetPublished: (published: boolean) => void;
};

export function OnboardingStepContent({
  stepIndex,
  form,
  onUpdateField,
  onUpdatePersonName,
  onSetPublished,
}: OnboardingStepContentProps) {
  switch (stepIndex) {
    case 0:
      return (
        <>
          <TextField
            label="신랑 이름 (필수)"
            value={form.groom.name}
            onChangeText={(value) => onUpdatePersonName('groom', value)}
            placeholder="예: 박준호"
          />
          <TextField
            label="신부 이름 (필수)"
            value={form.bride.name}
            onChangeText={(value) => onUpdatePersonName('bride', value)}
            placeholder="예: 김소민"
          />
          <TextField
            label="청첩장 제목"
            value={form.displayName}
            onChangeText={(value) => onUpdateField('displayName', value)}
            placeholder="예: 박준호 김소민 결혼합니다"
            helperText={form.weddingIntro !== undefined ? '비워 두면 두 분의 이름으로 제목이 자동 입력됩니다.' : undefined}
          />
          <TextField
            label="소개 글 (선택)"
            value={form.description}
            onChangeText={(value) => onUpdateField('description', value)}
            placeholder="공유 링크에 사용할 수 있는 소개 글"
            multiline
          />
        </>
      );
    case 1:
      return (
        <>
          <WeddingDateTimeFields form={form} onUpdateField={onUpdateField} />
          <TextField
            label="예식장 이름 (공개 필수)"
            value={form.venue}
            onChangeText={(value) => onUpdateField('venue', value)}
            placeholder="예: 소풍컨벤션 서울"
          />
          <TextField
            label="도로명·지번 주소 (공개 필수)"
            value={form.ceremonyAddress}
            onChangeText={(value) => onUpdateField('ceremonyAddress', value)}
            placeholder="예: 서울시 강남구 ..."
            multiline
          />
          <TextField
            label="예식장 연락처"
            value={form.ceremonyContact}
            onChangeText={(value) => onUpdateField('ceremonyContact', value)}
            placeholder="예: 02-1234-5678"
            keyboardType="phone-pad"
            autoCapitalize="none"
          />
        </>
      );
    default:
      return (
        <>
          <TextField
            label="인사말"
            value={form.greetingMessage}
            onChangeText={(value) => onUpdateField('greetingMessage', value)}
            placeholder="하객분들께 전할 인사말을 입력해 주세요"
            helperText={form.weddingIntro !== undefined ? '비워 두면 격식형 예시 문구가 자동 입력됩니다.' : undefined}
            multiline
          />
          <ActionButton
            variant={form.published ? 'primary' : 'secondary'}
            onPress={() => onSetPublished(!form.published)}
            fullWidth
          >
            {form.published ? '생성 후 공개' : '생성 후 비공개 유지'}
          </ActionButton>
        </>
      );
  }
}
