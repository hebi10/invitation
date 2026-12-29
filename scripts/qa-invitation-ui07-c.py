#!/usr/bin/env python3
"""UI-07-C browser QA for contact actions and inline/ICS calendar semantics.

Uses synthetic development-only qaUI07 fixture, never Firebase customer data.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

BASE = os.environ.get("INVITATION_UI07C_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/ui-07-c")
OUT.mkdir(parents=True, exist_ok=True)

THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
VIEWPORTS = ((320, 740), (390, 844), (1440, 900))
CASES = ("full", "groom", "bride", "empty", "long")
FAMILY_VIEWPORTS = (*VIEWPORTS, (360, 800), (430, 932))
REPORT = {
    "task": "UI-07-C",
    "source": "dev-only qaUI07 fictional invitation; no Firestore reads/writes",
    "real_customer_data": False,
    "physical_device": False,
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "cases": [],
}


def capture(page, theme, width, variant, suffix, locator=None):
    file = OUT / f"{theme}-{width}-{variant}-{suffix}.png"
    if locator:
        locator.screenshot(path=str(file), animations="disabled", timeout=45000)
    else:
        page.screenshot(path=str(file), animations="disabled", timeout=45000)
    return {"file": file.name, "sha256": hashlib.sha256(file.read_bytes()).hexdigest(), "bytes": file.stat().st_size}



def wcag_contrast(background, foreground):
    def luminance(color):
        channels = [float(part) / 255 for part in re.findall(r"\d+(?:\.\d+)?", color)[:3]]
        assert len(channels) == 3, ("invalid RGB color", color)
        linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in channels]
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]

    first, second = luminance(background), luminance(foreground)
    return round((max(first, second) + 0.05) / (min(first, second) + 0.05), 2)


def check_music_clearance(contact):
    # Wait for the scroll/resize callbacks. Test actual two-dimensional contact,
    # including the hit areas, rather than banning shared x-coordinates.
    assert contact.evaluate("""async panel => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const player = document.querySelector('[data-wedding-music-state]');
      const m = player.getBoundingClientRect();
      return m.top >= 8 && m.bottom <= innerHeight && m.left >= 0 && m.right <= innerWidth &&
        m.width >= 47.5 && m.height >= 47.5 && player.contains(document.elementFromPoint(m.x + m.width / 2, m.y + m.height / 2)) &&
        [...panel.querySelectorAll('summary, a, button')].every(el => {
          const r = el.getBoundingClientRect();
          return r.right <= m.left || m.right <= r.left || r.bottom <= m.top || m.bottom <= r.top;
        });
    }"""), "music control off-screen, inaccessible or overlapping contact"


def inspect_case(page, theme, width, variant, doubled, record):
    main = page.locator(f'main[data-design="{theme}"]')
    main.wait_for(state="visible", timeout=45000)
    page.evaluate("document.fonts.ready")
    page.add_style_tag(content="nextjs-portal { display:none !important; }")
    if doubled:
        page.evaluate("""() => {
          const nodes = [...document.querySelectorAll('main[data-design] :is(h1,h2,h3,p,a,button,summary,li,span,strong,dt,dd)')];
          const sizes = nodes.map(el => parseFloat(getComputedStyle(el).fontSize));
          nodes.forEach((node, i) => { node.style.fontSize = (sizes[i] * 2) + 'px'; });
        }""")

    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth + 2"), "horizontal scroll"
    if variant == "guides":
        travel = main.locator('[data-wedding-section="transport"]')
        header = travel.locator('summary')
        assert "주차 · 주차권 · 공영주차장 · 화환 안내" in header.text_content()
        header.focus()
        page.keyboard.press("Enter")
        assert travel.locator('[data-parking-note] [role="listitem"]').count() == 3
        assert travel.locator('[data-venue-guides] b').inner_text() == "1시간 30분 무료주차"
        assert "연회장 입구에서 1시간 30분 무료주차 등록" in travel.text_content()
        assert travel.locator('[data-wreath-guides]').inner_text().count('화환 안내') == 1
        assert travel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        header.evaluate("el => el.blur()")
        record["shots"].append(capture(page, theme, width, variant, "directions", travel))
        page.evaluate("""() => {
          Object.defineProperty(navigator, 'clipboard', {configurable: true, value: undefined});
          document.execCommand = () => false;
        }""")
        travel.get_by_role("button", name="주차장 주소 복사").click()
        assert "주소를 선택해 직접 복사해 주세요." in travel.get_by_role('status').inner_text()
        assert "서울 가상구 예시대로 123-1" in travel.inner_text()
        return
    contact = main.locator('[data-wedding-section="contact"]')
    expected_groups = 0 if variant == "empty" else 1 if variant in ("groom", "bride") else 2
    record["expected_groups"] = expected_groups
    assert contact.count() == (0 if variant == "empty" else 1)

    if expected_groups:
        assert not contact.locator('a[href^="tel:"]').first.is_visible(), "contact private actions exposed before open"
        summary = contact.locator("summary").first
        assert summary.bounding_box()["height"] >= 47.5, "contact summary 48px"
        title = summary.locator('[class*="summaryTitle"]')
        assert title.is_visible() and "가족에게 연락하기" in title.inner_text()
        assert title.bounding_box()["width"] > 8, "contact title clipped"
        summary.focus()
        page.keyboard.press("Enter")
        assert contact.get_attribute("open") is not None, "Enter did not expand contact"
        labels = [v.strip() for v in contact.locator('[data-contact-group-start="true"] [class*="contactSide"]').all_text_contents()]
        record["side_labels"] = labels
        assert len(labels) == expected_groups, ("side labels", labels, variant)
        expected_names = ["신랑측", "신부측"] if expected_groups == 2 else ["신랑측" if variant == "groom" else "신부측"]
        assert labels == expected_names, (labels, expected_names)
        assert contact.locator('[class*="contactSide"]').count() == expected_groups, "side label repeated on every row"
        phone_buttons = contact.locator('a[href^="tel:"], a[href^="sms:"]')
        expected_actions = {"bride": 2, "groom": 4, "family": 10}.get(variant, 6)
        assert phone_buttons.count() == expected_actions, (theme, variant, phone_buttons.count())
        if theme == "hanji" and variant != "bride":
            assert "아버지" in phone_buttons.first.get_attribute("aria-label"), "한지형은 혼주 연락처 우선"
        for i in range(phone_buttons.count()):
            item = phone_buttons.nth(i)
            name = item.get_attribute("aria-label") or ""
            assert any(side in name for side in expected_names), ("action side context", name)
            bounds = item.bounding_box()
            assert bounds and bounds["width"] >= 47.5 and bounds["height"] >= 47.5, ("tap target", name)
            assert item.get_attribute("href").startswith(("tel:", "sms:"))
        if variant == "family":
            player = page.locator('[data-wedding-music-state]').first
            assert player.is_visible(), "music control missing from overlap fixture"
            assert summary.evaluate("s => parseFloat(getComputedStyle(s, '::after').marginRight) === 0"), "arrow inset"
            assert contact.locator('a[href^="sms:"]').evaluate_all("""nodes => nodes.every(n => {
                const group = n.parentElement;
                return parseFloat(getComputedStyle(group).marginRight) === 0 &&
                    Math.abs(n.getBoundingClientRect().right - group.parentElement.getBoundingClientRect().right) <= 1;
            })"""), "contact actions not aligned with row end"
            for i in range(expected_actions):
                action = phone_buttons.nth(i)
                page.keyboard.press("Tab")
                assert action.evaluate("el => el === document.activeElement"), ("contact tab order", i)
                assert action.get_attribute("href").startswith("sms:" if i % 2 else "tel:")
                check_music_clearance(contact)
                assert action.evaluate("""el => {
                  const icon = getComputedStyle(el, '::after');
                  return (icon.maskImage || icon.webkitMaskImage || '').includes('.svg') && parseFloat(icon.width) >= 18;
                }"""), "missing contact icon"
            assert contact.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), "contact overflow"
            intro_rows = main.locator('[class*="classicFamilies"] > *')
            assert intro_rows.count() == 2, "two family introductions"
            for row in intro_rows.all():
                assert row.evaluate("""(row, enlarged) => {
                  const parent = row.firstElementChild.getBoundingClientRect();
                  const order = row.querySelector('[class*="familyOrder"]').getBoundingClientRect();
                  const child = row.querySelector('strong').getBoundingClientRect();
                  const overlaps = (a, b) => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
                  return overlaps(order, child) && (enlarged || overlaps(parent, child));
                }""", doubled), "family order and names on separate lines"
            assert contact.locator('[class*="contactIdentity"] > *').evaluate_all("""nodes =>
              nodes.length === 10 && nodes.every(node =>
                node.getBoundingClientRect().height <= parseFloat(getComputedStyle(node).lineHeight) + 2)
            """), "short names or roles stacked vertically"
            # Deliberately scroll the summary and both groups under the normal music position.
            for target in (summary, phone_buttons.nth(1), phone_buttons.last):
                target.evaluate("e => window.scrollBy({top: e.getBoundingClientRect().top - 14, behavior: 'instant'})")
                check_music_clearance(contact)
            summary.evaluate("e => e.scrollIntoView({block:'center', behavior:'instant'})")
            summary.focus()
        elif width in (390, 1440) and not doubled:
            record["shots"].append(capture(page, theme, width, variant, "contact-open", contact))
        page.keyboard.press("Space")
        assert contact.get_attribute("open") is None, "Space did not collapse contact"
        assert not contact.locator('a[href^="tel:"]').first.is_visible(), "contact action visible after close"
        if variant == "family":
            # Capture the pointer view separately, without removing the keyboard focus ring.
            summary.click()
            assert contact.get_attribute("open") is not None, "pointer did not expand contact"
            record["shots"].append(capture(page, theme, width, variant, "contact-open-200" if doubled else "contact-open", contact))
            if width == 390 and not doubled:
                intro = main.locator('[data-wedding-section="invitation"]')
                record["shots"].append(capture(page, theme, width, variant, "family-intro", intro))
            summary.click()
            assert contact.get_attribute("open") is None, "pointer did not collapse contact"

    if variant == "family":
        travel = main.locator('[data-wedding-section="transport"]')
        header = travel.locator("summary")
        assert not travel.locator('details[open]').count()
        assert "주차 · 주차권 · 공영주차장 · 화환 안내" in header.inner_text()
        header.click()
        assert not travel.locator("[data-venue-guides] h3").is_visible(), "duplicate directions heading"
        parking = travel.locator("[data-venue-guides] li").filter(has_text="가상 주차장")
        assert parking.count() == 1
        detail = parking.text_content()
        assert "별관으로 이동해 주세요." in detail and "• 셔틀 이용 (5분)" in detail
        assert "• 도보 이동" in detail and "\n\n" not in detail, ("broken parking copy", detail)
        wreath = travel.locator("[data-wreath-guides]")
        assert wreath.inner_text().count("화환 안내") == 1 and "축하하는 마음만" in wreath.inner_text()
        subtitle = parking.get_by_role("heading", name="가상 주차장", exact=True)
        assert subtitle.is_visible() and float(subtitle.evaluate("s => parseFloat(getComputedStyle(s).fontWeight)")) >= 500
        bullets = parking.get_by_role("listitem")
        assert bullets.count() == 2, "directions list structure"
        assert bullets.evaluate_all("""items => items.every(item => {
            const mark = item.firstElementChild.getBoundingClientRect();
            const copy = item.lastElementChild;
            const box = copy.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(copy);
            const lines = [...range.getClientRects()].filter(r => r.width);
            return box.left > mark.right && lines.length > 0 &&
                lines.every(r => Math.abs(r.left - box.left) < 1 && r.right <= box.right + 1);
        })"""), "wrapped directions lost their hanging indent"
        assert bullets.last.evaluate("""el => {
            const body = el.lastElementChild;
            return body.getBoundingClientRect().height > parseFloat(getComputedStyle(body).lineHeight) * 1.5;
        }"""), "expected a multi-line walking direction"
        assert travel.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), "directions overflow"
        if width == 390 and not doubled:
            record["shots"].append(capture(page, theme, width, variant, "directions", travel))
        assert travel.locator('[data-venue-guides] b').inner_text() == '1시간 30분 무료주차'
        copy = travel.get_by_role('button', name='주차장 주소 복사')
        assert copy.bounding_box()['height'] >= 47.5
        for control in (header, copy):
            control.evaluate("e => window.scrollBy({top: e.getBoundingClientRect().top - 14, behavior: 'instant'})")
            check_music_clearance(travel)
        # Capture the exact payload without touching the OS clipboard.
        page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
          configurable: true, value: {writeText: async value => { window.__parkingCopy = value; }}
        })""")
        copy.scroll_into_view_if_needed()
        copy.click()
        assert page.evaluate("window.__parkingCopy") == "서울 가상구 예시대로 123-1"
        assert travel.get_by_role('status').inner_text() == "주차장 주소를 복사했습니다."
        header.click()
        assert not copy.is_visible()
        if theme == "swiss":
            main.get_by_role("link", name="주차 안내 보기").click()
            assert travel.locator('details[open]').count() == 1 and copy.is_visible()
            header.click()
        # Check the same footer and clipboard code without opening Kakao or sharing data.
        footer = page.locator(f'[data-share-design="{theme}"]')
        if doubled:
            footer.evaluate("el => el.style.fontSize = '200%'")
        share = footer.get_by_role('button', name='카카오톡 공유하기')
        link = footer.get_by_role('button', name='청첩장 주소 복사')
        assert footer.locator('button').count() == 2
        upper, lower = share.bounding_box(), link.bounding_box()
        assert upper['height'] >= 51.5 and lower['height'] >= 47.5
        assert abs(upper['width'] - lower['width']) < 1 and abs(upper['x'] - lower['x']) < 1
        assert abs(lower['y'] - upper['y'] - upper['height'] - 16) < 1
        assert footer.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        for button in (share, link):
            assert button.evaluate("""button => {
              const icon = getComputedStyle(button, '::before');
              return icon.maskImage.includes('.svg') && parseFloat(icon.width) > 0;
            }""")
        if width == 390 and not doubled:
            record['shots'].append(capture(page, theme, width, variant, "sharing", footer.locator('xpath=..')))
        share.focus()
        page.keyboard.press('Tab')
        assert link.evaluate('el => document.activeElement === el')
        page.keyboard.press('Enter')
        assert page.evaluate('window.__parkingCopy') == f'{BASE}/wedding-ui07-demo/{theme}/'
        assert footer.get_by_role('status').inner_text() == '청첩장 주소를 복사했습니다.'
        record["guide_and_share_checked"] = True

    ceremony = main.locator('[data-wedding-section="ceremony"]')
    save = ceremony.get_by_role("button", name="캘린더에 저장")
    assert save.count() == 1, "ICS action must remain available"
    description_id = save.get_attribute("aria-describedby")
    assert description_id, "ICS description not announced to screen readers"
    assert page.evaluate("(id) => document.getElementById(id)?.textContent?.trim()", description_id) == "일정 파일(.ics) 다운로드"
    assert save.bounding_box()["height"] >= 71.5, "ICS action min 72px"
    calendar = ceremony.locator('[data-public-invitation-feature="calendar-countdown"]')
    assert calendar.count() == (0 if variant == "empty" else 1), "inline calendar conditional rendering"
    assert ceremony.locator("details").count() == 0, "calendar must not require disclosure"
    if variant != "empty":
        assert calendar.is_visible()
        assert calendar.locator('[aria-current="date"]').count() == 1
        if theme == "simple":
            ring = calendar.locator('[aria-current="date"]').evaluate("""el => {
                const style = getComputedStyle(el);
                return [style.outlineStyle, parseFloat(style.outlineWidth), style.outlineColor];
            }""")
            assert ring[0] == "solid" and ring[1] >= 2, ("wedding date outline", ring)
            # Compare the rendered outline with the light card and the reported dark background.
            card = calendar.evaluate("el => getComputedStyle(el).backgroundColor")
            record["date_outline_contrast"] = [wcag_contrast(bg, ring[2]) for bg in (card, "rgb(33, 30, 27)")]
            assert min(record["date_outline_contrast"]) >= 3, record["date_outline_contrast"]
        if width in (390, 1440) and not doubled:
            record["shots"].append(capture(page, theme, width, variant, "calendar-inline", ceremony))
    # Contrast uses the nearest painted background, including the garden and magazine panels.
    appearance = ceremony.evaluate("""panel => {
      const nodes = {
        heading: panel.querySelector('h2'),
        action: panel.querySelector('button [class*="buttonTitle"]'),
        hint: panel.querySelector('button [class*="buttonHint"]'),
        date: panel.querySelector('[aria-current="date"], dd'),
      };
      return Object.fromEntries(Object.entries(nodes).map(([key, node]) => {
        if (!node) return [key, null];
        for (let current = node; current; current = current.parentElement) {
          const bg = getComputedStyle(current).backgroundColor;
          if (bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
            return [key, [getComputedStyle(node).color, bg]];
          }
        }
        return [key, null];
      }));
    }""")
    assert all(appearance.values()), ("calendar text or background missing", theme, appearance)
    ratios = {name: wcag_contrast(*pair) for name, pair in appearance.items()}
    assert all(ratio >= 4.5 for ratio in ratios.values()), ("calendar contrast", theme, ratios)
    record["calendar_contrast"] = ratios

    if variant == "full" and width == 390 and not doubled:
        with page.expect_download(timeout=15000) as download_info:
            save.click()
        download = download_info.value
        assert download.suggested_filename == "wedding.ics", download.suggested_filename
        file = download.path()
        assert file is not None and file.is_file()
        exported = file.read_text(encoding="utf-8-sig")
        assert "BEGIN:VCALENDAR" in exported and "BEGIN:VEVENT" in exported
        assert "DTSTART" in exported and "SUMMARY" in exported
        record["ics_checked"] = True

    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth + 2"), "overflow after interaction"
    if width >= 1440 and not doubled:
        panel = main.bounding_box()
        main_width = 430
        assert panel and abs(panel["width"] - main_width) <= 2, "Unexpected wedding canvas width"
        assert abs(panel["x"] - (width - main_width) / 2) <= 2, "wedding canvas not centered"


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
    try:
        scenarios = [(t, w, h, "full", False) for t in THEMES for w, h in VIEWPORTS]
        scenarios += [(t, 390, 844, case, False) for t in THEMES for case in CASES if case != "full"]
        scenarios += [(t, 390, 844, "full", True) for t in THEMES]
        scenarios += [(t, w, h, "family", doubled) for t in THEMES
                      for w, h in FAMILY_VIEWPORTS for doubled in (False, True)]

        scenarios += [(t, 390, 844, "guides", False) for t in THEMES]
        for theme, width, height, variant, doubled in scenarios:
            ctx = browser.new_context(viewport={"width": width, "height": height},
                                      device_scale_factor=1 if width == 1440 else 2,
                                      locale="ko-KR", reduced_motion="reduce", accept_downloads=True)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)[:350]))
            record = {"theme": theme, "width": width, "variant": variant, "text_200": doubled,
                      "passed": False, "shots": [], "ics_checked": False}
            try:
                query = urlencode({"theme": theme, "qaUI07": "1", "qaUI07Case": variant, "embed": "1",
                                   "qaMusic": "1" if variant == "family" else "0"})
                response = page.goto(f"{BASE}/sample-invitation/?{query}",
                                     wait_until="domcontentloaded", timeout=90000)
                assert response and response.status == 200, "fixture HTTP 200"
                inspect_case(page, theme, width, variant, doubled, record)
                assert not errors, errors
                record["passed"] = True
                print("UI07C_OK", theme, width, variant, "text2" if doubled else "normal", flush=True)
            except Exception as error:
                record["error"] = type(error).__name__ + ": " + str(error)[:1500]
                print("UI07C_FAIL", theme, width, variant, record["error"], flush=True)
                try:
                    record["shots"].append(capture(page, theme, width, variant, "failure"))
                except Exception:
                    pass
            finally:
                REPORT["cases"].append(record)
                ctx.close()
    finally:
        browser.close()

REPORT["summary"] = {
    "total": len(REPORT["cases"]),
    "passed": sum(bool(x["passed"]) for x in REPORT["cases"]),
    "screenshots": sum(len(x["shots"]) for x in REPORT["cases"]),
    "ics_downloads": sum(bool(x["ics_checked"]) for x in REPORT["cases"]),
    "failed": [x["error"] for x in REPORT["cases"] if not x["passed"]],
    "production_writes": 0,
}
(OUT / "manifest.json").write_text(json.dumps(REPORT, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("UI07C_SUMMARY", json.dumps(REPORT["summary"], ensure_ascii=False), flush=True)
if REPORT["summary"]["passed"] != REPORT["summary"]["total"]:
    raise SystemExit("UI-07-C contact/calendar browser QA failed")
