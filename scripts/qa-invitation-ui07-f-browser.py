#!/usr/bin/env python3
"""UI-07-F integrated browser acceptance: fictional six-theme wedding only.

Checks real React/Next.js DOM and interaction across B-E.
Map and audio methods are deterministic in-browser test doubles;
NO real outbound Kakao/phone/SMS, payment, or customer database writes.
This is a browser test, NOT a physical Android/iOS device test.
"""
from __future__ import annotations

import ast
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_UI07F_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/ui-07-f/browser")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
SIZES = ((320, 740), (390, 844), (768, 1024), (1440, 900))
FULL_ORDER = ("invitation", "contact", "gallery", "ceremony", "schedule",
              "transport", "gift", "guestbook")
MIN_ORDER = ("invitation", "ceremony", "schedule")


def mock_constant(path, identifier):
    """Re-use already verified mocks without running their stand-alone QA."""
    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == identifier
            for target in node.targets
        ):
            return ast.literal_eval(node.value)
    raise AssertionError(f"Missing existing test double: {identifier}")


MAP_MOCK = mock_constant("scripts/qa-invitation-ui07-d.py", "FAKE_KAKAO_SDK")
AUDIO_MOCK = mock_constant("scripts/qa-invitation-ui07-e.py", "FAKE_AUDIO")

report = {
    "task": "Invitation UI-07-F integration",
    "source": "local development-only fictional sample, with map/audio test doubles",
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "physical_device": False,
    "real_kakao_sdk": False,
    "real_audio": False,
    "real_phone_sms_navigation": False,
    "real_payment_or_guestbook_submission": False,
    "production_reads_and_writes": 0,
    "cases": [],
}


def shot(page, stem, selector=None, full=False):
    file = OUT / (stem + ".png")
    if selector:
        page.locator(selector).first.screenshot(path=str(file), animations="disabled", timeout=45000)
    else:
        page.screenshot(path=str(file), full_page=full, animations="disabled", timeout=45000)
    return {"file": file.name, "sha256": hashlib.sha256(file.read_bytes()).hexdigest(),
            "bytes": file.stat().st_size}


def assert_no_overflow(page):
    check = page.evaluate("""() => ({
      document: document.documentElement.scrollWidth,
      viewport: innerWidth,
      body: document.body.scrollWidth
    })""")
    assert check["document"] <= check["viewport"] + 2, ("Horizontal page overflow", check)


def press_summary(page, summary, expected):
    summary.scroll_into_view_if_needed()
    summary.focus()
    page.keyboard.press("Enter")
    assert summary.locator("xpath=..").get_attribute("open") is not None, "Enter did not expand disclosure"
    page.keyboard.press("Space")
    assert summary.locator("xpath=..").get_attribute("open") is None, "Space did not collapse disclosure"
    if expected:
        summary.click()
        assert summary.locator("xpath=..").get_attribute("open") is not None


def check_opening(page, main, theme, scenario):
    assert main.locator('[data-wedding-cover-photo]').is_visible()
    closing = page.locator(f'[data-wedding-closing][data-theme="{theme}"]')
    assert closing.count() == 1, ("missing matching closing", theme)
    links = main.locator('nav[aria-label="청첩장 바로가기"] a')
    if theme == "swiss":
        assert links.count() == 0
        summary = main.locator('section[aria-label="예식 요약"]')
        fields = summary.locator("dt").all_text_contents()
        assert fields[:2] == ["일시", "장소"], fields
        if scenario == "full":
            assert fields == ["일시", "장소", "주차", "교통"], fields
        assert summary.locator('a[href="#wedding-location"]').is_visible()
        return
    if theme == "simple":
        expected = ["#wedding-info", "#wedding-location", "#wedding-gallery"]
    elif theme == "hanji":
        expected = ["#wedding-contact", "#wedding-location"]
        if scenario == "full":
            assert "혼주에게 전화하기" in links.first.inner_text()
    else:
        expected = ["#wedding-contact", "#wedding-location", "#wedding-guestbook"]
    assert links.evaluate_all("(nodes) => nodes.map(a => a.getAttribute('href'))") == expected
    for href in expected:
        assert main.locator(href).count() == 1, (theme, href)
    if theme == "magazine":
        assert main.get_by_text("THE WEDDING", exact=True).count() == 1
    if theme == "postcard":
        assert "Always Together" in closing.text_content()


