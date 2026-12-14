'use client';

import { useRef } from 'react';
import WeddingGallery from './WeddingGallery';
import GiftInfoThemed from '@/components/sections/GiftInfo/GiftInfoThemed';
import GuestbookThemed from '@/components/sections/Guestbook/GuestbookThemed';
import type { Comment } from '@/services/commentService';
import { resolveInvitationFeatures } from '@/lib/invitationProducts';
import { toKoreanWeddingInstant } from '@/lib/weddingCalendar';
import { formatWeddingTimeLabel } from '@/contracts/weddingDateTime';
import { getRomanticPhotoSequence } from '@/lib/romanticPhotoSequence';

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
import { FEATURED_WEDDING_SAMPLE_SLUG, type InvitationThemeKey } from '@/lib/invitationThemes';
import { PublicInvitationDateFeature } from '../shared/PublicInvitationDateFeature';
import { WeddingStoredContent } from '../shared/WeddingStoredContent';
import { buildWeddingStoredContent } from '../shared/weddingStoredContentModel';
import { useImmediateWeddingPageReveal } from './useImmediateWeddingPageReveal';
import { useWeddingMotion } from './useWeddingMotion';
import LocationMap from './gyeol/LocationMap';
import styles from './WeddingBase.module.css';
import vowStyles from './vow/Vow.module.css';
import './WeddingFonts.css';

