#!/usr/bin/env python3
"""Exercise the unmodified Android editor against a runner-only QA backend."""

import importlib
import json
import os
from pathlib import Path
import re
import shlex
import signal
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlencode
from urllib.request import urlopen
import xml.etree.ElementTree as ET

from fixtures.mobile_gif_intro_qa_api import (
    FIXTURE_LINK_TOKEN, FIXTURE_SLUG, GifIntroQaApiHandler, GifIntroQaState,
)

capture = importlib.import_module('capture-mobile-android')
adb = capture.adb
PACKAGE = capture.PACKAGE
OUT = capture.ROOT / 'artifacts/mobile-gif-intro-android'
PRESET = 'intro-06'
LABEL = '페이지 넘김'
PREVIEW = f'{LABEL} GIF 미리보기'
CHROME = 'com.android.chrome'


def launch(path=''):
    url = f'exp://127.0.0.1:{capture.PORT}/--/{path}'
    adb('shell', f'am start -W -a android.intent.action.VIEW -d {shlex.quote(url)} -p {PACKAGE}')


def label(node):
    return (node.get('content-desc') or node.get('text') or '').strip()


def visible_bounds(node):
    bounds = tuple(map(int, re.findall(r'\d+', node.get('bounds', ''))))
    if len(bounds) == 4 and bounds[0] < bounds[2] and bounds[1] < bounds[3]:
        return bounds
    return None


def window_size():
    values = re.findall(r'(\d+)x(\d+)', adb('shell', 'wm', 'size').stdout.decode())
    return tuple(map(int, values[-1]))


