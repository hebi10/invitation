'use client';

import { useRef } from 'react';
import { guideSummary as summarizeGuides, orderedVenueGuides } from '@/contracts/weddingGuide';
import WeddingGallery from './WeddingGallery';
import GiftInfoThemed from '@/components/sections/GiftInfo/GiftInfoThemed';
import GuestbookThemed from '@/components/sections/Guestbook/GuestbookThemed';
import type { BankAccount } from '@/types/invitationPage';
import type { Comment } from '@/services/commentService';
import { resolveInvitationFeatures } from '@/lib/invitationProducts';
import { toKoreanWeddingInstant } from '@/lib/weddingCalendar';
import { formatWeddingTimeLabel } from '@/contracts/weddingDateTime';

import type { WeddingThemeRendererProps } from '../../weddingPageRenderers';
import {
  getCeremonyAddress,
  getCeremonySchedule,
  getThemePageData,
  shouldShowGiftInfo,
} from '../../weddingPageRenderers';
import WeddingCover from './WeddingCover';
import WeddingActionIcon from './WeddingActionIcon';
import WeddingCalendarDownload from './WeddingCalendarDownload';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import { PublicInvitationDateFeature } from '../shared/PublicInvitationDateFeature';
import { WeddingStoredContent } from '../shared/WeddingStoredContent';
import { buildWeddingStoredContent } from '../shared/weddingStoredContentModel';
import { useImmediateWeddingPageReveal } from './useImmediateWeddingPageReveal';
import { useWeddingMotion } from './useWeddingMotion';
import LocationMap from './LocationMap';
import styles from './WeddingBase.module.css';
import './WeddingFonts.css';

const guestbookAction: Partial<Record<InvitationThemeKey, string>> = {
  hanji: '축하 글 남기기',
  swiss: '축하 메시지 작성',
  magazine: '축하 메시지 남기기',
  garden: '축하 마음 남기기',
  postcard: '축하 편지 남기기',
};