export default function WeddingBase({ state, theme, demoComments, showMap = true }: WeddingThemeRendererProps & { theme: InvitationThemeKey; demoComments?: Comment[]; showMap?: boolean }) {
  useImmediateWeddingPageReveal(state);
  const pageRef = useRef<HTMLElement>(null);
  useWeddingMotion(pageRef, theme);

  const page = state.pageConfig;
  const isBase = theme === 'simple';
  const sectionLabel = (label: string) => isBase ? <span className={styles.sectionLabel} lang="en" aria-hidden="true">{label}</span> : null;
  const isFeaturedSample = page.slug === FEATURED_WEDDING_SAMPLE_SLUG;
  const pageData = getThemePageData(page, theme);
  const ceremony = getCeremonySchedule(page, pageData);
  const ceremonyAddress = getCeremonyAddress(page, pageData).trim();
  const storedContent = buildWeddingStoredContent(page, pageData);
  const heroImageUrl = state.mainImageUrl.trim();
  const romanticPhotos = theme === 'romantic'
    ? getRomanticPhotoSequence(state.galleryImageUrls, heroImageUrl, state.galleryPreviewImageUrls)
    : undefined;
  const invitationMessage = storedContent.greetingMessage;
  const invitationAuthor = storedContent.greetingAuthor;
  const invitationFamilies = isBase || theme === 'gyeol'
    ? [page.couple.groom, page.couple.bride].flatMap((person, index) => {
        const parents = [person.father?.name, person.mother?.name].filter(Boolean).join(' · ');
        return parents ? [{ parents, order: person.order || (index === 0 ? '아들' : '딸'), name: person.name }] : [];
      })
    : [];
  const features = resolveInvitationFeatures(page.productTier, page.features);
  const venuePhone = storedContent.ceremonyContact.replace(/[^\d+]/g, '');
  const hasAdditionalGuide = Boolean(
    storedContent.reception || storedContent.venueGuide.length || storedContent.wreathGuide.length
  );
  const guideSummary = [...new Set([
    ...storedContent.venueGuide.map(item => item.title),
    ...storedContent.wreathGuide.map(item => item.title),
    ...(storedContent.reception ? ['피로연 안내'] : []),
  ].filter(Boolean))].join(' · ');
  const contactCandidates = [
    {
      side: '신랑측',
      role: page.couple.groom.father?.relation || '아버지',
      name: page.couple.groom.father?.name,
      phone: page.couple.groom.father?.phone,
    },
    {
      side: '신랑측',
      role: page.couple.groom.mother?.relation || '어머니',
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
      role: page.couple.bride.father?.relation || '아버지',
      name: page.couple.bride.father?.name,
      phone: page.couple.bride.father?.phone,
    },
    {
      side: '신부측',
      role: page.couple.bride.mother?.relation || '어머니',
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
  const orderedContactCandidates = [contactCandidates[2], contactCandidates[0], contactCandidates[1], contactCandidates[5], contactCandidates[3], contactCandidates[4]];
  const contacts = orderedContactCandidates.flatMap((contact) => {
    const phone = contact.phone?.trim();

    return phone
      ? [
          {
            ...contact,
            name: contact.name?.trim() || contact.role,
            phone,
          },
        ]
      : [];
  });
  const contactSummary = [...new Set(contacts.map((contact) => contact.side))].join('·') + ' 연락처 확인';

  const gallery = (state.galleryImageUrls.length > 0 ? (
        <div id="wedding-gallery" data-wedding-section="gallery">
          <WeddingGallery
            theme={theme}
            images={state.galleryImageUrls}
            previewImages={state.galleryPreviewImageUrls}
            overviewIndices={romanticPhotos?.previewIndices}
            imageAltPrefix={`${page.groomName} · ${page.brideName} 웨딩 갤러리`}
            styles={styles}
            title={isBase ? <>{sectionLabel('Gallery')}갤러리</> : undefined}
          />
        </div>
      ) : null);
  const calendarInstant = toKoreanWeddingInstant(page.weddingDateTime);
  const showCalendar = features.showCountdown && Number.isFinite(calendarInstant.getTime()) && Number.isFinite(state.weddingDate.getTime());
  const calendar = (<PublicInvitationDateFeature
        className={isBase ? styles.baseCalendar : styles.dateSection}
        eventDate={state.weddingDate}
        eventInstant={calendarInstant}
        eventTimeLabel={isBase ? ceremony?.time || formatWeddingTimeLabel(page.weddingDateTime) : formatWeddingTimeLabel(page.weddingDateTime)}
        mode="calendar-countdown"
        page={page}
        title={isBase ? '예식 달력' : '저희, 결혼합니다'}
        titleClassName={styles.heading}
        presentation={isBase ? 'card' : undefined}
        countdownTimeZone={isBase ? 'Asia/Seoul' : undefined}
      />);

  const showNavigationIcons = theme === 'simple' || theme === 'classic-r' || theme === 'romantic' || theme === 'gyeol' || theme === 'emotional';

  return (
    <main
      ref={pageRef}
      className={[styles.page, theme === 'vow' ? vowStyles.page : ''].filter(Boolean).join(' ')}
      data-design={theme}
      aria-label={`${page.groomName} · ${page.brideName} 결혼식 초대장`}
    >
      {isFeaturedSample ? <p className={styles.sampleNotice}>디자인 확인용 예시 청첩장입니다.</p> : null}
      <WeddingCover theme={theme} page={page} imageUrl={heroImageUrl} time={ceremony?.time} settings={pageData?.weddingCover} />
      <nav className={styles.quickLinks} aria-label="청첩장 바로가기">
        <a href="#wedding-info">{showNavigationIcons ? <WeddingActionIcon kind="calendar" /> : null}예식 안내</a>
        <a href="#wedding-location">{showNavigationIcons ? <WeddingActionIcon kind="pin" /> : null}오시는 길</a>
        {state.galleryImageUrls.length > 0 ? <a href="#wedding-gallery">{showNavigationIcons ? <WeddingActionIcon kind="photo" /> : null}사진 보기</a> : null}
      </nav>

      {invitationMessage || (isBase && invitationFamilies.length > 0) ? (
        <section
          className={styles.invitationSection}
          data-wedding-section="invitation"
          aria-labelledby="wedding-invitation-title"
        >
          <h2 id="wedding-invitation-title" className={styles.heading}>
            {sectionLabel('Invitation')}초대의 글
          </h2>
          {isBase ? <div className={styles.invitationRule} aria-hidden="true"><span /></div> : null}
          <div className={styles.invitationCopy} data-wedding-motion="passage">
            {invitationMessage ? <p>{invitationMessage}</p> : null}
            {invitationAuthor ? <p className={styles.invitationAuthor}>{invitationAuthor}</p> : null}
            {invitationFamilies.length > 0 ? <div className={styles.classicFamilies}>
              {invitationFamilies.map((family, index) => (
                <p key={index}>
                  <span>{family.parents}의 {family.order}</span>{' '}
                  <strong>{family.name}</strong>
                </p>
              ))}
            </div> : null}
          </div>
        </section>
      ) : null}

      {contacts.length > 0 ? (
        <details
          className={styles.contactSection}
          data-wedding-section="contact"
        >
          <summary className={styles.disclosureSummary}>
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
                <div className={styles.contactIdentity}>
                  {index === 0 || contacts[index - 1]?.side !== contact.side ? (
                    <span className={styles.contactSide}>{contact.side}</span>
                  ) : null}
                  <strong>{contact.role} {contact.name}</strong>
                </div>
                <div className={styles.contactActions}>
                  <a href={`tel:${contact.phone}`} aria-label={`${contact.side} ${contact.role} ${contact.name}에게 전화하기`}>
                    전화
                  </a>
                  <a href={`sms:${contact.phone}`} aria-label={`${contact.side} ${contact.role} ${contact.name}에게 문자 보내기`}>
                    문자
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {gallery}

        <section id="wedding-info" className={styles.ceremonySection} data-wedding-section="ceremony" aria-labelledby="wedding-ceremony-title">
          <h2 id="wedding-ceremony-title" className={styles.heading}>{sectionLabel('Calendar')}예식 안내</h2>
          {isBase && showCalendar ? calendar : <div className={styles.ceremonyContent}>
            {isBase ? <dl className={styles.simpleCeremonyInfo}>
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
            </dl> : theme === 'emotional' ? <>
              <div className={styles.gardenDate} role="group" aria-label={page.date}>
                <span>{page.weddingDateTime.year}년</span>
                <strong>{String(page.weddingDateTime.month + 1).padStart(2, '0')}.{String(page.weddingDateTime.day).padStart(2, '0')}</strong>
              </div>
              <div className={styles.gardenDetails}>
                <p className={styles.gardenDateTime}>
                  <span>{new Date(Date.UTC(page.weddingDateTime.year, page.weddingDateTime.month, page.weddingDateTime.day)).toLocaleDateString('ko-KR', { weekday: 'long', timeZone: 'UTC' })}</span>
                  {ceremony?.time ? <span>{ceremony.time}</span> : null}
                </p>
                <p className={styles.venueName}>{page.venue}</p>
              </div>
            </> : <>
            {theme === 'gyeol' ? <div className={styles.classicDate} role="group" aria-label={page.date}>
              <span>{page.weddingDateTime.year}년</span>
              <strong>{page.weddingDateTime.month + 1}월 {page.weddingDateTime.day}일</strong>
              <span className={styles.classicDateTime}>
                <span>{new Date(Date.UTC(page.weddingDateTime.year, page.weddingDateTime.month, page.weddingDateTime.day)).toLocaleDateString('ko-KR', { weekday: 'long', timeZone: 'UTC' })}</span>
                {ceremony?.time ? <span>{ceremony.time}</span> : null}
              </span>
            </div> : theme === 'romantic' || theme === 'classic-r' ? <div className={styles.photoDate} role="group" aria-label={page.date}>
              <span>{page.weddingDateTime.year}</span>
              <strong>{String(page.weddingDateTime.month + 1).padStart(2, '0')}.{String(page.weddingDateTime.day).padStart(2, '0')}</strong>
              <span>{new Date(Date.UTC(page.weddingDateTime.year, page.weddingDateTime.month, page.weddingDateTime.day)).toLocaleDateString('ko-KR', { weekday: 'long', timeZone: 'UTC' })}</span>
            </div> : <p>{page.date}</p>}
            {theme !== 'gyeol' && ceremony?.time ? <p>{ceremony.time}</p> : null}
            <p className={styles.venueName}>{page.venue}</p>
            </>}
          </div>}
          <WeddingCalendarDownload eventDate={calendarInstant} title={`${page.groomName} · ${page.brideName} 결혼식`} location={[...new Set([page.venue, ceremonyAddress].filter(Boolean))].join(' · ')} />
          {!isBase && showCalendar ? <details className={styles.calendarDisclosure}>
            <summary className={styles.disclosureSummary}>
              <span className={styles.summaryText}>
                <span className={styles.summaryTitle}>예식 달력 보기</span>
                <span className={styles.summaryDescription}>이 페이지에서 달력 확인</span>
              </span>
            </summary>
            {calendar}
          </details> : null}
        </section>
      <section
        id="wedding-location"
        className={styles.scheduleSection}
        data-wedding-section="schedule"
        aria-labelledby="wedding-schedule-title"
      >
        <h2 id="wedding-schedule-title" className={styles.heading}>{sectionLabel('Location')}오시는 길</h2>
        {isBase ? <LocationMap
          appearance="simple"
          address={ceremonyAddress}
          copyAddress={ceremonyAddress !== page.venue.trim() ? ceremonyAddress : ''}
          venueName={page.venue}
          venueContact={venuePhone ? { href: `tel:${venuePhone}`, label: storedContent.ceremonyContact } : undefined}
          showMap={showMap}
          kakaoMapConfig={pageData?.kakaoMap}
          mapHref={storedContent.mapHref}
          mapProviders={pageData?.mapProviders}
        /> : <>
        <div className={styles.scheduleContent}>
          <p className={styles.venueName}>{page.venue}</p>
          {ceremonyAddress && ceremonyAddress !== page.venue.trim() ? <address className={styles.address}>{ceremonyAddress}</address> : null}
          {venuePhone ? <a className={styles.venuePhone} href={`tel:${venuePhone}`} aria-label="예식장에 전화하기">{storedContent.ceremonyContact}</a> : null}
        </div>
        {showMap && storedContent.mapHref ? (
          <LocationMap
            appearance={theme === 'emotional' ? 'natural' : theme === 'gyeol' ? 'classic' : theme === 'romantic' || theme === 'classic-r' ? 'photo' : 'basic'}
            address={ceremonyAddress}
            copyAddress={ceremonyAddress !== page.venue.trim() ? ceremonyAddress : ''}
            venueName={page.venue}
            kakaoMapConfig={pageData?.kakaoMap}
            mapHref={storedContent.mapHref}
            mapProviders={pageData?.mapProviders}
          />
        ) : null}
        </>}
        {storedContent.mapDescription ? <p className={styles.travelNote}>{storedContent.mapDescription}</p> : null}
      </section>

      {hasAdditionalGuide ? (
        <section className={styles.transportSection} data-wedding-section="transport" aria-labelledby="wedding-transport-title">
          <h2 id="wedding-transport-title" className={styles.heading}>{sectionLabel('Directions')}교통 · 방문 안내</h2>
          {guideSummary ? <p className={styles.guideSummary}>{guideSummary}</p> : null}
          <details className={styles.guideDisclosure}>
            <summary className={styles.disclosureSummary}>교통·방문 상세 내용 보기</summary>
            <WeddingStoredContent className={styles.storedSection} model={{ ...storedContent, ceremonyContact: '', mapDescription: '', mapHref: '' }} titleClassName={styles.guideTitle} />
          </details>
        </section>
      ) : null}

      {shouldShowGiftInfo(state) ? (
        <div id="wedding-accounts" data-wedding-section="gift">
          <GiftInfoThemed
            groomAccounts={state.giftInfo?.groomAccounts ?? []}
            brideAccounts={state.giftInfo?.brideAccounts ?? []}
            message={state.giftInfo?.message}
            styles={styles}
            title={<>{sectionLabel('Account')}마음 전하실 곳</>}
            groomSectionTitle={theme === 'emotional' ? '신랑측' : isBase ? '신랑측 마음 전하실 곳' : '신랑측 계좌'}
            brideSectionTitle={theme === 'emotional' ? '신부측' : isBase ? '신부측 마음 전하실 곳' : '신부측 계좌'}
            accountActionLabel={theme === 'emotional' ? '계좌 보기' : undefined}
            copyLabel="계좌번호 복사"
            collapsibleAccounts
          />
        </div>
      ) : null}

      {features.showGuestbook ? (
        <div data-wedding-section="guestbook">
          <GuestbookThemed
            pageSlug={page.slug}
            demoComments={isFeaturedSample ? [] : demoComments}
            styles={styles}
            title={isBase ? <>{sectionLabel('Guestbook')}방명록</> : '축하의 마음'}
            subtitle="두 사람에게 따뜻한 한마디를 남겨 주세요."
            statusColors={{ success: '#355b45', error: '#9b3f36' }}
            collapsibleForm
          />
        </div>
      ) : null}
      <nav className={styles.returnLinks} aria-label="예식 정보 다시 보기">
        <a href="#wedding-info">예식 안내</a>
        <a href="#wedding-location">오시는 길</a>
        {shouldShowGiftInfo(state) ? <a href="#wedding-accounts">마음 전하기</a> : null}
      </nav>
    </main>
  );
}