def check_gallery_layout(gallery, theme):
    if theme == "simple":
        assert gallery.locator('[data-gallery-variant="simple"] [data-gallery-navigation]').is_visible()
        return
    # The fictional fixture has five distinct photos, including five of six Swiss slots.
    tiles = gallery.locator('[data-photo-position]').evaluate_all("""nodes => nodes.map(el => {
      const box = el.getBoundingClientRect();
      return {x: box.x, y: box.y, w: box.width, h: box.height};
    })""")
    expected = {"hanji": 4, "swiss": 5, "magazine": 3, "garden": 4, "postcard": 4}
    assert len(tiles) == expected[theme] and all(t["w"] > 0 and t["h"] > 0 for t in tiles), (theme, tiles)
    first, second, third = tiles[:3]
    if theme == "hanji":
        assert all(abs(t["w"] / t["h"] - 0.955) < 0.03 for t in tiles), tiles
        assert abs(first["y"] - second["y"]) <= 2 and third["y"] > first["y"], tiles
    elif theme == "swiss":
        assert first["h"] > second["h"] and third["y"] > second["y"], tiles
        assert abs(second["x"] - third["x"]) <= 2 and tiles[3]["y"] > third["y"], tiles
    else:
        assert first["w"] > second["w"] and second["y"] > first["y"], tiles
        assert all(abs(t["y"] - second["y"]) <= 2 for t in tiles[1:]), tiles


