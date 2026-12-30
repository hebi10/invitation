#!/usr/bin/env python3
"""Chromium QA for UI-07-A-06 using a dev-only fictional wedding fixture."""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("INVITATION_LOCAL_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/ui-07-a06")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
VIEWPORTS = {
    "mobile320": (320, 740, 2),
    "mobile390": (390, 844, 2),
    "mobile430": (430, 932, 2),
    "tablet768": (768, 1024, 1),
    "desktop1440": (1440, 900, 1),
}
SECTIONS = ("invitation", "contact", "gallery", "ceremony", "schedule", "transport", "gift", "guestbook")
manifest = {
    "task": "UI-07-A-06",
    "source": "Next.js development server + fictional sample; no Firebase write/read",
    "qa_parameter": "qaUI07=1 enabled only outside production",
    "production_customer_data_used": False,
    "physical_device_tested": False,
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "cases": [],
}


def snapshot(page, theme: str, screen: str, section: str | None = None, full: bool = False):
    filename = f"{theme}-{screen}" + (f"-{section}" if section else "-full") + ".png"
    target = OUT / filename
    if section:
        page.locator(f'[data-wedding-section="{section}"]').first.screenshot(
            path=str(target), animations="disabled", timeout=60000
        )
    else:
        page.screenshot(path=str(target), full_page=full, animations="disabled", timeout=60000)
    blob = target.read_bytes()
    return {"file": filename, "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest()}


def check_disclosure_keyboard(page, selector: str, index: int = 0):
    summary = page.locator(selector).nth(index)
    summary.wait_for(state="visible", timeout=20000)
    parent = summary.locator("xpath=..")
    assert parent.evaluate("(el) => el.tagName === 'DETAILS'"), selector
    assert not parent.evaluate("(el) => el.open"), "fixture should initially be collapsed: " + selector
    assert summary.bounding_box()["height"] >= 47.5, "48px hit target: " + selector

    summary.focus()
    assert summary.evaluate("(el) => document.activeElement === el")
    page.keyboard.press("Enter")
    assert parent.evaluate("(el) => el.open"), "Enter must open: " + selector
    page.keyboard.press("Space")
    assert not parent.evaluate("(el) => el.open"), "Space must close: " + selector


def check_home_trial(browser, screen):
    """Exercise the public sample from its parent frame, without starting a shared session."""
    width, height, _ = VIEWPORTS[screen]
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR",
                              reduced_motion="reduce", color_scheme="light")
    try:
        page = ctx.new_page()
        writes = []
        page.on("request", lambda req: writes.append(req.method) if "/api/" in req.url
                and req.method not in ("GET", "HEAD", "OPTIONS") else None)
        page.goto(BASE + "/", wait_until="load", timeout=90000)
        page.add_style_tag(content="nextjs-portal { display: none !important; }")
        sample = page.frame_locator('iframe[src="/sample-invitation/?embed=1"]')
        title = sample.locator("#wedding-cover-title")
        expect(title).to_contain_text("이서준", timeout=30000)
        store = "https://play.google.com/store/apps/details?id=kr.msgnote.mobileinvitation&hl=ko"
        assert page.locator(f'a[href="{store}"]').count() >= 2
        shots = [snapshot(page, "home", screen, full=True)]
        expect(sample.locator("#wedding-location")).to_contain_text("가상시 가든구 봄길 17")
        expect(sample.locator('a[href^="tel:"], a[href^="sms:"]')).to_have_count(0)
        details = sample.locator('[data-wedding-section="transport"] details')
        details.locator("summary").first.click()
        expect(details.get_by_text("배송 안내", exact=True)).to_be_visible()
        expect(details).to_contain_text("봄길 공영주차장")
        details.locator("summary").first.click()
        with ctx.expect_page(timeout=30000) as popup:
            page.get_by_role("link", name="청첩장 샘플 크게 보기 · 새 창").click()
        standalone = popup.value
        standalone.wait_for_url(BASE + "/sample-invitation/")
        expect(standalone.locator("#wedding-cover-title")).to_contain_text("이서준", timeout=30000)
        standalone.close()

        def click(label):
            page.get_by_role("button", name=label, exact=True).click()

        def check_width():
            assert page.evaluate("""() => [...document.querySelectorAll(
              'main, main section, main button, main input, main select, main textarea, main iframe'
            )].every(el => el.getBoundingClientRect().left >= -1 &&
                            el.getBoundingClientRect().right <= innerWidth + 1)"""), screen

        click("직접 체험하기")
        page.get_by_label("신랑 이름", exact=True).fill("김라온")
        page.get_by_label("신부 이름", exact=True).fill("윤가람")
        click("꽃길")
        expect(title).to_contain_text("김라온")
        expect(title).to_contain_text("윤가람")
        expect(sample.locator("[data-wedding-cover-photo]").first).to_have_attribute(
            "src", "/images/home-wedding/archway.webp")
        check_width()
        click("일정·장소")
        page.get_by_label("예식 날짜").fill("2028-02-29")
        page.get_by_label("예식 시간").fill("11:45")
        expect(sample.locator("main")).to_contain_text("오전 11:45")
        page.get_by_label("예식장 이름").fill("햇살홀")
        expect(sample.locator("#wedding-location")).to_contain_text("햇살홀")
        check_width()
        click("인사말")
        greeting = sample.locator('[data-wedding-section="invitation"]')
        page.get_by_label("초대의 글").fill("")
        expect(greeting).to_contain_text("두 사람이 사랑으로 하나가 되는 순간을")
        page.get_by_label("초대의 글").fill("우리의 봄날에 함께해 주세요.")
        expect(greeting).to_contain_text("우리의 봄날에 함께해 주세요.")
        click("하객 화면 보기")
        expect(greeting).to_be_in_viewport()
        check_width()
        shots.append(snapshot(page, "trial", screen, full=True))
        click("입력으로 돌아가기")
        click("완성본 확인")
        for theme in THEMES:
            page.locator("#tryout select").select_option(theme)
            expect(sample.locator("main")).to_have_attribute("data-design", theme)
            expect(title).to_contain_text("김라온")
            expect(greeting).to_contain_text("우리의 봄날에 함께해 주세요.")
        click("처음 예시로 되돌리기")
        expect(title).to_contain_text("이서준")
        expect(sample.locator("main")).to_have_attribute("data-design", "simple")
        page.get_by_label("신랑 이름", exact=True).fill("김라온")
        expect(title).to_contain_text("김라온")
        click("체험 종료")
        expect(title).to_contain_text("이서준")
        for button in page.locator("#app-features button").all():
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            image = page.locator("#feature-image img")
            image.scroll_into_view_if_needed()
            assert image.evaluate("(img) => img.decode().then(() => img.naturalWidth)") == 1080
            check_width()
        assert page.locator("#app-features button").count() == 6
        click("전체 편집기 체험하기")
        dialog = page.get_by_role("dialog", name="체험 시작 안내")
        expect(dialog).to_contain_text("개인정보")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        assert page.url == BASE + "/"
        click("미리보기")
        page.get_by_role("link", name="기본형 청첩장 샘플 보기").click()
        page.wait_for_url(BASE + "/sample-invitation/", timeout=30000)
        expect(page.locator("#wedding-cover-title")).to_contain_text("이서준", timeout=30000)
        assert not writes
        print("HOME_TRIAL_OK", screen, len(THEMES), "designs, 6 images, no API writes", flush=True)
        return shots
    finally:
        ctx.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        for theme in THEMES:
            for screen, (width, height, scale) in VIEWPORTS.items():
                ctx = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=scale, locale="ko-KR",
                    reduced_motion="reduce", color_scheme="light",
                )
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)[:400]))
                record = {
                    "theme": theme, "viewport": screen, "width": width,
                    "success": False, "screenshots": [], "disclosure_tests": 0,
                }
                try:
                    response = page.goto(
                        f"{BASE}/sample-invitation/?theme={theme}&qaUI07=1&embed=1",
                        wait_until="domcontentloaded", timeout=90000,
                    )
                    assert response is not None and response.status == 200
                    main = page.locator(f'main[data-design="{theme}"]')
                    main.wait_for(state="visible", timeout=40000)
                    page.locator('[data-wedding-section="guestbook"]').wait_for(
                        state="visible", timeout=25000
                    )
                    page.evaluate("document.fonts.ready")
                    page.add_style_tag(content="nextjs-portal { display: none !important; }")
                    data = page.evaluate("""() => {
                      const main = document.querySelector('main[data-design]');
                      const section = (name) => main.querySelector('[data-wedding-section="' + name + '"]');
                      const gift = section('gift')?.querySelector('[class*="accountsContainer"]');
                      const accountSummaries = [...gift.querySelectorAll('details > summary')];
                      const transport = section('transport');
                      const guideSummary = transport?.querySelector('[class*="guideSummary"]');
                      const disclosure = transport?.querySelector('details');
                      const c = getComputedStyle(gift);
                      const summary = disclosure ? getComputedStyle(disclosure.querySelector('summary')) : null;
                      const guide = transport?.querySelector('[class*="storedSection"]');
                      const m = main.getBoundingClientRect();
                      return {
                        sectionOrder: [...main.querySelectorAll('[data-wedding-section]')]
                          .map(el => el.getAttribute('data-wedding-section')),
                        hasOverflow: document.documentElement.scrollWidth > innerWidth + 1,
                        mainWidth: m.width, mainLeft: m.left,
                        guideVisible: !!guide?.getClientRects().length,
                        transportCollapsed: !!disclosure && !disclosure.open,
                        transportSummaryBackground: getComputedStyle(disclosure).backgroundColor,
                        transportSummaryBorder: getComputedStyle(disclosure).borderTopWidth,
                        summaryInsideHeader: !!guideSummary && disclosure.querySelector('summary').contains(guideSummary),
                        accountCount: section('gift')?.querySelectorAll('details').length,
                        accountBorder: [c.borderTopWidth,c.borderRightWidth,c.borderBottomWidth,c.borderLeftWidth],
                        accountCardBorders: accountSummaries.map(summary => getComputedStyle(summary).borderTopWidth),
                        accountSurface: c.backgroundColor,
                        contactSummary: section('contact')?.querySelector('summary')?.textContent?.trim(),
                        eventDays: section('ceremony')?.querySelectorAll('[aria-current="date"]').length,
                        inlineCalendar: !!section('ceremony')?.querySelector('[data-wedding-base-calendar]')?.getClientRects().length,
                        panelPadding: getComputedStyle(main).getPropertyValue('--ui07-panel-padding-inline').trim(),
                      }
                    }""")
                    record["metrics"] = data
                    assert data["sectionOrder"] == list(SECTIONS), data
                    assert not data["hasOverflow"], data
                    assert data["accountCount"] == 2, data
                    assert "신랑측·신부측 연락처 확인" in data["contactSummary"], data
                    assert data["inlineCalendar"] and data["eventDays"] == 1, data
                    assert data["transportCollapsed"] and not data["guideVisible"] and data["summaryInsideHeader"], data
                    assert data["transportSummaryBackground"] not in ("transparent", "rgba(0, 0, 0, 0)"), data
                    assert data["transportSummaryBorder"] == "1px", data
                    if theme == "simple":
                        assert set(data["accountBorder"]) == {"0px"}, data
                    assert data["accountCardBorders"] == (["2px", "2px"] if theme == "hanji" else ["1px", "1px"]), data
                    assert data["panelPadding"] == ("16px" if width <= 359 else "20px"), data
                    if width >= 768:
                        main_width = 430
                        assert abs(data["mainWidth"] - main_width) <= 2, data
                        assert abs(data["mainLeft"] - (width - main_width) / 2) <= 2, data

                    if screen in ("mobile390", "desktop1440"):
                        for section in ("transport", "gift", "guestbook"):
                            record["screenshots"].append(snapshot(page, theme, screen, section=section))
                    if screen == "mobile390":
                        record["screenshots"].append(snapshot(page, theme, screen, full=True))
                        selectors = (
                            '[data-wedding-section="contact"] > summary',
                            '[data-wedding-section="transport"] details > summary',
                            '[data-wedding-section="gift"] details > summary',
                            '[data-wedding-section="guestbook"] details > summary',
                        )
                        for selector in selectors:
                            check_disclosure_keyboard(page, selector)
                            record["disclosure_tests"] += 1
                        assert page.locator('[data-wedding-section="gift"] details').count() == 2
                        check_disclosure_keyboard(
                            page, '[data-wedding-section="gift"] details > summary', index=1
                        )
                        record["disclosure_tests"] += 1
                    record["pageerrors"] = errors[:4]
                    assert not errors, errors
                    record["success"] = True
                    print("A06_BROWSER_OK",theme,screen,json.dumps({
                        "sections":len(data["sectionOrder"]),
                        "giftBorder":data["accountBorder"],
                        "keyboard":record["disclosure_tests"],
                    },ensure_ascii=False),flush=True)
                except Exception as e:
                    record["error"] = type(e).__name__ + ": " + str(e)[:1600]
                    print("A06_BROWSER_FAIL",theme,screen,record["error"],flush=True)
                finally:
                    manifest["cases"].append(record)
                    ctx.close()
        manifest["home_trial"] = {}
        for screen in ("mobile320", "mobile390", "desktop1440"):
            try:
                shots = check_home_trial(browser, screen)
                manifest["home_trial"][screen] = {"success": True, "screenshots": shots}
            except Exception as error:
                failure = str(error)[:1400]
                print("HOME_TRIAL_FAIL", screen, failure, flush=True)
                manifest["home_trial"][screen] = {"success": False, "error": failure}
    finally:
        browser.close()

manifest["summary"] = {
    "passed": sum(row["success"] for row in manifest["cases"]),
    "total": len(manifest["cases"]),
    "screenshots": sum(len(row["screenshots"]) for row in manifest["cases"]),
    "keyboard_disclosure_groups": sum(row["disclosure_tests"] for row in manifest["cases"]),
    "production_data_writes": 0,
}
(OUT / "manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("A06_BROWSER_SUMMARY",json.dumps(manifest["summary"],ensure_ascii=False),flush=True)
if manifest["summary"]["passed"] != len(THEMES) * len(VIEWPORTS):
    raise SystemExit("A06 browser validation failed; inspect redacted fictional sample evidence")
if not all(result["success"] for result in manifest["home_trial"].values()):
    raise SystemExit("Homepage trial validation failed; inspect the fictional preview results")
