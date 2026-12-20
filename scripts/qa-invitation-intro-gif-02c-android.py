#!/usr/bin/env python3
"""Android sample previews for wedding openings and other events' GIFs."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright

BASE_URL = os.environ.get("INTRO_02C_QA_BASE_URL", "http://127.0.0.1:3000")
ARTIFACTS = Path("artifacts/intro-gif-02c-android")
ARTIFACTS.mkdir(parents=True, exist_ok=True)
checks = []
VIEWPORTS = [(320, 720), (390, 844), (768, 1024)]
GIF_PREVIEW = f"{BASE_URL}/mobile-gif-intro-preview/"
WEDDING_PREVIEW = f"{BASE_URL}/mobile-intro-preview/"


async def capture(page, filename, *, full_page=True):
    path = ARTIFACTS / filename
    await page.screenshot(path=str(path), full_page=full_page)
    checks.append({"case": filename.removesuffix(".png"), "image": filename,
                   "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})


async def check_wedding_previews(browser):
    # Hanji opens directly by default. Its explicit name/date option plays the seal.
    designs = [("simple", "auto", "simple"), ("hanji", "type", "hanji"),
               ("swiss", "auto", "swiss"), ("magazine", "auto", "magazine"),
               ("garden", "auto", "garden"), ("postcard", "auto", "envelope")]
    for width, height in VIEWPORTS:
        page = await browser.new_page(viewport={"width": width, "height": height})
        gifs = []
        page.on("request", lambda req: gifs.append(req.url)
                if urlsplit(req.url).path.endswith(".gif") else None)
        # Older clients omitted event. This route must also open a wedding sample.
        cases = [(f"{GIF_PREVIEW}?preset=intro-01", "simple", "simple", "legacy")]
        if width == 390:
            cases.extend((f"{WEDDING_PREVIEW}?theme={theme}&choice={choice}", theme, kind, theme)
                         for theme, choice, kind in designs)
            cases.extend((f"{WEDDING_PREVIEW}?theme=simple&choice={choice}", "simple", "video", choice)
                         for choice in ("video-aisle", "video-hanji", "video-waltz"))
        for url, theme, kind, label in cases:
            response = await page.goto(url, wait_until="domcontentloaded")
            assert response and response.status == 200, (url, width)
            dialog = page.locator(f"[role=dialog][data-preview=true][data-intro-design='{theme}'][data-opening='{kind}']")
            await dialog.wait_for()
            assert await page.locator("[data-intro-gif-preview]").count() == 0
            assert await page.get_by_role("dialog", name="결혼식 초대장").count() == 1
            assert await dialog.get_by_role("button", name="건너뛰기").is_enabled()
            if kind == "video":
                await page.wait_for_function("""() => {
                  const v = document.querySelector('[data-opening=video] video');
                  return v?.muted && v.playsInline && v.currentTime > 0;
                }""", timeout=5000)
                assert await dialog.locator("video").get_attribute("src") == f"/assets/wedding-intro/{label}.mp4?v=2"
            await page.wait_for_timeout(430)
            await capture(page, f"wedding-{label}-{width}.png", full_page=False)
            await dialog.wait_for(state="detached", timeout=5600 if kind == "video" else 3500)
            await page.locator(f"main[data-design='{theme}']:not([inert])").wait_for()
            replay = page.get_by_role("navigation", name="첫 화면 미리보기").get_by_role("button", name="다시 보기")
            await replay.click()
            await dialog.wait_for()
            await dialog.get_by_role("button", name="건너뛰기").click()
            await dialog.wait_for(state="detached", timeout=1000)
            assert page.url == url, "Preview must never navigate to a customer invitation"
            assert not await page.evaluate("Object.keys(sessionStorage).some(k => k.startsWith('wedding:opening:'))")
        assert not gifs, "Wedding previews must never request a GIF"
        await page.close()


async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(channel="chrome", headless=True)
        await check_wedding_previews(browser)
        target = f"{GIF_PREVIEW}?preset=intro-01&event=birthday"

        for width, height in VIEWPORTS:
            page = await browser.new_page(viewport={"width": width, "height": height},
                                          device_scale_factor=1)
            response = await page.goto(target, wait_until="domcontentloaded")
            assert response and response.status == 200, f"preview HTTP error at {width}"
            initial_url = page.url
            await page.locator("[data-intro-gif-preview]").wait_for()
            await page.locator("img[src*='universal-2s.gif'][src*='replay=0']").wait_for()
            assert await page.get_by_role("heading", name="인트로 GIF 미리보기").count() == 1
            assert await page.get_by_role("button", name="2초 GIF 다시 보기").is_enabled()
            await capture(page, f"preview-{width}.png")
            await page.get_by_role("button", name="2초 GIF 다시 보기").click()
            await page.locator("img[src*='replay=1']").wait_for()
            assert page.url == initial_url, "Preview must not navigate to actual customer invitation"
            if width == 390:
                await capture(page, "replay-390.png")
            await page.wait_for_timeout(2200)
            assert page.url == initial_url, "No forced auto-entry after 2s asset playback"
            if width == 390:
                for number in range(2, 7):
                    preset = f"intro-{number:02}"
                    response = await page.goto(f"{GIF_PREVIEW}?preset={preset}&event=birthday",
                                               wait_until="domcontentloaded")
                    assert response and response.status == 200, preset
                    image = page.locator(f"[data-intro-gif-preview] img[src*='{preset}.gif?replay=0']")
                    await image.wait_for()
                    assert await image.evaluate("async img => { await img.decode(); return img.naturalWidth > 0; }")
                    await capture(page, f"{preset}-390.png")
            await page.close()

        reduced = await browser.new_page(viewport={"width": 390, "height": 844},
                                         reduced_motion="reduce")
        gif_requests = []
        reduced.on("request", lambda request: gif_requests.append(request.url)
                   if "universal-2s.gif" in request.url else None)
        response = await reduced.goto(target, wait_until="domcontentloaded")
        assert response and response.status == 200
        await reduced.get_by_text("모션 감소 설정에 따라 정지 포스터만 표시합니다.").wait_for()
        await reduced.locator("img[src*='poster.webp']").wait_for()
        await reduced.wait_for_timeout(500)
        assert not gif_requests, "Reduced motion must not load GIF"
        await capture(reduced, "reduced-motion-poster.png")
        await reduced.close()

        broken = await browser.new_page(viewport={"width": 390, "height": 844})
        await broken.route("**/assets/invitation-intro/universal-2s.gif*",
                           lambda route: route.fulfill(status=404, body="missing"))
        await broken.goto(target, wait_until="domcontentloaded")
        await broken.get_by_text("GIF를 불러오지 못해 정지 포스터로 대체했습니다.").wait_for()
        await broken.locator("img[src*='poster.webp']").wait_for()
        await capture(broken, "gif-error-fallback.png")
        await broken.close()

        invalid = await browser.new_page()
        for case, query in [("unknown-preset", "preset=intro-999"),
                            ("wedding-only-preset", "preset=intro-07&event=birthday")]:
            response = await invalid.goto(f"{GIF_PREVIEW}?{query}", wait_until="domcontentloaded")
            assert response and response.status == 404, f"Invalid preview accepted: {query}"
            checks.append({"case": f"{case}-rejected", "httpStatus": response.status})
        await invalid.close()
        await browser.close()

    (ARTIFACTS / "manifest.json").write_text(
        json.dumps({"checked": checks}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"INTRO_GIF_02C_BROWSER_QA_OK {len(checks)} checks")


if __name__ == "__main__":
    asyncio.run(main())