def full_case(page, theme, width, scenario, row):
    main = page.locator(f'main[data-design="{theme}"]')
    main.wait_for(state="visible", timeout=40000)
    page.evaluate("document.fonts.ready")
    page.add_style_tag(content="nextjs-portal { display: none !important }")

    if scenario == "text200":
        page.evaluate("""() => {
          const nodes = document.querySelectorAll(
            'main[data-design] :is(h1,h2,h3,p,a,button,summary,li,span,strong,input,textarea,dt,dd)'
          );
          const sizes = Array.from(nodes, node => parseFloat(getComputedStyle(node).fontSize));
          nodes.forEach((node, i) => { node.style.fontSize = sizes[i] * 2 + 'px'; });
        }""")

    items = main.locator("[data-wedding-section]").evaluate_all(
        "(nodes) => nodes.map(node => node.dataset.weddingSection)"
    )
    assert items == list(MIN_ORDER if scenario == "empty" else FULL_ORDER), items
    assert_no_overflow(page)

    if width >= 768:
        box = main.bounding_box()
        main_width = 430
        assert box and abs(box["width"] - main_width) < 2, box
        assert abs(box["x"] - (width - main_width) / 2) < 2, box
    if scenario == "empty":
        assert main.locator('[data-wedding-section="contact"]').count() == 0
        assert main.locator('[data-wedding-section="guestbook"]').count() == 0
        assert main.locator('[data-wedding-section="gift"]').count() == 0
        assert main.locator('[data-wedding-section="gallery"]').count() == 0
        return

    check_opening(page, main, theme, scenario)

    # Inspect the actual computed layout, not only CSS source declarations.
    layout = page.evaluate("""() => {
      const root = document.querySelector('main[data-design]');
      const section = name => root.querySelector('[data-wedding-section="' + name + '"]');
      const schedule = section('schedule')?.querySelector('[class*="scheduleContent"], [class*="venueCard"]');
      const transport = section('transport')?.querySelector('[class*="guideDisclosure"], [class*="storedSection"]');
      const gift = section('gift');
      const guest = section('guestbook');
      const card = guest?.querySelector('[class*="commentItem"]');
      const style = node => node ? getComputedStyle(node) : null;
      const scheduleCSS = style(schedule);
      const transportCSS = style(transport);
      const grid = guest?.querySelector('[class*="commentsGrid"]');
      const firstAccount = gift?.querySelector('[class*="accountCard"]');
      const accountInfo = gift?.querySelector('[class*="accountInfo"]');
      const measure = node => {
        if (!node) return null;
        const box = node.getBoundingClientRect();
        return { width: Math.round(box.width * 10)/10, height: Math.round(box.height * 10)/10 };
      };
      return {
        ceremonyText: section('ceremony')?.querySelector('[class*="ceremonyContent"], [data-wedding-base-calendar]')?.textContent?.trim(),
        venueText: schedule?.querySelector('[class*="venueName"]')?.textContent?.trim(),
        venueSurface: scheduleCSS?.backgroundColor,
        venuePadding: scheduleCSS ? parseFloat(scheduleCSS.paddingLeft) : 0,
        venueBorder: scheduleCSS ? parseFloat(scheduleCSS.borderLeftWidth) : 0,
        scheduleBox: measure(schedule),
        transportSurface: transportCSS?.backgroundColor,
        transportToggle: transport?.tagName === 'DETAILS',
        transportBox: measure(transport),
        accountGroups: gift?.querySelectorAll('details').length,
        accountInitiallyClosed: !!gift && [...gift.querySelectorAll('details')].every(node => !node.open),
        accountInitiallyHidden: !!gift && [...gift.querySelectorAll('[class*="accountNumber"]')].every(node => !node.getClientRects().length),
        accountInfoWidth: measure(accountInfo)?.width || 0,
        accountCardWidth: measure(firstAccount)?.width || 0,
        comments: guest?.querySelectorAll('[class*="commentItem"]').length,
        hasAuthorDateMessage: !!card?.querySelector('[class*="authorName"]') &&
          !!card?.querySelector('[class*="commentDate"]') &&
          !!card?.querySelector('[class*="commentMessage"]'),
        commentsGap: grid ? parseFloat(getComputedStyle(grid).rowGap) : null,
        guestFormClosed: !!guest && [...guest.querySelectorAll('[class*="formDisclosure"]')].every(node => !node.open),
      };
    }""")
    assert layout["ceremonyText"] and layout["venueText"], ("wedding info hierarchy", theme, layout)
    assert layout["venuePadding"] >= 13.5 and layout["venueBorder"] >= 0.9, (
        "venue/address must be grouped in a readable flat card", theme, width, layout)
    assert layout["venueSurface"] not in (None, "rgba(0, 0, 0, 0)", "transparent"), (
        "venue card must have its theme surface", theme, layout)
    assert layout["scheduleBox"] and layout["scheduleBox"]["width"] > 0, (
        "venue card geometry", theme, layout)
    assert layout["transportBox"] and layout["transportBox"]["width"] > 0, (
        "transport guide should remain available", theme, layout)
    assert layout["transportToggle"], ("unexpected directions disclosure", theme)
    assert layout["accountInitiallyClosed"] and layout["accountInitiallyHidden"], (
        "personal account details may not open automatically", theme, layout)
    assert layout["accountGroups"] in (1, 2), ("account groups", theme, layout)
    assert layout["comments"] >= 1 and layout["hasAuthorDateMessage"], (
        "guestbook author/date/body hierarchy", theme, layout)
    assert layout["commentsGap"] is not None and 0 <= layout["commentsGap"] <= 22, (
        "guestbook card spacing", theme, layout)
    assert layout["guestFormClosed"], ("guestbook form closed by default", theme, layout)
    row["info_layout"] = layout

    contact = main.locator('[data-wedding-section="contact"]')
    assert not contact.locator('a[href^="tel:"]').first.is_visible()
    contact_summary = contact.locator("summary").first
    press_summary(page, contact_summary, True)
    contacts = contact.locator('a[href^="tel:"],a[href^="sms:"]')
    assert contacts.count() == {"groom": 4, "bride": 2}.get(scenario, 6)
    if scenario in ("groom", "bride"):
        assert ("신랑측" if scenario == "groom" else "신부측") in contact_summary.inner_text()
    for link in contacts.all():
        h = link.get_attribute("href")
        a = link.get_attribute("aria-label")
        assert h.startswith(("tel:", "sms:")) and a and "측" in a
    contact_summary.click()
    assert not contact.locator('a[href^="tel:"]').first.is_visible()

    ceremony = main.locator('[data-wedding-section="ceremony"]')
    save = ceremony.get_by_role("button", name="캘린더에 저장")
    assert save.count() == 1
    calendar = ceremony.locator('[data-public-invitation-feature="calendar-countdown"]')
    assert calendar.is_visible() and calendar.locator('[aria-current="date"]').count() == 1
    if width == 390 and scenario == "full":
        with page.expect_download(timeout=15000) as event:
            save.click()
        downloaded = event.value
        assert downloaded.suggested_filename == "wedding.ics"
        body = downloaded.path().read_text(encoding="utf-8-sig")
        assert "BEGIN:VCALENDAR" in body and "BEGIN:VEVENT" in body
        assert "DTSTART" in body and "SUMMARY" in body
        row["ics_verified"] = True

    gallery = main.locator('[data-wedding-section="gallery"]')
    gallery.scroll_into_view_if_needed()
    trigger = gallery.locator('button[aria-label*="번째 사진 크게 보기"]').first
    trigger.wait_for(state="visible", timeout=15000)
    check_gallery_layout(gallery, theme)
    trigger.scroll_into_view_if_needed()
    trigger.click()
    dialog = page.locator('[role="dialog"][aria-modal="true"]').last
    dialog.wait_for(state="visible", timeout=15000)
    assert dialog.get_by_role("button", name="갤러리 크게 보기 닫기").is_visible()
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden", timeout=15000)
    assert trigger.evaluate("(element) => document.activeElement === element"), "Gallery trigger focus not restored"

    section = main.locator('[data-wedding-section="schedule"]')
    map_box = section.locator("[data-map-status]")
    map_box.scroll_into_view_if_needed()
    page.locator('[data-map-status="ready"]').wait_for(state="visible", timeout=18000)
    assert map_box.locator('button[aria-pressed]').count() == 1
    assert map_box.locator('nav[aria-label="지도 바로가기"] a').count() == 3
    for anchor in map_box.locator('nav[aria-label="지도 바로가기"] a').all():
        assert anchor.get_attribute("href").startswith((
            "https://map.kakao.com/", "https://map.naver.com/", "https://www.google.com/maps/"
        ))
        assert "noopener" in (anchor.get_attribute("rel") or "")
    control = map_box.locator('button[aria-pressed]')
    assert control.get_attribute("aria-pressed") == "false"
    control.click()
    assert control.get_attribute("aria-pressed") == "true"
    control.focus()
    page.keyboard.press("Escape")
    assert control.get_attribute("aria-pressed") == "false"

    gift = main.locator('[data-wedding-section="gift"]')
    details = gift.locator("details")
    assert details.count() == (1 if scenario in ("groom", "bride") else 2)
    for detail in details.all():
        assert detail.get_attribute("open") is None
        detail.locator("summary").click()
        assert detail.get_attribute("open") is not None
    first_copy = gift.locator('button[aria-label*="계좌번호 복사"]').first
    if first_copy.count() and width == 390 and scenario == "full":
        first_copy.click()
        assert first_copy.is_visible()
        row["synthetic_clipboard_control_clicked"] = True

    guest = main.locator('[data-wedding-section="guestbook"]')
    form_disclosure = guest.locator('details[class*="formDisclosure"]')
    assert form_disclosure.count() == 1
    assert not guest.locator("form").is_visible()
    form_disclosure.locator("summary").click()
    form = guest.locator("form")
    assert form.is_visible()
    assert form.locator("input[required]").count() >= 1
    assert form.locator("textarea[required]").count() == 1
    assert form.evaluate("(element) => element.checkValidity()") is False
    row["guestbook_submissions"] = 0

    music = page.locator('[class*="musicPlayer"][class*="invitationAligned"]').first
    music.wait_for(state="visible", timeout=15000)
    player = music.locator('button[data-wedding-music-state]')
    page.wait_for_function("""() => {
      const audio = document.querySelector('audio');
      return !!audio && Math.abs(audio.volume - 0.35) < 0.01;
    }""", timeout=20000)
    assert player.get_attribute("aria-pressed") == "false"
    assert player.locator('[data-wedding-music-icon="paused"]').count() == 1
    player.click()
    assert player.get_attribute("aria-pressed") == "true"
    assert player.locator('[data-wedding-music-icon="playing"]').count() == 1
    player.click()
    assert player.get_attribute("aria-pressed") == "false"
    assert_no_overflow(page)

    if width == 390 and scenario == "full":
        for name, selector in (
            ("contact", '[data-wedding-section="contact"]'),
            ("ceremony", '[data-wedding-section="ceremony"]'),
            ("location", '[data-wedding-section="schedule"]'),
            ("transport", '[data-wedding-section="transport"]'),
            ("gift", '[data-wedding-section="gift"]'),
            ("guestbook", '[data-wedding-section="guestbook"]'),
        ):
            row["screens"].append(shot(page, f"{theme}-{width}-{name}", selector=selector))
        row["screens"].append(shot(page, f"{theme}-{width}-full", full=True))
    elif scenario == "text200":
        row["screens"].append(shot(page, f"{theme}-{width}-font200"))
    elif width == 1440 and scenario == "full":
        page.evaluate("window.scrollTo(0, 0)")
        row["screens"].append(shot(page, f"{theme}-{width}-cover"))


