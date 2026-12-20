#!/usr/bin/env python3
"""Check actual opening timings, controls and cover handoff against local fictional invitations."""

import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ORIGIN = os.environ.get("INVITATION_INTRO_QA_BASE", "http://127.0.0.1:3000").rstrip("/")
SAMPLE = ORIGIN + "/sample-invitation/"
COMPARISON = SAMPLE + "intro-comparison/"
OUT = Path("test-results/wedding-intro-comparison")
DESIGNS = {
    "simple": ("simple", 1800),
    "hanji": ("hanji", 1200),
    "swiss": ("swiss", 1300),
    "magazine": ("magazine", 2100),
    "garden": ("garden", 2000),
    "postcard": ("envelope", 2400),
}
OBSERVER = """
window.openings = [];
let active = null;
new MutationObserver(() => {
  const modal = document.querySelector('[role=dialog][data-opening]');
  if (modal === active) return;
  active = modal;
  if (modal) window.openings.push({kind:modal.dataset.opening, start:performance.now()});
  else window.openings.at(-1).end = performance.now();
}).observe(document, { childList:true, subtree:true, attributes:true, attributeFilter:['data-opening'] });
"""


def screenshot(page, name, full=False):
    page.screenshot(path=OUT / (name + ".png"), full_page=full,
                    style="nextjs-portal{display:none!important}")


def assert_unlocked(page):
    page.wait_for_function("""() => !document.querySelector('[data-intro-design]:not([data-still])')
        && !document.querySelector('main[inert]') && document.body.style.overflow !== 'hidden'""", timeout=5000)
    expect(page.locator("main[data-design]")).to_be_visible()


def check_opening(page, theme, kind, duration):
    dialog = page.locator("[role=dialog][data-opening]")
    expect(dialog).to_have_attribute("data-opening", kind)
    expect(dialog).to_contain_text("이서준")
    expect(dialog).to_contain_text("김하은")
    assert dialog.get_by_role("button", name="건너뛰기").bounding_box()["height"] >= 44
    page.wait_for_timeout(430)
    screenshot(page, theme)
    assert_unlocked(page)
    run = page.evaluate("window.openings")
    assert len(run) == 1 and run[0]["kind"] == kind, run
    elapsed = run[0]["end"] - run[0]["start"]
    assert duration - 100 <= elapsed <= min(3100, duration + 600), (theme, elapsed)
    expect(page.locator("[data-wedding-cover-photo]")).to_be_visible()
    screenshot(page, theme + "-cover")
    for use_escape in (False, True):
        page.get_by_role("button", name="다시 보기").click()
        expect(dialog).to_be_visible()
        if use_escape:
            page.keyboard.press("Escape")
        else:
            dialog.get_by_role("button", name="건너뛰기").click()
        assert_unlocked(page)
    assert not page.evaluate("Object.keys(sessionStorage).some(k => k.startsWith('wedding:opening:'))")
    print(theme, kind, round(elapsed), "ms", flush=True)