export default function WeddingBase({
  state, theme, demoComments, readOnlyGuestbook = false, showMap = true, sampleMap = false, sampleContacts = false,
}: WeddingThemeRendererProps & {
  theme: InvitationThemeKey;
  demoComments?: Comment[];
  readOnlyGuestbook?: boolean;
  showMap?: boolean;
  sampleMap?: boolean;
  sampleContacts?: boolean;
}) {
  useImmediateWeddingPageReveal(state);
  const pageRef = useRef<HTMLElement>(null);
  const guideRef = useRef<HTMLDetailsElement>(null);
  useWeddingMotion(pageRef, theme);

  const page = state.pageConfig;
  const isBase = theme === 'simple';
  const hanji = theme === 'hanji';
  const swiss = theme === 'swiss';
  const magazine = theme === 'magazine';
  const contactRef = useRef<HTMLDetailsElement>(null);
  const sectionLabel = (label: string) => hanji ? null : (
    <span className={styles.sectionLabel} lang="en" aria-hidden="true">{magazine && label === 'Account' ? 'Account / 마음 전하실 곳' : label}</span>
  );
  const pageData = getThemePageData(page, theme);
  const ceremony = getCeremonySchedule(page, pageData);
  const ceremonyAddress = getCeremonyAddress(page, pageData).trim();
  const room = ceremony?.location?.trim();
  const weddingMonth = String(page.weddingDateTime.month + 1).padStart(2, '0');
  const issueLabel = state.weddingDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const storedContent = buildWeddingStoredContent(page, pageData);
  const heroImageUrl = state.mainImageUrl.trim();
  const invitationMessage = storedContent.greetingMessage;
  const invitationAuthor = storedContent.greetingAuthor;
  const invitationFamilies = [page.couple.groom, page.couple.bride].flatMap(person => {
    const parents = [person.father?.name?.trim(), person.mother?.name?.trim()].filter(Boolean).join(' · ');
    return parents ? [{ parents, order: person.order?.trim(), name: person.name }] : [];
  });
  const features = resolveInvitationFeatures(page.productTier, page.features);
  const hasAccountText = (account: BankAccount) =>
    Boolean(account.bank?.trim() || account.accountNumber?.trim() || account.accountHolder?.trim());
  const groomAccounts = state.giftInfo?.groomAccounts?.filter(hasAccountText) ?? [];
  const brideAccounts = state.giftInfo?.brideAccounts?.filter(hasAccountText) ?? [];
  const showGift = shouldShowGiftInfo(state) && groomAccounts.length + brideAccounts.length > 0;
  const venuePhone = storedContent.ceremonyContact.replace(/[^\d+]/g, '');
  const hasAdditionalGuide = Boolean(
    storedContent.reception || storedContent.venueGuide.length || storedContent.wreathGuide.length
  );
  const guideSummary = summarizeGuides(storedContent.venueGuide, storedContent.wreathGuide, Boolean(storedContent.reception));
  const contactCandidates = [
    {
      side: '신랑측',
      role: page.couple.groom.father?.relation?.trim() || '아버지',
      name: page.couple.groom.father?.name,
      phone: page.couple.groom.father?.phone,
    },
    {
      side: '신랑측',
      role: page.couple.groom.mother?.relation?.trim() || '어머니',
      name: page.couple.groom.mother?.name,
      phone: page.couple.groom.mother?.phone,
    },
    {
      side: '신랑측',
      role: '신랑',
      name: page.couple.groom.name,
      phone: page.couple.groom.phone,
    },
    {
      side: '신부측',
      role: page.couple.bride.father?.relation?.trim() || '아버지',
      name: page.couple.bride.father?.name,
      phone: page.couple.bride.father?.phone,
    },
    {
      side: '신부측',
      role: page.couple.bride.mother?.relation?.trim() || '어머니',
      name: page.couple.bride.mother?.name,
      phone: page.couple.bride.mother?.phone,
    },
    {
      side: '신부측',
      role: '신부',
      name: page.couple.bride.name,
      phone: page.couple.bride.phone,
    },
  ];
  const orderedContactCandidates = hanji ? contactCandidates : [contactCandidates[2], contactCandidates[0], contactCandidates[1], contactCandidates[5], contactCandidates[3], contactCandidates[4]];
  const contacts = orderedContactCandidates.flatMap((contact) => {
    const phone = contact.phone?.trim();
    const name = contact.name?.trim();

    return phone
      ? [
          {
            ...contact,
            name,
            label: [contact.side, contact.role, name].filter(Boolean).join(' '),
            phone,
          },
        ]
      : [];
  });
  const contactSummary = [...new Set(contacts.map((contact) => contact.side))].join('·') + ' 연락처 확인';

  const showFamilySummary = !isBase && invitationFamilies.length > 0 && contacts.length > 0;
  const FamilyGroup = showFamilySummary ? 'span' : 'div';
  const FamilyRow = showFamilySummary ? 'span' : 'p';
  const familyNames = invitationFamilies.length ? (
    <FamilyGroup className={styles.classicFamilies}>
      {invitationFamilies.map((family, index) => (
        <FamilyRow key={index}>
          <span>{family.parents}</span>
          <span className={styles.familyChild}>
            {family.order ? <span className={styles.familyOrder}>의 {family.order}</span> : null}{' '}
            <strong>{family.name}</strong>
          </span>
        </FamilyRow>
      ))}
    </FamilyGroup>
  ) : null;
  const contactPanel = (
    <>
      {contacts.length > 0 ? (
        <details
          id="wedding-contact"
          ref={contactRef}
          className={styles.contactSection}
          data-family-summary={showFamilySummary || undefined}
          data-wedding-section="contact"
        >
          <summary className={styles.disclosureSummary}>
            {showFamilySummary ? familyNames : null}
            <span className={styles.summaryText}>
              <span className={styles.summaryTitle}>가족에게 연락하기</span>
              <span className={styles.summaryDescription}>{contactSummary}</span>
            </span>
          </summary>
          <ul className={styles.contactList}>
            {contacts.map((contact, index) => (
              <li
                key={`${contact.side}-${contact.role}-${contact.phone}`}
                data-contact-group-start={index === 0 || contacts[index - 1]?.side !== contact.side ? 'true' : undefined}
              >
                {index === 0 || contacts[index - 1]?.side !== contact.side ? (
                  <span className={styles.contactSide}>{contact.side}</span>
                ) : null}
                <div className={styles.contactIdentity}>
                  {contact.name ? <span className={styles.contactRole}>{contact.role}</span> : null}
                  <strong>{contact.name || contact.role}</strong>
                </div>
                <div className={styles.contactActions}>
                  {sampleContacts ? <>
                    <span data-example-action="tel" role="img" aria-label="전화 버튼 예시"><span>전화</span></span>
                    <span data-example-action="sms" role="img" aria-label="문자 버튼 예시"><span>문자</span></span>
                  </> : <>
                    <a href={`tel:${contact.phone}`} aria-label={`${contact.label}에게 전화하기`}>
                      <span>전화</span>
                    </a>
                    <a href={`sms:${contact.phone}`} aria-label={`${contact.label}에게 문자 보내기`}>
                      <span>문자</span>
                    </a>
                  </>}
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );

  const gallery = (state.galleryImageUrls.length > 0 ? (
        <div id="wedding-gallery" data-wedding-section="gallery">
          <WeddingGallery
            theme={theme}
            images={state.galleryImageUrls}
            coverUrl={heroImageUrl}
            photoSettings={pageData?.photoLayout?.gallery}
            previewImages={state.galleryPreviewImageUrls}
            imageAltPrefix={`${page.groomName} · ${page.brideName} 웨딩 갤러리`}
            styles={styles}
            title={<>{sectionLabel(magazine ? 'Editorial gallery' : 'Gallery')}{hanji ? '웨딩 사진' : theme === 'postcard' ? '우리의 기록' : '갤러리'}</>}
          />
          {magazine ? <p className={styles.editorialCaption} lang="en">EDITORIAL CAPTURE / {issueLabel}</p> : null}
        </div>
      ) : null);
  const calendarInstant = toKoreanWeddingInstant(page.weddingDateTime);
  const showCalendar = features.showCountdown && Number.isFinite(calendarInstant.getTime()) && Number.isFinite(state.weddingDate.getTime());
  const calendar = (<PublicInvitationDateFeature
        className={styles.baseCalendar}
        eventDate={state.weddingDate}
        eventInstant={calendarInstant}
        eventTimeLabel={ceremony?.time || formatWeddingTimeLabel(page.weddingDateTime)}
        mode="calendar-countdown"
        page={page}
        title="예식 달력"
        titleClassName={styles.heading}
        presentation="card"
        countdownTimeZone="Asia/Seoul"
        wedding={isBase ? undefined : { theme, venue: page.venue, groom: page.groomName, bride: page.brideName }}
      />);

  const hasParentNumber = contacts.some(contact => !['신랑', '신부'].includes(contact.role));
  const contactLabel = hanji && hasParentNumber ? '혼주에게 전화하기' : '전화하기';
  const quickLinks = isBase ? (
    <nav className={styles.quickLinks} aria-label="청첩장 바로가기">
      <a href="#wedding-info"><WeddingActionIcon kind="calendar" />예식 안내</a>
      <a href="#wedding-location"><WeddingActionIcon kind="pin" />오시는 길</a>
      {state.galleryImageUrls.length > 0 ? <a href="#wedding-gallery"><WeddingActionIcon kind="photo" />사진 보기</a> : null}
    </nav>
  ) : !swiss ? (
    <nav className={styles.quickLinks} aria-label="청첩장 바로가기">
      {contacts.length ? (
        <a href="#wedding-contact" onClick={() => {
          if (!contactRef.current) return;
          contactRef.current.open = true;
          contactRef.current.querySelector('summary')?.focus();
        }}>
          <span aria-hidden="true">☏{magazine ? ' CALL' : null}</span>{contactLabel}
        </a>
      ) : null}
      <a href="#wedding-location">
        <span aria-hidden="true"><WeddingActionIcon kind="pin" />{magazine ? ' MAP' : null}</span>
        {hanji ? '예식장 길찾기' : '지도보기'}
      </a>
      {!hanji && features.showGuestbook ? (
        <a href="#wedding-guestbook" onClick={() => {
          const book = pageRef.current?.querySelector('#wedding-guestbook details');
          if (book instanceof HTMLDetailsElement) book.open = true;
        }}><span aria-hidden="true">♡{magazine ? ' CONGRATS' : null}</span>{readOnlyGuestbook ? '방명록 보기' : '축하하기'}</a>
      ) : null}
    </nav>
  ) : null;
  const orderedGuides = orderedVenueGuides(storedContent.venueGuide);
  const parking = orderedGuides.find(item => /주차/.test(item.title));
  const summaryItems = swiss ? [
    { title: '일시', content: [page.date, ceremony?.time].filter(Boolean).join(' ') },
    { title: '장소', content: page.venue },
    { title: '주차', content: parking?.content, hasDetail: orderedGuides.some(item => /주차권|주차장/.test(item.title)) },
    { title: '교통', content: storedContent.venueGuide.find(item => /교통|지하철|버스|오시는/.test(item.title) && !/주차/.test(item.title))?.content },
  ].filter(item => item.content) : [];
  const guide = <WeddingStoredContent className={styles.storedSection} model={{ ...storedContent, venueGuide: orderedGuides, ceremonyContact: '', mapDescription: '', mapHref: '' }} titleClassName={styles.guideTitle} />;

  return (
    <main
      ref={pageRef}
      className={styles.page}
      data-design={theme}
      aria-label={`${page.groomName} · ${page.brideName} 결혼식 초대장`}
    >
      <div className={styles.opening}>
        {hanji ? <>
          <span className={styles.corner} aria-hidden="true" />
          <span className={styles.corner} aria-hidden="true" />
        </> : null}
        <WeddingCover theme={theme} page={page} imageUrl={heroImageUrl} time={ceremony?.time} settings={pageData?.weddingCover} />
        {quickLinks}
        {swiss ? (
          <section className={styles.overview} aria-label="예식 요약">
            <h2>예식 요약</h2>
            <dl>
              {summaryItems.map(item => <div key={item.title}>
                <dt>{item.title}</dt>
                <dd>
                  {item.title === '장소' ? <a href="#wedding-location">{item.content}</a>
                    : (item.title === '주차' || item.title === '교통') && item.content && (item.hasDetail || /[\r\n]/.test(item.content) || item.content.length > 48)
                      ? <a href="#wedding-transport-title" onClick={() => {
                        if (guideRef.current) guideRef.current.open = true;
                      }}>{item.title} 안내 보기</a>
                      : item.content}
                </dd>
              </div>)}
            </dl>
          </section>
        ) : null}
      </div>

      {invitationMessage || invitationAuthor || invitationFamilies.length > 0 ? (
        <section
          className={styles.invitationSection}
          data-wedding-section="invitation"
          aria-labelledby="wedding-invitation-title"
        >
          <h2 id="wedding-invitation-title" className={styles.heading}>
            {sectionLabel('Invitation')}{swiss ? '초대합니다' : '초대의 글'}
          </h2>
          {isBase ? <div className={styles.invitationRule} aria-hidden="true"><span /></div> : null}
          <div className={styles.invitationCopy} data-wedding-motion="passage">
            {invitationMessage ? <p>{invitationMessage}</p> : null}
            {invitationAuthor ? <p className={styles.invitationAuthor}>{invitationAuthor}</p> : null}
            {showFamilySummary ? contactPanel : familyNames}
          </div>
          {magazine ? <p className={styles.issueNumber} lang="en" aria-hidden="true">ISSUE {weddingMonth}</p> : null}
        </section>
      ) : null}

      {!showFamilySummary ? contactPanel : null}

      {gallery}

        <section id="wedding-info" className={styles.ceremonySection} data-wedding-section="ceremony" aria-labelledby="wedding-ceremony-title">
          <h2 id="wedding-ceremony-title" className={styles.heading}>{sectionLabel(magazine ? 'Save the date' : swiss ? 'Schedule' : 'Calendar')}{hanji ? '예식 일시' : swiss ? '예식 일정' : '예식 안내'}</h2>
          {magazine ? <p className={styles.issueDate} aria-hidden="true">
            {weddingMonth}.{String(page.weddingDateTime.day).padStart(2, '0')}
          </p> : null}
          {pageData?.ceremonyTimeNote?.trim() ? (
            <div className={styles.ceremonyContent}><p className={styles.travelNote}>{pageData.ceremonyTimeNote}</p></div>
          ) : null}
          {showCalendar ? calendar : <div className={styles.ceremonyContent}>
            <dl className={styles.simpleCeremonyInfo}>
              <div className={styles.simpleInfoRow}>
                <dt>날짜</dt>
                <dd>{page.date}</dd>
              </div>
              {ceremony?.time ? <div className={styles.simpleInfoRow}>
                <dt>시간</dt>
                <dd>{ceremony.time}</dd>
              </div> : null}
              <div className={styles.simpleInfoRow}>
                <dt>장소</dt>
                <dd className={styles.venueName}>{page.venue}</dd>
              </div>
            </dl>
          </div>}
          <WeddingCalendarDownload eventDate={calendarInstant} title={`${page.groomName} · ${page.brideName} 결혼식`} location={[...new Set([page.venue, ceremonyAddress].filter(Boolean))].join(' · ')} />
        </section>
      <section
        id="wedding-location"
        className={styles.scheduleSection}
        data-wedding-section="schedule"
        aria-labelledby="wedding-schedule-title"
      >
        <h2 id="wedding-schedule-title" className={styles.heading}>{sectionLabel('Location')}오시는 길</h2>
        <LocationMap
          appearance="simple"
          design={theme}
          address={ceremonyAddress}
          copyAddress={ceremonyAddress !== page.venue.trim() ? ceremonyAddress : ''}
          venueName={page.venue}
          room={room && room !== ceremonyAddress && !page.venue.includes(room) ? room : undefined}
          venueContact={venuePhone ? {
            ...(!sampleContacts ? { href: `tel:${venuePhone}` } : {}),
            label: storedContent.ceremonyContact,
          } : undefined}
          showMap={showMap}
          sampleMap={sampleMap}
          kakaoMapConfig={pageData?.kakaoMap}
          mapHref={storedContent.mapHref}
          mapProviders={pageData?.mapProviders}
        />
        {storedContent.mapDescription ? <p className={styles.travelNote}>{storedContent.mapDescription}</p> : null}
      </section>

      {hasAdditionalGuide ? (
        <section className={styles.transportSection} data-wedding-section="transport" aria-labelledby="wedding-transport-title">
          <h2 id="wedding-transport-title" className={styles.heading}>{sectionLabel('Directions')}교통 · 방문 안내</h2>
          <details className={styles.guideDisclosure} ref={guideRef}>
            <summary className={styles.disclosureSummary}>
              <span className={styles.summaryText}>
                <span className={styles.summaryTitle}>교통·방문 상세 내용 보기</span>
                {guideSummary ? <span className={styles.guideSummary}>{guideSummary}</span> : null}
              </span>
            </summary>
            {guide}
          </details>
        </section>
      ) : null}

      {showGift ? (
        <div id="wedding-accounts" data-wedding-section="gift">
          <GiftInfoThemed
            groomAccounts={groomAccounts}
            brideAccounts={brideAccounts}
            message={state.giftInfo?.message?.trim() ?? ''}
            styles={styles}
            title={<>{sectionLabel('Account')}마음 전하실 곳</>}
            groomSectionTitle="신랑측 마음 전하실 곳"
            brideSectionTitle="신부측 마음 전하실 곳"
            copyLabel="계좌번호 복사"
            collapsibleAccounts
          />
        </div>
      ) : null}

      {features.showGuestbook ? (
        <div id="wedding-guestbook" data-wedding-section="guestbook">
          <GuestbookThemed
            pageSlug={page.slug}
            demoComments={demoComments}
            readOnly={readOnlyGuestbook}
            styles={styles}
            title={<>{sectionLabel('Guestbook')}{hanji ? '축하의 말씀' : '방명록'}</>}
            subtitle="두 사람에게 따뜻한 한마디를 남겨 주세요."
            statusColors={magazine ? { success: '#bcf3cb', error: '#ffbeba' } : { success: '#355b45', error: '#9b3f36' }}
            bookAction={guestbookAction[theme]}
            collapsibleForm
          />
        </div>
      ) : null}
      <nav className={styles.returnLinks} aria-label="예식 정보 다시 보기">
        <a href="#wedding-info">예식 안내</a>
        <a href="#wedding-location">오시는 길</a>
        {showGift ? <a href="#wedding-accounts">마음 전하기</a> : null}
      </nav>
    </main>
  );
}
