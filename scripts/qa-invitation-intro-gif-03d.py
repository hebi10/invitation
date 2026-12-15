#!/usr/bin/env python3
"""INTRO-GIF-03-D: six wedding openings and six shared GIFs across five event scopes.

Uses development-only fixtures. Never authenticates as a real customer or writes Firestore.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('INTRO_GIF_03D_BASE_URL', 'http://127.0.0.1:3000').rstrip('/')
OUT = Path('artifacts/intro-gif-03d')
OUT.mkdir(parents=True, exist_ok=True)
EVENTS = ['wedding', 'first-birthday', 'birthday', 'opening', 'general-event']
WIDTHS = [320, 390, 1440]
DESIGNS = {
    'simple': ('simple', '이름과 날짜 · 1.8초'),
    'hanji': ('hanji', '혼인 낙관 · 1.2초'),
    'swiss': ('swiss', '포멀 라인 · 1.3초'),
    'magazine': ('magazine', '흑백 커튼 · 2.1초'),
    'garden': ('garden', '아치 열림 · 2초'),
    'postcard': ('envelope', '봉투 자동 개봉 · 2.4초'),
}
report = {'task': 'INTRO-GIF-03-D', 'checks': [], 'screenshots': [], 'production_writes': 0}


def screenshot(page, name):
    path = OUT / name
    page.screenshot(path=str(path), full_page=True, animations='disabled')
    report['screenshots'].append({
        'name': name, 'bytes': path.stat().st_size,
        'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
    })


def check_values(page, draft, saved, count):
    expect(page.locator('[data-qa-summary]')).to_have_text(
        f'입력값 · {draft} 저장값 · {saved} 저장 성공 {count}회', use_inner_text=True)


def check_designs(page, width):
    editor = page.locator('[data-wedding-intro-editor]')
    assert page.locator('[data-intro-preset-editor], [data-intro-preset], [data-intro-group]').count() == 0
    editor.get_by_role('button', name='변경', exact=True).click()
    editor.get_by_role('button', name='디자인별 설정', exact=True).click()
    design = editor.locator('select')
    assert design.locator('option').evaluate_all('items => items.map(i => i.value)') == list(DESIGNS)
    expect(page.get_by_role('button', name='연출 다시 보기')).to_be_enabled(timeout=45000)
    frame = page.frame_locator('iframe[src="/wizard-preview/"]')
    for key, (kind, label) in DESIGNS.items():
        design.select_option(key)
        check_values(page, label, label, 0)
        expect(page.get_by_role('combobox', name='미리볼 디자인')).to_have_value(key)
        cover = frame.locator(f'[data-design="{key}"]')
        cover.wait_for()
        if key in ('magazine', 'garden'):
            cover.locator('[data-wedding-cover-photo]').evaluate('image => image.decode()')
        editor.get_by_role('button', name='미리보기').click()
        intro = frame.locator(f'[data-preview="true"][data-intro-design="{key}"][data-opening="{kind}"]')
        intro.get_by_role('button', name='건너뛰기').click()
        expect(intro).to_have_count(0)
        check_values(page, label, label, 0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 2'), (width, key)
    screenshot(page, f'catalog-wedding-{width}.png')

    design.select_option('magazine')
    initial = DESIGNS['magazine'][1]
    custom = '이름과 날짜 · 1.5초'
    change = editor.get_by_role('radio', name='이름과 날짜')
    change.check()
    check_values(page, custom, initial, 0)
    page.locator('[data-qa-reset]').click()
    check_values(page, initial, initial, 0)
    change.check()
    page.locator('[data-qa-save]').click()
    check_values(page, custom, custom, 1)
    design.select_option('garden')
    garden = DESIGNS['garden'][1]
    check_values(page, garden, garden, 1)
    design.select_option('magazine')
    expect(change).to_be_checked()
    editor.get_by_role('radio', name='바로 열기').check()
    check_values(page, '바로 열기', custom, 1)
    page.locator('[data-qa-reset]').click()
    check_values(page, custom, custom, 1)
    editor.get_by_role('button', name='추천값으로 되돌리기').click()
    check_values(page, initial, custom, 1)
    return 'magazine:type'


def check_shared_picker(page, width, event, gif_urls):
    picker = page.locator('[data-intro-preset-editor]')
    assert page.locator('[data-wedding-intro-editor]').count() == 0
    presets = picker.locator('[data-intro-preset]')
    assert presets.evaluate_all('items => items.map(i => i.dataset.introPreset)') == [
        f'intro-{n:02d}' for n in range(1, 7)
    ], (width, event)
    assert picker.locator('input[type="radio"]').count() == 7
    assert picker.locator('[data-intro-group="luxury"], [data-intro-group="character"]').count() == 0
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 2'), (width, event, 'overflow')
    screenshot(page, f'catalog-{event}-{width}.png')
    picker.locator('[data-intro-group="emotional"]').click()
    assert presets.count() == 3
    assert not gif_urls, ('GIF eager-loaded from poster gallery', width, event)
    picker.locator('[data-intro-preset="intro-05"]').get_by_role('button', name='GIF 미리보기').click()
    dialog = page.locator('dialog[open]')
    dialog.wait_for()
    assert dialog.locator('img').get_attribute('src').endswith('/intro-05.gif')
    check_values(page, '미선택', '미선택', 0)
    page.keyboard.press('Escape')
    dialog.wait_for(state='hidden')

    target = picker.locator('input[value="intro-05"]')
    target.check()
    check_values(page, 'intro-05', '미선택', 0)
    page.locator('[data-qa-reset]').click()
    check_values(page, '미선택', '미선택', 0)
    target.check()
    page.locator('[data-qa-save]').click()
    check_values(page, 'intro-05', 'intro-05', 1)
    picker.locator('input[value="none"]').check()
    check_values(page, 'none', 'intro-05', 1)
    page.locator('[data-qa-reset]').click()
    check_values(page, 'intro-05', 'intro-05', 1)
    picker.locator('[data-intro-group="all"]').click()
    assert presets.count() == 6
    expect(target).to_be_checked()
    return 'intro-05'


with sync_playwright() as browser_tool:
    browser = browser_tool.chromium.launch(headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage'])
    try:
        for width in WIDTHS:
            context = browser.new_context(viewport={'width': width, 'height': 860},
                locale='ko-KR', reduced_motion='no-preference')
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)[:200]))
            requested_gif_urls = []
            page.on('request', lambda req: requested_gif_urls.append(req.url)
                if req.url.split('?')[0].endswith('.gif') else None)
            response = page.goto(BASE+'/intro-catalog-editor-qa/', wait_until='domcontentloaded',
                timeout=90000)
            assert response and response.status == 200, ('editor fixture', width)
            page.locator('[data-intro-editor-qa][data-ready="true"]').wait_for()
            for event in EVENTS:
                requested_gif_urls.clear()
                page.locator('[data-qa-event-type]').select_option(event)
                expect(page.locator('[data-qa-event-type]')).to_have_value(event)
                if event == 'wedding':
                    target = check_designs(page, width)
                    assert not requested_gif_urls, ('Wedding loaded an old GIF', width, requested_gif_urls)
                else:
                    target = check_shared_picker(page, width, event, requested_gif_urls)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 2'), (
                    width, event, 'overflow')
                assert not errors, (width, event, errors)
                report['checks'].append({'width': width, 'event': event,
                    'eligible': 6, 'save': target, 'passed': True})
            context.close()

        context = browser.new_context(viewport={'width':390,'height':844})
        page = context.new_page()
        gif_urls = []
        page.on('request', lambda req: gif_urls.append(req.url)
            if req.url.split('?')[0].endswith('.gif') else None)
        response = page.goto(BASE+'/mobile-gif-intro-preview/?preset=intro-10&event=opening',
            wait_until='domcontentloaded')
        assert response and response.status == 404, 'Nonwedding preview of character must 404'
        response = page.goto(BASE+'/mobile-gif-intro-preview/?preset=intro-10&event=wedding',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        page.locator('[data-intro-design="simple"][data-opening="simple"][data-preview="true"]').wait_for()
        assert page.locator('[data-intro-gif-preview]').count() == 0
        page.get_by_role('button', name='건너뛰기').click()
        response = page.goto(BASE+'/intro-public-qa/?event=wedding&intro=intro-10&theme=hanji&slug=qa-hanji',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        page.locator('[data-intro-design="hanji"][data-opening="hanji"]').wait_for()
        assert page.locator('[data-public-invitation-gif-intro]').count() == 0
        page.get_by_role('button', name='건너뛰기').click()
        response = page.goto(BASE+'/intro-public-qa/?event=wedding&intro=none&theme=postcard&slug=qa-none',
            wait_until='load')
        assert response and response.status == 200
        page.locator('[data-intro-qa-body][data-event-type="wedding"]').wait_for()
        assert page.locator('[data-intro-design], [data-public-invitation-gif-intro]').count() == 0
        assert not gif_urls, ('Legacy wedding route loaded removed GIFs', gif_urls)
        response = page.goto(BASE+'/mobile-gif-intro-preview/?preset=intro-06&event=opening',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        page.locator('[data-intro-gif-preview]').wait_for()
        page.locator('img[src*="intro-06.gif"]').wait_for()
        response = page.goto(BASE+'/intro-public-qa/?event=opening&intro=intro-10&slug=qa-opening',
            wait_until='load')
        assert response and response.status == 200
        page.locator('[data-intro-qa-body][data-event-type="opening"]').wait_for()
        assert page.locator('[data-intro-design], [data-public-invitation-gif-intro]').count() == 0
        response = page.goto(BASE+'/intro-public-qa/?event=opening&intro=intro-06&slug=qa-opening',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        page.locator('[data-public-invitation-gif-intro="intro-06"]').wait_for()
        page.get_by_role('button',name='초대장 보기').click()
        assert page.locator('[data-public-invitation-gif-intro]').count()==0
        report['checks'].append({'case':'preview-404-and-public-event-boundary','passed':True})
        context.close()

        reduced = browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
        page = reduced.new_page()
        gif_urls=[]
        page.on('request', lambda req: gif_urls.append(req.url)
            if req.url.split('?')[0].endswith('.gif') else None)
        response = page.goto(BASE+'/mobile-gif-intro-preview/?preset=intro-06&event=opening',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        page.get_by_text('모션 감소 설정에 따라 정지 포스터만 표시합니다.').wait_for()
        page.locator('img[src*="intro-06.webp"]').wait_for()
        expect(page.get_by_role('button', name='2초 GIF 다시 보기')).to_be_disabled()
        assert not gif_urls, 'Reduced-motion must not request 2s GIF'
        screenshot(page,'preview-reduced-motion-390.png')
        response = page.goto(BASE+'/mobile-gif-intro-preview/?preset=intro-12&event=wedding',
            wait_until='domcontentloaded')
        assert response and response.status == 200
        reduced_intro = page.locator('[data-intro-design="simple"][data-reduced="true"]')
        reduced_intro.wait_for()
        reduced_intro.wait_for(state='detached', timeout=2000)
        assert not gif_urls, 'Reduced-motion wedding preview requested a GIF'
        report['checks'].append({'case':'reduced-motion-poster-and-wedding','passed':True})
        reduced.close()
    finally:
        browser.close()

assert len(report['checks']) == 17 and all(c['passed'] for c in report['checks'])
(OUT/'manifest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',
    encoding='utf-8')
print('INTRO_GIF_03D_BROWSER_QA_OK',len(report['checks']),
    'screenshots',len(report['screenshots']),flush=True)
