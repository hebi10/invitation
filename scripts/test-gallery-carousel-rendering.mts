import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The project's preserved JSX is compiled by tsx with the classic runtime here.
Object.assign(globalThis, { React });

register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
const { default: GalleryGridShared } = await import(
  '../src/components/sections/Gallery/GalleryGridShared.tsx'
);
const { default: WeddingGallerySwiper } = await import(
  '../src/components/sections/Gallery/WeddingGallerySwiper.tsx'
);
const { default: WeddingGallery } = await import(
  '../src/app/_components/public-invitations/wedding/WeddingGallery.tsx'
);

// Invoke the rendered Image error callbacks inside an SSR hook owner so React
// applies the actual component state updates without adding a DOM test runtime.
const findImages = (node: React.ReactNode): React.ReactElement<{ src: string; onError: () => void }>[] => {
  if (!React.isValidElement(node)) return [];
  const props = node.props as { src?: string; onError?: () => void; children?: React.ReactNode | ((state: { isActive: boolean }) => React.ReactNode) };
  if (props.src && props.onError) return [node as React.ReactElement<{ src: string; onError: () => void }>];
  const children = typeof props.children === 'function' ? props.children({ isActive: true }) : props.children;
  return React.Children.toArray(children).flatMap(findImages);
};
for (const variant of ['simple', 'gyeol'] as const) {
  for (const distinctPreview of [true, false]) {
    const original = 'https://example.com/original.jpg';
    const preview = distinctPreview ? 'https://example.com/preview.jpg' : original;
    const attempts: string[] = [];
    function FailureHarness() {
      const tree = WeddingGallerySwiper({
        images: ['/first.jpg', original], previewImages: ['/first.jpg', preview],
        variant, reducedMotion: true, altPrefix: '갤러리', onOpen: () => undefined,
      });
      const failedPhoto = findImages(tree).filter((image) => image.props.src === preview || image.props.src === original);
      if (failedPhoto.length) {
        assert.equal(failedPhoto.length, variant === 'gyeol' ? 2 : 1,
          'The slide and any companion should share the same fallback source');
        attempts.push(failedPhoto[0].props.src);
        assert.ok(attempts.length <= 2, 'Image failures must not retry indefinitely');
        failedPhoto[failedPhoto.length - 1].props.onError();
      }
      return tree;
    }
    const failed = renderToStaticMarkup(React.createElement(FailureHarness));
    assert.deepEqual(attempts, distinctPreview ? [preview, original] : [original]);
    assert.match(failed, /사진을 불러오지 못했습니다/);
    assert.match(failed, /눌러서 원본 보기/);
    assert.match(failed, /2번째 사진 크게 보기/, 'Failed photos retain their enlargement action');
    if (variant === 'gyeol') {
      assert.match(failed, /2번째 사진 선택/, 'Failed companions remain selectable');
    }
  }
}

const styles = {
  imageGrid: 'image-grid', imageWrapper: 'image-wrapper', carousel: 'carousel',
  carouselControls: 'carousel-controls', carouselButton: 'carousel-button',
  carouselCounter: 'carousel-counter',
};
const render = (images: string[], layout?: 'grid' | 'carousel') =>
  renderToStaticMarkup(React.createElement(GalleryGridShared, { images, layout, styles }));

assert.equal(render([], 'carousel'), '', 'Empty galleries should remain absent');
const single = render(['/one.jpg'], 'carousel');
assert.match(single, /class="carousel"/, 'Carousel should reserve a single portrait slot');
assert.equal((single.match(/class="image-wrapper"/g) ?? []).length, 1);
assert.equal((single.match(/disabled=""/g) ?? []).length, 2, 'Single photo disables both controls');
assert.match(single, /aria-live="polite"[^>]*>1 \/ 1</, 'Counter should announce position');
const multiple = render(['/one.jpg', '/two.jpg'], 'carousel');
assert.match(multiple, />이전 사진<\/button>/);
assert.match(multiple, />다음 사진<\/button>/);
assert.equal((multiple.match(/disabled=""/g) ?? []).length, 1);
const grid = render(Array.from({ length: 7 }, (_, i) => `/${i}.jpg`));
assert.match(grid, /class="image-grid"/);
assert.match(grid, /더보기\(1장\)/);
assert.doesNotMatch(grid, /carousel-controls/);

