import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import './test-css-module-register.cjs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WEDDING_INVITATION_THEME_KEYS, type WeddingThemeKey } from '../src/lib/invitationThemes.ts';
import type { EventInvitationRouteOptions } from '../src/app/_components/eventPageThemes.ts';

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
// Keep component identities and React contexts on the same loader as their TSX imports.
const requireApp = createRequire(import.meta.url);
const { default: SampleInvitationPage } = requireApp('../src/app/sample-invitation/page.tsx') as typeof import('../src/app/sample-invitation/page.tsx');
const { default: SampleInvitation } = requireApp('../src/app/sample-invitation/SampleInvitation.tsx') as typeof import('../src/app/sample-invitation/SampleInvitation.tsx');
const { QueryClient, QueryClientProvider } = requireApp('@tanstack/react-query') as typeof import('@tanstack/react-query');

export const themes = WEDDING_INVITATION_THEME_KEYS;

function renderWithQueryClient(children: React.ReactNode) {
  const client = new QueryClient();
  try {
    return renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, children));
  } finally {
    client.clear();
  }
}

export async function renderWeddingRoute(options: EventInvitationRouteOptions) {
  const { EventInvitationRoutePage } = requireApp('../src/app/_components/EventInvitationPage.tsx');
  const { AnonymousAdminProvider } = requireApp('../src/contexts/AdminContext.tsx');
  return renderWithQueryClient(React.createElement(AnonymousAdminProvider, null,
    React.createElement(EventInvitationRoutePage, options)
  ));
}

// Use the development-only fictional sample so these tests never fetch or post guest data.
export async function renderWeddingSample(theme: WeddingThemeKey, query: Record<string, string> = {}) {
  const element = await SampleInvitationPage({
    searchParams: Promise.resolve({ theme, qaUI07: '1', embed: '1', ...query }),
  });
  assert.equal(element.type, SampleInvitation);
  // The sample returns an AppQueryProvider. Own its client so the 10-minute
  // guestbook cache timer is cleared immediately after the render.
  const { children } = SampleInvitation(element.props).props;
  const html = renderWithQueryClient(children);
  assert.ok(html.includes(`data-sample-design="${theme}"`), `${theme} sample route`);
  assert.ok(html.includes(`data-design="${theme}"`), `${theme} wedding page`);
  return html;
}
