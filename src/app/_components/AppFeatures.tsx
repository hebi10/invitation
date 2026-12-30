'use client';

import Image from 'next/image';
import { useState, type ReactNode } from 'react';
import { getHomeLinkRenderProps, PLAY_STORE_URL } from './homeInteractionPolicy';
import styles from '../page.module.css';

export const APP_FEATURES = [
  {
    label: '7단계 제작', image: '/images/home-wedding/app/create.png',
    alt: '신랑과 신부 이름을 입력하고 청첩장 제목을 확인하는 앱의 첫 단계',
    detail: '두 분의 이름부터 입력하세요. 앱에서는 7단계로 나눠 작성하고, 목차에서 원하는 단계로 돌아갈 수 있어요.',
  },
  {
    label: '예식 안내', image: '/images/home-wedding/app/venue.png',
    alt: '예식 날짜와 시간, 예식장 도로명 주소를 입력하는 화면',
    detail: '예식 일시와 도로명 주소를 입력하면 하객이 일정과 오시는 길을 확인할 수 있어요. 교통편과 주차 안내도 함께 적어 보세요.',
  },
  {
    label: '인트로 영상', image: '/images/home-wedding/app/media.png',
    alt: '햇살 속 버진로드, 한지 원앙, 달빛 왈츠 등 5초 인트로를 고르는 화면',
    detail: '청첩장을 열 때 나오는 짧은 영상을 고르세요. 5초 분량의 인트로를 미리 재생해 보고 사진과 어울리는지 확인할 수 있어요.',
  },
  {
    label: '미리보기', image: '/images/home-wedding/app/preview.png', showSample: true,
    alt: '사진 아래에 두 사람의 이름과 날짜가 놓인 전통 한지 디자인 표지',
    detail: '같은 사진과 문구를 6가지 디자인에 담아 비교해 보세요. 전송 전에 하객에게 보일 표지와 이름, 예식 날짜를 확인할 수 있어요.',
  },
  {
    label: '카카오톡 공유', image: '/images/home-wedding/app/share.png',
    alt: '보낼 디자인을 선택하고 링크를 복사하거나 카카오톡으로 공유하는 화면',
    detail: '공개한 청첩장에서 보낼 디자인을 선택하세요. 카카오톡으로 보내거나 링크를 복사해 문자에 붙여 넣을 수 있어요.',
  },
  {
    label: '방명록 관리', image: '/images/home-wedding/app/manage.png',
    alt: '공개하거나 숨긴 축하 글을 모아 보고 검색하는 방명록 관리 화면',
    detail: '하객이 남긴 축하 글을 이름이나 내용으로 찾아보세요. 글을 숨기거나 다시 공개할 수 있어요.',
  },
];

export default function AppFeatures({ children }: { children?: ReactNode }) {
  const [selected, select] = useState(0);
  const feature = APP_FEATURES[selected];
  return <section id="app-features" aria-labelledby="features-title" className={styles.features}>
    <div className={styles.featureCopy}>
      <h2 id="features-title">앱에서 만드는 과정</h2>
      <p>기능을 고르면 해당 앱 화면을 볼 수 있어요.</p>
      <div className={styles.featureChoices} role="group" aria-label="앱 기능 선택">
        {APP_FEATURES.map(({ label }, index) =>
          <button type="button" key={label} aria-pressed={index === selected}
            aria-controls="feature-description feature-image" onClick={() => select(index)}>
            {label}
          </button>
        )}
      </div>
      <div id="feature-description" aria-live="polite" aria-atomic="true">
        <h3>{feature.label}</h3>
        <p>{feature.detail}</p>
        {feature.showSample && children}
      </div>
    </div>
    <a id="feature-image" className={styles.featureImage} href={feature.image} {...getHomeLinkRenderProps(true)}>
      <Image key={feature.image} src={feature.image} width={1080} height={1920} alt={feature.alt} loading="lazy" />
      <span>이미지 크게 보기 · 새 창</span>
    </a>
    <a className={styles.primaryLink} href={PLAY_STORE_URL} {...getHomeLinkRenderProps(true)}>
      Google Play에서 다운로드<span className={styles.visuallyHidden}> (새 창)</span>
    </a>
  </section>;
}