const albumImages = ['/cover.jpg', '/one.jpg', '/two.jpg', '/three.jpg', '/closing.jpg'];
const albumPreviews = albumImages.map((image) => image.replace('.jpg', '-preview.jpg'));
const selectedAlbum = renderToStaticMarkup(React.createElement(GalleryGridShared, {
  images: albumImages, previewImages: albumPreviews, editorialOverview: true,
  overviewIndices: [3, 1, 3, -1, 99, 1.5, Number.NaN], styles, imageAltPrefix: '앨범',
}));
assert.deepEqual(
  [...selectedAlbum.matchAll(/aria-label="앨범 (\d+)번째 사진 크게 보기"/g)].map((match) => Number(match[1])),
  [4, 2],
  'Overview selection keeps original photo indices and ignores invalid or repeated entries'
);
assert.deepEqual(
  [...selectedAlbum.matchAll(/data-photo-position="(\d+)"/g)].map((match) => Number(match[1])),
  [1, 2],
  'Layout positions follow the visible sequence, independently of original photo indices'
);
assert.match(selectedAlbum, /data-photo-count="2"/);
assert.match(selectedAlbum, /three-preview\.jpg/);
assert.match(selectedAlbum, /one-preview\.jpg/);
assert.doesNotMatch(selectedAlbum, /Our story/);
const emptyAlbumSelection = renderToStaticMarkup(React.createElement(GalleryGridShared, {
  images: albumImages, editorialOverview: true, overviewIndices: [], styles,
}));
assert.doesNotMatch(emptyAlbumSelection, /번째 사진 크게 보기/);
assert.match(emptyAlbumSelection, /aria-label="전체 사진 5장 보기"/,
  'An empty overview keeps every saved photo reachable through the full gallery');

