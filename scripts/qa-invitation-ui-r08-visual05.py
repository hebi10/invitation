#!/usr/bin/env python3
"""UI-R08-VISUAL-05: isolated full-page and functional acceptance of six wedding themes.

All data is fictional. No production Firebase, payment, external maps, SMS, or guestbook writes.
Browser evidence is not a physical-device or screen-reader certification.
"""
from __future__ import annotations

import ast
import faulthandler
import hashlib
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from PIL import Image
from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_R08_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/ui-r08-visual05")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
SIZES = ((320, 740), (360, 780), (390, 720), (430, 932), (768, 1024), (1440, 900))
ORDER = ("invitation", "contact", "gallery", "ceremony", "schedule", "transport", "gift", "guestbook")
SECTIONS = ("invitation", "contact", "gallery", "ceremony", "schedule", "transport", "gift", "guestbook")
CALENDAR = '[data-public-invitation-feature="calendar-countdown"]'
MAP_PROVIDERS = ("네이버 지도", "카카오맵", "구글 지도")
REPORT = {
    "task": "UI-R08-VISUAL-05",
    "head": os.environ.get("GITHUB_SHA", "unavailable"),
    "design_reference": "Basic and five additional wedding designs from shared invitation data",
    "source": "local dev-only synthetic sample; real Next.js + Chromium",
    "physical_devices": False,
    "real_screen_reader": False,
    "real_external_apps": False,
    "production_reads_writes": 0,
    "real_payments": 0,
    "guestbook_submissions": 0,
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "cases": [],
}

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


def capture_scroll(page, target):
    # Chromium can omit decoded off-screen carousel layers from a full-page shot.
    # Capture the real viewport at each scroll position before joining the frames.
    geometry = page.evaluate("""() => ({
      width: innerWidth, viewport: innerHeight,
      document: document.documentElement.scrollHeight, scale: devicePixelRatio
    })""")
    scale = geometry["scale"]
    width = round(geometry["width"] * scale)
    total = round(geometry["document"] * scale)
    with Image.new("RGB", (width, total)) as stitched:
        written = 0
        for offset in range(0, geometry["document"], geometry["viewport"]):
            top = page.evaluate("""async (offset) => {
              window.scrollTo({top: offset, behavior: 'instant'});
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              return window.scrollY;
            }""", offset)
            pixels_from_top = round(top * scale)
            with Image.open(io.BytesIO(page.screenshot(animations="disabled", timeout=60000))) as frame:
                start = written - pixels_from_top
                stop = min(frame.height, total - pixels_from_top)
                assert 0 <= start < stop, ("incomplete screenshot segment", offset, top, start, stop)
                stitched.paste(frame.crop((0, start, width, stop)), (0, written))
                written = pixels_from_top + stop
        assert written == total, ("incomplete scroll capture", written, total)
        stitched.save(target, format="PNG")

