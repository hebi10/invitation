import { View } from 'react-native';

import { Disclosure } from '../../../../components/Disclosure';
import { AppText } from '../../../../components/AppText';
import { TextField } from '../../../../components/TextField';
import { usePreferences } from '../../../../contexts/PreferencesContext';
import { manageStyles } from '../../manageStyles';
import type { ManageParentState, ManagePersonState } from '../../shared';

type PersonEditorCardProps = {
  role: 'groom' | 'bride';
  label: string;
  person: ManagePersonState;
  showNameField?: boolean;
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

export function PersonEditorCard({
  role,
  label,
  person,
  showNameField = true,
  onUpdatePersonField,
  onUpdateParentField,
}: PersonEditorCardProps) {
  const { palette } = usePreferences();
  const hasExistingParentInformation = [person.father, person.mother].some(
    (parent) => [parent.relation, parent.name, parent.phone].some((value) => value.trim().length > 0)
  );

  return (
    <View
      style={[
        manageStyles.personCard,
        { backgroundColor: palette.surface, borderColor: palette.cardBorder },
      ]}
    >
      <AppText variant="title" style={manageStyles.personCardTitle}>{label} 정보</AppText>
      {showNameField ? (
        <TextField
          label={`${label} 이름`}
          autoCorrect={false}
          value={person.name}
          onChangeText={(value) => onUpdatePersonField(role, 'name', value)}
          placeholder={`예: ${role === 'groom' ? '박신랑' : '김신부'}`}
        />
      ) : null}
      <View style={manageStyles.twoColumnRow}>
        <View style={manageStyles.halfField}>
          <TextField
            label="가족 내 호칭 (선택)"
            accessibilityLabel={`${label} 가족 내 호칭`}
            value={person.order}
            onChangeText={(value) => onUpdatePersonField(role, 'order', value)}
            placeholder={role === 'groom' ? '예: 장남' : '예: 장녀'}
          />
        </View>
        <View style={manageStyles.halfField}>
          <TextField
            label="연락처 (선택)"
            accessibilityLabel={`${label} 연락처`}
            value={person.phone}
            onChangeText={(value) => onUpdatePersonField(role, 'phone', value)}
            placeholder="예: 010-1234-5678"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="phone-pad"
          />
        </View>
      </View>

      <Disclosure title={`${label} 부모님 정보`}
        description={hasExistingParentInformation
          ? '입력한 혼주 정보가 있습니다.'
          : '연락처를 비워 두고 이름만 입력해도 됩니다.'}
        defaultExpanded={hasExistingParentInformation}
        expandWhenPopulated
      >
        {(['father', 'mother'] as const).map((parent) => {
          const title = parent === 'father' ? '아버지' : '어머니';
          return (
            <View key={parent} style={manageStyles.personGrid}>
              <AppText variant="caption" style={manageStyles.personSectionLabel}>{title} 정보</AppText>
              <View style={manageStyles.twoColumnRow}>
                <TextField
                  label="관계"
                  accessibilityLabel={`${label} ${title} 관계`}
                  value={person[parent].relation}
                  onChangeText={(value) => onUpdateParentField(role, parent, 'relation', value)}
                  placeholder={parent === 'father' ? '예: 부' : '예: 모'}
                  containerStyle={manageStyles.halfField}
                />
                <TextField
                  label="이름"
                  accessibilityLabel={`${label} ${title} 이름`}
                  value={person[parent].name}
                  onChangeText={(value) => onUpdateParentField(role, parent, 'name', value)}
                  placeholder={parent === 'father' ? '예: 박상우' : '예: 이영희'}
                  autoCorrect={false}
                  containerStyle={manageStyles.halfField}
                />
              </View>
              <TextField
                label="연락처 (선택)"
                accessibilityLabel={`${label} ${title} 연락처`}
                value={person[parent].phone}
                onChangeText={(value) => onUpdateParentField(role, parent, 'phone', value)}
                placeholder="예: 010-1234-5678"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="phone-pad"
              />
            </View>
          );
        })}
      </Disclosure>
    </View>
  );
}
