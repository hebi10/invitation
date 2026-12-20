#!/usr/bin/env python3
"""Public wedding openings and user-controlled GIFs for the four other events."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from playwright.async_api import async_playwright

BASE = os.environ.get("INTRO_02D_QA_BASE_URL", "http://127.0.0.1:3000")
ARTIFACT_DIR = Path("artifacts/intro-gif-02d-public")
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
GIF_EVENTS = ["first-birthday", "birthday", "opening", "general-event"]
VIEWPORTS = [(320, 720), (390, 844), (768, 1024)]
INTRO = "[data-public-invitation-gif-intro], [data-intro-design]"
CHECKS = []


def target(*, event="wedding", intro="intro-01", slug="intro-public-qa", theme="simple"):
    params = {"event": event, "intro": intro, "slug": slug, "theme": theme}
    return f"{BASE}/intro-public-qa/?{urlencode(params)}"


async def capture(page, name):
    path = ARTIFACT_DIR / f"{name}.png"
    await page.screenshot(path=str(path), full_page=True)
    CHECKS.append({"check": name, "file": path.name,
                   "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})


async def assert_body_open(page, *, timeout=1000):
    await page.locator(INTRO).wait_for(state="detached", timeout=timeout)
    await page.locator("[data-intro-qa-body]:not([inert])").wait_for()
    assert await page.get_by_role("heading", name="초대장 본문").is_visible()
    assert await page.evaluate("document.body.style.overflow !== 'hidden'")


async def check_weddings(browser):
    # An old opt-in (including Hanji) follows the shared design, never a GIF.
    designs = ["simple", "hanji", "swiss", "magazine", "garden", "postcard"]
    for width, height in VIEWPORTS:
        page = await browser.new_page(viewport={"width": width, "height": height})
        gifs = []
        page.on("request", lambda req: gifs.append(req.url)
                if urlsplit(req.url).path.endswith(".gif") else None)
        for theme in (designs if width == 390 else ["simple"]):
            kind = "envelope" if theme == "postcard" else theme
            # Use one slug across designs, so a previous visit cannot suppress another design.
            url = target(theme=theme, intro="intro-01" if theme == "simple" else "intro-12",
                         slug=f"qa-wedding-{width}")
            response = await page.goto(url, wait_until="domcontentloaded")
            assert response and response.status == 200, (theme, width)
            dialog = page.locator(f"[role=dialog][data-intro-design='{theme}'][data-opening='{kind}']")
            await dialog.wait_for()
            assert await page.locator(INTRO).count() == 1
            assert await page.locator("[data-intro-qa-body]").get_attribute("data-event-type") == "wedding"
            assert await page.get_by_role("dialog", name="결혼식 초대장").count() == 1
            await dialog.locator("[data-dialog-initial-focus]:focus").wait_for()
            await page.keyboard.press("Tab")
            skip = dialog.get_by_role("button", name="건너뛰기")
            assert await skip.evaluate("(b) => document.activeElement === b && b.offsetHeight >= 44")
            await page.wait_for_timeout(400)
            await capture(page, f"wedding-{theme}-{width}")
            if theme == "postcard":
                await page.locator("[data-intro-design=postcard][data-opened=true]").wait_for()
            elif width == 768:
                await page.keyboard.press("Escape")
            else:
                await skip.click()
            await assert_body_open(page, timeout=2500 if theme == "postcard" else 500)
            await page.reload(wait_until="load")
            await page.wait_for_timeout(150)
            assert await page.locator(INTRO).count() == 0, "Already opened in this session"
            await assert_body_open(page)

        if width == 390:
            clips = []
            page.on("request", lambda req: clips.append(req.url)
                    if urlsplit(req.url).path.endswith(".mp4") else None)
            await page.goto(target(intro="video-aisle", slug="qa-video"), wait_until="domcontentloaded")
            await page.wait_for_function("""() => {
              const v = document.querySelector('[data-opening=video] video');
              return v?.muted && v.currentTime > 0;
            }""", timeout=5000)
            await capture(page, "wedding-video")
            # Verify the actual guest overlay too. Preview-only timing could hide an old public limit.
            await page.wait_for_function("""() => {
              const layer = document.querySelector('[data-opening=video]');
              const t = layer?.querySelector('video')?.currentTime;
              return t >= 4.3 && t <= 4.7 && Math.abs(Number(getComputedStyle(layer).opacity) - .5) < .32;
            }""", timeout=5500)
            await assert_body_open(page, timeout=1300)
            assert clips and all(url.endswith("/video-aisle.mp4?v=2") for url in clips)
            clips.clear()
            await page.reload(wait_until="load")
            await assert_body_open(page)
            assert not clips, "Repeat visits must not request a clip again"
            await page.route("**/video-waltz.mp4?v=2", lambda route: route.abort())
            await page.goto(target(intro="video-waltz", slug="qa-video-error"), wait_until="domcontentloaded")
            await assert_body_open(page, timeout=2000)
            assert clips and all(url.endswith("/video-waltz.mp4?v=2") for url in clips)
            clips.clear()

            await page.goto(target(intro="video-hanji", slug="qa-video-stall"), wait_until="domcontentloaded")
            await page.wait_for_function("document.querySelector('[data-opening=video] video')?.currentTime > 0")
            await page.locator("[data-opening=video] video").evaluate("video => video.pause()")
            await assert_body_open(page, timeout=5900)
            assert clips and all(url.endswith("/video-hanji.mp4?v=2") for url in clips)
            clips.clear()

            await page.route("**/images/home-wedding/portrait.webp", lambda route: route.abort())
            await page.goto(target(theme="garden", slug="qa-wedding-photo-error"), wait_until="domcontentloaded")
            await page.locator("[data-intro-design=garden][data-opening=type]").wait_for()
            await capture(page, "wedding-photo-error")
            await assert_body_open(page, timeout=2500)

            await page.emulate_media(reduced_motion="reduce")
            await page.goto(target(intro="video-hanji", slug="qa-video-reduced"), wait_until="load")
            await assert_body_open(page)
            assert not clips, "Reduced motion must skip the video request"
            CHECKS.append({"check": "wedding-video-fade-return-error-stall-reduced", "status": "pass"})
            # The reduced-motion scene lasts only 380 ms. Like UI-07-B, start observing
            # before navigation so a slow hydration or a gap in polling cannot miss it.
            await page.add_init_script("""(() => {
              const observer = new MutationObserver(() => {
                const scene = document.querySelector(
                  '[role=dialog][data-intro-design=postcard][data-opening=type][data-reduced=true]'
                );
                if (!scene || !scene.offsetWidth || !scene.offsetHeight ||
                    getComputedStyle(scene).visibility !== 'visible') return;
                window.reducedPostcardVisible = true;
                observer.disconnect();
              });
              observer.observe(document, {subtree: true, childList: true, attributes: true});
            })()""")
            await page.goto(target(theme="postcard", slug="qa-wedding-reduced"), wait_until="domcontentloaded")
            await page.wait_for_function("window.reducedPostcardVisible === true", timeout=10000)
            await assert_body_open(page)
            CHECKS.append({"check": "wedding-reduced-motion", "status": "pass"})
        assert not gifs, "Wedding openings must never request old GIFs"
        await page.close()


async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(channel="chrome", headless=True)
        await check_weddings(browser)
        for width, height in VIEWPORTS:
            for event in GIF_EVENTS:
                context = await browser.new_context(viewport={"width": width, "height": height},
                                                    device_scale_factor=1)
                page = await context.new_page()
                url = target(event=event, slug=f"qa-{event}-{width}")
                response = await page.goto(url, wait_until="domcontentloaded")
                assert response and response.status == 200, (event, width)
                dialog = page.locator("[data-public-invitation-gif-intro='intro-01']")
                await dialog.wait_for()
                assert await page.locator(INTRO).count() == 1, f"{event} / {width} must show only one GIF"
                await dialog.locator("img[src*='universal-2s.gif?replay=0']").wait_for()
                assert await page.locator("[data-intro-qa-body]").get_attribute("data-event-type") == event
                await dialog.get_by_role("button", name="초대장 보기").focus()
                assert await dialog.get_by_role("button", name="초대장 보기").evaluate(
                    "(button) => document.activeElement === button")
                await capture(page, f"{event}-{width}")
                if event == "birthday" and width == 390:
                    await page.wait_for_timeout(2300)
                    assert await dialog.is_visible(), "2s GIF must not auto-enter body"
                    await dialog.get_by_role("button", name="다시 보기").click()
                    await dialog.locator("img[src*='replay=1']").wait_for()
                    await capture(page, "birthday-replay")
                await dialog.get_by_role("button", name="초대장 보기").click()
                await assert_body_open(page)
                await page.reload(wait_until="load")
                await page.wait_for_timeout(150)
                assert await page.locator(INTRO).count() == 0, "Already opened in this session"
                if event == "birthday" and width == 390:
                    for number in range(2, 7):
                        preset = f"intro-{number:02}"
                        await page.goto(target(event=event, intro=preset, slug=f"qa-{event}-{width}"),
                                        wait_until="domcontentloaded")
                        dialog = page.locator(f"[data-public-invitation-gif-intro='{preset}']")
                        await dialog.locator(f"img[src*='{preset}.gif?replay=0']").wait_for()
                        await capture(page, f"{event}-{preset}-{width}")
                        await dialog.get_by_role("button", name="건너뛰기").click()
                        await assert_body_open(page)
                await context.close()

        reduced = await browser.new_context(viewport={"width": 390, "height": 844},
                                            reduced_motion="reduce")
        page = await reduced.new_page()
        gif_urls = []
        page.on("request", lambda req: gif_urls.append(req.url)
                if "/assets/invitation-intro/universal-2s.gif" in req.url else None)
        await page.goto(target(event="birthday", slug="qa-reduced"), wait_until="domcontentloaded")
        await page.get_by_text("모션 감소 설정에 따라 정지 이미지를 표시합니다.").wait_for()
        await page.locator("[data-public-invitation-gif-intro] img[src*='poster.webp']").wait_for()
        await page.wait_for_timeout(250)
        assert not gif_urls, "reduced motion should not fetch GIF"
        await capture(page, "reduced-motion-poster")
        await page.get_by_role("button", name="건너뛰기").click()
        await assert_body_open(page)
        await reduced.close()

        failure = await browser.new_context(viewport={"width": 390, "height": 844})
        page = await failure.new_page()
        await page.route("**/assets/invitation-intro/universal-2s.gif*",
                         lambda route: route.fulfill(status=404, body="missing"))
        await page.goto(target(event="birthday", slug="qa-gif-error"), wait_until="domcontentloaded")
        await page.get_by_text("애니메이션을 불러오지 못했습니다. 초대장은 바로 볼 수 있습니다.").wait_for()
        await page.locator("[data-public-invitation-gif-intro] img[src*='poster.webp']").wait_for()
        await capture(page, "gif-error-poster")
        await page.get_by_role("button", name="초대장 보기").click()
        await assert_body_open(page)
        await failure.close()

        skipped = await browser.new_context(viewport={"width": 390, "height": 844})
        page = await skipped.new_page()
        for event in ["wedding", *GIF_EVENTS]:
            await page.goto(target(event=event, slug=f"qa-deep-link-{event}") + "#details", wait_until="load")
            await page.wait_for_timeout(200)
            assert await page.locator(INTRO).count() == 0, f"{event} must respect deep links"
            await assert_body_open(page)
            for choice in ("none", "intro-unverified"):
                await page.goto(target(event=event, intro=choice, slug=f"qa-disabled-{event}"),
                                wait_until="load")
                await page.wait_for_timeout(100)
                assert await page.locator(INTRO).count() == 0, (event, choice)
                await assert_body_open(page)
        CHECKS.append({"check": "deep-link-none-unregistered", "status": "pass"})
        await skipped.close()
        await browser.close()

    (ARTIFACT_DIR / "manifest.json").write_text(
        json.dumps({"checks": CHECKS}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print("INTRO_GIF_02D_BROWSER_QA_OK", len(CHECKS))


if __name__ == "__main__":
    asyncio.run(main())