def intro_case(page, theme, style, row):
    main = page.locator(f'main[data-design="{theme}"]')
    main.wait_for(state="visible", timeout=30000)
    kind = "envelope" if style == "envelope-tap" or (style == "auto" and theme == "postcard") else (
        "type" if style == "type" and theme in ("magazine", "garden", "postcard") else theme
    )
    intro = page.locator(f'[data-intro-design="{theme}"][data-opening="{kind}"]')
    intro.wait_for(state="visible", timeout=16000)
    assert intro.get_attribute("role") == "dialog"
    assert intro.get_attribute("aria-modal") == "true"
    music = page.locator('[class*="musicPlayer"][class*="invitationAligned"]').first
    button = music.locator('button[aria-pressed]')
    if button.count() > 0:
        point = button.bounding_box()
        if point:
            assert page.evaluate("""args => {
              const node = document.elementFromPoint(args.x, args.y);
              return !!node?.closest('[data-intro-design]');
            }""", {"x": point["x"] + 20, "y": point["y"] + 20}), "Intro should cover music button"

    if kind in ("garden", "magazine"):
        photo = intro.locator("[data-opening-frame] img")
        assert photo.count() == 1
        photo_object = photo.evaluate("(el) => getComputedStyle(el).objectPosition")
        cover_object = page.locator("[data-wedding-cover-photo]").first.evaluate(
            "(el) => getComputedStyle(el).objectPosition"
        )
        assert photo_object == cover_object, ("Intro/cover photo crop drift", theme)
    if style == "envelope-tap":
        open_button = intro.get_by_role("button", name="봉투를 눌러 열어 주세요")
        assert open_button.is_visible()
        open_button.click()
    else:
        intro.get_by_role("button", name="건너뛰기").click()
    intro.wait_for(state="detached", timeout=6000)
    if style == "envelope-tap":
        # The initial envelope was opened manually. Replay once and let it open on its own.
        replay = page.get_by_role("navigation", name="첫 화면 미리보기").get_by_role(
            "button", name="다시 보기", exact=True
        )
        replay.click()
        intro.wait_for(state="visible", timeout=6000)
        assert intro.get_attribute("role") == "dialog"
        page.locator(f'[data-intro-design="{theme}"][data-opening="envelope"][data-opened="true"]').wait_for(
            state="visible", timeout=6000
        )
        intro.wait_for(state="detached", timeout=6000)
        assert replay.is_visible() and replay.is_enabled()
        row["envelope_replay_verified"] = True
    assert not page.locator("[data-wedding-intro-pending]").count()
    assert not page.evaluate("document.body.style.overflow === 'hidden'")
    assert main.is_visible()
    check_opening(page, main, theme, "full")
    assert_no_overflow(page)
    row["screens"].append(shot(page, f"{theme}-390-intro-{style}-cover"))


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    try:
        cases = [(theme, width, height, "full", "none")
                 for theme in THEMES for width, height in SIZES]
        cases += [(theme, 390, 844, scenario, "none")
                  for theme in THEMES for scenario in ("groom", "bride", "empty", "long")]
        cases += [(theme, 390, 844, "text200", "none") for theme in THEMES]
        cases += [(theme, 390, 844, "intro", style)
                  for theme in THEMES for style in ("type", "auto", "envelope-tap")
                  if not (theme == "hanji" and style == "auto")]
        limit = int(os.environ.get("INVITATION_UI07F_LIMIT", "0"))
        if limit > 0:
            cases = cases[:limit]
        for theme, width, height, scenario, intro_style in cases:
            context = browser.new_context(
                viewport={"width": width, "height": height},
                device_scale_factor=1 if width >= 768 else 2,
                locale="ko-KR",
                reduced_motion="no-preference" if scenario == "intro" else "reduce",
                accept_downloads=True, permissions=["clipboard-read", "clipboard-write"],
            )
            context.add_init_script(script=f"({MAP_MOCK})({{ fail: false }})")
            context.add_init_script(script=f"({AUDIO_MOCK})()")
            page = context.new_page()
            page.on("pageerror", lambda error: None)
            record = {
                "theme": theme, "width": width, "scenario": scenario,
                "intro": intro_style, "passed": False, "screens": [],
                "guestbook_submissions": 0,
            }
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)[:350]))
            try:
                query = {
                    "theme": theme, "qaUI07": "1", "qaUI07Case": "full" if scenario in ("text200", "intro") else scenario,
                    "qaUI07Map": "coordinates", "qaMusic": "1", "embed": "1",
                }
                if intro_style != "none":
                    query.update({"intro": intro_style, "embed": "0"})
                response = page.goto(
                    BASE + "/sample-invitation/?" + urlencode(query),
                    wait_until="domcontentloaded", timeout=90000
                )
                assert response is not None and response.status == 200, "fictional sample HTTP 200"
                if scenario == "intro":
                    intro_case(page, theme, intro_style, record)
                else:
                    full_case(page, theme, width, scenario, record)
                assert not errors, errors
                record["passed"] = True
                print("UI07F_BROWSER_OK", theme, width, scenario, intro_style, flush=True)
            except Exception as error:
                record["error"] = type(error).__name__ + ": " + str(error)[:1350]
                print("UI07F_BROWSER_FAIL", theme, width, scenario, intro_style, record["error"], flush=True)
                try:
                    record["screens"].append(shot(page, f"{theme}-{width}-{scenario}-{intro_style}-failure"))
                except Exception:
                    pass
            finally:
                report["cases"].append(record)
                context.close()
            if not record["passed"]:
                print("UI07F_BROWSER_ABORT_FIRST_FAILURE", flush=True)
                break
    finally:
        browser.close()

report["summary"] = {
    "passed": sum(item["passed"] for item in report["cases"]),
    "total": len(report["cases"]),
    "screenshots": sum(len(item["screens"]) for item in report["cases"]),
    "ics_downloads_verified": sum(bool(item.get("ics_verified")) for item in report["cases"]),
    "intro_to_cover_cases": sum(item["passed"] and item["scenario"] == "intro" for item in report["cases"]),
    "envelope_replays": sum(item["passed"] and item.get("envelope_replay_verified", False)
                            for item in report["cases"]),
    "failed": [{
        "theme": item["theme"], "width": item["width"],
        "scenario": item["scenario"], "error": item.get("error")
    } for item in report["cases"] if not item["passed"]],
}
(OUT / "manifest.json").write_text(
    json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print("UI07F_BROWSER_SUMMARY", json.dumps(report["summary"], ensure_ascii=False), flush=True)
if report["summary"]["passed"] != report["summary"]["total"]:
    raise SystemExit("UI-07-F integrated browser QA failed")
