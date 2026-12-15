#!/usr/bin/env python3
"""UI-07-B: real React intro animation, timing and accessible handoff in Chromium."""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from itertools import product
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_UI07B_BASE", "http://127.0.0.1:3000").rstrip("/")
OUTPUT = Path("artifacts/ui-07-b-intro")
OUTPUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
STYLES = ("auto", "type", "envelope-auto", "envelope-tap")
# Record even a short reduced-motion frame without racing browser automation.
OBSERVER = """
window.openings = [];
let current = null;
new MutationObserver(() => {
    const dialog = document.querySelector('[role=dialog][data-opening]');
    if (dialog === current) return;
    current = dialog;
    if (!dialog) {
        window.openings.at(-1).end = performance.now();
        return;
    }
    window.openings.push({kind: dialog.dataset.opening, design: dialog.dataset.introDesign,
                          reduced: dialog.hasAttribute('data-reduced'), start: performance.now()});
}).observe(document, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-opening', 'role']});
"""


def expected_scene(theme, choice, reduced):
    if choice == "auto" and theme == "hanji":
        return None
    if reduced or choice == "type":
        return theme if theme in ("simple", "hanji", "swiss") else "type"
    if choice.startswith("envelope-") or theme == "postcard":
        return "envelope"
    return theme


VIEWPORTS = ((320, 740, 2), (390, 844, 2), (1440, 900, 1))
REPORT = {
    "task": "UI-07-B",
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "source": "local /sample-invitation using the fictional intro and matching wedding cover",
    "real_customer_data": False,
    "physical_device": False,
    "cases": [],
}

def snapshot(page, stem):
    path = OUTPUT / (stem + ".png")
    page.screenshot(path=str(path), animations="allow", timeout=30000)
    return {"name": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}

with sync_playwright() as engine:
    browser = engine.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        for theme in THEMES:
            for style, (width, height, scale) in product(STYLES, VIEWPORTS):
                for reduced in ((False, True) if width == 390 else (False,)):
                    context = browser.new_context(
                        viewport={"width": width, "height": height},
                        device_scale_factor=scale,
                        locale="ko-KR",
                        reduced_motion="reduce" if reduced else "no-preference",
                        color_scheme="light",
                    )
                    context.add_init_script(script=OBSERVER)
                    page = context.new_page()
                    page_errors = []
                    page.on("pageerror", lambda error: page_errors.append(str(error)[:300]))
                    label = f"{theme}-{style}-{width}" + ("-reduced" if reduced else "")
                    case = {"theme": theme, "style": style, "width": width, "reduced": reduced, "passed": False, "screens": []}
                    try:
                        query = urlencode({"theme": theme, "qaUI07": "1", "intro": style})
                        response = page.goto(
                            f"{BASE}/sample-invitation/?{query}",
                            wait_until="domcontentloaded", timeout=90000,
                        )
                        assert response is not None and response.status == 200, "preview must return 200"
                        cover = page.locator(f'main[data-design="{theme}"] [data-wedding-cover-photo]')
                        cover.wait_for(state="attached", timeout=20000)
                        kind = expected_scene(theme, style, reduced)
                        intro = page.locator(f'[data-intro-design="{theme}"]')
                        dialog = page.locator(f'[role="dialog"][data-opening="{kind}"]')
                        if kind is None:
                            assert not intro.count(), "hanji auto should go directly to the cover"
                            assert not page.locator("button", has_text="다시 보기").count()
                        elif reduced:
                            page.wait_for_function("window.openings[0]?.end", timeout=10000)
                        else:
                            dialog.wait_for(state="visible", timeout=10000)
                            assert dialog.get_attribute("aria-modal") == "true"
                            skip = dialog.get_by_role("button", name="건너뛰기")
                            bounds = skip.bounding_box()
                            assert bounds and bounds["width"] >= 44 and bounds["height"] >= 44
                            stage = dialog.locator("[data-dialog-initial-focus]").bounding_box()
                            assert stage and stage["width"] <= min(width, 430) + 2
                            assert not page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 2")
                            copy = dialog.locator("[data-opening-copy]")
                            content = copy.text_content()
                            assert all(value in content for value in ("이서준", "김하은", "2027", "17")), content
                            if kind == "envelope":
                                if style == "envelope-tap":
                                    button = dialog.get_by_role("button", name="봉투를 눌러 열어 주세요")
                                    assert button.is_enabled()
                                    case["screens"].append(snapshot(page, label + "-ready"))
                                    button.click(timeout=1200)
                                else:
                                    assert not dialog.get_by_role("button", name="봉투를 눌러 열어 주세요").count()
                                page.locator('[data-opened="true"]').wait_for(state="visible", timeout=1700)
                                assert copy.evaluate("el => el.getAnimations({subtree: true}).length > 0")
                                page.wait_for_timeout(160)
                                assert dialog.is_visible(), "letter should visibly react to opening"
                                case["screens"].append(snapshot(page, label + "-opening"))
                            else:
                                assert dialog.evaluate("el => el.getAnimations({subtree: true}).length > 0")
                                if kind in ("garden", "magazine"):
                                    photo = copy.locator("[data-opening-frame] img")
                                    assert photo.is_visible() and photo.evaluate("el => el.naturalWidth > 0")
                                if kind == "hanji":
                                    assert copy.locator("[data-opening-seal]").is_visible()
                                page.wait_for_timeout(430)
                                assert dialog.is_visible(), "reading frame dismissed too early"
                                case["screens"].append(snapshot(page, label + "-reading"))
                        intro.wait_for(state="detached", timeout=4500)
                        runs = page.evaluate("window.openings")
                        assert len(runs) == int(kind is not None), runs
                        if runs:
                            run = runs[0]
                            assert run["design"] == theme and run["kind"] == kind and run["reduced"] == reduced, run
                            case["elapsed_ms"] = elapsed = round(run["end"] - run["start"])
                            assert (elapsed <= 500 if reduced else 1050 <= elapsed <= 3200), run
                        page.wait_for_function("!document.querySelector('main[inert]') && document.body.style.overflow !== 'hidden'", timeout=3000)
                        assert cover.is_visible(), "intro handoff did not show selected wedding cover"
                        assert not page.locator('[data-wedding-intro-pending]').count()
                        assert not page.evaluate("document.body.style.overflow === 'hidden'")
                        assert not page_errors, page_errors
                        case["passed"] = True
                        print("UI07B_OK", label, flush=True)
                    except Exception as error:
                        case["error"] = type(error).__name__ + ": " + str(error)[:1800]
                        print("UI07B_FAIL", label, case["error"], flush=True)
                        try:
                            case["screens"].append(snapshot(page, label + "-failure"))
                        except Exception:
                            pass
                    finally:
                        REPORT["cases"].append(case)
                        context.close()
    finally:
        browser.close()

REPORT["summary"] = {
    "total": len(REPORT["cases"]),
    "passed": sum(row["passed"] for row in REPORT["cases"]),
    "failed": [{"theme": row["theme"], "style": row["style"], "width": row["width"], "error": row.get("error")} for row in REPORT["cases"] if not row["passed"]],
    "screenshots": sum(len(row["screens"]) for row in REPORT["cases"]),
}
(OUTPUT / "manifest.json").write_text(json.dumps(REPORT, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("UI07B_SUMMARY", json.dumps(REPORT["summary"], ensure_ascii=False), flush=True)
if REPORT["summary"]["passed"] != REPORT["summary"]["total"]:
    raise SystemExit("UI-07-B visual QA failed")
