#!/usr/bin/env python3
"""Isolated PC editor preview/save contract for five event types; NO live Firestore IO."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("INVITATION_INTRO_QA_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/intro-gif-02b-pc")
OUT.mkdir(parents=True, exist_ok=True)
events = ("wedding", "first-birthday", "birthday", "opening", "general-event")
widths = (320, 390, 1440)
report = {"task": "INTRO-GIF-02-B", "cases": [], "screenshots": [], "production_writes": 0}


def screenshot(page, name):
    path = OUT / name
    page.screenshot(path=str(path), full_page=True, animations="disabled")
    report["screenshots"].append({
        "name": name, "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest()
    })


def check_values(page, draft, saved, count):
    expect(page.locator("[data-qa-summary]")).to_have_text(
        f"입력값 · {draft} 저장값 · {saved} 저장 성공 {count}회", use_inner_text=True
    )


def check_wedding(page):
    editor = page.locator("[data-wedding-intro-editor]")
    assert page.locator("[data-intro-preset-editor], [data-intro-preset]").count() == 0
    # This sample's legacy cinema setting opts into the simple design's recommended opening.
    initial = "이름과 날짜 · 1.8초"
    tap = "봉투 터치 우선 · 최대 3초"
    check_values(page, initial, initial, 0)
    editor.get_by_role("button", name="변경", exact=True).click()
    expect(editor.get_by_role("radio", name="디자인에 맞춤")).to_be_checked()
    editor.get_by_role("button", name="디자인별 설정", exact=True).click()
    expect(editor.get_by_role("radio", name="추천대로")).to_be_checked()
    envelope = editor.get_by_role("radio", name="봉투 자동 개봉")
    touch = editor.get_by_role("radio", name="봉투 터치 우선")
    envelope.check()
    expect(envelope).to_be_checked()
    touch.check()
    check_values(page, tap, initial, 0)
    expect(page.get_by_role("button", name="연출 다시 보기")).to_be_enabled(timeout=45000)
    editor.get_by_role("button", name="미리보기").click()
    frame = page.frame_locator('iframe[src="/wizard-preview/"]')
    opening = frame.locator('[data-intro-design="simple"][data-opening="envelope"][data-preview="true"]')
    opening.get_by_role("button", name="건너뛰기").click()
    expect(opening).to_have_count(0)
    check_values(page, tap, initial, 0)
    page.locator("[data-qa-reset]").click()
    check_values(page, initial, initial, 0)
    expect(editor.get_by_role("radio", name="추천대로")).to_be_checked()

    envelope.check()
    touch.check()
    page.locator("[data-qa-save]").click()
    check_values(page, tap, tap, 1)
    expect(editor.get_by_text("적용 중", exact=True)).to_be_visible()
    disable = editor.get_by_role("radio", name="사용 안 함")
    disable.check()
    check_values(page, "사용 안 함", tap, 1)
    page.locator("[data-qa-reset]").click()
    check_values(page, tap, tap, 1)
    expect(touch).to_be_checked()
    disable.check()
    page.locator("[data-qa-save]").click()
    check_values(page, "사용 안 함", "사용 안 함", 2)
    expect(disable).to_be_checked()
    expect(page.get_by_role("button", name="처음부터 보기")).to_be_enabled()
    editor.get_by_role("radio", name="디자인에 맞춤").check()
    check_values(page, tap, "사용 안 함", 2)
    expect(touch).to_be_checked()
    page.locator("[data-qa-reset]").click()
    check_values(page, "사용 안 함", "사용 안 함", 2)

    editor.get_by_role("radio", name="디자인에 맞춤").check()
    editor.get_by_role("button", name="영상 연출", exact=True).click()
    expect(editor.locator("img")).to_have_count(3)
    expect(editor.locator("video")).to_have_count(0)
    for name, clip in (("햇살 속 버진로드", "aisle"), ("한지 원앙", "hanji"), ("달빛 왈츠", "waltz")):
        editor.get_by_role("button", name=f"{name} 재생", exact=True).click()
        video = frame.locator('[data-preview="true"] video')
        expect(video).to_be_visible()
        expect(video).to_have_attribute("src", f"/assets/wedding-intro/video-{clip}.mp4?v=2")
        expect(video).to_have_js_property("muted", True)
        expect(video).to_have_js_property("videoWidth", 720)
        expect(video).to_have_js_property("paused", False)
        if clip != "waltz":
            frame.locator('[data-preview="true"]').get_by_role("button", name="건너뛰기").click()
        expect(video).to_have_count(0, timeout=6000 if clip == "waltz" else 1000)
        check_values(page, tap, "사용 안 함", 2)
    selected = "한지 원앙 · 5초"
    editor.get_by_role("radio", name="한지 원앙").check()
    check_values(page, selected, "사용 안 함", 2)
    editor.get_by_role("button", name="기본 연출", exact=True).click()
    editor.get_by_role("button", name="봉투 자동 개봉 재생", exact=True).click()
    opening.get_by_role("button", name="건너뛰기").click()
    check_values(page, selected, "사용 안 함", 2)
    page.locator("[data-qa-save]").click()
    check_values(page, selected, selected, 3)
    editor.get_by_role("button", name="추천값으로 되돌리기").click()
    check_values(page, initial, selected, 3)
    page.locator("[data-qa-reset]").click()
    check_values(page, selected, selected, 3)
    expect(editor.get_by_role("radio", name="한지 원앙")).to_be_checked()


def check_shared_gif(page):
    picker = page.locator("[data-intro-preset-editor]")
    assert page.locator("[data-wedding-intro-editor]").count() == 0
    assert picker.locator('input[type="radio"]').count() == 7
    assert picker.locator('input[type="radio"]:checked').count() == 0
    assert picker.locator('[data-intro-preset="intro-02"]').count() == 1
    assert picker.locator('[data-intro-preset="intro-10"]').count() == 0
    check_values(page, "미선택", "미선택", 0)
    picker.locator('[data-intro-preset="intro-01"]').get_by_role("button", name="GIF 미리보기").click()
    modal = page.locator("dialog[open]")
    modal.wait_for(state="visible")
    assert modal.locator("img").get_attribute("src") == "/assets/invitation-intro/universal-2s.gif"
    check_values(page, "미선택", "미선택", 0)
    page.keyboard.press("Escape")
    modal.wait_for(state="hidden")

    first = picker.locator('input[value="intro-01"]')
    none = picker.locator('input[value="none"]')
    first.check()
    check_values(page, "intro-01", "미선택", 0)
    page.locator("[data-qa-reset]").click()
    check_values(page, "미선택", "미선택", 0)
    first.check()
    page.locator("[data-qa-save]").click()
    check_values(page, "intro-01", "intro-01", 1)
    assert picker.get_by_text("현재 적용 중").count() == 1
    assert not picker.get_by_text("선택이 변경되었습니다.", exact=False).count()
    none.check()
    check_values(page, "none", "intro-01", 1)
    page.locator("[data-qa-reset]").click()
    check_values(page, "intro-01", "intro-01", 1)
    expect(first).to_be_checked()
    none.check()
    page.locator("[data-qa-save]").click()
    check_values(page, "none", "none", 2)
    expect(none).to_be_checked()
    assert picker.get_by_text("현재 적용 중").count() == 1


with sync_playwright() as playwright:
    # The invitation clips use H.264. Playwright's bundled Chromium may lack that decoder.
    browser = playwright.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        for width in widths:
            context = browser.new_context(
                viewport={"width": width, "height": 860},
                locale="ko-KR", reduced_motion="no-preference"
            )
            page = context.new_page()
            failures = []
            page.on("pageerror", lambda err: failures.append(str(err)[:200]))
            page.goto(BASE + "/intro-catalog-editor-qa/", wait_until="domcontentloaded", timeout=90000)
            page.locator('[data-intro-editor-qa][data-ready="true"]').wait_for(state="attached", timeout=20000)
            for event in events:
                selector = page.locator("[data-qa-event-type]")
                selector.select_option(event)
                expect(selector).to_have_value(event)
                if event == "wedding":
                    check_wedding(page)
                else:
                    check_shared_gif(page)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), (
                    width, event, "unexpected horizontal overflow")
                assert not failures, (width, event, failures)
                screenshot(page, f"pc-intro-{event}-{width}.png")
                report["cases"].append({"event": event, "viewport": width, "pass": True,
                    "checks": ["preview-does-not-save", "cancel", "save-reload", "none", "responsive",
                               *(["legacy-opt-in-and-restore", "video-preview-playback", "video-save-reload"]
                                 if event == "wedding" else ["shared-gif-only"])]})
            context.close()
    finally:
        browser.close()

assert len(report["cases"]) == 15 and all(case["pass"] for case in report["cases"])
(OUT / "manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("INTRO_GIF_02B_PC_BROWSER_SUMMARY",
      json.dumps({"cases": 15, "passed": 15, "screenshots": len(report["screenshots"]),
                  "production_writes": 0}, ensure_ascii=False), flush=True)