def run(browser):
    errors = []
    with browser.new_context(locale="ko-KR") as context:
        context.add_init_script(script=OBSERVER)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda r: errors.append(urlsplit(r.url).path)
                if urlsplit(r.url).path.endswith(".gif") or urlsplit(r.url).hostname not in ("127.0.0.1", None) else None)
        page.goto(COMPARISON, timeout=90000)
        for width in (1280, 320, 390):
            page.set_viewport_size({"width": width, "height": 844})
            expect(page.locator("[data-intro-preview]")).to_have_count(6)
            expect(page.locator("[data-video-preview] img")).to_have_count(3)
            expect(page.locator("video")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.evaluate("document.fonts.ready")
            screenshot(page, "comparison-" + str(width), True)

        for theme, (kind, duration) in DESIGNS.items():
            link = page.locator(f'[data-intro-preview="{theme}"]')
            href = link.get_attribute("href")
            assert "theme=" + theme in href
            page.goto(ORIGIN + href, wait_until="domcontentloaded", timeout=90000)
            check_opening(page, theme, kind, duration)
            page.goto(COMPARISON)

        for video_id in ("video-aisle", "video-hanji", "video-waltz"):
            link = page.locator(f'[data-video-preview="{video_id}"]')
            assert "intro=" + video_id in link.get_attribute("href")
            link.click()
            video = page.locator("[data-opening=video] video")
            expect(video).to_have_attribute("src", f"/assets/wedding-intro/{video_id}.mp4?v=2")
            expect(video).to_have_js_property("muted", True)
            expect(video).to_have_js_property("playsInline", True)
            expect(video).to_have_js_property("paused", False)
            expect(video).to_have_js_property("videoHeight", 1280)
            expect(video).to_have_js_property("duration", 5)
            expect(page.locator("[data-opening=video]")).not_to_contain_text("이서준")
            skip = page.get_by_role("button", name="건너뛰기", exact=True)
            assert skip.bounding_box()["height"] >= 44
            assert skip.bounding_box()["width"] >= 44
            screenshot(page, video_id)
            samples = video.evaluate("""video => new Promise(resolve => {
              const layer = video.closest('[data-opening=video]');
              const samples = [];
              const start = performance.now();
              function sample() {
                if (!layer.isConnected || performance.now() - start > 6000) return resolve(samples);
                const t = video.currentTime;
                if (t >= 3.8) samples.push([t, Number(getComputedStyle(layer).opacity)]);
                requestAnimationFrame(sample);
              }
              sample();
            })""")
            assert samples, f"{video_id} never reached the final second"
            for target, opacity in [(4, 1), (4.5, .5), (4.93, 0)]:
                t, value = min(samples, key=lambda row: abs(row[0] - target))
                assert abs(t - target) < .12 and abs(value - opacity) < .15, (video_id, t, value)
            assert_unlocked(page)
            print(video_id, "5s fade checked", flush=True)
            page.get_by_role("button", name="다시 보기").click()
            expect(video).to_be_visible()
            page.keyboard.press("Escape")
            assert_unlocked(page)
            page.goto(COMPARISON)

        page.goto(SAMPLE + "?theme=simple&intro=video-waltz&qaMusic=1", wait_until="domcontentloaded")
        page.get_by_role("dialog").get_by_role("button", name="건너뛰기", exact=True).click()
        expect(page.locator("[data-opening=video]")).to_have_count(0, timeout=1000)
        assert_unlocked(page)
        page.locator('[data-wedding-music-state="paused"]').click()
        expect(page.locator('[data-wedding-music-state="playing"]')).to_be_visible()
        page.get_by_role("button", name="다시 보기", exact=True).click(timeout=3000)
        expect(page.locator("[data-opening=video] video")).to_be_visible()
        page.keyboard.press("Escape")
        assert_unlocked(page)
        page.locator('[data-wedding-music-state="playing"]').click()
        expect(page.locator('[data-wedding-music-state="paused"]')).to_be_visible()

        page.goto(SAMPLE + "?theme=postcard&intro=envelope-tap", wait_until="domcontentloaded")
        page.get_by_role("button", name="봉투를 눌러 열어 주세요").click()
        expect(page.locator("[data-opened=true]")).to_be_visible()
        assert_unlocked(page)
        for params in ("theme=hanji", "theme=garden&embed=1", "theme=magazine&intro=none"):
            page.goto(SAMPLE + "?" + params)
            assert_unlocked(page)
            assert not page.evaluate("window.openings.length")
        page.emulate_media(reduced_motion="reduce")
        page.goto(SAMPLE + "?theme=postcard&intro=envelope-tap")
        page.wait_for_function("window.openings[0]?.end")
        run = page.evaluate("window.openings[0]")
        assert run["kind"] == "type" and run["end"] - run["start"] < 500
        page.emulate_media(reduced_motion="no-preference")
        page.route("**/images/home-wedding/portrait.webp", lambda route: route.abort())
        page.goto(SAMPLE + "?theme=garden&intro=auto")
        page.wait_for_function("window.openings[0]?.end")
        assert page.evaluate("window.openings[0].kind") == "type"
        assert_unlocked(page)
    with browser.new_context(java_script_enabled=False) as context:
        page = context.new_page()
        page.goto(SAMPLE + "?theme=garden&intro=auto")
        expect(page.locator("[data-wedding-intro-pending]")).not_to_be_visible()
        expect(page.locator("[data-wedding-cover-photo]")).to_be_visible()
    assert not errors, errors


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        # The bundled Linux Chromium build may not decode H.264.
        browser = playwright.chromium.launch(channel="chrome")
        run(browser)
        browser.close()
