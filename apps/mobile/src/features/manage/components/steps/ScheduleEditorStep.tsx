import { useRef } from 'react';
import { View, type TextInput } from 'react-native';

import type { ReviewTarget } from '../../editorReadiness';
import { Disclosure } from '../../../../components/Disclosure';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type { ManageFormState, ManageStringFieldKey } from '../../shared';
import { manageStyles } from '../../manageStyles';
import { WeddingDateTimeFields } from '../WeddingDateTimeFields';

type ScheduleEditorStepProps = {
  reviewTarget?: ReviewTarget;
  form: ManageFormState;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
};

export function ScheduleEditorStep({
  form, reviewTarget,
  onUpdateField,
}: ScheduleEditorStepProps) {
  const hallInput = useRef<TextInput>(null);
  const venueInput = useRef<TextInput>(null);
  const receptionPlace = useRef<TextInput>(null);
  const extras = [
    form.ceremonyTimeNote.trim() && '입장 안내',
    (form.receptionTime.trim() || form.receptionLocation.trim()) && '피로연',
  ].filter(Boolean).join(' · ');

  return (
    <>
      <SectionCard title="예식 날짜와 시간" description="한국 시간 기준으로 선택해 주세요." compact>
        <WeddingDateTimeFields form={form} onUpdateField={onUpdateField} nextInput={() => venueInput.current?.focus()} />
      </SectionCard>
      <SectionCard title="예식 장소" description="도로명 주소는 ‘오시는 길’에서 입력해 주세요." compact>
        <TextField
          label={form.weddingIntro !== undefined ? '예식장 이름 (공개 필수)' : '예식장 이름'}
          value={form.venue}
          inputRef={venueInput}
          autoFocus={reviewTarget === 'venue'}
          nextInput={() => hallInput.current?.focus()}
          onChangeText={(value) => onUpdateField('venue', value)}
          placeholder="예: 소풍컨벤션 서울"
        />
        <TextField
          label="층·홀 이름 (선택)"
          inputRef={hallInput}
          value={form.ceremonyLocation}
          onChangeText={(value) => onUpdateField('ceremonyLocation', value)}
          placeholder="예: 3층 그랜드홀"
        />
      </SectionCard>
      <Disclosure
        title="입장 시간·피로연 안내 (선택)"
        description={extras ? extras + ' 입력됨' : undefined}
      >
        <TextField
          label="별도 시간 안내 문구 (선택)"
          value={form.ceremonyTimeNote}
          onChangeText={(value) => onUpdateField('ceremonyTimeNote', value)}
          placeholder="예: 예식 30분 전부터 입장하실 수 있습니다."
        />
        <View style={manageStyles.twoColumnRow}>
          <View style={manageStyles.halfField}>
            <TextField
              label="피로연 시간"
              value={form.receptionTime}
              nextInput={() => receptionPlace.current?.focus()}
              onChangeText={(value) => onUpdateField('receptionTime', value)}
              placeholder="예: 오후 4시 30분"
            />
          </View>
          <View style={manageStyles.halfField}>
            <TextField
              label="피로연 장소"
              inputRef={receptionPlace}
              value={form.receptionLocation}
              onChangeText={(value) => onUpdateField('receptionLocation', value)}
              placeholder="예: 1층 연회장"
            />
          </View>
        </View>
      </Disclosure>
    </>
  );
}
