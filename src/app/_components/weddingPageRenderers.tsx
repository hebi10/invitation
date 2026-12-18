import React, { Fragment } from 'react';
import type { ComponentType, ReactNode } from 'react';

import {
  resolveCeremonyScheduleDetail,
  resolveInvitationPageDataByTheme,
  resolveReceptionScheduleDetail,
} from '@/lib/invitationThemePageData';
import type { InvitationPage, InvitationScheduleDetail } from '@/types/invitationPage';
import type { InvitationThemeKey } from '@/lib/invitationThemes';
import { WEDDING_INVITATION_THEME_KEYS } from '@/lib/invitationThemes';

import { getPostcardPhotoSequence } from '@/lib/postcardPhotoSequence';
import { resolvePhotoCrop } from '@/contracts/weddingPhoto';
import { WeddingClosing } from './WeddingClosing';
import type { WeddingPageReadyState } from './weddingPageState';
import type { WeddingInvitationRouteOptions } from './weddingThemes';

export interface WeddingThemeRendererProps {
  state: WeddingPageReadyState;
  options: WeddingInvitationRouteOptions;
}

export type WeddingThemeSectionSlot = (
  props: WeddingThemeRendererProps
) => ReactNode;

export const WEDDING_THEME_CLOSING_DEFINITIONS = WEDDING_INVITATION_THEME_KEYS.map(
  key => ({ key, renderClosing: true })
);

export function getWeddingThemeClosingDefinition(theme: InvitationThemeKey) {
  const definition = WEDDING_THEME_CLOSING_DEFINITIONS.find(
    (candidate) => candidate.key === theme
  );

  if (!definition) {
    throw new Error(`웨딩 테마 마무리 정책을 찾을 수 없습니다: ${theme}`);
  }

  return definition;
}

export interface WeddingThemeRendererDefinition {
  ariaLabelSuffix?: string;
  rootClassName?: string;
  renderClosing?: boolean;
  renderLoader: WeddingThemeSectionSlot;
  sections: WeddingThemeSectionSlot[];
}

export interface WeddingClosingRendererOptions {
  renderClosing?: boolean;
  theme: InvitationThemeKey;
  canvasClassName?: string;
}

export function getClosingImage(state: WeddingPageReadyState, theme: InvitationThemeKey) {
  if (theme !== 'postcard') return undefined;
  return getPostcardPhotoSequence(state.galleryImageUrls, state.mainImageUrl, state.galleryPreviewImageUrls).closingImageUrl;
}

function closingPhotoProps(state: WeddingPageReadyState, theme: InvitationThemeKey) {
  const imageUrl = getClosingImage(state, theme);
  if (!imageUrl) return {};
  // Matching the selected URL retains the source index after cover and duplicate filtering.
  const index = state.galleryImageUrls.indexOf(imageUrl);
  const settings = state.pageConfig.pageData?.photoLayout?.gallery?.[index];
  return { imageUrl, imageCrop: resolvePhotoCrop(settings, 'postcard') };
}

export function withWeddingClosing(
  ThemeRenderer: ComponentType<WeddingThemeRendererProps>,
  options: WeddingClosingRendererOptions
) {
  function WeddingThemeRendererWithClosing(props: WeddingThemeRendererProps) {
    const renderClosing = options.renderClosing ?? true;

    return (
      <div
        className={options.canvasClassName}
        data-wedding-closing-canvas
        data-theme={options.theme}
      >
        <ThemeRenderer {...props} />
        {renderClosing ? (
          <WeddingClosing
            groomName={props.state.pageConfig.groomName}
            brideName={props.state.pageConfig.brideName}
            theme={options.theme}
            weddingDateTime={props.state.pageConfig.weddingDateTime}
            {...closingPhotoProps(props.state, options.theme)}
          />
        ) : null}
      </div>
    );
  }

  WeddingThemeRendererWithClosing.displayName = `WithWeddingClosing(${ThemeRenderer.displayName ?? ThemeRenderer.name ?? 'WeddingThemeRenderer'})`;

  return WeddingThemeRendererWithClosing;
}

export function createWeddingThemeRenderer(
  definition: WeddingThemeRendererDefinition
) {
  function WeddingThemeRenderer(props: WeddingThemeRendererProps) {
    const { state } = props;
    const isLoaderVisible = state.isLoading || state.imagesLoading;

    const pageContent = (
      <main
        role="main"
        className={definition.rootClassName}
        aria-hidden={isLoaderVisible ? true : undefined}
        style={
          isLoaderVisible
            ? {
                pointerEvents: 'none',
                visibility: 'hidden',
              }
            : undefined
        }
        aria-label={`${state.pageConfig.groomName}과 ${state.pageConfig.brideName}의 결혼식 초대장${
          definition.ariaLabelSuffix ?? ''
        }`}
      >
        {definition.sections.map((renderSection, index) => (
          <Fragment key={index}>{renderSection(props)}</Fragment>
        ))}
        {definition.renderClosing ?? true ? (
          <WeddingClosing
            groomName={state.pageConfig.groomName}
            brideName={state.pageConfig.brideName}
            theme={props.options.theme}
            weddingDateTime={state.pageConfig.weddingDateTime}
            {...closingPhotoProps(state, props.options.theme)}
          />
        ) : null}
      </main>
    );

    return (
      <>
        {isLoaderVisible ? definition.renderLoader(props) : null}
        {pageContent}
      </>
    );
  }

  WeddingThemeRenderer.displayName = 'WeddingThemeRenderer';

  return WeddingThemeRenderer;
}

export function createWeddingCalendarEvent(
  page: InvitationPage,
  weddingDate: Date,
  separator = '&',
  pageData = page.pageData
) {
  const ceremony = toRenderableScheduleDetail(
    resolveCeremonyScheduleDetail(pageData, page.venue)
  );

  return {
    date: weddingDate.getDate(),
    type: 'wedding' as const,
    title: `${page.groomName} ${separator} ${page.brideName} 결혼식`,
    description: `${ceremony?.time ?? pageData?.ceremonyTime ?? ''} ${page.venue}`.trim(),
  };
}

export function getThemePageData(page: InvitationPage, theme: InvitationThemeKey) {
  return resolveInvitationPageDataByTheme(page, theme);
}

function toRenderableScheduleDetail(detail?: InvitationScheduleDetail) {
  if (!detail) {
    return undefined;
  }

  const time = detail.time?.trim() ?? '';
  const location = detail.location?.trim() ?? '';

  if (!time && !location) {
    return undefined;
  }

  return {
    time,
    location,
  };
}

export function getCeremonySchedule(page: InvitationPage, pageData = page.pageData) {
  return toRenderableScheduleDetail(resolveCeremonyScheduleDetail(pageData, page.venue));
}

export function getReceptionSchedule(page: InvitationPage, pageData = page.pageData) {
  return toRenderableScheduleDetail(resolveReceptionScheduleDetail(pageData));
}

export function getCeremonyAddress(page: InvitationPage, pageData = page.pageData) {
  return pageData?.ceremonyAddress ?? getCeremonySchedule(page, pageData)?.location ?? '';
}

export function getCeremonyContact(_page: InvitationPage, pageData?: InvitationPage['pageData']) {
  return pageData?.ceremonyContact;
}

export function getMapDescription(page: InvitationPage, pageData = page.pageData) {
  return pageData?.mapDescription ?? '지도를 눌러 자세한 길안내를 확인해 주세요.';
}

export function shouldShowGiftInfo(state: WeddingPageReadyState) {
  return Boolean(state.giftInfo && state.hasGiftAccounts);
}
