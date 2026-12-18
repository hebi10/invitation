#!/usr/bin/env python3
"""P1 wedding cover, gallery and desktop music visual QA on the fictional 2027 sample only."""
from __future__ import annotations

import base64
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_LOCAL_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/invitation-p1-photo-classic-music")
OUT.mkdir(parents=True, exist_ok=True)
SIZES = {
    "mobile320": (320, 740, 2),
    "mobile390": (390, 844, 2),
    "mobile430": (430, 932, 2),
    "desktop1440": (1440, 900, 1),
}
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
data = {
    "source": "Isolated local Next.js fictional /sample-invitation with all six wedding designs",
    "production_firebase_writes": 0,
    "rendered_at_utc": datetime.now(timezone.utc).isoformat(),
    "cases": [],
}


def capture(page, filename, full=False, selector=None):
    output = OUT / filename
    if selector:
        page.locator(selector).first.screenshot(path=str(output), animations="disabled", timeout=60000)
    else:
        page.screenshot(path=str(output), full_page=full, animations="disabled", timeout=60000)
    payload = output.read_bytes()
    return {"name": filename, "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}


def check_draft_frames(browser):
    # Feed the same isolated WebView bridge used by the app. All photos are local fixtures.
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.add_init_script("""window.ReactNativeWebView = {postMessage(value) { window.draftStatus = value; }};""")
    page.goto(f"{BASE}/mobile-draft-preview/", timeout=90000)
    page.wait_for_function("window.draftStatus === 'mobile-preview:ready:1'")
    for index, name in enumerate(["portrait", "walk", "bouquet", "steps", "archway", "closeup"]):
        photo = (Path("public/images/home-wedding") / f"{name}.webp").read_bytes()
        page.evaluate("""payload => document.dispatchEvent(new MessageEvent('message',
            {data:JSON.stringify(payload)}))""", {"type": "photo", "index": index,
                                                   "data": "data:image/webp;base64," + base64.b64encode(photo).decode()})

    def frame(aspect):
        return {"common": {"x": 25, "y": 65, "zoom": 1.25, "fit": "cover", "aspect": aspect}}

    content = {
        "groomName": "서준", "brideName": "하은", "venue": "예시 예식장", "date": "2027.04.17",
        "couple": {"groom": {"name": "서준"}, "bride": {"name": "하은"}},
        "weddingDateTime": {"year": 2027, "month": 3, "day": 17, "hour": 13, "minute": 30},
        "cover": 0, "gallery": [1, 2, 3, 4, 5], "showCountdown": False,
        "pageData": {"photoLayout": {"cover": frame("16:9"),
                                     "gallery": [frame("9:16"), frame("1:1"), None, frame("3:4"), frame("4:3")]}},
    }
    for i, theme in enumerate(THEMES):
        page.evaluate("""payload => document.dispatchEvent(new MessageEvent('message',
            {data:JSON.stringify(payload)}))""", {"type": "draft" if i == 0 else "play",
                                                   "design": theme, "content": content})
        main = page.locator(f'main[data-design="{theme}"]')
        main.wait_for()
        main.locator('[data-wedding-section="gallery"]').scroll_into_view_if_needed()
        photos = main.locator(':is(.swiper-slide, [data-photo-position]) button[aria-label*="크게 보기"]')
        photos.first.wait_for()
        # offsetWidth/Height exclude the postcard theme's decorative rotation.
        ratio = "(element) => element.offsetWidth / element.offsetHeight"
        cover = main.locator("[data-wedding-cover-frame]").evaluate(ratio)
        first, second = [photos.nth(n).evaluate(ratio) for n in (0, 1)]
        assert abs(cover - 16/9) < .025 and abs(first - 9/16) < .025 and abs(second - 1) < .025, (
            theme, cover, first, second)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), theme
        if theme == "postcard":
            closing_ratio = page.locator('[data-wedding-closing] img').evaluate(ratio)
            assert abs(closing_ratio - 4/3) < .025, closing_ratio
        data.setdefault("draft_frames", []).append({
            "theme": theme, "cover": cover, "gallery": [first, second],
            "capture": capture(page, f"{theme}-draft-frames.png", selector='[data-wedding-section="gallery"]'),
        })
    page.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        for theme in THEMES:
            for name, (width, height, scale) in SIZES.items():
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=scale, locale="ko-KR",
                    reduced_motion="reduce", color_scheme="light",
                )
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)[:400]))
                row = {"theme": theme, "viewport": name, "size_css": [width, height], "passed": False}
                try:
                    response = page.goto(
                        f"{BASE}/sample-invitation/?theme={theme}&qaMusic=1&embed=1",
                        wait_until="domcontentloaded", timeout=90000,
                    )
                    assert response and response.status == 200
                    page.locator(f'main[data-design="{theme}"]').wait_for(state="visible", timeout=40000)
                    page.locator('[data-wedding-cover-photo]').wait_for(state="visible", timeout=20000)
                    page.wait_for_function("""() => {
                        const photo = document.querySelector('[data-wedding-cover-photo]');
                        return photo && photo.complete && photo.naturalWidth > 0;
                    }""", timeout=30000)
                    page.evaluate("document.fonts.ready")
                    page.add_style_tag(content="nextjs-portal { display: none !important; }")
                    page.locator('[data-wedding-section="gallery"]').scroll_into_view_if_needed()
                    gallery_photo = '[data-wedding-section="gallery"] button[aria-label*="크게 보기"]'
                    page.locator(gallery_photo).first.wait_for(state="visible", timeout=20000)
                    page.get_by_role("button", name="음악 켜기").wait_for(state="visible", timeout=12000)
                    row["metrics"] = page.evaluate("""(theme) => {
                      const main = document.querySelector(`main[data-design="${theme}"]`);
                      const frame = main?.querySelector('[data-wedding-cover-frame]');
                      const details = main?.querySelector('[data-wedding-cover-details], section[data-cover-position] [class*="photoCopy"]');
                      const gallery = main?.querySelector('[data-wedding-section="gallery"]');
                      const primary = gallery?.querySelector(':is(.swiper-slide-active, [data-photo-position]) button[aria-label*="크게 보기"]');
                      const music = document.querySelector('button[aria-label="음악 켜기"]');
                      const mr = main?.getBoundingClientRect();
                      const fr = frame?.getBoundingClientRect();
                      const gr = gallery?.getBoundingClientRect();
                      const pr = (primary ?? gallery?.querySelector('button[aria-label*="크게 보기"]'))?.getBoundingClientRect();
                      const br = music?.getBoundingClientRect();
                      const dr = details?.getBoundingClientRect();
                      return {
                        theme: main?.dataset.design,
                        mainLeft: mr?.left, mainRight: mr?.right,
                        coverRatio: fr ? fr.width / fr.height : null,
                        coverHeight: fr?.height,
                        galleryHeight: gr?.height,
                        firstGalleryRatio: pr ? pr.width / pr.height : null,
                        galleryVariant: gallery?.querySelector('[data-gallery-variant]')?.getAttribute('data-gallery-variant') ?? 'grid',
                        galleryPhotoCount: gallery?.querySelectorAll(':is(.swiper-slide, [data-photo-position]) button[aria-label*="크게 보기"]').length ?? 0,
                        musicLeft: br?.left, musicRight: br?.right,
                        musicControlHeight: br?.height,
                        musicPosition: music ? getComputedStyle(music.parentElement).position : null,
                        detailsVisible: !!dr && dr.height > 0,
                        datesIntact: !!main?.innerText?.includes('2027'),
                        horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
                      };
                    }""", theme)
                    m = row["metrics"]
                    assert m["theme"] == theme, m
                    assert m["datesIntact"] and m["detailsVisible"], m
                    assert not m["horizontalOverflow"], m
                    assert m["galleryPhotoCount"] > 0, m
                    assert m["musicPosition"] == "fixed", m
                    assert m["musicControlHeight"] >= 44, m
                    expected_ratio = {"simple": 4/5, "hanji": 3/2, "swiss": 4/3,
                                      "magazine": 5/8, "garden": 4/5, "postcard": 1}[theme]
                    assert abs(m["coverRatio"] - expected_ratio) < .03, (expected_ratio, m)
                    assert m["galleryVariant"] == ("simple" if theme == "simple" else "grid"), m
                    assert m["firstGalleryRatio"] > 0 and m["galleryHeight"] > 0, m
                    if theme == "hanji":
                        assert abs(m["firstGalleryRatio"] - .955) < .03, m
                    if width >= 769:
                        assert m["musicLeft"] >= m["mainLeft"] - 1, m
                        assert m["musicRight"] <= m["mainRight"] + 1, m
                    else:
                        assert width - m["musicRight"] <= 20, m
                    if errors:
                        raise AssertionError("JavaScript errors: " + str(errors))
                    row["cover"] = capture(page, f"{theme}-{name}-cover.png", selector='[data-wedding-cover-frame]')
                    row["gallery"] = capture(page, f"{theme}-{name}-gallery.png", selector='[data-wedding-section="gallery"]')
                    if width in (390, 1440):
                        row["full_page"] = capture(page, f"{theme}-{name}-full.png", full=True)
                    row["passed"] = True
                    print("P1_VISUAL_OK", theme, name, json.dumps(m, ensure_ascii=False), flush=True)
                except Exception as exc:
                    row["failure"] = type(exc).__name__ + ": " + str(exc)[:2000]
                    print("P1_VISUAL_FAIL", theme, name, row["failure"], flush=True)
                finally:
                    data["cases"].append(row)
                    context.close()
        check_draft_frames(browser)
    finally:
        browser.close()

data["summary"] = {"passed": sum(case["passed"] for case in data["cases"]), "total": len(data["cases"])}
(OUT / "manifest.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("P1_VISUAL_SUMMARY", json.dumps(data["summary"], ensure_ascii=False))
if data["summary"]["passed"] != data["summary"]["total"]:
    raise SystemExit("P1 visual verification failed")
