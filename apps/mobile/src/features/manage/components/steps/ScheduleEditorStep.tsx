import { View } from 'react-native';

import { AppText } from '../../../../components/AppText';
import { Disclosure } from '../../../../components/Disclosure';
import { SectionCard } from '../../../../components/SectionCard';
import { TextField } from '../../../../components/TextField';
import type { ManageFormState, ManageStringFieldKey } from '../../shared';
import { manageStyles } from '../../manageStyles';
import { WeddingDateTimeFields } from '../WeddingDateTimeFields';

type ScheduleEditorStepProps = {
  form: ManageFormState;
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
};

export function ScheduleEditorStep({
  form,
  onUpdateField,
}: ScheduleEditorStepProps) {
  const venue = [form.venue.trim(), form.ceremonyLocation.trim()].filter(Boolean).join(' · ');

  return (
    <>
      <SectionCard title="예식 날짜와 시간" description="한국 시간 기준으로 선택해 주세요." compact>
        <WeddingDateTimeFields form={form} onUpdateField={onUpdateField} />
        <TextField
          label="별도 시간 안내 문구 (선택)"
          value={form.ceremonyTimeNote}
          onChangeText={(value) => onUpdateField('ceremonyTimeNote', value)}
          placeholder="예: 예식 30분 전부터 입장하실 수 있습니다."
        />
      </SectionCard>
      <SectionCard title="예식 장소" description="도로명 주소는 ‘오시는 길’에서 입력해 주세요." compact>
        <TextField
          label={form.weddingIntro !== undefined ? '예식장 이름 (공개 필수)' : '예식장 이름'}
          value={form.venue}
          onChangeText={(value) => onUpdateField('venue', value)}
          placeholder="예: 소풍컨벤션 서울"
        />
        <TextField
          label="층·홀 이름 (선택)"
          value={form.ceremonyLocation}
          onChangeText={(value) => onUpdateField('ceremonyLocation', value)}
          placeholder="예: 3층 그랜드홀"
        />
        {venue ? <AppText variant="muted">{venue}</AppText> : null}
      </SectionCard>
      <Disclosure
        title="피로연 안내 (선택)"
        description="식사·피로연이 별도로 진행될 때만 입력해 주세요."
        defaultExpanded={Boolean(form.receptionTime.trim() || form.receptionLocation.trim())}
        expandWhenPopulated
      >
        <View style={manageStyles.twoColumnRow}>
          <View style={manageStyles.halfField}>
            <TextField
              label="피로연 시간"
              value={form.receptionTime}
              onChangeText={(value) => onUpdateField('receptionTime', value)}
              placeholder="예: 오후 4시 30분"
            />
          </View>
          <View style={manageStyles.halfField}>
            <TextField
              label="피로연 장소"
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
