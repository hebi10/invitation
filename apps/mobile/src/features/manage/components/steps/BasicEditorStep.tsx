import { useRef } from 'react';
import { View, type TextInput } from 'react-native';

import { automaticWeddingCopy } from '../../editorReadiness';
import { useVisualPreferences } from '../../../../contexts/PreferencesContext';
import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type {
  ManageFormState,
  ManageParentState,
  ManagePersonState,
  ManageStringFieldKey,
} from '../../shared';
import { manageStyles } from '../../manageStyles';
import { PersonEditorCard } from './PersonEditorCard';

type BasicEditorStepProps = {
  form: ManageFormState;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
  onUpdatePersonField: (
    role: 'groom' | 'bride',
    field: 'name' | 'order' | 'phone',
    value: string
  ) => void;
  onUpdateParentField: (
    role: 'groom' | 'bride',
    parent: 'father' | 'mother',
    field: keyof ManageParentState,
    value: string
  ) => void;
};

export function BasicEditorStep({
  form,
  onUpdateField,
  onUpdatePersonField,
  onUpdateParentField,
}: BasicEditorStepProps) {
  const { palette } = useVisualPreferences();
  const automatic = automaticWeddingCopy(form);
  const brideInput = useRef<TextInput>(null);
  const hasExistingFamilyInformation = ([form.groom, form.bride] as ManagePersonState[])
    .some((person) => [
      person.order, person.phone,
      person.father.relation, person.father.name, person.father.phone,
      person.mother.relation, person.mother.name, person.mother.phone,
    ].some((value) => value.trim().length > 0));

  return (
    <>
      <SectionCard title="두 분의 이름" compact>
        <View style={manageStyles.twoColumnRow}>
          <TextField
            label="신랑 이름 (필수)"
            value={form.weddingIntro !== undefined && form.groom.name === '신랑 입력 전' ? '' : form.groom.name}
            onChangeText={(value) => onUpdatePersonField('groom', 'name', value)}
            placeholder="예: 김도윤"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => brideInput.current?.focus()}
            containerStyle={manageStyles.halfField}
          />
          <TextField
            label="신부 이름 (필수)"
            value={form.weddingIntro !== undefined && form.bride.name === '신부 입력 전' ? '' : form.bride.name}
            onChangeText={(value) => onUpdatePersonField('bride', 'name', value)}
            placeholder="예: 이서연"
            inputRef={brideInput}
            autoCorrect={false}
            containerStyle={manageStyles.halfField}
          />
        </View>
        <View style={{ gap: 4 }}>
          <TextField
            label="청첩장 제목"
            labelVariant="cardTitle"
            value={form.weddingIntro !== undefined && form.displayName === '신랑 입력 전 · 신부 입력 전' ? '' : form.displayName}
            onChangeText={(value) => onUpdateField('displayName', value)}
            placeholder="예: 김도윤 · 이서연 결혼합니다"
            helperText={automatic.displayName
              ? '이름을 바꾸면 제목도 바뀝니다.'
              : '직접 입력한 제목은 이름을 바꿔도 유지됩니다.'}
          />
          {automatic.displayName ? (
            <AppText variant="caption" color={palette.accent}
              style={{ position: 'absolute', right: 0, top: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: palette.accentSoft }}>
              자동
            </AppText>
          ) : null}
        </View>
      </SectionCard>
      <Disclosure
        title="청첩장 소개 (선택)"
        description="기본 표지에는 소개 글이 표시되지 않습니다. 하객에게 전할 문구는 인사말에 적어 주세요."
      >
        <TextField
          label="한 줄 소개"
          value={form.subtitle}
          onChangeText={(value) => onUpdateField('subtitle', value)}
          placeholder="예: 소중한 분들을 초대합니다"
        />
        <TextField
          label={automatic.description ? '소개 글 (선택) · 자동' : '소개 글 (선택)'}
          value={form.description}
          onChangeText={(value) => onUpdateField('description', value)}
          placeholder="청첩장에 대한 설명을 입력해 주세요"
          multiline
        />
      </Disclosure>
      <Disclosure
        title="연락처·가족 정보 (선택)"
        description={hasExistingFamilyInformation
          ? '입력된 연락처·가족 정보가 있습니다.'
          : '두 분의 연락처와 혼주 정보를 추가할 수 있습니다.'}
        defaultExpanded={hasExistingFamilyInformation}
        expandWhenPopulated
      >
        <AppText>
          번호를 입력하면 청첩장을 보는 분이 전화하거나 문자를 보낼 수 있습니다. 공개할 연락처만 입력해 주세요.
        </AppText>
        <View style={manageStyles.personGrid}>
          <PersonEditorCard
            role="groom"
            label="신랑"
            person={form.groom}
            showNameField={false}
            onUpdatePersonField={onUpdatePersonField}
            onUpdateParentField={onUpdateParentField}
          />
          <PersonEditorCard
            role="bride"
            label="신부"
            person={form.bride}
            showNameField={false}
            onUpdatePersonField={onUpdatePersonField}
            onUpdateParentField={onUpdateParentField}
          />
        </View>
      </Disclosure>
    </>
  );
}
