import { resolveWeddingGreeting } from '@/contracts/weddingCopy';
import {
  DEFAULT_INVITATION_MUSIC_VOLUME,
  clampInvitationMusicVolume,
  findInvitationMusicTrackById,
  normalizeInvitationMusicSelection,
} from '@/lib/musicLibrary';
import { resolveInvitationFeatures } from '@/lib/invitationProducts';
import { getInvitationIntroPreset, parseInvitationIntroChoice } from '@/lib/invitationIntroCatalog';
import { normalizeWeddingIntroStyle, WEDDING_INTRO_OPTIONS } from '@/lib/weddingIntro';
import { describeWeddingIntro, getWeddingIntroSettings, WEDDING_INTRO_DESIGNS } from '@/lib/weddingIntroSettings';
import { PUBLIC_SITE_ORIGIN } from '@/lib/invitationMetadata';
import {
  getGeneralEventTheme,
  normalizeGeneralEventThemeKey,
} from '@/app/_components/generalEvent/generalEventThemes';
import {
  DEFAULT_BIRTHDAY_THEME,
  getBirthdayThemeLabel,
  normalizeBirthdayThemeKey,
} from '@/app/_components/birthday/birthdayThemes';
import type {
  InvitationPageSeed,
  InvitationThemeKey,
} from '@/types/invitationPage';

import styles from './page.module.css';
import {
  buildWeddingDateObject,
  composeDisplayName,
  formatDateLabel,
  formatTimeLabel,
  hasText,
  type StepValidation,
  type WizardStepDefinition,
  type WizardStepKey,
} from './pageWizardData';
import { getEventTypeDescription, getEventTypeLabel, getThemeLabel } from './pageWizardShared';

type WizardReviewItem = {
  step: WizardStepDefinition;
  validation: StepValidation;
};

interface PageWizardStepPreviewProps {
  stepKey: WizardStepKey;
  theme: InvitationThemeKey;
  slug: string;
  formState: InvitationPageSeed;
  published: boolean;
  reviewSummary?: WizardReviewItem[];
}

function getFilledGuideCount(
  items?: Array<{
    title: string;
    content: string;
  }>
) {
  return (items ?? []).filter((item) => hasText(item.title) || hasText(item.content)).length;
}

function getFilledAccountCount(
  accounts?: Array<{
    bank: string;
    accountNumber: string;
    accountHolder: string;
  }>
) {
  return (accounts ?? []).filter(
    (account) =>
      hasText(account.bank) || hasText(account.accountNumber) || hasText(account.accountHolder)
  ).length;
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.previewRow}>
      <span className={styles.previewLabel}>{label}</span>
      <span className={styles.previewValue}>{value}</span>
    </div>
  );
}

