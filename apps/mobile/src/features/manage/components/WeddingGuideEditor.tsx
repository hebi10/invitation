import { useState } from 'react';
import { guideEditor, type GuideRow } from '../../../../../../src/contracts/weddingGuide';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { Disclosure } from '../../../components/Disclosure';
import { TextField } from '../../../components/TextField';
import type { ManageFieldUpdater, ManageFormState } from '../shared';
import { groupVenue, type NoteKind } from '../weddingGuideFields';
import { GuideRowsEditor, useRowsDisclosure, type EditorRowError } from './DelimitedRowsEditor';
import { GuideChoiceField } from './GuideChoiceField';

type Props = {
  form: Pick<ManageFormState, 'venueGuide' | 'wreathGuide'>;
  onUpdateField: ManageFieldUpdater;
  onPreviewDraft?: () => void;
  rowError?: EditorRowError;
};

type Slot = ReturnType<typeof guideEditor>['fixed'][number];

function field(slot: Slot, column: number, label?: string) {
  if (slot.blocked) return null;
  const spec = slot.fields[column];
  return <TextField key={spec.label} label={label ?? spec.label} accessibilityLabel={spec.label}
    value={slot.values[column]} placeholder={spec.example} multiline={spec.multiline}
    autoCorrect={false} onChangeText={text => slot.setField(column, text)} />;
}

function localError(error: EditorRowError | undefined, indices: number[]) {
  if (!error) return;
  const row = indices.indexOf(error.row);
  if (row >= 0) return { ...error, row };
}

// Offer the existing editable format only on request, with the original alongside it.
function GuideFormatReview({ proposal }: { proposal: ReturnType<typeof guideEditor>['proposals'][number] }) {
  const [review, setReview] = useState<GuideRow | null>(null);
  const { before, after } = proposal;
  if (review !== before) {
    return <ActionButton variant="secondary" onPress={() => setReview(before)}>
      {before.title + ' 항목별 입력으로 전환'}
    </ActionButton>;
  }
  return <>
    <AppText>현재 · {before.title}{'\n'}{before.content}</AppText>
    <AppText>전환 후 · {after.title}{'\n'}{after.content}</AppText>
    <ActionButton onPress={proposal.apply}>항목별 입력 적용</ActionButton>
    <ActionButton variant="secondary" onPress={() => setReview(null)}>취소</ActionButton>
  </>;
}

