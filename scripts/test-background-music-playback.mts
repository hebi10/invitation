import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Exercise the real component handlers with a controllable audio element.
const source = ts.transpileModule(readFileSync(new URL('../src/components/media/BackgroundMusic.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
interface Element {
  type: string;
  props: {
    ref?: { current: unknown };
    onClick?: () => Promise<void> | void;
    onError?: () => void;
    children?: unknown;
    role?: string;
    'aria-label'?: string;
  };
}
function descendants(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (!node || typeof node !== 'object') return [];
  const element = node as Element;
  return [element, ...descendants(element.props?.children)];
}
const statusMessages = (node: unknown) => descendants(node).filter(element => element.props.role === 'status');
function pendingPlayback() {
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((_, onReject) => { reject = onReject; });
  return { promise, reject };
}
function mount(autoPlay = true, overrides: Record<string, unknown> = {},
  playback: Error | Promise<void> | null = new Error('Playback failed')) {
  const document = new EventTarget();
  const effects: Array<() => void | (() => void)> = [];
  let cleanups: Array<void | (() => void)> = [];
  const states: unknown[] = [];
  let stateIndex = 0;
  let attempts = 0;
  let loads = 0;
  const audio = { paused: true, volume: 0, error: null as object | null, load() { loads++; this.error = null; }, pause() { this.paused = true; }, async play() {
    attempts += 1;
    if (playback instanceof Error) throw playback;
    this.paused = false;
    if (playback) await playback;
  } };
  const refs: Array<{ current: unknown }> = [];
  let refIndex = 0;
  const exports: Record<string, (props: object) => unknown> = {};
  const jsx = (type: string, props: object) => ({ type, props });
  runInNewContext(source, {
    exports, document,
    window: { scrollY: 0, addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout },
    console: { error() {} },
    require(id: string) {
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react') return {
        useState: (initial: unknown) => {
          const index = stateIndex++;
          if (!(index in states)) states[index] = initial;
          return [states[index], (value: unknown) => { states[index] = value; }];
        },
        useRef: (initial: unknown) => {
          const index = refIndex++;
          return refs[index] ??= { current: index === 0 ? audio : initial };
        },
        useCallback: (callback: unknown) => callback,
        useEffect: (effect: () => void | (() => void)) => effects.push(effect),
      };
      if (id.includes('musicLibrary')) return { DEFAULT_INVITATION_MUSIC_VOLUME: 0.35, clampInvitationMusicVolume: (value: number) => value };
      return { default: {} };
    },
  });
  const render = () => {
    effects.length = 0;
    stateIndex = 0;
    refIndex = 0;
    return exports.default({ musicUrl: '/sample.mp3', autoPlay, ...overrides }) as {
      props: { children: Array<{ type: string; props: { ref: { current: unknown }; onClick: () => Promise<void>; onError: () => void; children: unknown; 'aria-label': string } }> };
    };
  };
  const tree = render();
  const control = tree.props.children.find((child) => child?.type === 'button')!;
  const runEffects = () => {
    cleanups.forEach(cleanup => cleanup?.());
    cleanups = effects.map(effect => effect());
  };
  runEffects();
  return { audio, document, control, tree, render, runEffects, unblock: () => { playback = null; }, attempts: () => attempts, loads: () => loads };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
const wedding = { alignToInvitation: true };
const instant = mount(true, wedding, null);
instant.runEffects();
await flush();
assert.equal(instant.attempts(), 1, 'A public wedding attempts playback before any gesture, once across Strict Mode effect replays');
assert.equal(instant.audio.paused, false);
await instant.control.props.onClick();
instant.document.dispatchEvent(new Event('click'));
assert.equal(instant.audio.paused, true, 'A guest who stops the music keeps it off');

for (const gesture of ['click', 'touchend', 'keydown']) {
  const blocked = mount(true, wedding, new DOMException('Permission required', 'NotAllowedError'));
  await flush();
  assert.equal(blocked.attempts(), 1);
  const waiting = blocked.render();
  assert.equal(statusMessages(waiting).length, 0, 'Browser autoplay policy is not a music failure');
  assert.equal(descendants(waiting).some(node => node.props['aria-label'] === '음악 안내 닫기'), false);
  assert.ok(descendants(waiting).some(node => node.props['aria-label'] === '음악 켜기'));
  blocked.unblock();
  blocked.document.dispatchEvent(new Event('scroll'));
  assert.equal(blocked.attempts(), 1, 'Scroll is not a reliable playback gesture');
  blocked.document.dispatchEvent(new Event(gesture));
  blocked.document.dispatchEvent(new Event('click'));
  await flush();
  assert.equal(blocked.attempts(), 2, 'One gesture, including an intro skip, starts music just once');
  assert.equal(blocked.audio.paused, false);
}

const direct = mount(true, wedding, new DOMException('Permission required', 'NotAllowedError'));
await flush();
direct.unblock();
direct.control.props.ref.current = { contains: (target: unknown) => target === direct.document };
direct.document.dispatchEvent(new Event('touchend'));
direct.document.dispatchEvent(new Event('click'));
assert.equal(direct.attempts(), 1, 'A touch on the control is not a page-level retry');
await direct.control.props.onClick();
assert.equal(direct.audio.paused, false);

const badFile = mount(true, wedding, new DOMException('Decode error', 'NotSupportedError'));
await flush();
assert.equal(statusMessages(badFile.render()).length, 1, 'Real errors remain visible on initial playback');
badFile.document.dispatchEvent(new Event('click'));
assert.equal(badFile.attempts(), 1, 'Media failures wait for an explicit retry');
badFile.unblock();
await badFile.control.props.onClick();
assert.equal(badFile.audio.paused, false);

const delayedSource = { ...wedding, musicUrl: '', loadError: true };
const delayed = mount(true, delayedSource, null);
assert.equal(delayed.attempts(), 0, 'A failed URL lookup has no source to play');
delayedSource.musicUrl = '/resolved.mp3';
delayedSource.loadError = false;
delayed.render();
delayed.runEffects();
await flush();
assert.equal(delayed.attempts(), 1, 'Playback starts when the URL becomes available');
assert.equal(statusMessages(delayed.render()).length, 0);

const slow = pendingPlayback();
const changingTrack = { ...wedding, musicUrl: '/old.mp3' };
const changing = mount(true, changingTrack, slow.promise);
changing.unblock();
changingTrack.musicUrl = '/new.mp3';
changing.render();
changing.runEffects();
slow.reject(new DOMException('Source changed', 'AbortError'));
await flush();
assert.equal(changing.attempts(), 2, 'A pending track must not block a newly resolved URL');
assert.equal(statusMessages(changing.render()).length, 0, 'The old request cannot report an error on the new track');
assert.equal(changing.audio.paused, false);

const pending = pendingPlayback();
const interrupted = mount(true, wedding, pending.promise);
await interrupted.control.props.onClick();
pending.reject(new DOMException('Paused', 'AbortError'));
await flush();
interrupted.document.dispatchEvent(new Event('click'));
assert.equal(interrupted.attempts(), 1);
assert.equal(interrupted.audio.paused, true);
assert.equal(statusMessages(interrupted.render()).length, 0, 'Pausing during buffering does not cause an error');

const mediaFailure = pendingPlayback();
const stalled = mount(true, wedding, mediaFailure.promise);
stalled.audio.error = { code: 2 };
stalled.tree.props.children.find(child => child?.type === 'audio')!.props.onError();
mediaFailure.reject(new DOMException('Network interrupted', 'AbortError'));
await flush();
assert.equal(statusMessages(stalled.render()).length, 1);
stalled.unblock();
await stalled.control.props.onClick();
assert.equal(stalled.attempts(), 2, 'A single retry reloads music even if the browser has not updated paused yet');
assert.equal(statusMessages(stalled.render()).length, 0);

const player = mount();
player.document.dispatchEvent(new Event('click'));
await flush();
assert.equal(player.attempts(), 1);
player.unblock();
player.document.dispatchEvent(new Event('click'));
await flush();
assert.equal(player.audio.paused, false, 'A second gesture retries after browser playback rejection');
player.document.dispatchEvent(new Event('keydown'));
await flush();
assert.equal(player.attempts(), 2, 'Successful autoplay does not restart on later gestures');
const disabled = mount(false, wedding);
disabled.unblock();
disabled.document.dispatchEvent(new Event('click'));
await flush();
assert.equal(disabled.attempts(), 0, 'Disabled autoplay waits for its own control');
await disabled.control.props.onClick();
assert.equal(disabled.audio.paused, false, 'Preview visitors can still turn music on manually');
const manual = mount();
manual.unblock();
manual.control.props.ref.current = { contains: (target: unknown) => target === manual.document };
manual.document.dispatchEvent(new Event('touchstart'));
await flush();
assert.equal(manual.attempts(), 0, 'Touching the music control does not also trigger page autoplay');
await manual.control.props.onClick();
assert.equal(manual.attempts(), 1, 'Its click handler starts playback once');
manual.control.props.ref.current = null;
manual.audio.pause();
manual.document.dispatchEvent(new Event('keydown'));
await flush();
assert.equal(manual.audio.paused, true, 'Manual playback is not restarted by other page interactions');

const recovery = mount(false);
assert.equal(recovery.control.props['aria-label'], '음악 켜기');
recovery.audio.error = { code: 2 };
recovery.tree.props.children.find(child => child?.type === 'audio')!.props.onError();
const failedTree = recovery.render();
assert.ok(statusMessages(failedTree).some(child => String(child.props.children).includes('불러오지 못했어요')), 'A failed audio request has a visible explanation');
const retry = failedTree.props.children.find(child => child?.type === 'button')!;
assert.equal(retry.props['aria-label'], '음악 다시 시도');
const initialLoads = recovery.loads();
recovery.unblock();
await retry.props.onClick();
assert.equal(recovery.loads(), initialLoads + 1, 'Explicit retry reloads the failed media resource');
assert.equal(recovery.audio.paused, false);
const playingTree = recovery.render();
const stop = playingTree.props.children.find(child => child?.type === 'button')!;
assert.equal(stop.props['aria-label'], '음악 끄기');
assert.equal(statusMessages(playingTree).length, 0, 'Successful retry clears the error');
await stop.props.onClick();
assert.equal(recovery.audio.paused, true);
let lookupRetries = 0;
const missingUrl = mount(false, { musicUrl: '', loadError: true, onRetryLoad: () => lookupRetries++ });
assert.equal(missingUrl.control.props['aria-label'], '음악 다시 시도');
await missingUrl.control.props.onClick();
assert.equal(lookupRetries, 1, 'Storage URL lookup failures can be retried before an audio source exists');

const dismissible = mount(false);
dismissible.tree.props.children.find(child => child?.type === 'audio')!.props.onError();
const errorTree = dismissible.render();
const dismiss = descendants(errorTree).find(element => element.props['aria-label'] === '음악 안내 닫기');
assert.ok(dismiss, 'Music failures offer a dismiss control so invitation content can be read');
await dismiss.props.onClick!();
const dismissedTree = dismissible.render();
assert.equal(statusMessages(dismissedTree).length, 0, 'Dismissing a notice removes the overlay');
const dismissedRetry = descendants(dismissedTree).find(element => element.props['aria-label'] === '음악 다시 시도');
assert.ok(dismissedRetry, 'Retry stays discoverable after the notice is dismissed');
await dismissedRetry.props.onClick!();
assert.equal(statusMessages(dismissible.render()).length, 1, 'A failed explicit retry explains the failure again');

const missingDismiss = descendants(missingUrl.render()).find(element => element.props['aria-label'] === '음악 안내 닫기');
assert.ok(missingDismiss, 'Source lookup errors can also be dismissed');
await missingDismiss.props.onClick!();
const missingRetry = descendants(missingUrl.render()).find(element => element.props['aria-label'] === '음악 다시 시도');
assert.ok(missingRetry);
await missingRetry.props.onClick!();
assert.equal(lookupRetries, 2, 'Dismissing a lookup error keeps the load retry working');

const noticeGesture = mount();
noticeGesture.tree.props.children.find(child => child?.type === 'audio')!.props.onError();
const noticeTree = noticeGesture.render();
const root = noticeTree as unknown as Element;
assert.ok(root.props.ref);
root.props.ref.current = { contains: (target: unknown) => target === noticeGesture.document };
noticeGesture.document.dispatchEvent(new Event('touchstart'));
const noticeDismiss = descendants(noticeTree).find(element => element.props['aria-label'] === '음악 안내 닫기')!;
await noticeDismiss.props.onClick!();
noticeGesture.document.dispatchEvent(new Event('click'));
await flush();
assert.equal(noticeGesture.attempts(), 0, 'Dismissing the notice must not trigger page autoplay or restart a failed request');
assert.equal(statusMessages(noticeGesture.render()).length, 0);
console.log('Background music playback checks passed');
