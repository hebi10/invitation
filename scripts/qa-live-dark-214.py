#!/usr/bin/env python3
"""Read-only deployment check. No credentials, customer pages, screenshots or traces on disk."""
from io import BytesIO
from urllib.parse import urlsplit

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

BASE = "https://invite.msgnote.kr/wedding-pubae2xnet41/"
# Approved text and title colors recorded on Chrome before the rollout.
THEMES = {
    "simple": ("250, 249, 246", "41, 37, 32", "41, 37, 32"),
    "hanji": ("246, 240, 228", "21, 18, 14", "19, 14, 11"),
    "swiss": ("255, 255, 255", "15, 23, 42", "15, 23, 42"),
    "magazine": ("17, 17, 17", "255, 255, 255", "255, 255, 255"),
    "garden": ("243, 245, 240", "36, 57, 46", "51, 73, 60"),
    "postcard": ("248, 239, 233", "33, 24, 19", "33, 24, 19"),
}
AREAS = {
    "cover": "main[data-design] [data-cover-position]",
    "invitation": '[data-wedding-section="invitation"]',
    "contact": "#wedding-contact",
    "transport": '[data-wedding-section="transport"]',
    "guestbook": "#wedding-guestbook",
    "closing": "[data-wedding-closing]",
    "share": "[data-share-design]",
}


def guard(route, target):
    request = route.request
    parsed = urlsplit(request.url)
    if request.method not in ("GET", "HEAD") or parsed.scheme != "https":
        return route.abort()
    if request.is_navigation_request():
        return route.continue_() if request.url == target else route.abort()
    if parsed.hostname == "invite.msgnote.kr":
        if parsed.path.startswith("/wedding-") and not parsed.path.startswith(urlsplit(target).path):
            return route.abort()
        return route.continue_()
    # Only static assets referenced by the test invitation may load cross-origin.
    if request.resource_type in ("image", "font", "stylesheet"):
        return route.continue_()
    return route.abort()


def mode(page, session, scheme, auto):
    page.emulate_media(color_scheme=scheme, reduced_motion="reduce")
    session.send("Emulation.setAutoDarkModeOverride", {"enabled": auto})
    assert page.evaluate("matchMedia('(prefers-color-scheme: dark)').matches") == (scheme == "dark")
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))")


def pixels(locator):
    shot = locator.screenshot(animations="disabled", caret="hide", timeout=25000)
    with Image.open(BytesIO(shot)) as source:
        return source.convert("RGB")


def diff_count(reference, actual):
    assert reference.size == actual.size, "region changed size"
    r, g, b = ImageChops.difference(reference, actual).split()
    changed = ImageChops.lighter(ImageChops.lighter(r, g), b)
    return changed.width * changed.height - changed.histogram()[0]


def diagnose(a, b):
    if a.size != b.size:
        return ("resized", a.size, b.size)
    rgb = ImageChops.difference(a, b)
    return (diff_count(a, b), rgb.getbbox(), max(high for low, high in rgb.getextrema()))


def stable_pixels(region):
    # Wait for the element itself to settle, without masking pixels or rounding RGB.
    previous = pixels(region)
    for _ in range(5):
        current = pixels(region)
        if previous.size == current.size and diff_count(previous, current) == 0:
            return current
        previous = current
    raise AssertionError("region did not settle")


def calibrate(browser):
    # A plain white page with no color-scheme must actually darken in this runner.
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    try:
        page = ctx.new_page()
        session = ctx.new_cdp_session(page)
        mode(page, session, "dark", True)
        page.set_content('<!doctype html><meta name="viewport" content="width=device-width"><body style="background:white;color:black;margin:0;height:100vh">Control</body>')
        first_auto = pixels(page.locator("body"))
        mode(page, session, "light", False)
        normal = pixels(page.locator("body"))
        mode(page, session, "dark", True)
        changed = diff_count(normal, pixels(page.locator("body")))
        startup = diff_count(normal, first_auto)
        assert startup > 10000, "Cold Auto Dark control did not change"
        print("CONTROL startup_pixels", startup, flush=True)
        assert changed > 10000, "Auto Dark control did not change"
        print("CONTROL changed_pixels", changed, flush=True)
    finally:
        ctx.close()