export function WeddingGuideEditor({ form, onUpdateField, onPreviewDraft, rowError }: Props) {
  const [venueTitles, setVenueTitles] = useState<string[]>([]);
  const [wreathTitles, setWreathTitles] = useState<string[]>([]);
  const [editing, setEditing] = useState(new Map<GuideRow, NoteKind>());
  const venue = guideEditor('venueGuide', form.venueGuide, venueTitles, setVenueTitles,
    rows => onUpdateField('venueGuide', rows));
  const wreath = guideEditor('wreathGuide', form.wreathGuide, wreathTitles, setWreathTitles,
    rows => onUpdateField('wreathGuide', rows));
  const [parking, lot, ticket, address] = venue.fixed;
  const [message] = wreath.fixed;
  const groups = groupVenue(venue, editing, setEditing);
  const { other, transit, routes, remaining } = groups;
  const venueError = rowError?.field === 'venueGuide' ? rowError : undefined;
  const parkingError = localError(venueError, groups.parking.indices);
  const transitError = localError(venueError, transit.indices);
  const wreathError = localError(rowError?.field === 'wreathGuide' ? rowError : undefined, wreath.indices);
  const parkingPanel = useRowsDisclosure(false, parkingError);
  const transitPanel = useRowsDisclosure(false, transitError);
  const wreathPanel = useRowsDisclosure(false, wreathError);
  const hasLot = lot.index >= 0 || address.index >= 0;
  const lotPanel = useRowsDisclosure(hasLot);
  const duration = ticket.values[0].trim();
  const parkingSummary = [
    duration && (/^(?:\d+시간\s*)?(?:\d+분)?$/.test(duration) ? '무료 ' + duration : '무료 시간 입력됨'),
    hasLot && '외부 주차장 1곳',
    ticket.values[1].trim() && '등록 방법',
    parking.index >= 0 && '주차 방법',
    groups.parking.value.length > 0 && '기존 안내 ' + groups.parking.value.length + '건',
  ].filter(Boolean).join(' · ');
  const transitSummary = [
    ...routes.map(route => route?.row && route.title),
    transit.value.length > 0 && '기존 안내 ' + transit.value.length + '건',
  ].filter(Boolean).join(' · ');
  const wreathSummary = [
    message.index >= 0 && '화환 문구 입력됨',
    wreath.free.length > 0 && '직접 입력 ' + wreath.free.length + '건',
  ].filter(Boolean).join(' · ');

  return <>
    <AppText variant="cardTitle" accessibilityRole="header">교통·방문 안내 (선택)</AppText>
    <Disclosure title="주차 안내" {...parkingPanel}
      description={parkingPanel.expanded ? undefined : parkingSummary || '주차 방법, 무료 시간, 외부 주차장'}>
      {field(parking, 0, '주차 안내 문구')}
      {groups.parking.value.length ? (
        <GuideRowsEditor label="기존 주차 안내" limit={0} error={parkingError}
          value={groups.parking.value} onChange={groups.parking.onChange} />
      ) : null}
      {venue.proposals.filter(p => groups.parking.indices.includes(p.index)).map(p => (
        <GuideFormatReview key={p.index} proposal={p} />
      ))}
      {!ticket.blocked ? (
        <GuideChoiceField kind="duration" label="무료 주차 시간" value={ticket.values[0]}
          onChange={text => ticket.setField(0, text)} />
      ) : null}
      {field(ticket, 1, '주차 등록 방법')}
      {!lot.blocked || !address.blocked ? (
        <Disclosure title={hasLot ? '외부 주차장 안내' : '외부 주차장 안내 추가'} {...lotPanel}
          description={hasLot && !lotPanel.expanded ? '입력됨 · 열어서 수정' : undefined}>
          {field(lot, 0)}
          {field(address, 0)}
          {field(lot, 1)}
          {field(lot, 2)}
          {field(lot, 3)}
        </Disclosure>
      ) : null}
    </Disclosure>

    <Disclosure title="대중교통 안내" {...transitPanel}
      description={transitPanel.expanded ? undefined : transitSummary || '지하철, 버스'}>
      {routes.map(route => route ? (
        <TextField key={route.title} label={route.title} accessibilityLabel={route.title}
          placeholder={route.example} value={route.row?.content ?? ''} multiline
          autoCorrect={false} onChangeText={route.change} />
      ) : null)}
      {transit.value.length ? (
        <GuideRowsEditor label="기존 교통 안내" limit={0} error={transitError}
          value={transit.value} onChange={transit.onChange} />
      ) : null}
      {!remaining ? <AppText variant="muted">직접 입력한 안내와 대중교통은 합쳐서 3개까지 추가할 수 있습니다. 기존 안내는 그대로 유지됩니다.</AppText> : null}
    </Disclosure>

    <Disclosure title="화환 안내" {...wreathPanel}
      description={wreathPanel.expanded ? undefined : wreathSummary || '화환 수령 여부와 안내 문구'}>
      {!message.blocked ? (
        <GuideChoiceField kind="wreath" label="화환 접수 안내" value={message.values[0]}
          onChange={text => message.setField(0, text)} />
      ) : null}
      {wreath.free.length ? (
        <GuideRowsEditor label="기타 화환 안내" value={wreath.free} error={wreathError}
          examples={['예: 배송 장소', '예: 1층 접수대']} onChange={wreath.updateFree} />
      ) : (
        <ActionButton variant="secondary" onPress={() => wreath.updateFree([{ title: '', content: '' }])}>
          기타 화환 안내 추가
        </ActionButton>
      )}
      {wreath.proposals.map(p => <GuideFormatReview key={p.index} proposal={p} />)}
    </Disclosure>

    {other.value.length ? (
      <GuideRowsEditor label="기타 안내" value={other.value} onChange={other.onChange}
        limit={remaining ? other.value.length + remaining : 0}
        examples={['예: 셔틀 승차장', '예: 1번 출구 앞에서 매시 정각 출발']}
        error={localError(venueError, other.indices)} />
    ) : remaining ? (
      <ActionButton variant="secondary" onPress={() => other.onChange([{ title: '', content: '' }])}>
        기타 안내 추가
      </ActionButton>
    ) : null}
    {onPreviewDraft ? <ActionButton variant="secondary" onPress={onPreviewDraft}>청첩장 미리보기</ActionButton> : null}
  </>;
}
