import { useRef } from 'react';
import { useWindowDimensions, View, type TextInput } from 'react-native';

import { invalidFamilyPhone } from '../../../../../../../src/contracts/weddingContact';
import { automaticWeddingCopy, type ReviewTarget } from '../../editorReadiness';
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

function familyCount(person: ManagePersonState) {
  const parents = [person.father, person.mother].filter(parent =>
    [parent.relation, parent.name, parent.phone].some(value => value.trim())
  );
  return parents.length + Number(Boolean(person.phone.trim() || person.order.trim()));
}

type BasicEditorStepProps = {
  reviewTarget?: ReviewTarget;
  focusContact?: boolean;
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
  form, reviewTarget, focusContact,
  onUpdateField,
  onUpdatePersonField,
  onUpdateParentField,
}: BasicEditorStepProps) {
  const { palette, fontScale } = useVisualPreferences();
  const { width } = useWindowDimensions();
  const stacked = width < 360 || (width < 390 && fontScale > 1);
  const automatic = automaticWeddingCopy(form);
  const brideInput = useRef<TextInput>(null);
  const titleInput = useRef<TextInput>(null);
  const invalidLabel = focusContact ? invalidFamilyPhone(form) : null;
  const invalidContact = Boolean(invalidLabel);
  const groomCount = familyCount(form.groom);
  const brideCount = familyCount(form.bride);
  const missingBride = !form.bride.name.trim() || form.bride.name === '신부 입력 전';
  const missingGroom = !form.groom.name.trim() || form.groom.name === '신랑 입력 전';

  return (
    <>
      <SectionCard title="두 분의 이름" compact>
        <View style={stacked ? { gap: 12 } : manageStyles.twoColumnRow}>
          <TextField
            label="신랑 이름 (필수)"
            value={form.weddingIntro !== undefined && form.groom.name === '신랑 입력 전' ? '' : form.groom.name}
            onChangeText={(value) => onUpdatePersonField('groom', 'name', value)}
            placeholder="예: 김도윤"
            autoCorrect={false}
            autoFocus={reviewTarget === 'names' && (missingGroom || !missingBride) && !invalidContact}
            nextInput={() => brideInput.current?.focus()}
            containerStyle={stacked ? undefined : manageStyles.halfField}
          />
          <TextField
            label="신부 이름 (필수)"
            value={form.weddingIntro !== undefined && form.bride.name === '신부 입력 전' ? '' : form.bride.name}
            onChangeText={(value) => onUpdatePersonField('bride', 'name', value)}
            placeholder="예: 이서연"
            inputRef={brideInput}
            autoFocus={reviewTarget === 'names' && !missingGroom && missingBride && !invalidContact}
            nextInput={() => titleInput.current?.focus()}
            autoCorrect={false}
            containerStyle={stacked ? undefined : manageStyles.halfField}
          />
        </View>
        <View style={{ gap: 4 }}>
          <TextField
            label="청첩장 제목"
            inputRef={titleInput}
            labelVariant="cardTitle"
            value={form.weddingIntro !== undefined && form.displayName === '신랑 입력 전 · 신부 입력 전' ? '' : form.displayName}
            onChangeText={(value) => onUpdateField('displayName', value)}
            placeholder="예: 김도윤 · 이서연 결혼합니다"
            helperText={automatic.displayName
              ? '비워 두면 두 분의 이름으로 제목이 자동 입력됩니다.'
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
        description={form.subtitle.trim() || (!automatic.description && form.description.trim()) ? '소개 입력됨' : undefined}
      >
        <AppText variant="caption" color={palette.textMuted}>기본 표지에는 소개 글이 표시되지 않습니다. 하객에게 전할 문구는 인사말에 적어 주세요.</AppText>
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
        description={groomCount || brideCount ? '신랑측 ' + groomCount + '명 · 신부측 ' + brideCount + '명' : undefined}
        defaultExpanded={invalidContact}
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
            invalidLabel={invalidLabel}
            onUpdatePersonField={onUpdatePersonField}
            onUpdateParentField={onUpdateParentField}
          />
          <PersonEditorCard
            role="bride"
            label="신부"
            person={form.bride}
            showNameField={false}
            invalidLabel={invalidLabel}
            onUpdatePersonField={onUpdatePersonField}
            onUpdateParentField={onUpdateParentField}
          />
        </View>
      </Disclosure>
    </>
  );
}