def swipe(up):
    width, height = window_size()
    low, high = round(height * .72), round(height * .37)
    start, end = (low, high) if up else (high, low)
    adb('shell', 'input', 'swipe', str(width // 2), str(start), str(width // 2), str(end), '420')


def dismiss_pixel_launcher_anr(tree):
    if any(label(node) == "Pixel Launcher isn't responding" for node in tree.iter('node')):
        close = next((node for node in tree.iter('node') if label(node) == 'Close app'), None)
        return close is not None and capture.tap(close)
    return False


def wait_for(name, match, *, timeout=55, scroll=None):
    deadline = time.monotonic() + timeout
    last_xml = ''
    while time.monotonic() < deadline:
        try:
            tree, last_xml = capture.hierarchy()
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            time.sleep(1)
            continue
        found = match(tree)
        if found is not None:
            return found
        if (dismiss_pixel_launcher_anr(tree) or capture.dismiss_emulator_quickstep_anr(tree)
                or capture.dismiss_expo_dialog(tree)):
            time.sleep(1)
            continue
        for node in tree.iter('node'):
            if node.get('package') == CHROME and label(node).lower() in {
                'continue', 'use without an account', 'no thanks', 'got it', 'done', 'not now',
                'accept & continue', 'continue without an account', 'skip',
            } and node.get('enabled') == 'true' and capture.tap(node):
                break
        else:
            if scroll is not None:
                swipe(scroll)
        time.sleep(.6)
    (OUT / f'{name}-timeout.xml').write_text(last_xml, encoding='utf-8')
    raise RuntimeError(f'Android 화면에서 {name} 확인 시간 초과')


def button(tree, value, prefix=False):
    for node in tree.iter('node'):
        matches = label(node).startswith(value) if prefix else label(node) == value
        if (matches and node.get('clickable') == 'true' and node.get('enabled') == 'true'
                and visible_bounds(node)):
            return node
    return None


def press(value, *, prefix=False, scroll=None):
    print(f'Android UI 누르기: {value}', flush=True)
    node = wait_for('button', lambda tree: button(tree, value, prefix), scroll=scroll)
    if not capture.tap(node):
        raise RuntimeError(f'버튼을 누르지 못했습니다. {value}')


def screen(name, *texts, timeout=55, scroll=None):
    def match(tree):
        text = '\n'.join(node.get('text', '') + ' ' + node.get('content-desc', '')
                         for node in tree.iter('node') if visible_bounds(node))
        return tree if all(value in text for value in texts) else None

    tree = wait_for(name, match, timeout=timeout, scroll=scroll)
    ET.ElementTree(tree).write(OUT / f'{name}.xml', encoding='utf-8')
    capture.screenshot(name)
    print(f'Android UI 확인 완료 {name}', flush=True)
    return tree


def open_intro():
    press('전체 목차, 현재 ', prefix=True)
    press('7. 공유와 공개 설정', scroll=True)
    press('인트로 GIF (선택)')


def card_action(tree, value):
    preview = button(tree, PREVIEW)
    if preview is None:
        return None
    preview_bounds = visible_bounds(preview)
    candidates = []
    for node in tree.iter('node'):
        if label(node) != value or node.get('clickable') != 'true' or node.get('enabled') != 'true':
            continue
        bounds = visible_bounds(node)
        if bounds is None:
            continue
        gap = preview_bounds[1] - bounds[3]
        if 0 <= gap < preview_bounds[3] - preview_bounds[1] and bounds[0] == preview_bounds[0]:
            candidates.append((gap, node))
    return min(candidates, key=lambda item: item[0])[1] if candidates else None


def wait_api(description, check, timeout=35):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(.5)
    raise RuntimeError(f'테스트 API 확인 시간 초과 {description}')


def select_preset():
    press('감성 3', scroll=True)
    select = wait_for('preset-select', lambda tree: card_action(tree, '이 GIF 선택'), scroll=True)
    if not capture.tap(select):
        raise RuntimeError('페이지 넘김 GIF를 선택하지 못했습니다.')
    wait_for('preset-selected', lambda tree: card_action(tree, '선택됨'))


def after_preview(tree):
    if button(tree, '현재 편집 내용 저장') is not None:
        return 'editor'
    if any(label(node) == 'Development servers' and node.get('package') == PACKAGE
           for node in tree.iter('node')):
        return 'expo-home'
    return None


def open_saved_preset(name, *, scroll=True):
    press('내용 수정', scroll=scroll)
    screen(f'{name}-editor', '청첩장 편집')
    open_intro()
    screen(f'{name}-preset', f'저장된 설정: {LABEL}')
    press('감성 3', scroll=True)
    wait_for('saved-card-selected', lambda tree: card_action(tree, '선택됨'), scroll=True)
    screen(f'{name}-selected-card', PREVIEW, '선택됨')


def restart_project():
    adb('shell', 'am', 'force-stop', PACKAGE)
    time.sleep(1)
    launch()
    try:
        screen('cold-start', '마이페이지 탭으로 이동', timeout=35)
    except RuntimeError:
        # The Expo launcher can drop the first VIEW intent during startup.
        launch()
        screen('cold-start', '마이페이지 탭으로 이동', timeout=90)
    press('마이페이지 탭으로 이동')


def exercise(state, result):
    guide = '/guide?' + urlencode({'editSlug': FIXTURE_SLUG})
    launch('login?' + urlencode({'linkToken': FIXTURE_LINK_TOKEN, 'next': guide}))
    screen('editor-open', '청첩장 편집', timeout=180)
    open_intro()
    screen('initial-saved-preset', '저장된 설정: 미니멀 라인')
    select_preset()
    screen('preset-selected', PREVIEW, '선택됨')
    press(PREVIEW)

    screen('browser-preview', '인트로 GIF 미리보기', LABEL, '2초 GIF 다시 보기', timeout=90)
    wait_api('초기 GIF 요청', lambda: any(
        event.get('kind') == 'gif' and event.get('presetId') == PRESET
        and event.get('replay') == 0 and event.get('status') == 200
        for event in state.snapshot()['events']))
    press('2초 GIF 다시 보기')
    wait_api('다시 보기 GIF 요청', lambda: any(
        event.get('kind') == 'gif' and event.get('presetId') == PRESET
        and event.get('replay') == 1 and event.get('status') == 200
        for event in state.snapshot()['events']))
    state.assert_preview_before_save(PRESET)
    press('Close tab')
    result['preview_return'] = wait_for('returned-from-preview', after_preview)
    if result['preview_return'] == 'expo-home':
        launch(guide.lstrip('/'))
        returned_editor = screen('editor-reopened-from-expo-home', '청첩장 편집', timeout=140)
        result['draft_resumed'] = card_action(returned_editor, '선택됨') is not None
        if not result['draft_resumed']:
            adb('shell', 'am', 'force-stop', PACKAGE)
            launch(guide.lstrip('/'))
            screen('editor-started-after-preview', '청첩장 편집', timeout=140)
            open_intro()
            screen('preview-did-not-save', '저장된 설정: 미니멀 라인')
            select_preset()
    else:
        screen('returned-to-editor', '청첩장 편집', PREVIEW)
        wait_for('draft-still-selected', lambda tree: card_action(tree, '선택됨'))
        result['draft_resumed'] = True
    press('현재 편집 내용 저장')
    wait_api('선택한 GIF 저장', lambda: state.snapshot()['introPresetId'] == PRESET)
    screen('native-save-complete', '청첩장 편집', '저장됨')
    press('닫기')
    screen('saved-manage-screen', '기기 연동 청첩장')
    press('Android QA 가상 청첩장 정보와 관리 펼치기', scroll=True)
    before_refresh = len(state.snapshot()['events'])
    press('새로고침', scroll=True)
    wait_api('저장 후 서버에서 새 조회', lambda: any(
        event['kind'] == 'dashboard' and event['introPresetId'] == PRESET
        for event in state.snapshot()['events'][before_refresh:]))
    open_saved_preset('editor-reopened', scroll=False)
    result['editor_reopen_preserved_selection'] = True
    press('닫기')

    before_reopen = len(state.snapshot()['events'])
    restart_project()
    open_saved_preset('after-restart')
    wait_api('재실행 후 서버에서 새 조회', lambda: any(
        event['kind'] == 'dashboard' and event['introPresetId'] == PRESET
        for event in state.snapshot()['events'][before_reopen:]))
    state.assert_saved_and_reopened(PRESET)


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('GitHub Actions Android 에뮬레이터에서만 실행합니다.')
    OUT.mkdir(parents=True, exist_ok=True)
    capture.OUT = OUT
    state = GifIntroQaState()
    result = {'status': 'failed', 'base_commit': os.environ['QA_MAIN_SHA'],
              'android_api': 35, 'runner': 'Expo Go', 'physical_device': False}
    with capture.ThreadingHTTPServer(('127.0.0.1', 19999), GifIntroQaApiHandler) as server:
        server.gif_intro_qa_state = state
        threading.Thread(target=server.serve_forever, daemon=True).start()
        env = {**os.environ, 'CI': '1', 'EXPO_OFFLINE': '1', 'EXPO_NO_TELEMETRY': '1',
               'EXPO_UNSTABLE_HEADLESS': '1', 'EXPO_PUBLIC_API_BASE': 'http://127.0.0.1:19999'}
        with (OUT / 'metro.log').open('w', encoding='utf-8') as log:
            metro = subprocess.Popen(
                ['npx', '--no-install', 'expo', 'start', '--offline', '--no-dev', '--minify',
                 '--port', str(capture.PORT)], cwd=capture.APP, env=env,
                stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            try:
                def metro_ready():
                    if metro.poll() is not None:
                        raise RuntimeError('Android 번들 서버가 준비 전에 종료되었습니다.')
                    try:
                        with urlopen(f'http://127.0.0.1:{capture.PORT}/status', timeout=2) as response:
                            return b'packager-status:running' in response.read()
                    except OSError:
                        return False

                wait_api('Metro 준비', metro_ready, timeout=95)
                with tempfile.TemporaryDirectory(prefix='mobile-expo-go-') as directory:
                    apk = Path(directory) / 'expo-go.apk'
                    capture.download_verified_expo_go_apk(apk)
                    adb('install', '-r', str(apk), timeout=180)
                for port in (capture.PORT, 19999):
                    adb('reverse', f'tcp:{port}', f'tcp:{port}')
                adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
                adb('shell', 'wm', 'dismiss-keyguard')
                adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '1')
                exercise(state, result)
                result['status'] = 'passed'
                print('ANDROID_GIF_INTRO_QA_OK select preview replay versioned-save process-restart', flush=True)
            finally:
                result['fixture'] = state.snapshot()
                (OUT / 'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
                if result['status'] != 'passed':
                    capture.diagnostics()
                if metro.poll() is None:
                    os.killpg(metro.pid, signal.SIGTERM)
                    metro.wait(timeout=15)
                server.shutdown()


if __name__ == '__main__':
    main()
