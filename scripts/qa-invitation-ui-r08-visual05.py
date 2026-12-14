#!/usr/bin/env python3
"""UI-R08-VISUAL-05: isolated full-page and functional acceptance of five sold wedding themes.

All data is fictional. No production Firebase, payment, external maps, SMS, or guestbook writes.
Browser evidence is not a physical-device or screen-reader certification.
"""
from __future__ import annotations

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
THEMES = ("simple", "classic-r", "romantic", "gyeol", "emotional")
SIZES = ((320, 740), (360, 780), (390, 720), (430, 932), (768, 1024), (1440, 900))
ORDER = ("invitation", "contact", "gallery", "ceremony", "schedule", "transport", "gift", "guestbook")
SECTIONS = ("invitation", "contact", "gallery", "ceremony", "schedule", "transport", "gift", "guestbook")
CALENDAR = '[data-public-invitation-feature="calendar-countdown"]'
MAP_PROVIDERS = ("네이버 지도", "카카오맵", "구글 지도")
REPORT = {
    "task": "UI-R08-VISUAL-05",
    "head": os.environ.get("GITHUB_SHA", "unavailable"),
    "design_reference": "Default wedding redesign and existing five-theme compatibility",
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
    if theme == "classic-r" and frame.count():
        assert cover.get_attribute("data-cover-position") == "bottom"
        assert frame.locator("h1").count() == 1
        assert frame.locator("[data-wedding-editorial-photo-meta]").count() == 1
    if theme == "gyeol":
        classic = cover.locator("[data-wedding-traditional-frame]")
        assert classic.count() == 1
        assert classic.get_attribute("data-wedding-traditional-frame") is not None
        assert cover.get_attribute("data-cover-has-photo") == ("false" if no_cover else "true")
        if frame.count():
            overlap = cover.evaluate("""(node) => {
              const p = node.querySelector('[data-wedding-cover-frame]').getBoundingClientRect();
              const f = node.querySelector('[data-wedding-traditional-frame]').getBoundingClientRect();
              return Math.round((p.bottom - f.top) * 10) / 10;
            }""")
            assert overlap > 10, ("classic frame overlap", overlap)
    if theme == "romantic" and frame.count():
        assert cover.get_attribute("data-cover-position") == "bottom"
    if theme == "emotional":
        assert cover.locator('[class*="letterSprig"]').count() == 1
    return cover

def check_map_fallback(page, section):
    map_box = section.locator('[data-map-status]')
    map_box.scroll_into_view_if_needed()
    map_box.get_by_text("지도를 불러오지 못했습니다.", exact=True).wait_for(state="visible")
    page.wait_for_function("""() => {
      const frame = document.querySelector('main[data-design="simple"] [data-map-status="failed"] [class*="viewport"]');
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
    for target in ("#wedding-info", "#wedding-location", "#wedding-gallery"):
        assert main.locator('nav[aria-label="청첩장 바로가기"] a[href="' + target + '"]').count() == 1
        assert main.locator(target).count() == 1
    quick = main.locator('nav[aria-label="청첩장 바로가기"] a')
    assert quick.count() == 3
    assert all(quick.nth(i).locator('svg[aria-hidden="true"]').count() == 1 for i in range(3))
    hero = cover_check(main, theme)
    if width == 390:
        # Start at the invitation itself, below the fixture's sample notice.
        main.evaluate("(el) => el.scrollIntoView({ block: 'start', behavior: 'instant' })")
        directions = main.get_by_role("navigation", name="청첩장 바로가기").get_by_role("link", name="오시는 길")
        for label, target in (
            ("names", hero.locator("h1")),
            ("date", hero.get_by_text("2027", exact=False).first),
            ("time", hero.get_by_text("오후 2:00", exact=False)),
            ("venue", hero.get_by_text("메종 가든", exact=False)),
            ("directions", directions),
        ):
            box = target.bounding_box()
            assert box and 0 <= box["y"] and box["y"] + box["height"] <= page.viewport_size["height"], (
                "outside first viewport", theme, label, box
            )

    ceremony = main.locator('[data-wedding-section="ceremony"]')
    assert "2027" in ceremony.inner_text()
    assert ceremony.get_by_role("button", name="캘린더에 저장").count() == 1
    calendar_disclosure = ceremony.locator("details")
    if theme == "simple":
        calendar = ceremony.locator(CALENDAR)
        assert calendar.is_visible(), "The default design shows the event calendar inline"
        assert calendar.locator('[aria-current="date"]').count() == 1
        assert calendar.locator("time").count() == 1
        assert calendar_disclosure.count() == 0
    else:
        assert "메종 가든" in ceremony.inner_text()
        assert calendar_disclosure.count() == 1 and calendar_disclosure.get_attribute("open") is None
    schedule = main.locator('[data-wedding-section="schedule"]')
    assert "메종 가든" in schedule.inner_text()
    assert schedule.locator('[class*="venueCard"]' if theme == "simple" else '[class*="scheduleContent"]').count() == 1
    if theme == "classic-r":
        assert ceremony.evaluate("(el) => getComputedStyle(el).backgroundColor") == "rgb(25, 25, 23)"
    if theme == "emotional":
        assert ceremony.locator('[class*="gardenDate"]').count() >= 1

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
        canvas = 430 if theme == "simple" else 480
        for frame in (main, closing):
            box = frame.bounding_box()
            assert box and abs(box["width"] - canvas) <= 2 and abs(box["x"] - (width - canvas) / 2) <= 2, box
    assert "이서준" in closing.inner_text() and "김하은" in closing.inner_text()
    assert "감사" in closing.inner_text(), ("closing copy", theme)
    if theme != "emotional":
        assert "2027" in closing.inner_text(), ("wedding date omitted from closing", theme)
    if theme == "romantic":
        assert closing.locator("img").count() == 1, "final photo must match production renderer"
        closing.scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const img = document.querySelector('[data-wedding-closing] img');
          return img && img.complete && img.naturalWidth > 0;
        }""", timeout=30000)

    gallery = main.locator('[data-wedding-section="gallery"]')
    slider = gallery.locator('[data-gallery-variant="' + theme + '"]')
    assert slider.count() == 1
    assert slider.locator(".swiper-slide").count() >= 5
    nav = slider.locator("[data-gallery-navigation]")
    assert nav.count() == 1
    assert nav.locator('[role="status"]').inner_text().strip() == "01 / 05"
    assert nav.get_by_role("button", name="이전 사진").is_disabled()
    assert nav.get_by_role("button", name="다음 사진").is_enabled()
    if theme == "simple":
        thumbnails = gallery.get_by_role("group", name="갤러리 사진 선택")
        assert thumbnails.get_by_role("button").count() == 3
        assert thumbnails.locator('[aria-current="true"]').count() == 1
    if width == 390:
        nav.get_by_role("button", name="다음 사진").click()
        page.wait_for_function("""() =>
          document.querySelector('[data-gallery-navigation] [role=status]')?.textContent?.trim() === '02 / 05'""")
        nav.get_by_role("button", name="이전 사진").click()
        page.wait_for_function("""() =>
          document.querySelector('[data-gallery-navigation] [role=status]')?.textContent?.trim() === '01 / 05'""")
        if theme == "simple":
            thumbnails.get_by_role("button").nth(1).click()
            page.wait_for_function("""() =>
              document.querySelector('[data-gallery-navigation] [role=status]')?.textContent?.trim() === '02 / 05'""")
            assert thumbnails.get_by_role("button").nth(1).get_attribute("aria-current") == "true"
            thumbnails.get_by_role("button").first.click()
            page.wait_for_function("""() =>
              document.querySelector('[data-gallery-navigation] [role=status]')?.textContent?.trim() === '01 / 05'""")
        trigger = gallery.locator('.swiper-slide-active button[aria-label*="크게 보기"]').first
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
        if theme != "simple":
            calendar_disclosure.locator("summary").click()
            assert calendar_disclosure.get_attribute("open") is not None
            calendar_disclosure.locator("summary").click()
            assert calendar_disclosure.get_attribute("open") is None
        for item in gift.locator("details").all():
            item.locator("summary").click()
            assert item.get_attribute("open") is not None
            assert item.locator('[class*="accountHolder"]').count() >= 1
            assert item.locator('[class*="accountNumber"]').first.is_visible()
            assert item.locator("button[aria-label*='계좌번호 복사']").count() >= 1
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
    if theme == "simple":
        check_map_fallback(page, schedule)
        row["map_sdk_status"] = "unavailable"
        # Full-page screenshots do not consistently trigger off-screen lazy images.
        gallery.get_by_role("group", name="갤러리 사진 선택").scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const gallery = document.querySelector('[data-wedding-section="gallery"]');
          const active = gallery?.querySelector('.swiper-slide-active img');
          const thumbnails = gallery?.querySelectorAll('[aria-label="갤러리 사진 선택"] img');
          return !!active?.closest('[data-gallery-photo-state="ready"]') && thumbnails?.length === 3
            && [active, ...thumbnails].every(image => image.complete && image.naturalWidth > 0);
        }""", timeout=20000)
    page.evaluate("window.scrollTo(0, 0)")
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
        if theme == "simple":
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
        assert quick.count() == (1 if count else 0)
        if count:
            gallery = main.locator('[data-wedding-section="gallery"]')
            slider = gallery.locator("[data-gallery-variant]")
            assert slider.locator(".swiper-slide").count() == count
            nav = gallery.locator("[data-gallery-navigation]")
            assert nav.count() == (1 if count > 1 or (theme == "gyeol" and count == 1) else 0)
    row["images"].append(save(page, theme + "-" + str(row["width"]) + "-" + variant + ".png", full=True))

def check_zoom(page, main, theme, row):
    page.evaluate("""() => {
      for (const el of document.querySelectorAll(
        'main[data-design] :is(h1,h2,h3,p,a,button,summary,li,span,strong,dt,dd,address)'
      )) {
        const original = parseFloat(getComputedStyle(el).fontSize);
        if (Number.isFinite(original)) el.style.fontSize = (original * 2) + 'px';
      }
    }""")
    assert main.locator("h1").count() == 1
    assert main.locator('[data-wedding-section="gift"] details').count() == 2
    row["images"].append(save(page, theme + "-390-text200.png", full=True))

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        cases = [(theme, w, h, "full") for theme in THEMES for w, h in SIZES]
        cases += [("simple", 375, 812, variant) for variant in ("full", "no-photos")]
        cases += [(theme, 390, 844, variant) for theme in THEMES
                  for variant in ("groom", "bride", "empty", "long", "no-cover")]
        cases += [(theme, 390, 844, "gallery-" + str(n)) for theme in THEMES for n in (0, 1, 2, 3)]
        cases += [(theme, 390, 844, "text200") for theme in THEMES]
        for theme, width, height, variant in cases:
            context = browser.new_context(
                viewport={"width": width, "height": height},
                device_scale_factor=1 if width >= 768 else 2,
                locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
                reduced_motion="reduce", accept_downloads=True,
                permissions=["clipboard-read", "clipboard-write"],
            )
            page = context.new_page()
            page.route("https://dapi.kakao.com/**", lambda route: route.abort())
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)[:400]))
            case = {"theme": theme, "width": width, "variant": variant,
                    "passed": False, "images": [], "ics_download": False}
            try:
                params = {"qaTheme": theme, "qaUI07": "1", "qaUI07Case": "full",
                          "qaUI07Map": "off", "embed": "1"}
                if theme == "simple" and variant == "full":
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
                page.evaluate("document.fonts.ready")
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