export default function PageWizardStepPreview({
  stepKey,
  theme,
  slug,
  formState,
  published,
  reviewSummary = [],
}: PageWizardStepPreviewProps) {
  const features = resolveInvitationFeatures(formState.productTier, formState.features);
  const weddingDate = buildWeddingDateObject(formState);
  const displayName =
    formState.displayName.trim() ||
    composeDisplayName(formState.couple.groom.name, formState.couple.bride.name);
  const subtitle = formState.pageData?.subtitle?.trim() || '표지 보조 문구를 아직 입력하지 않았습니다.';
  const venueName = formState.pageData?.venueName?.trim() || formState.venue.trim() || '예식장명을 입력해 주세요.';
  const venueAddress = formState.pageData?.ceremonyAddress?.trim() || '주소를 입력해 주세요.';
  const ceremonyTimeLabel =
    formState.pageData?.ceremony?.time?.trim() ||
    formState.pageData?.ceremonyTime?.trim() ||
    '시간 문구가 자동으로 들어갑니다.';
  const ceremonyLocationLabel =
    formState.pageData?.ceremony?.location?.trim() ||
    formState.pageData?.ceremonyAddress?.trim() ||
    '장소 문구를 아직 입력하지 않았습니다.';
  const receptionTimeLabel =
    formState.pageData?.reception?.time?.trim() || '피로연 시간이 입력되지 않았습니다.';
  const receptionLocationLabel =
    formState.pageData?.reception?.location?.trim() || '피로연 장소가 입력되지 않았습니다.';
  const isWedding = (formState.eventType ?? 'wedding') === 'wedding';
  const greetingMessage = isWedding
    ? resolveWeddingGreeting(formState.pageData?.greetingMessage)
    : formState.pageData?.greetingMessage?.trim() || '인사말을 아직 입력하지 않았습니다.';
  const coverImage = formState.metadata.images.wedding?.trim();
  const galleryImages = (formState.pageData?.galleryImages ?? []).filter((imageUrl) =>
    hasText(imageUrl)
  );
  const groomAccounts = getFilledAccountCount(formState.pageData?.giftInfo?.groomAccounts);
  const brideAccounts = getFilledAccountCount(formState.pageData?.giftInfo?.brideAccounts);
  const venueGuideCount = getFilledGuideCount(formState.pageData?.venueGuide);
  const wreathGuideCount = getFilledGuideCount(formState.pageData?.wreathGuide);
  const normalizedMusicSelection = normalizeInvitationMusicSelection({
    categoryId: formState.musicCategoryId,
    trackId: formState.musicTrackId,
    storagePath: formState.musicStoragePath,
  });
  const selectedMusicTrack =
    findInvitationMusicTrackById(normalizedMusicSelection.musicTrackId) ?? null;
  const musicVolume = clampInvitationMusicVolume(
    formState.musicVolume,
    DEFAULT_INVITATION_MUSIC_VOLUME
  );
  const invalidItems = reviewSummary.filter((item) => !item.validation.valid);
  const eventTypeLabel = getEventTypeLabel(formState.eventType ?? 'wedding');
  const eventTypeDescription = getEventTypeDescription(formState.eventType ?? 'wedding');
  const isBirthday = formState.eventType === 'birthday';
  const isFirstBirthday = formState.eventType === 'first-birthday';
  const isOpening = formState.eventType === 'opening';
  const isGeneralEvent = formState.eventType === 'general-event';
  const generalEventTheme = getGeneralEventTheme(
    normalizeGeneralEventThemeKey(formState.pageData?.generalEventTheme)
  );

  if (stepKey === 'eventType') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>선택한 이벤트 타입</h3>
          <span className={styles.previewCaption}>이 타입 기준으로 renderer, editor, wizard 구성이 이어집니다.</span>
        </div>
        <div className={styles.previewHeroCard}>
          <span className={styles.previewHeroLabel}>이벤트 타입</span>
          <strong className={styles.previewHeroTitle}>{eventTypeLabel}</strong>
          <p className={styles.previewHeroSubtitle}>{eventTypeDescription}</p>
        </div>
      </section>
    );
  }

  if (stepKey === 'theme') {
    const birthdayTheme = normalizeBirthdayThemeKey(
      formState.pageData?.birthdayTheme,
      DEFAULT_BIRTHDAY_THEME
    );

    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>선택한 디자인</h3>
          <div className={styles.previewPillRow}>
            <span className={styles.previewPill}>
              {isBirthday
                ? getBirthdayThemeLabel(birthdayTheme)
                : isGeneralEvent
                  ? generalEventTheme.label
                  : getThemeLabel(theme)}
            </span>
          </div>
        </div>
        <div className={styles.previewKeyList}>
          <PreviewRow label="갤러리" value={`최대 ${features.maxGalleryImages}장`} />
          <PreviewRow
            label="공유 방식"
            value={
              features.shareMode === 'none'
                ? '공유 버튼 미포함'
                : features.shareMode === 'card'
                  ? '카카오 카드형 공유'
                  : '카카오 링크형 공유'
            }
          />
          <PreviewRow
            label="캘린더 카운트다운"
            value={features.showCountdown ? '사용 가능' : '포함되지 않음'}
          />
          <PreviewRow
            label="방명록"
            value={features.showGuestbook ? '사용 가능' : '포함되지 않음'}
          />
        </div>
      </section>
    );
  }

  if (stepKey === 'slug') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>최종 주소 미리보기</h3>
          <span className={styles.previewCaption}>공개 후 이 주소로 접속합니다.</span>
        </div>
        <div className={styles.previewUrlCard}>
          <span className={styles.previewUrlValue}>{PUBLIC_SITE_ORIGIN}/{slug}</span>
        </div>
      </section>
    );
  }

  if (stepKey === 'basic') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>표지 요약</h3>
          <span className={styles.previewCaption}>첫 화면에 보이는 정보입니다.</span>
        </div>
        <div className={styles.previewHeroCard}>
          <span className={styles.previewHeroLabel}>표지 제목</span>
          <strong className={styles.previewHeroTitle}>{displayName}</strong>
          <p className={styles.previewHeroSubtitle}>{subtitle}</p>
          <div className={styles.previewPillRow}>
            {isGeneralEvent ? (
              <span className={styles.previewPill}>
                행사명 {formState.displayName.trim() || '미입력'}
              </span>
            ) : isFirstBirthday ? (
              <>
                <span className={styles.previewPill}>
                  아기 {formState.displayName.trim() || '미입력'}
                </span>
                <span className={styles.previewPill}>
                  부모 {formState.couple.groom.name.trim() || '아빠'} · {formState.couple.bride.name.trim() || '엄마'}
                </span>
              </>
            ) : isBirthday ? (
              <span className={styles.previewPill}>
                생일 주인공 {formState.couple.groom.name.trim() || '미입력'}
              </span>
            ) : isOpening ? (
              <span className={styles.previewPill}>
                상호명 {formState.displayName.trim() || formState.couple.groom.name.trim() || '미입력'}
              </span>
            ) : (
              <>
                <span className={styles.previewPill}>
                  신랑 {formState.couple.groom.name.trim() || '미입력'}
                </span>
                <span className={styles.previewPill}>
                  신부 {formState.couple.bride.name.trim() || '미입력'}
                </span>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (stepKey === 'schedule') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>
            {isGeneralEvent
              ? '행사 일시와 장소 요약'
              : isFirstBirthday
                ? '돌잔치 일정과 장소 요약'
              : isBirthday
              ? '파티 일정과 장소 요약'
              : isOpening
                ? '오픈 일정과 매장 위치 요약'
                : '예식 일정과 장소 요약'}
          </h3>
          <span className={styles.previewCaption}>날짜, 시간, 장소, 오시는 길이 함께 반영됩니다.</span>
        </div>
        <div className={styles.previewKeyList}>
          <PreviewRow
            label="일정 카드 문구"
            value={ceremonyTimeLabel}
          />
          {formState.pageData?.ceremonyTimeNote?.trim() ? (
            <PreviewRow label="시간 안내" value={formState.pageData.ceremonyTimeNote} />
          ) : null}
          <PreviewRow
            label={isGeneralEvent ? '행사 일시' : isFirstBirthday ? '돌잔치 일시' : isBirthday ? '파티 일시' : isOpening ? '오픈 일시' : '예식 일시'}
            value={
              weddingDate
                ? `${formatDateLabel(weddingDate)} ${formatTimeLabel(weddingDate)}`
                : '날짜와 시간을 입력해 주세요.'
            }
          />
          <PreviewRow label={isGeneralEvent ? '행사 장소' : isFirstBirthday ? '돌잔치 장소' : isBirthday ? '파티 장소' : isOpening ? '매장 위치' : '본식 장소'} value={ceremonyLocationLabel} />
          <PreviewRow label={isGeneralEvent ? '장소명' : isFirstBirthday ? '장소명' : isBirthday ? '장소명' : isOpening ? '매장명' : '예식장명'} value={venueName} />
          <PreviewRow label={isGeneralEvent ? '장소 주소' : isFirstBirthday ? '장소 주소' : isBirthday ? '장소 주소' : isOpening ? '매장 주소' : '예식장 주소'} value={venueAddress} />
          <PreviewRow
            label="연락처"
            value={formState.pageData?.ceremonyContact?.trim() || '연락처를 입력하지 않았습니다.'}
          />
          <PreviewRow
            label="지도 링크"
            value={
              formState.pageData?.mapUrl?.trim()
                ? '지도 링크가 연결되었습니다.'
                : '지도 링크를 아직 입력하지 않았습니다.'
            }
          />
          {!isFirstBirthday && !isBirthday ? (
            <>
              <PreviewRow label={isGeneralEvent ? '추가 시간 안내' : isOpening ? '운영시간' : '피로연 시간'} value={receptionTimeLabel} />
              <PreviewRow label={isGeneralEvent ? '추가 장소 안내' : isOpening ? '예약/채널 안내' : '피로연 장소'} value={receptionLocationLabel} />
            </>
          ) : null}
        </div>
      </section>
    );
  }

  if (stepKey === 'venue') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>
            {isGeneralEvent
              ? '행사 장소 안내 요약'
              : isFirstBirthday
                ? '돌잔치 장소 안내 요약'
                : '예식장 안내 요약'}
          </h3>
          <span className={styles.previewCaption}>오시는 길 섹션에 노출됩니다.</span>
        </div>
        <div className={styles.previewKeyList}>
          <PreviewRow label={isGeneralEvent ? '장소명' : isFirstBirthday ? '장소명' : '예식장명'} value={venueName} />
          <PreviewRow label="주소" value={venueAddress} />
          <PreviewRow
            label="연락처"
            value={formState.pageData?.ceremonyContact?.trim() || '연락처를 입력하지 않았습니다.'}
          />
          <PreviewRow
            label="지도 링크"
            value={
              formState.pageData?.mapUrl?.trim()
                ? '지도 링크가 연결되었습니다.'
                : '지도 링크를 아직 입력하지 않았습니다.'
            }
          />
        </div>
      </section>
    );
  }

  if (stepKey === 'greeting') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>
            {isGeneralEvent ? '초대의 글 요약' : isFirstBirthday ? '돌잔치 인사말 요약' : isBirthday ? '초대 문구 요약' : isOpening ? '개업 인사말 요약' : '인사말 요약'}
          </h3>
          <span className={styles.previewCaption}>
            {isGeneralEvent
              ? '행사 초대장 본문에 반영됩니다.'
              : isFirstBirthday
              ? '돌잔치 초대장 인사말 섹션에 반영됩니다.'
              : isBirthday
              ? '생일 초대장 본문에 반영됩니다.'
              : isOpening
                ? '개업 초대장 인사말 섹션에 반영됩니다.'
                : '인사말 섹션과 연락 정보에 반영됩니다.'}
          </span>
        </div>
        <div className={styles.previewQuoteCard}>
          <p className={styles.previewQuoteText}>
            {greetingMessage.length > 140 ? `${greetingMessage.slice(0, 140)}…` : greetingMessage}
          </p>
          {!isWedding || formState.pageData?.greetingAuthor?.trim() ? (
            <span className={styles.previewQuoteAuthor}>
              {formState.pageData?.greetingAuthor?.trim() || '인사말 서명을 아직 입력하지 않았습니다.'}
            </span>
          ) : null}
        </div>
      </section>
    );
  }

  if (stepKey === 'images') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>사진 요약</h3>
          <span className={styles.previewCaption}>대표 이미지와 갤러리 구성을 빠르게 확인합니다.</span>
        </div>
        <div className={styles.previewImageCard}>
          {coverImage ? (
            <img className={styles.previewThumbnail} src={coverImage} alt="대표 이미지 미리보기" />
          ) : (
            <div className={styles.previewThumbnailEmpty}>대표 이미지를 아직 등록하지 않았습니다.</div>
          )}
          <div className={styles.previewKeyList}>
            <PreviewRow label="대표 이미지" value={coverImage ? '등록됨' : '미등록'} />
            <PreviewRow label="갤러리 이미지" value={`${galleryImages.length}장`} />
            <PreviewRow label="허용 장수" value={`최대 ${features.maxGalleryImages}장`} />
          </div>
        </div>
      </section>
    );
  }

  if (stepKey === 'intro') {
    if ((formState.eventType ?? 'wedding') === 'wedding') {
      const settings = getWeddingIntroSettings(formState);
      return (
        <section className={styles.previewSummary}>
          <h3 className={styles.previewTitle}>첫 화면 연출</h3>
          <div className={styles.previewKeyList}>
            {settings.enabled ? WEDDING_INTRO_DESIGNS.map(design => (
              <PreviewRow key={design} label={getThemeLabel(design)} value={describeWeddingIntro(design, settings.byDesign[design])} />
            )) : <PreviewRow label="모든 디자인" value="사용 안 함" />}
          </div>
        </section>
      );
    }
    const introChoice = parseInvitationIntroChoice(formState.introPresetId);
    const legacyLabel = WEDDING_INTRO_OPTIONS.find(
      option => option.value === normalizeWeddingIntroStyle(formState.introStyle)
    )?.label ?? '사용 안 함';
    const label = introChoice === 'none'
      ? '사용 안 함'
      : introChoice
        ? (getInvitationIntroPreset(introChoice)?.label ?? '선택 확인 필요')
        : legacyLabel;
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>인트로 선택 요약</h3>
          <span className={styles.previewCaption}>선택 후 전체 페이지 저장 버튼으로 확정됩니다.</span>
        </div>
        <div className={styles.previewKeyList}>
          <PreviewRow label="선택한 인트로" value={label} />
          <PreviewRow label="새 GIF 선택" value={introChoice === null ? '미선택 · 기존 설정 유지' : introChoice} />
          <PreviewRow label="재생 시간" value={introChoice && introChoice !== 'none' ? '약 2초' : '없음'} />
        </div>
      </section>
    );
  }

  if (stepKey === 'extra') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>추가 안내 요약</h3>
          <span className={styles.previewCaption}>선택한 안내 항목과 배경음악 설정만 공개 페이지에 노출됩니다.</span>
        </div>
        <div className={styles.previewKeyList}>
          {!isBirthday && !isOpening && !isGeneralEvent ? (
            <PreviewRow label={isFirstBirthday ? '아빠 계좌' : '신랑측 계좌'} value={`${groomAccounts}개`} />
          ) : null}
          {!isBirthday && !isOpening && !isGeneralEvent ? (
            <PreviewRow label={isFirstBirthday ? '엄마 계좌' : '신부측 계좌'} value={`${brideAccounts}개`} />
          ) : null}
          <PreviewRow label={isGeneralEvent ? '행사 안내' : isOpening ? '브랜드 소개' : '교통 · 방문 안내'} value={`${venueGuideCount}개`} />
          <PreviewRow label={isGeneralEvent ? '추가 안내' : isFirstBirthday ? '추가 안내' : isOpening ? '오픈 혜택' : '화환 안내'} value={`${wreathGuideCount}개`} />
          <PreviewRow
            label="배경음악"
            value={formState.musicEnabled ? '사용' : '사용 안 함'}
          />
          <PreviewRow
            label="선택 곡"
            value={
              formState.musicEnabled && selectedMusicTrack
                ? `${selectedMusicTrack.title} · ${selectedMusicTrack.artist}`
                : '선택된 곡 없음'
            }
          />
        </div>
      </section>
    );
  }

  if (stepKey === 'music') {
    return (
      <section className={styles.previewSummary}>
        <div className={styles.previewHeader}>
          <h3 className={styles.previewTitle}>배경음악 요약</h3>
          <span className={styles.previewCaption}>원할 때만 배경음악을 켜서 사용할 수 있습니다.</span>
        </div>
      <div className={styles.previewKeyList}>
        <PreviewRow
          label="음악 사용"
          value={formState.musicEnabled ? '사용' : '사용 안 함'}
          />
          <PreviewRow
            label="선택 곡"
            value={
              formState.musicEnabled && selectedMusicTrack
                ? `${selectedMusicTrack.title} · ${selectedMusicTrack.artist}`
                : '선택된 곡 없음'
            }
          />
        <PreviewRow
          label="볼륨"
          value={`${Math.round(musicVolume * 100)}%`}
        />
        </div>
      </section>
    );
  }

  return (
    <section className={styles.previewSummary}>
      <div className={styles.previewHeader}>
        <h3 className={styles.previewTitle}>최종 확인</h3>
        <span className={styles.previewCaption}>공개 상태와 공유 정보를 확인합니다.</span>
      </div>
      <div className={styles.previewKeyList}>
        <PreviewRow
          label="공개 상태"
          value={
            published
              ? '저장 후 바로 공개'
              : isGeneralEvent
                ? '비공개 행사 초대장'
                : isFirstBirthday
                  ? '비공개 돌잔치 초대장'
                  : '비공개 청첩장'
          }
        />
        <PreviewRow
          label="공유 제목"
          value={formState.metadata.title.trim() || displayName || '자동 제목 사용'}
        />
        <PreviewRow
          label="공유 설명"
          value={
            formState.metadata.description.trim() ||
            formState.description.trim() ||
            '설명을 입력하지 않았습니다.'
          }
        />
      </div>
      {invalidItems.length > 0 ? (
        <div className={styles.previewValidationCard}>
          <strong className={styles.previewValidationTitle}>입력이 필요한 단계</strong>
          <ul className={styles.previewValidationList}>
            {invalidItems.map((item) => (
              <li key={`preview-invalid-${item.step.key}`}>
                <span>{item.step.number}</span>
                <span>{item.validation.messages[0] ?? `${item.step.title} 내용을 확인해 주세요.`}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className={styles.previewSuccessCard}>모든 필수 입력을 완료했습니다.</div>
      )}
    </section>
  );
}