type InteractiveElementProps = {
  children?: React.ReactNode;
  src?: string;
  role?: string;
  hidden?: boolean;
  loading?: string;
  disabled?: boolean;
  'aria-label'?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onTouchStart?: (event: React.TouchEvent<HTMLDivElement>) => void;
  onTouchMove?: (event: React.TouchEvent<HTMLDivElement>) => void;
  onTouchEnd?: (event: React.TouchEvent<HTMLDivElement>) => void;
  onTouchCancel?: (event: React.TouchEvent<HTMLDivElement>) => void;
};
function findElements(node: React.ReactNode): React.ReactElement<InteractiveElementProps>[] {
  if (!React.isValidElement<InteractiveElementProps>(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(findElements)];
}
const popupSteps = [
  { action: '앨범 4번째 사진 크게 보기', image: undefined },
  { action: '다음 이미지', image: '/three.jpg' },
  { action: '이전 이미지', image: '/closing.jpg' },
  { action: '갤러리 크게 보기 닫기', image: '/three.jpg' },
  { action: '전체 사진 5장 보기', image: undefined },
  { action: undefined, image: undefined },
];
for (const overviewProps of [
  { editorialOverview: true, overviewIndices: [3, 1] },
  { gridOverview: true },
]) {
  let popupStep = 0;
  function OverviewPopupHarness() {
    const tree = GalleryGridShared({
      images: albumImages, previewImages: albumPreviews,
      ...overviewProps, styles, imageAltPrefix: '앨범',
    });
    const elements = findElements(tree);
    const popupPhoto = elements.find((element) => element.props.src && !element.props.src.includes('-preview'));
    const step = popupSteps[popupStep];
    assert.equal(popupPhoto?.props.src, step.image,
      `Popup step ${popupStep}: selection and navigation use the complete original photo sequence`);
    if (popupStep === popupSteps.length - 1) {
      const list = elements.find((element) => element.props.role === 'list' && element.props['aria-label'] === '전체 사진 목록');
      assert.ok(list, 'The full-gallery action opens a selectable photo list instead of the first enlarged photo');
      assert.equal(findElements(list).filter((element) => element.props.src).length, albumImages.length);
    }
    if (step.action) {
      const button = elements.find((element) => element.props['aria-label'] === step.action);
      assert.ok(button?.props.onClick, `Missing gallery action: ${step.action}`);
      popupStep += 1;
      button.props.onClick({ currentTarget: { focus() {} } } as unknown as React.MouseEvent<HTMLButtonElement>);
    }
    return tree;
  }
  renderToStaticMarkup(React.createElement(OverviewPopupHarness));
  assert.equal(popupStep, popupSteps.length - 1);
}

const click = (element: React.ReactElement<InteractiveElementProps> | undefined) => {
  assert.ok(element?.props.onClick, 'The requested gallery action must be available');
  element.props.onClick({ currentTarget: { focus() {} } } as unknown as React.MouseEvent<HTMLButtonElement>);
};
const touch = (x: number, y: number, touches = 1) => ({
  touches: Array.from({ length: touches }, (_, identifier) => ({ identifier, clientX: x, clientY: y })),
  changedTouches: [{ identifier: 0, clientX: x, clientY: y }],
}) as unknown as React.TouchEvent<HTMLDivElement>;

for (const count of [1, 18]) {
  const images = Array.from({ length: count }, (_, index) => `/original-${index}.jpg`);
  const previews = Array.from({ length: count }, (_, index) => `/preview-${index}.jpg`);
  let phase = 0;
  function FullGalleryHarness() {
    const [, forceRender] = React.useReducer((value: number) => value + 1, 0);
    const tree = GalleryGridShared({ images, previewImages: previews, gridOverview: true, styles, imageAltPrefix: '사진첩' });
    const elements = findElements(tree);
    const action = (label: string) => elements.find((element) => element.props['aria-label'] === label);
    const list = elements.find((element) => element.props.role === 'list' && element.props['aria-label'] === '전체 사진 목록');
    const original = elements.find((element) => element.props.src?.startsWith('/original-'));
    const swipeSurface = elements.find((element) => element.props.onTouchEnd);
    const swipe = (x: number, y = 0) => {
      assert.ok(swipeSurface?.props.onTouchStart && swipeSurface.props.onTouchEnd, 'Enlarged photos provide touch navigation');
      swipeSurface.props.onTouchStart(touch(150, 150));
      swipeSurface.props.onTouchEnd(touch(150 + x, 150 + y, 0));
    };
    switch (phase) {
      case 0:
        click(action(`전체 사진 ${count}장 보기`));
        break;
      case 1: {
        assert.ok(list, 'Opening all photos must show the list');
        const thumbnails = findElements(list).filter((element) => element.props.src);
        assert.deepEqual(thumbnails.map((element) => element.props.src), previews, 'Every saved photo is reachable in order');
        assert.ok(thumbnails.every((element) => element.props.loading === 'lazy'), 'The full list keeps thumbnail loading deferred');
        assert.equal(original, undefined, 'Opening the list must not load an enlarged original');
        click(findElements(list).find((element) => element.props['aria-label'] === `사진첩 ${count}번째 사진 크게 보기`));
        break;
      }
      case 2:
        assert.equal(original?.props.src, `/original-${count - 1}.jpg`, 'Selecting a list thumbnail opens its corresponding original');
        assert.equal(action('다음 이미지')?.props.disabled, true, 'The last photo cannot advance past the list');
        swipe(-100);
        break;
      case 3:
        assert.equal(original?.props.src, `/original-${count - 1}.jpg`, 'A left swipe at the last photo is a no-op');
        swipe(100);
        break;
      case 4:
        assert.equal(original?.props.src, count === 1 ? '/original-0.jpg' : '/original-16.jpg', 'A right swipe selects the previous photo without wrapping a single photo');
        swipe(60, 110);
        break;
      case 5:
        assert.equal(original?.props.src, count === 1 ? '/original-0.jpg' : '/original-16.jpg', 'Vertical gestures must not change photos');
        swipe(-20);
        break;
      case 6:
        assert.equal(original?.props.src, count === 1 ? '/original-0.jpg' : '/original-16.jpg', 'Short touches must not change photos');
        swipeSurface?.props.onTouchStart?.(touch(150, 150));
        swipeSurface?.props.onTouchMove?.(touch(150, 150, 2));
        swipeSurface?.props.onTouchEnd?.(touch(50, 150, 0));
        break;
      case 7:
        assert.equal(original?.props.src, count === 1 ? '/original-0.jpg' : '/original-16.jpg', 'Pinch gestures must not change photos');
        swipeSurface?.props.onTouchStart?.(touch(150, 150));
        swipeSurface?.props.onTouchCancel?.(touch(150, 150, 0));
        swipeSurface?.props.onTouchEnd?.(touch(50, 150, 0));
        break;
      case 8:
        assert.equal(original?.props.src, count === 1 ? '/original-0.jpg' : '/original-16.jpg', 'Canceled touches must not change photos');
        swipe(-100);
        break;
      case 9:
        assert.equal(original?.props.src, `/original-${count - 1}.jpg`, 'A left swipe selects the next photo');
        click(action('전체 사진 목록으로 돌아가기'));
        break;
      case 10:
        assert.ok(list, 'The enlarged photo can return to the complete list');
        assert.equal(original, undefined);
        click(action('갤러리 크게 보기 닫기'));
        break;
      case 11:
        assert.equal(elements.some((element) => element.props.role === 'dialog'), false, 'Closing the list dismisses the same gallery dialog');
        return tree;
    }
    phase += 1;
    forceRender();
    return tree;
  }
  renderToStaticMarkup(React.createElement(FullGalleryHarness));
  assert.equal(phase, 11);
}

for (const theme of ['simple', 'classic-r', 'romantic', 'gyeol', 'emotional'] as const) {
  const themed = renderToStaticMarkup(React.createElement(WeddingGallery, {
    theme, images: albumImages, previewImages: albumPreviews,
    overviewIndices: [2], imageAltPrefix: '테마', styles,
  }));
  assert.match(themed, new RegExp(`data-gallery-variant="${theme}"`),
    `${theme}: must use its own swiper variant`);
  assert.deepEqual(
    [...themed.matchAll(/aria-label="테마 (\d+)번째 사진 크게 보기"/g)].map((match) => Number(match[1])),
    [1, 2, 3, 4, 5],
    `${theme}: every saved photo remains in the slider in its original order`
  );
  assert.doesNotMatch(themed, /(?:data-photo-position|더보기)/,
    `${theme}: old thumbnail grid or more-button must not replace the slider`);
}

for (const theme of ['simple', 'vow'] as const) {
  for (const count of [0, 1, 2, 5]) {
    const gallery = renderToStaticMarkup(React.createElement(WeddingGallery, {
      theme, images: albumImages.slice(0, count), imageAltPrefix: '웨딩', styles,
    }));
    const thumbnailCount = theme === 'simple' && count > 1 ? Math.min(count, 3) : 0;
    assert.equal((gallery.match(/aria-label="웨딩 \d+번째 사진 선택"/g) ?? []).length, thumbnailCount);
    assert.equal(gallery.includes('aria-current="true"'), thumbnailCount > 0);
  }
}

for (const count of [0, 1, 2, 3, 4, 5]) {
  const gallery = renderToStaticMarkup(React.createElement(WeddingGallery, {
    theme: 'emotional', images: albumImages.slice(0, count),
    imageAltPrefix: '가든', styles,
  }));
  if (count === 0) {
    assert.equal(gallery, '', 'Empty natural galleries have no heading or unusable slider');
    continue;
  }
  assert.match(gallery, /data-gallery-variant="emotional"/);
  assert.deepEqual(
    [...gallery.matchAll(/aria-label="가든 (\d+)번째 사진 크게 보기"/g)].map((match) => Number(match[1])),
    Array.from({ length: count }, (_, index) => index + 1),
    `Natural gallery with ${count} saved photos exposes every ordered slide`
  );
}

for (const distinctPreview of [true, false]) {
  const original = '/natural-original.jpg';
  const preview = distinctPreview ? '/natural-preview.jpg' : original;
  const attempts: string[] = [];
  function NaturalFailureHarness() {
    const tree = GalleryGridShared({
      images: [original], previewImages: [preview], gridOverview: true,
      styles, imageAltPrefix: '가든',
    });
    const photo = findImages(tree)[0];
    if (photo) {
      attempts.push(photo.props.src);
      assert.ok(attempts.length <= 2, 'Natural photo fallback must stop after preview and original fail');
      photo.props.onError();
    }
    return tree;
  }
  const failed = renderToStaticMarkup(React.createElement(NaturalFailureHarness));
  assert.deepEqual(attempts, distinctPreview ? [preview, original] : [original],
    'Natural previews retry the original once and do not retry an identical URL');
  assert.match(failed, /사진을 불러오지 못했습니다/);
  assert.match(failed, /눌러서 원본 보기/);
  assert.match(failed, /aria-label="가든 1번째 사진 크게 보기"/);
  assert.doesNotMatch(failed, /이미지 로딩 중/, 'Failed natural previews must leave the loading state');
}

const overviewFailures: string[] = [];
function OverviewFailureHarness() {
  const tree = GalleryGridShared({
    images: albumImages, previewImages: albumPreviews, editorialOverview: true,
    overviewIndices: [2], styles,
  });
  const photo = findImages(tree)[0];
  if (photo) {
    overviewFailures.push(photo.props.src);
    assert.ok(overviewFailures.length <= 2, 'Overview fallback must stop after preview and original fail');
    photo.props.onError();
  }
  return tree;
}
const unavailableOverview = renderToStaticMarkup(React.createElement(OverviewFailureHarness));
assert.deepEqual(overviewFailures, ['/two-preview.jpg', '/two.jpg']);
assert.match(unavailableOverview, /사진을 불러오지 못했습니다/);
assert.match(unavailableOverview, /3번째 사진 크게 보기/);

for (const swiperVariant of ['simple', 'romantic', 'emotional', 'classic-r', 'gyeol'] as const) {
  const renderSwiper = (images: string[]) => renderToStaticMarkup(React.createElement(GalleryGridShared, {
    images, layout: 'carousel', swiperVariant, styles,
  }));
  assert.equal(renderSwiper([]), '', `${swiperVariant}: empty gallery remains absent`);
  const one = renderSwiper(['/one.jpg']);
  assert.match(one, new RegExp(`data-gallery-variant="${swiperVariant}"`));
  assert.doesNotMatch(one, /이전 사진|다음 사진/, 'A single photo does not show unusable navigation');
  assert.doesNotMatch(one, /다른 사진 선택/, 'A single photo does not duplicate itself into an album');
  const seven = renderSwiper(Array.from({ length: 7 }, (_, i) => `/${i}.jpg`));
  assert.equal((seven.match(/swiper-slide"/g) ?? []).length, 7, 'Every photo is reachable without a separate more button');
  assert.doesNotMatch(seven, /더보기/);
  assert.match(seven, /다음 사진/);
  assert.match(seven, /aria-label="7장 중 1번째 사진"/, 'The current photo remains available through the numeric counter');
  if (swiperVariant === 'simple' || swiperVariant === 'gyeol') {
    assert.doesNotMatch(seven, /<span style="width:/, 'Simple and classic galleries use the counter without a duplicate progress indicator');
  } else {
    assert.match(seven, /<span style="width:/, 'Other gallery variants retain their progress indicator');
  }
  if (swiperVariant === 'romantic' || swiperVariant === 'gyeol') {
    assert.match(seven, /aria-label="다른 사진 선택"/);
    assert.equal((seven.match(/번째 사진 선택"/g) ?? []).length, 2, 'Albums provide two companion photos');
    assert.doesNotMatch(seven, /1번째 사진 선택"/, 'The active hero is excluded from companion photos');
    const two = renderSwiper(['/one.jpg', '/two.jpg']);
    assert.equal((two.match(/번째 사진 선택"/g) ?? []).length, 1, 'A two-photo album never repeats a companion');
  } else {
    assert.doesNotMatch(seven, /다른 사진 선택/, 'Single-photo and strip layouts stay focused on their track');
  }
}
console.log('Gallery carousel server rendering checks passed');