def visit(browser, theme, preference, auto):
    url = BASE + theme + "/"
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1,
                              is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul",
                              color_scheme=preference, reduced_motion="reduce", service_workers="block")
    try:
        ctx.route("**/*", lambda route: guard(route, url))
        page = ctx.new_page()
        page.set_default_timeout(18000)
        session = ctx.new_cdp_session(page)
        session.send("Emulation.setAutoDarkModeOverride", {"enabled": auto})
        response = page.goto(url, wait_until="domcontentloaded", timeout=50000)
        assert response and response.status == 200 and page.url == url, "unexpected response or redirect"
        main = page.locator(f'main[data-design="{theme}"]')
        main.wait_for(state="visible")
        assert main.get_attribute("aria-label") == "김도형 · 한서진 결혼식 초대장", "unexpected invitation"
        assert page.locator('head meta[name="color-scheme"]').get_attribute("content") == "only light", "meta missing"
        page.wait_for_load_state("load", timeout=40000)
        page.locator("[data-intro-design]").wait_for(state="hidden")
        page.locator("[data-wedding-cover-photo]").first.evaluate("el => el.decode()")
        page.locator("[data-share-design]").wait_for(state="visible")
        page.evaluate("document.fonts.ready")
        assert page.evaluate("matchMedia('(prefers-color-scheme: dark)').matches") == (preference == "dark")
        colors = main.evaluate("""m => {
            const style = getComputedStyle(m);
            return [style.backgroundColor, style.color, getComputedStyle(m.querySelector('h1')).color];
        }""")
        assert colors == ["rgb(" + value + ")" for value in THEMES[theme]], ("palette", colors)
        photo = main.locator("[data-wedding-cover-photo]").first.evaluate("img => getComputedStyle(img).filter")
        expected = "grayscale(1) contrast(1.22) brightness(0.79)" if theme == "magazine" else "none"
        assert photo == expected, "photo treatment changed"
        # Leave the ticking countdown and externally rendered map out of pixel comparisons.
        for selector in ["html", "#wedding-info", "#wedding-location"]:
            scheme = page.locator(selector).evaluate("el => getComputedStyle(el).colorScheme")
            assert set(scheme.split()) == {"light", "only"}, selector + " color scheme"
        icon = page.locator("[data-wedding-music-icon]").first
        icon.wait_for(state="visible")
        icon_style = icon.evaluate("""el => {
            const s = getComputedStyle(el);
            return [s.color, s.backgroundColor, s.borderColor, s.borderRadius, s.filter, s.opacity];
        }""")
        frames = {}
        for name, selector in AREAS.items():
            region = page.locator(selector)
            region.wait_for(state="visible")
            region.evaluate("""async node => {
                node.scrollIntoView({block: 'center', behavior: 'instant'});
                await Promise.all([...node.querySelectorAll('img')].filter(img => img.width > 0)
                    .map(img => img.decode()));
                await document.fonts.ready;
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
            }""")
            scheme = region.evaluate("el => getComputedStyle(el).colorScheme")
            assert set(scheme.split()) == {"light", "only"}, name + " color scheme"
            if name == "cover":
                frames["music"] = stable_pixels(icon)
            frames[name] = stable_pixels(region)
        return frames, icon_style
    finally:
        ctx.close()


def check(browser, theme):
    # Start in each preference before initial navigation. Every visit is a new,
    # isolated mobile context, with no state or previous compositing layer to reuse.
    light, icon = visit(browser, theme, "light", False)
    dark, dark_icon = visit(browser, theme, "dark", False)
    auto, auto_icon = visit(browser, theme, "dark", True)
    assert icon == dark_icon == auto_icon, "music button styling changed"
    differences = []
    for name in [*AREAS, "music"]:
        d1 = diagnose(light[name], dark[name])
        d2 = diagnose(light[name], auto[name])
        print("PIXELS", theme, name, "dark", d1[0], "auto", d2[0], flush=True)
        if d1[0] != 0 or d2[0] != 0:
            print("DIFF", theme, name, "light-dark", d1, "light-auto", d2, flush=True)
            differences.append(name)
    assert not differences, "changed pixels in " + ",".join(differences)
    print("LIVE_PASS", theme, len(light), flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, args=["--disable-dev-shm-usage"])
    try:
        calibrate(browser)
        failures = []
        for design in THEMES:
            try:
                check(browser, design)
            except Exception as error:
                # Do not upload screenshots, page content or browser traces.
                hint = str(error).splitlines()[0][:100] if isinstance(error, AssertionError) and str(error) else type(error).__name__
                print("LIVE_FAIL", design, hint, flush=True)
                failures.append(design)
        print("LIVE_SUMMARY", len(THEMES) - len(failures), "of", len(THEMES), "passed", flush=True)
        if failures:
            raise SystemExit(1)
    finally:
        browser.close()
