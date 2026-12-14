import { createElement, type ComponentType } from 'react';

import { WEDDING_INVITATION_THEME_KEYS, type WeddingThemeKey, type InvitationThemeKey, isWeddingInvitationThemeKey } from '@/lib/invitationThemes';

import weddingClosingStyles from '../WeddingClosing.module.css';
import {
  getWeddingThemeClosingDefinition,
  withWeddingClosing,
  type WeddingThemeRendererProps,
} from '../weddingPageRenderers';
import { QuietCeremonyPage, WeddingBase } from '../public-invitations/wedding';

export type WeddingThemeRendererComponent = ComponentType<WeddingThemeRendererProps>;

function createDesign(key: WeddingThemeKey): WeddingThemeRendererComponent {
  if (key === 'simple') return QuietCeremonyPage;
  return function WeddingDesign(props) {
    return createElement(WeddingBase, { ...props, theme: key });
  };
}

export const WEDDING_THEME_RENDERER_REGISTRY = WEDDING_INVITATION_THEME_KEYS.map(
  key => ({ key, component: createDesign(key) })
);

const weddingThemeRendererByKey = Object.fromEntries(
  WEDDING_THEME_RENDERER_REGISTRY.map((entry) => {
    const closingDefinition = getWeddingThemeClosingDefinition(entry.key);

    return [
      entry.key,
      withWeddingClosing(entry.component, {
        renderClosing: closingDefinition.renderClosing,
        theme: entry.key,
        canvasClassName: weddingClosingStyles.canvas,
      }),
    ];
  })
) as Record<WeddingThemeKey, WeddingThemeRendererComponent>;

export function getWeddingThemeRenderer(theme: InvitationThemeKey) {
  return weddingThemeRendererByKey[isWeddingInvitationThemeKey(theme) ? theme : 'simple'];
}
