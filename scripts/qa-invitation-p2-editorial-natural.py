#!/usr/bin/env python3
"""Read-only six-theme P2 React/CSS, keyboard, and responsive QA using fictional sample data."""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_LOCAL_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/invitation-p2-editorial-natural")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
VIEWPORTS = {
    "mobile320": (320, 740, 2),
    "mobile390": (390, 844, 2),
    "mobile430": (430, 932, 2),
    "desktop1440": (1440, 900, 1),
}
manifest = {
    "source": "isolated fictional 2027 sample; no Firebase credentials; actual Next.js + Chromium",
    "production_writes": 0,
    "physical_device_tested": False,
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "cases": [],
}


def capture(page, filename, full=False, selector=None):
    target = OUT / filename
    if selector:
        page.locator(selector).first.screenshot(path=str(target), animations="disabled", timeout=60000)
    else:
        page.screenshot(path=str(target), full_page=full, animations="disabled", timeout=60000)
    data = target.read_bytes()
    return {"file": filename, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        for theme in THEMES:
            for label, (width, height, scale) in VIEWPORTS.items():
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=scale,
                    locale="ko-KR",
                    reduced_motion="reduce",
                    color_scheme="light",
                )
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)[:400]))
                case = {"theme": theme, "viewport": label, "width": width, "passed": False}
                try:
                    response = page.goto(
                        f"{BASE}/sample-invitation/?theme={theme}&qaUI07=1&embed=1",
                        wait_until="domcontentloaded",
                        timeout=90000,
                    )
                    assert response is not None and response.status == 200, "HTTP status"
                    main = page.locator(f'main[data-design="{theme}"]')
                    main.wait_for(state="visible", timeout=40000)
                    cover = page.locator('[data-wedding-cover-photo]')
                    cover.wait_for(state="visible", timeout=20000)
                    page.wait_for_function("""() => {
                      const image = document.querySelector('[data-wedding-cover-photo]');
                      return image && image.complete && image.naturalWidth > 0;
                    }""", timeout=30000)
                    page.evaluate("document.fonts.ready")
                    page.add_style_tag(content="nextjs-portal { display: none !important; }")
                    gallery = page.locator('[data-wedding-section="gallery"]')
                    gallery.scroll_into_view_if_needed()
                    first_photo = gallery.locator('button[aria-label*="크게 보기"]').first
                    first_photo.wait_for(state="visible", timeout=25000)
                    metrics = page.evaluate("""(theme) => {
                      const main = document.querySelector('main[data-design="' + theme + '"]');
                      const gallery = main?.querySelector('[data-wedding-section="gallery"]');
                      const slider = gallery?.querySelector('[data-gallery-variant]');
                      const activePhoto = gallery?.querySelector(':is(.swiper-slide-active,[data-photo-position]) button[aria-label*="크게 보기"]') ?? gallery?.querySelector('button[aria-label*="크게 보기"]');
                      const coverSection = main?.querySelector('section[data-cover-position]');
                      const coverFrame = coverSection?.querySelector('[data-wedding-cover-frame]');
                      const coverHeading = coverSection?.querySelector('h1');
                      const photoCopy = coverFrame?.querySelector('[class*="photoCopy"]');
                      const image = coverFrame?.querySelector('[data-wedding-cover-photo]');
                      const mr = main?.getBoundingClientRect();
                      const galleryRect = gallery?.getBoundingClientRect();
                      const activeRect = activePhoto?.getBoundingClientRect();
                      return {
                        design: main?.dataset.design,
                        mainLeft: mr?.left, mainRight: mr?.right,
                        viewport: window.innerWidth,
                        horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
                        hasH1: main?.querySelectorAll('h1').length === 1,
                        coverAlt: main?.querySelector('[data-wedding-cover-photo]')?.getAttribute('alt') || '',
                        anchors: main?.querySelectorAll('nav[aria-label="청첩장 바로가기"] a[href^="#"]').length || 0,
                        galleryButtonsNamed: [...gallery?.querySelectorAll('button[aria-label*="크게 보기"]') || []].some(b => b.getAttribute('aria-label').includes('사진')),
                        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
                        coverPosition: coverSection?.dataset.coverPosition,
                        coverTitleInPhoto: Boolean(coverFrame?.contains(coverHeading)),
                        photoCopy: photoCopy?.textContent?.trim() || '',
                        scrim: photoCopy && getComputedStyle(photoCopy).backgroundImage,
                        imageFilter: image && getComputedStyle(image).filter,
                        frameRadius: coverFrame && getComputedStyle(coverFrame).borderTopLeftRadius,
                        galleryVariant: slider?.dataset.galleryVariant ?? 'grid',
                        galleryPhotoCount: gallery?.querySelectorAll(':is(.swiper-slide,[data-photo-position]) button[aria-label*="크게 보기"]').length ?? 0,
                        galleryViewportWidth: galleryRect?.width,
                        activePhotoWidth: activeRect?.width,
                        activePhotoHeight: activeRect?.height
                      };
                    }""", theme)
                    case["metrics"] = metrics
                    assert metrics["design"] == theme, metrics
                    assert not metrics["horizontalOverflow"], metrics
                    assert metrics["hasH1"] and metrics["coverAlt"], metrics
                    assert metrics["galleryButtonsNamed"] and metrics["reducedMotion"], metrics
                    if width >= 769:
                        main_width = 430
                        assert abs(metrics["mainLeft"] - (width - main_width) / 2) <= 2, metrics
                        assert abs(metrics["mainRight"] - (width + main_width) / 2) <= 2, metrics
                    assert metrics["galleryVariant"] == ("simple" if theme == "simple" else "grid"), metrics
                    expected_photos = {"simple": 5, "hanji": 4, "swiss": 5, "magazine": 3, "garden": 4, "postcard": 4}
                    assert metrics["galleryPhotoCount"] == expected_photos[theme], metrics
                    assert metrics["activePhotoWidth"] > 0 and metrics["activePhotoHeight"] > 0, metrics
                    assert metrics["activePhotoWidth"] <= metrics["galleryViewportWidth"] + 2, metrics
                    hero = main.locator('section[data-cover-position]')
                    if theme == "magazine":
                        assert metrics["coverPosition"] == "bottom" and metrics["coverTitleInPhoto"], metrics
                        assert "2027" in metrics["photoCopy"] and "linear-gradient" in metrics["scrim"], metrics
                        assert "grayscale" in metrics["imageFilter"], metrics
                    else:
                        assert metrics["coverPosition"] == "below" and not metrics["coverTitleInPhoto"], metrics
                    if theme == "hanji":
                        assert hero.get_by_text("혼인", exact=True).is_visible()
                    elif theme == "garden":
                        assert metrics["frameRadius"] != "0px", metrics
                    elif theme == "postcard":
                        assert hero.locator('[data-postmark] b').all_text_contents() == ["2027.04.17"] * 2
                    case["cover_structure"] = capture(page, f"{theme}-{label}-cover-structure.png",
                                                      selector='section[data-cover-position]')
                    quick_links = main.locator('nav[aria-label="청첩장 바로가기"] a')
                    if theme == "swiss":
                        expected_links = []
                        navigation_selector = 'section[aria-label="예식 요약"]'
                        summary = main.locator(navigation_selector)
                        assert summary.locator("dt").all_text_contents() == ["일시", "장소", "주차", "교통"]
                        assert summary.locator('a[href="#wedding-location"]').is_visible()
                    else:
                        navigation_selector = 'nav[aria-label="청첩장 바로가기"]'
                        expected_links = ["#wedding-contact", "#wedding-location"]
                        if theme == "simple":
                            expected_links = ["#wedding-info", "#wedding-location", "#wedding-gallery"]
                        elif theme != "hanji":
                            expected_links.append("#wedding-guestbook")
                    assert quick_links.count() == len(expected_links), (theme, expected_links)
                    for i, href in enumerate(expected_links):
                        link = quick_links.nth(i)
                        assert link.get_attribute("href") == href, (theme, label, href)
                        assert link.locator('[aria-hidden="true"]').count() >= 1, ("quick-link icon", theme, href)
                        box = link.bounding_box()
                        assert box and box["width"] >= 43.5 and box["height"] >= 43.5, (
                            "quick-link tap target", theme, label, href, box)
                        assert main.locator(href).count() == 1, ("quick-link anchor must resolve", theme, label, href)

                    if theme == "simple":
                        carousel = gallery.locator('[data-gallery-variant]')
                        primary = carousel.locator('[class*="primary"]').first
                        navigation = carousel.locator('[data-gallery-navigation]')
                        assert navigation.count() == 1, (theme, label, "photo overlay navigation missing")
                        nav_bounds, primary_bounds = navigation.bounding_box(), primary.bounding_box()
                        assert nav_bounds and primary_bounds, (theme, label, "primary photo bounds missing")
                        assert abs(nav_bounds["x"] - primary_bounds["x"]) <= 2, (theme, label, "photo nav x")
                        assert abs(nav_bounds["width"] - primary_bounds["width"]) <= 2, (theme, label, "photo nav width")
                        assert abs(nav_bounds["height"] - primary_bounds["height"]) <= 2, (theme, label, "photo nav height")
                        previous = navigation.get_by_role("button", name="이전 사진")
                        following = navigation.get_by_role("button", name="다음 사진")
                        assert previous.count() == 1 and following.count() == 1
                        assert previous.is_disabled() and following.is_enabled()
                        status = navigation.locator('[role="status"][aria-live="polite"]')
                        assert status.count() == 1 and status.inner_text().strip() == "01 / 05"
                        assert status.get_attribute("aria-label") == "5장 중 1번째 사진"
                        for control in (previous, following):
                            bounds = control.bounding_box()
                            assert bounds and bounds["width"] >= 43.5 and bounds["height"] >= 43.5, (
                                "photo arrow tap target", theme, label, bounds)
                        assert page.evaluate("""(node) => {
                          const rgb = getComputedStyle(node).backgroundColor;
                          return rgb.startsWith('rgba(') && Number(rgb.split(',')[3].replace(')','').trim()) >= 0.6;
                        }""", status.element_handle()), (theme, label, "counter requires readable background")

                        following.click()
                        page.wait_for_function("""() => {
                          const nav = document.querySelector('[data-gallery-navigation]');
                          return nav?.querySelector('[role="status"]')?.textContent?.trim() === '02 / 05';
                        }""", timeout=12000)
                        assert previous.is_enabled()
                        previous.click()
                        page.wait_for_function("""() => {
                          const nav = document.querySelector('[data-gallery-navigation]');
                          return nav?.querySelector('[role="status"]')?.textContent?.trim() === '01 / 05';
                        }""", timeout=12000)
                        assert previous.is_disabled()
                    else:
                        assert not gallery.locator('[data-gallery-navigation]').count()
                        assert gallery.locator('[data-photo-position]').count() == expected_photos[theme]
                    case["navigation"] = {"quickLinks": len(expected_links), "nextAndPrevious": theme == "simple",
                                          "photoButtons": metrics["galleryPhotoCount"]}
                    case["quick_links_image"] = capture(page, f"{theme}-{label}-quicklinks.png",
                                                         selector=navigation_selector)
                    case["gallery"] = capture(page, f"{theme}-{label}-gallery.png", selector='[data-wedding-section="gallery"]')
                    if label in ("mobile390", "desktop1440"):
                        page.evaluate("scrollTo(0,0)")
                        case["viewport_image"] = capture(page, f"{theme}-{label}-cover.png")
                    if label == "mobile390":
                        case["full_page"] = capture(page, f"{theme}-{label}-full.png", full=True)
                        first_photo.focus()
                        assert first_photo.evaluate("(el) => document.activeElement === el")
                        page.keyboard.press("Enter")
                        dialog = page.locator('[role="dialog"][aria-modal="true"]').first
                        dialog.wait_for(state="visible", timeout=12000)
                        page.keyboard.press("Escape")
                        dialog.wait_for(state="hidden", timeout=12000)
                        case["keyboard_gallery_dialog"] = True
                    assert not errors, errors
                    case["passed"] = True
                    print("P2_BROWSER_OK", theme, label, json.dumps(metrics, ensure_ascii=False), flush=True)
                except Exception as error:
                    case["error"] = type(error).__name__ + ": " + str(error)[:2000]
                    print("P2_BROWSER_FAIL", theme, label, case["error"], flush=True)
                finally:
                    manifest["cases"].append(case)
                    context.close()
    finally:
        browser.close()

manifest["summary"] = {
    "passed": sum(case["passed"] for case in manifest["cases"]),
    "total": len(manifest["cases"]),
}
(OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("P2_BROWSER_SUMMARY", json.dumps(manifest["summary"]), flush=True)
if manifest["summary"]["passed"] != manifest["summary"]["total"]:
    raise SystemExit("P2 six-theme browser QA failed; inspect artifact")
