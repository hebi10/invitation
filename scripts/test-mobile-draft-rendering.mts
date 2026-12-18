import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getRequiredWeddingPageBySlug } from '../src/config/weddingPages';
import { prepareLiveDraft } from '../apps/mobile/src/features/manage/liveDraftPreview';
import { buildManageFormFromDashboard } from '../apps/mobile/src/features/manage/shared';
import { buildConfigFromForm } from '../apps/mobile/src/features/manage/buildConfigFromForm';
import { buildMobileDraftState } from '../src/app/mobile-draft-preview/buildMobileDraftState';
import { WEDDING_INTRO_DESIGNS } from '../src/lib/weddingIntroSettings';
import { CENTER_CROP } from '../src/contracts/weddingPhoto';

Object.assign(globalThis, { React });
const requireApp = createRequire(import.meta.url);
const { default: WeddingBase } = requireApp('../src/app/_components/public-invitations/wedding/WeddingBase.tsx');
const { withWeddingClosing } = requireApp('../src/app/_components/weddingPageRenderers.tsx');
const { QueryClient, QueryClientProvider } = requireApp('@tanstack/react-query');
const seed = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
const page = {
  config: { ...seed, pageData: { ...seed.pageData, themeOverrides: { simple: { greetingMessage: '기존 인사말' } } } },
  defaultTheme: 'simple', features: { maxGalleryImages: 18, showMusic: true, showCountdown: true }, published: false,
};
const dashboard = { page };
const base = buildManageFormFromDashboard(dashboard);
const form = {
  ...base, greetingMessage: '수정 중인 인사말', coverImageUrl: '/cover.jpg', coverImageThumbnailUrl: 'file://preview',
  venueGuide: [{ title: '교통 안내', content: '지하철 1번 출구\n\n버스 | 셔틀 승강장' }],
  wreathGuide: [{ title: '화환 접수', content: Array.from({ length: 15 }, (_, i) => '안내문 ' + (i + 1)).join('\n') }],
  galleryImages: ['/gallery.jpg'], galleryImageThumbnailUrls: ['/thumbnail.jpg'],
  photoLayout: {
    cover: { common: { ...CENTER_CROP, zoom: 1.6, aspect: '16:9' }, byDesign: { garden: { ...CENTER_CROP, fit: 'contain', aspect: 'original', originalRatio: 1.25 } } },
    gallery: [{ common: { ...CENTER_CROP, x: 28, zoom: 1.3, aspect: '9:16' } }],
  },
};
const config = buildConfigFromForm({ dashboard, form });
assert.equal(page.config.pageData.themeOverrides.simple.greetingMessage, '기존 인사말');
assert.deepEqual(buildManageFormFromDashboard({ page: { ...page, config } }).photoLayout, form.photoLayout);
const { content, photos } = prepareLiveDraft(config, true);
assert.deepEqual(photos, ['/cover.jpg', '/thumbnail.jpg']);
assert.equal(content.pageData.greetingMessage, form.greetingMessage);
const state = buildMobileDraftState(content, new Map([[0, 'blob:cover'], [1, 'blob:gallery']]));
const client = new QueryClient();
try {
  for (const theme of WEDDING_INTRO_DESIGNS) {
    const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
      React.createElement(WeddingBase, { theme, state, demoComments: [], showMap: false,
        options: { slug: state.pageConfig.slug, theme } })));
    assert.ok(html.includes('data-design="' + theme + '"'), theme);
    assert.ok(html.includes('수정 중인 인사말'), theme);
    assert.ok(html.includes(form.venueGuide[0].content), theme + ' 교통 안내 줄바꿈');
    assert.ok(html.includes(form.wreathGuide[0].content), theme + ' 화환 안내 15줄');
    assert.ok(html.includes('blob:cover'), theme);
    assert.ok(html.includes(theme === 'garden' ? 'object-fit:contain' : 'scale(1.6)'), theme);
    assert.ok(html.includes('scale(1.3)') && html.includes('transform-origin:28% 50%'), theme + ' gallery');
    const cover = html.match(/<div[^>]+data-wedding-cover-frame[^>]*>/)?.[0];
    assert.ok(cover?.includes('aspect-ratio:' + (theme === 'garden' ? 1.25 : 16 / 9)), theme + ' cover ratio');
    assert.ok(html.includes('aspect-ratio:' + 9 / 16), theme + ' gallery ratio');
    assert.ok(html.includes('data-cover-position="below"'), 'The photo frame cannot be enlarged by overlaid copy');
    assert.ok(!html.includes('file://preview'));
  }
  const closing = withWeddingClosing(() => null, { theme: 'postcard' });
  const galleryImageUrls = ['a', 'b', 'c', 'd', 'final'].map(name => 'blob:' + name);
  const closingState = { ...state, galleryImageUrls, galleryPreviewImageUrls: galleryImageUrls,
    pageConfig: { ...state.pageConfig, pageData: { ...state.pageConfig.pageData, photoLayout: {
      gallery: [null, null, null, null, { common: { ...CENTER_CROP, aspect: '4:3', x: 25, zoom: 1.4 } }],
    } } },
  };
  const closingHtml = renderToStaticMarkup(React.createElement(closing, { state: closingState }));
  assert.ok(closingHtml.includes('blob:final') && closingHtml.includes('aspect-ratio:' + 4 / 3)
    && closingHtml.includes('transform-origin:25% 50%'), 'Postcard closing uses the adjusted gallery photo');
} finally { client.clear(); }
console.log('모바일 작성 → 미리보기 → 청첩장 6종 렌더링과 구도 확인');