def save(page, filename, *, selector=None, full=False, stitch=False):
    target = OUT / filename
    if stitch:
        capture_scroll(page, target)
    elif selector:
        page.locator(selector).first.screenshot(path=str(target), animations="disabled", timeout=60000)
    else:
        page.screenshot(path=str(target), full_page=full, animations="disabled", timeout=60000)
    raw = target.read_bytes()
    info = {"name": filename, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
    if stitch:
        info["capture"] = "joined viewport screenshots"
    return info

def no_horizontal_overflow(page):
    widths = page.evaluate("""() => ({
      page: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      viewport: innerWidth
    })""")
    assert widths["page"] <= widths["viewport"] + 2, ("horizontal overflow", widths)
    return widths

def cover_check(main, theme, no_cover=False):
    cover = main.locator("section[data-cover-position]").first
    assert cover.count() == 1
    assert cover.locator("h1").count() == 1
    assert cover.get_attribute("aria-labelledby")
    assert main.locator("h1").count() == 1
    assert "이서준" in cover.inner_text() and "김하은" in cover.inner_text()
    frame = cover.locator("[data-wedding-cover-frame]")
    assert frame.count() == (0 if no_cover else 1), ("photo optional", theme)
    if frame.count():
        img = frame.locator("img[data-wedding-cover-photo]")
        assert img.count() == 1
        img.wait_for(state="visible")
        assert img.evaluate("(el) => el.complete && el.naturalWidth > 0")
        assert "50%" in img.evaluate("(el) => getComputedStyle(el).objectPosition")
    if theme != "simple":
        assert cover.get_attribute("data-cover-has-photo") == ("false" if no_cover else "true")
    if theme == "hanji":
        assert cover.get_by_text("혼인", exact=True).is_visible()
    elif theme == "swiss" and frame.count():
        assert cover.locator("h1").bounding_box()["y"] < frame.bounding_box()["y"]
    elif theme == "magazine":
        assert cover.get_by_text("THE WEDDING", exact=True).is_visible()
        if frame.count():
            assert cover.get_attribute("data-cover-position") == "bottom"
            assert frame.locator("h1").count() == 1 and "2027" in frame.inner_text()
    elif theme == "garden" and frame.count():
        assert frame.evaluate("el => getComputedStyle(el).borderTopLeftRadius") != "0px"
    elif theme == "postcard":
        stamp = cover.locator('[class*="postmark"]')
        assert stamp.count() == (0 if no_cover else 2)
        if stamp.count():
            assert stamp.locator("b").all_text_contents() == ["2027.04.17"] * 2
    return cover

def check_map_fallback(page, section):
    map_box = section.locator('[data-map-status]')
    map_box.scroll_into_view_if_needed(timeout=12000)
    map_box.get_by_text("지도를 불러오지 못했습니다.", exact=True).wait_for(state="visible", timeout=15000)
    page.wait_for_function("""() => {
      const frame = document.querySelector('main[data-design] [data-map-status="failed"] [class*="viewport"]');
      const height = frame?.getBoundingClientRect().height;
      return height >= 67 && height <= 120;
    }""", timeout=10000)
    links = section.get_by_role("navigation", name="지도 바로가기").get_by_role("link")
    assert tuple(links.all_text_contents()) == MAP_PROVIDERS
    assert section.get_by_role("button", name="주소 복사").is_visible()
    frame = map_box.locator('[class*="viewport"]').bounding_box()
    assert frame and 67 <= frame["height"] <= 120, ("The map failure message should be compact", frame)
    widths = []
    for link in links.all():
        box = link.bounding_box()
        assert box and box["y"] >= frame["y"] + frame["height"] - 1, "Directions must follow the map"
        assert box["height"] >= 43.5, "Directions need a 44px touch target"
        assert link.get_attribute("href").startswith((
            "https://map.naver.com/", "https://map.kakao.com/", "https://www.google.com/maps/"
        ))
        widths.append(box["width"])
    assert max(widths) - min(widths) <= 1, "Directions have unequal widths"

def check_full(page, main, theme, width, row):
    order = main.locator("[data-wedding-section]").evaluate_all(
        "(nodes) => nodes.map(n => n.dataset.weddingSection)"
    )
    assert order == list(ORDER), ("section reading order", order)
    hero = cover_check(main, theme)
    quick = main.locator('nav[aria-label="청첩장 바로가기"] a')
    if theme == "swiss":
        summary = main.locator('section[aria-label="예식 요약"]')
        assert summary.locator("dt").all_text_contents() == ["일시", "장소", "주차", "교통"]
        directions = summary.locator('a[href="#wedding-location"]')
        assert quick.count() == 0 and directions.is_visible()
    else:
        targets = ["#wedding-contact", "#wedding-location"]
        if theme == "simple":
            targets = ["#wedding-info", "#wedding-location", "#wedding-gallery"]
        elif theme != "hanji":
            targets.append("#wedding-guestbook")
        assert quick.count() == len(targets)
        for index, target in enumerate(targets):
            link = quick.nth(index)
            assert link.get_attribute("href") == target and main.locator(target).count() == 1
            assert link.locator('[aria-hidden="true"]').count() >= 1
        directions = quick.nth(1)
    if width == 390:
        main.evaluate("(el) => el.scrollIntoView({ block: 'start', behavior: 'instant' })")
        for label, target in (
            ("names", hero.locator("h1")),
            ("date", hero.get_by_text("2027", exact=False).first),
            ("time", hero.get_by_text("오후 2:00", exact=False).first),
            ("venue", hero.get_by_text("메종 가든", exact=False).first),
            ("directions", directions),
        ):
            box = target.bounding_box()
            assert box and box["height"] > 0 and box["width"] > 0, ("missing cover information", theme, label)
            if theme == "simple":
                assert 0 <= box["y"] and box["y"] + box["height"] <= page.viewport_size["height"], (
                    "outside first viewport", theme, label, box
                )

    ceremony = main.locator('[data-wedding-section="ceremony"]')
    assert "2027" in ceremony.inner_text()
    assert ceremony.get_by_role("button", name="캘린더에 저장").count() == 1
    calendar = ceremony.locator(CALENDAR)
    assert calendar.is_visible(), "calendar should be visible without expanding a disclosure"
    assert calendar.locator('[aria-current="date"]').count() == 1
    assert calendar.locator("time").count() == 1
    assert ceremony.locator("details").count() == 0
    schedule = main.locator('[data-wedding-section="schedule"]')
    assert "메종 가든" in schedule.inner_text()
    assert schedule.locator('[class*="venueCard"]').count() == 1
    transport = main.locator('[data-wedding-section="transport"]')
    assert transport.locator("details").count() == 1
    guide = transport.locator('[class*="storedSection"]')
    assert guide.count() == 1 and not guide.is_visible()
    assert transport.locator('summary [class*="guideSummary"]').is_visible()
    if theme == "magazine":
        assert ceremony.locator('[class*="issueDate"]').inner_text() == "04.17"

    contact = main.locator('[data-wedding-section="contact"]')
    gift = main.locator('[data-wedding-section="gift"]')
    guest = main.locator('[data-wedding-section="guestbook"]')
    assert contact.locator("details, summary").count() >= 1
    assert gift.locator("details").count() == 2
    assert guest.locator("details").count() == 1
    assert all(d.get_attribute("open") is None for d in gift.locator("details").all())
    assert not gift.locator('[class*="accountNumber"]').first.is_visible(), "private account number exposed"
    assert not guest.locator("form").is_visible(), "guestbook form expanded on first view"
    assert guest.locator('[class*="commentItem"]').count() == 3
    assert guest.locator('[class*="authorName"]').first.count() == 1
    assert guest.locator('[class*="commentDate"]').first.count() == 1
    assert guest.locator('[class*="commentMessage"]').first.count() == 1
    closing = page.locator('[data-wedding-closing][data-theme="' + theme + '"]')
    assert closing.count() == 1
    if width >= 768:
        canvas = 430
        for frame in (main, closing):
            box = frame.bounding_box()
            assert box and abs(box["width"] - canvas) <= 2 and abs(box["x"] - (width - canvas) / 2) <= 2, box
    assert "이서준" in closing.inner_text() and "김하은" in closing.inner_text()
    thanks = "감사" if theme in ("simple", "hanji") else "THANK YOU"
    assert thanks in closing.inner_text(), ("closing copy", theme)
    assert "2027" in closing.inner_text(), ("wedding date omitted from closing", theme)
    if theme == "postcard":
        assert "Always Together" in closing.inner_text()
        assert closing.locator("img").count() == 1, "final photo must match production renderer"
        closing.scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const img = document.querySelector('[data-wedding-closing] img');
          return img && img.complete && img.naturalWidth > 0;
        }""", timeout=30000)

    gallery = main.locator('[data-wedding-section="gallery"]')
    gallery.scroll_into_view_if_needed()
    if theme == "simple":
        slider = gallery.locator('[data-gallery-variant="simple"]')
        assert slider.count() == 1 and slider.locator(".swiper-slide").count() == 5
        nav = slider.locator("[data-gallery-navigation]")
        assert nav.count() == 1
        counter = nav.locator('[role="status"]')
        assert counter.inner_text().strip() == "01 / 05"
        assert nav.get_by_role("button", name="이전 사진").is_disabled()
        assert nav.get_by_role("button", name="다음 사진").is_enabled()
        thumbnails = gallery.get_by_role("group", name="갤러리 사진 선택")
        assert thumbnails.get_by_role("button").count() == 3
        assert thumbnails.locator('[aria-current="true"]').count() == 1
        if width == 390:
            for button, index in (
                (nav.get_by_role("button", name="다음 사진"), 2),
                (nav.get_by_role("button", name="이전 사진"), 1),
                (thumbnails.get_by_role("button").nth(1), 2),
                (thumbnails.get_by_role("button").first, 1),
            ):
                button.click()
                page.wait_for_function("""text =>
                  document.querySelector('[data-gallery-navigation] [role=status]')?.textContent?.trim() === text""",
                  arg=f"{index:02d} / 05", timeout=12000)
                assert thumbnails.get_by_role("button").nth(index - 1).get_attribute("aria-current") == "true"
        trigger = gallery.locator('.swiper-slide-active button[aria-label*="크게 보기"]').first
    else:
        expected_count = {"hanji": 4, "swiss": 5, "magazine": 3, "garden": 4, "postcard": 4}[theme]
        tiles = gallery.locator('[data-photo-position] button[aria-label*="크게 보기"]')
        tiles.first.wait_for(state="visible", timeout=20000)
        assert tiles.count() == expected_count, (theme, "overview size")
        assert not gallery.locator('[data-gallery-navigation]').count()
        trigger = tiles.first
    if width == 390:
        trigger.scroll_into_view_if_needed()
        trigger.click()
        dialog = page.locator('[role="dialog"][aria-modal="true"]').last
        dialog.wait_for(state="visible", timeout=15000)
        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden", timeout=15000)
        assert trigger.evaluate("(el) => document.activeElement === el"), "gallery focus restore"
        with page.expect_download(timeout=15000) as download_event:
            ceremony.get_by_role("button", name="캘린더에 저장").click()
        download = download_event.value
        assert download.suggested_filename == "wedding.ics"
        contents = download.path().read_text(encoding="utf-8-sig")
        assert "BEGIN:VCALENDAR" in contents and "BEGIN:VEVENT" in contents
        row["ics_download"] = True
        details = transport.locator("details")
        details.locator("summary").click()
        assert details.get_attribute("open") is not None and guide.is_visible()
        details.locator("summary").click()
        assert details.get_attribute("open") is None and not guide.is_visible()
        for item in gift.locator("details").all():
            item.locator("summary").click()
            assert item.get_attribute("open") is not None
            assert item.locator('[class*="accountHolder"]').count() >= 1
            assert item.locator('[class*="accountNumber"]').first.is_visible()
            assert item.locator("button[aria-label*='계좌번호 복사']").count() >= 1
            if theme == "magazine":
                assert item.locator('[class*="accountRow"]').evaluate_all("""rows =>
                  rows.length >= 2 && rows.every(row => getComputedStyle(row).backgroundColor === 'rgba(0, 0, 0, 0)')
                """), "Account holder and bank details must use the magazine page background"
                if not row.get("account_background_checked"):
                    row["images"].append(save(page, "magazine-390-account-open.png",
                                              selector='[data-wedding-section="gift"]'))
                row["account_background_checked"] = True
            item.locator("summary").click()
            assert not item.locator('[class*="accountNumber"]').first.is_visible()
        form = guest.locator("details")
        form.locator("summary").click()
        assert guest.locator("form").is_visible()
        assert guest.locator("form").evaluate("(f) => !f.checkValidity()")
        form.locator("summary").click()
        assert not guest.locator("form").is_visible()
        # Reusable CSS-state evidence without populating/modifying any account, comment, or payment.
        for section in SECTIONS:
            row["images"].append(save(page, theme + "-390-" + section + ".png",
                                      selector='[data-wedding-section="' + section + '"]'))
        row["images"].append(save(page, theme + "-390-cover.png", selector="section[data-cover-position]"))
        row["images"].append(save(page, theme + "-390-closing.png", selector='[data-wedding-closing]'))
    print("R08_VISUAL05_STAGE", theme, width, "full", "map fallback", flush=True)
    check_map_fallback(page, schedule)
    row["map_sdk_status"] = "synthetic SDK failure"
    if theme == "simple":
        # Full-page screenshots do not consistently trigger off-screen lazy images.
        gallery.get_by_role("group", name="갤러리 사진 선택").scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const gallery = document.querySelector('[data-wedding-section="gallery"]');
          const active = gallery?.querySelector('.swiper-slide-active img');
          const thumbnails = gallery?.querySelectorAll('[aria-label="갤러리 사진 선택"] img');
          return !!active?.closest('[data-gallery-photo-state="ready"]') && thumbnails?.length === 3
            && [active, ...thumbnails].every(image => image.complete && image.naturalWidth > 0);
        }""", timeout=20000)
    else:
        gallery.scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const imgs = document.querySelectorAll('[data-photo-position] img');
          return imgs.length > 0 && [...imgs].every(img => img.complete && img.naturalWidth > 0);
        }""", timeout=20000)
    page.evaluate("window.scrollTo(0, 0)")
    print("R08_VISUAL05_STAGE", theme, width, "full", "full-page capture", flush=True)
    row["images"].append(save(page, theme + "-" + str(width) + "-full.png", full=True, stitch=theme == "simple"))
    return {"sections": len(order), "guestbook_comments": 3, "gallery_images": 5,
            "title": hero.get_attribute("data-cover-position"), "closing": theme}

def check_variant(page, main, theme, variant, row):
    cover_check(main, theme, no_cover=(variant in ("no-cover", "no-photos")))
    if variant in ("groom", "bride"):
        gift = main.locator('[data-wedding-section="gift"]')
        assert gift.locator("details").count() == 1
        assert gift.locator("details").first.get_attribute("open") is None
    elif variant == "empty":
        for section in ("gallery", "gift", "contact", "guestbook", "transport"):
            assert main.locator('[data-wedding-section="' + section + '"]').count() == 0
        assert main.locator('[data-wedding-section="ceremony"]').count() == 1
        assert main.locator(CALENDAR).count() == 0
        assert main.locator('[data-wedding-section="ceremony"] dl').count() == 1
        assert main.locator('[data-wedding-section="schedule"]').count() == 1
    elif variant == "long":
        assert len(main.locator('[data-wedding-section="invitation"]').inner_text()) > 150
    elif variant in ("no-cover", "no-photos"):
        assert main.locator("h1").count() == 1
        assert not main.locator("[data-wedding-cover-frame]").count()
        if variant == "no-photos":
            assert main.locator('[data-wedding-section="gallery"]').count() == 0
            assert main.locator('a[href="#wedding-gallery"]').count() == 0
    elif variant.startswith("gallery-"):
        count = int(variant.split("-")[-1])
        assert main.locator('[data-wedding-section="gallery"]').count() == (1 if count else 0)
        quick = main.locator('nav[aria-label="청첩장 바로가기"] a[href="#wedding-gallery"]')
        assert quick.count() == (1 if count and theme == "simple" else 0)
        if count:
            gallery = main.locator('[data-wedding-section="gallery"]')
            gallery.scroll_into_view_if_needed()
            gallery.locator('button[aria-label*="크게 보기"]').first.wait_for(state="visible")
            if theme == "simple":
                assert gallery.locator(".swiper-slide").count() == count
                assert gallery.locator("[data-gallery-navigation]").count() == (1 if count > 1 else 0)
            else:
                slots = {"hanji": 4, "swiss": 6, "magazine": 3, "garden": 4, "postcard": 4}
                assert gallery.locator("[data-photo-position]").count() == min(count, slots[theme])
                assert gallery.locator("[data-gallery-navigation]").count() == 0
    row["images"].append(save(page, theme + "-" + str(row["width"]) + "-" + variant + ".png", full=True))

def check_zoom(page, main, theme, row):
    page.evaluate("""() => {
      const nodes = [...document.querySelectorAll(
        'main[data-design] :is(h1,h2,h3,p,a,button,summary,li,span,strong,dt,dd,address)'
      )];
      const sizes = nodes.map(el => parseFloat(getComputedStyle(el).fontSize));
      nodes.forEach((el, i) => { el.style.fontSize = (sizes[i] * 2) + 'px'; });
    }""")
    assert main.locator("h1").count() == 1
    assert main.locator('[data-wedding-section="gift"] details').count() == 2
    row["images"].append(save(page, theme + "-390-text200.png", full=True))

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        cases = [(theme, w, h, "full") for theme in THEMES for w, h in SIZES]
        cases += [(theme, 375, 812, variant) for theme in THEMES for variant in ("full", "no-photos")]
        cases += [(theme, 390, 844, variant) for theme in THEMES
                  for variant in ("groom", "bride", "empty", "long", "no-cover")]
        cases += [(theme, 390, 844, "gallery-" + str(n)) for theme in THEMES for n in (0, 1, 2, 3, 4, 6, 18)]
        cases += [(theme, 390, 844, "text200") for theme in THEMES]
        for theme, width, height, variant in cases:
            print("R08_VISUAL05_START", theme, width, variant, flush=True)
            # Browser context creation/teardown and synchronous evaluation have no
            # shared timeout. Preserve the stalled Python stack before the job limit.
            faulthandler.dump_traceback_later(180, exit=True)
            context = browser.new_context(
                viewport={"width": width, "height": height},
                device_scale_factor=1 if width >= 768 else 2,
                locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
                reduced_motion="reduce", accept_downloads=True,
                permissions=["clipboard-read", "clipboard-write"],
            )
            # Use the map QA's deterministic SDK failure. This makes the viewport
            # fail without an intercepted external request blocking the browser.
            context.add_init_script(script=f"({MAP_MOCK})({{ fail: true }})")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)[:400]))
            case = {"theme": theme, "width": width, "variant": variant,
                    "passed": False, "images": [], "ics_download": False}
            try:
                params = {"theme": theme, "qaUI07": "1", "qaUI07Case": "full",
                          "qaUI07Map": "off", "embed": "1"}
                if variant == "full":
                    params["qaUI07Map"] = "coordinates"
                elif variant in ("groom", "bride", "empty", "long"):
                    params["qaUI07Case"] = variant
                elif variant.startswith("gallery-"):
                    params["qaR08GalleryCount"] = variant.split("-")[-1]
                elif variant in ("no-cover", "no-photos"):
                    params["qaR08NoCover"] = "1"
                    if variant == "no-photos":
                        params["qaR08GalleryCount"] = "0"
                response = page.goto(BASE + "/sample-invitation/?" + urlencode(params),
                                     wait_until="domcontentloaded", timeout=90000)
                assert response and response.status == 200, "local fictional sample HTTP 200"
                main = page.locator('main[data-design="' + theme + '"]')
                main.wait_for(state="visible", timeout=45000)
                # Await font loading with a Playwright deadline. An unresolved font
                # promise must fail this case with evidence instead of stalling the job.
                page.wait_for_function("document.fonts.status === 'loaded'", timeout=20000)
                page.wait_for_function("""() => {
                  const image = document.querySelector('[data-wedding-cover-photo]');
                  return !image || (image.complete && image.naturalWidth > 0);
                }""", timeout=30000)
                page.add_style_tag(content="nextjs-portal { display:none !important; }")
                if variant == "full":
                    case["metrics"] = check_full(page, main, theme, width, case)
                elif variant == "text200":
                    cover_check(main, theme)
                    check_zoom(page, main, theme, case)
                else:
                    check_variant(page, main, theme, variant, case)
                case["widths"] = no_horizontal_overflow(page)
                assert not errors, errors
                case["passed"] = True
                print("R08_VISUAL05_OK", theme, width, variant, flush=True)
            except Exception as error:
                case["error"] = type(error).__name__ + ": " + str(error)[:1500]
                print("R08_VISUAL05_FAIL", theme, width, variant, case["error"], flush=True)
                try:
                    case["images"].append(save(page, theme + "-" + str(width) + "-" + variant + "-failed.png"))
                except Exception:
                    pass
            finally:
                REPORT["cases"].append(case)
                context.close()
                faulthandler.cancel_dump_traceback_later()
    finally:
        browser.close()

REPORT["summary"] = {
    "total": len(REPORT["cases"]),
    "passed": sum(bool(row["passed"]) for row in REPORT["cases"]),
    "failed": [{"theme": row["theme"], "width": row["width"],
                "variant": row["variant"], "error": row.get("error")}
               for row in REPORT["cases"] if not row["passed"]],
    "full_width_cases": sum(row["variant"] == "full" for row in REPORT["cases"]),
    "edge_cases": sum(row["variant"] != "full" for row in REPORT["cases"]),
    "screen_images": sum(len(row["images"]) for row in REPORT["cases"]),
    "ics_downloads": sum(bool(row.get("ics_download")) for row in REPORT["cases"]),
    "production_reads_writes": 0,
}
(OUT / "manifest.json").write_text(json.dumps(REPORT, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("R08_VISUAL05_SUMMARY", json.dumps(REPORT["summary"], ensure_ascii=False), flush=True)
if REPORT["summary"]["passed"] != REPORT["summary"]["total"]:
    raise SystemExit("UI-R08-VISUAL-05 final design QA failed; inspect artifact")
