#!/usr/bin/env python3
"""UI-07-D isolated synthetic map visual and interaction QA.

The Kakao SDK is mocked only within a Playwright browser context.
No external Kakao request, phone, payment or Firestore customer data is used.
This is not a verification of the live Kakao Maps service.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, sync_playwright

BASE = os.environ.get("INVITATION_UI07D_BASE", "http://127.0.0.1:3000").rstrip("/")
OUT = Path("artifacts/ui-07-d")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
SIZES = ((320, 740), (390, 844), (430, 932), (768, 1024), (1440, 900))

FAKE_KAKAO_SDK = r"""
(config) => {
  const qa = { maps: [], geocoderQueries: [], markerCount: 0, failed: config.fail };
  window.__ui07dMock = qa;
  function LatLng(latitude, longitude) {
    this.latitude = latitude;
    this.longitude = longitude;
  }
  function Map(container, options) {
    if (config.fail) throw Error('Synthetic map engine failure');
    qa.maps.push(this);
    this.zoomable = null;
    this.draggable = null;
    this.history = [];
    this.relayout = () => { this.history.push('relayout'); };
    this.setCenter = (value) => { this.history.push('setCenter'); };
    this.setZoomable = (enabled) => {
      this.zoomable = enabled;
      this.history.push('zoom:' + enabled);
    };
    this.setDraggable = (enabled) => {
      this.draggable = enabled;
      this.history.push('drag:' + enabled);
    };
    const placeholder = document.createElement('div');
    placeholder.setAttribute('data-ui07d-synthetic-map', 'true');
    Object.assign(placeholder.style, {
      display: 'grid', placeItems: 'center',
      width: '100%', height: '100%', background: '#e8eae7',
      color: '#414741', fontSize: '15px', lineHeight: '1.6',
      fontFamily: 'system-ui, sans-serif', textAlign: 'center'
    });
    placeholder.textContent = '가상 지도 · UI 검증 전용';
    container.appendChild(placeholder);
  }
  function Marker() {
    qa.markerCount++;
    this.setMap = () => { qa.markerCount--; };
  }
  function Geocoder() {
    this.addressSearch = (address, callback) => {
      qa.geocoderQueries.push(address);
      callback([{ x: '127.00002', y: '37.50002' }], 'OK');
    };
  }
  window.kakao = {
    maps: {
      load: (callback) => callback(),
      LatLng, Map, Marker,
      services: { Geocoder, Status: { OK: 'OK' } }
    }
  };
}
"""

report = {
    "task": "UI-07-D",
    "source": "development-only qaUI07Map on synthetic six-theme wedding sample",
    "map_sdk": "deterministic in-browser Kakao SDK test double; not a real external Kakao Map",
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "customer_data_reads_or_writes": 0,
    "external_sdk_requests": 0,
    "external_link_clicks": 0,
    "real_devices_tested": False,
    "cases": [],
}


def capture(page, theme, width, mode, suffix, target, provider_case="default"):
    path = OUT / f"{theme}-{width}-{mode}-{provider_case}-{suffix}.png"
    target.screenshot(path=str(path), animations="disabled", timeout=45000)
    contents = path.read_bytes()
    return {
        "file": path.name,
        "sha256": hashlib.sha256(contents).hexdigest(),
        "bytes": len(contents),
    }


def measure(page):
    return page.evaluate("""() => {
      const map = document.querySelector('main[data-design] [data-map-status]');
      const frame = map.querySelector('[class*="viewport"]');
      const control = map.querySelector('button[aria-pressed]');
      const copy = map.querySelector('[class*="copyButton"]');
      const providerLinks = map.querySelectorAll('nav[aria-label="지도 바로가기"] a');
      const qa = window.__ui07dMock;
      const box = frame.getBoundingClientRect();
      const main = document.querySelector('main[data-design]').getBoundingClientRect();
      return {
        frame_width: Math.round(box.width * 10) / 10,
        frame_height: Math.round(box.height * 10) / 10,
        frame_top: box.top,
        frame_bottom: box.bottom,
        copy_rect: copy?.getBoundingClientRect().toJSON() ?? null,
        provider_rects: Array.from(providerLinks, link => link.getBoundingClientRect().toJSON()),
        ratio: Math.round(box.width / box.height * 100) / 100,
        main_width: Math.round(main.width * 10) / 10,
        main_left: Math.round(main.left * 10) / 10,
        viewport_width: innerWidth,
        horizontal_overflow: document.documentElement.scrollWidth > innerWidth + 2,
        map_status: map.dataset.mapStatus,
        control_rect: control ? control.getBoundingClientRect().toJSON() : null,
        map_pointer_events: getComputedStyle(map.querySelector('[role="img"]')).pointerEvents,
        sdk_created: qa?.maps.length ?? 0,
        geocoder_queries: qa?.geocoderQueries.length ?? 0,
        map_history: qa?.maps[0]?.history ?? [],
      };
    }""")


def verify(page, theme, width, mode, record, font_x2, provider_case='default'):
    main = page.locator(f'main[data-design="{theme}"]')
    main.wait_for(state="visible", timeout=35000)
    page.evaluate("document.fonts.ready")
    page.add_style_tag(content="nextjs-portal { display: none !important; }")
    section = main.locator('[data-wedding-section="schedule"]')
    map_surface = section.locator('[data-map-status]')
    map_surface.wait_for(state="visible", timeout=30000)
    labels = {
        "default": ("네이버 지도", "카카오맵", "구글 지도"),
        "none": (),
        "naver": ("네이버 지도",),
        "naver-kakao": ("네이버 지도", "카카오맵"),
    }[provider_case]
    links = map_surface.locator('nav[aria-label="지도 바로가기"] a')
    assert tuple(links.all_text_contents()) == labels, "provider links available before scrolling to map"
    copy = map_surface.get_by_role("button", name="주소 복사")
    assert copy.is_visible()
    map_surface.scroll_into_view_if_needed()

    expected_status = "failed" if mode == "failure" else "ready"
    page.locator(f'[data-map-status="{expected_status}"]').wait_for(
        state="visible", timeout=22000
    )
    if font_x2:
        page.evaluate("""() => {
          document.querySelectorAll(
            'main[data-design] [data-map-status] :is(a, button, span, p)'
          ).forEach(el => {
            const size = parseFloat(getComputedStyle(el).fontSize);
            if (Number.isFinite(size)) el.style.fontSize = size * 2 + 'px';
          });
        }""")

    if mode == "failure":
        page.wait_for_function("""() => {
          const frame = document.querySelector('main[data-design] [data-map-status="failed"] [class*="viewport"]');
          const height = frame?.getBoundingClientRect().height;
          return height >= 67 && height <= 120;
        }""", timeout=10000)
    data = measure(page)
    record["metrics"] = data
    assert data["map_status"] == expected_status
    assert not data["horizontal_overflow"], ("horizontal overflow", mode, theme, width)
    if mode == "failure":
        assert 67 <= data["frame_height"] <= 120, ("compact failure message", data["frame_height"])
    else:
        assert 207 <= data["frame_height"] <= 294, ("usable map viewport", data["frame_height"])
    if width >= 768:
        main_width = 430
        assert abs(data["main_width"] - main_width) <= 2, data
        assert abs(data["main_left"] - (width - main_width) / 2) <= 2, data

    assert tuple(links.all_text_contents()) == labels, (provider_case, expected_status)
    # Measure the controls and map in the same layout snapshot after resizing text.
    frame_top = data["frame_top"]
    copy_bounds = data["copy_rect"]
    assert copy_bounds and copy_bounds["bottom"] <= frame_top, ("copy precedes the map", copy_bounds, frame_top)
    assert copy_bounds["height"] >= 47.5 and copy_bounds["width"] >= 47.5
    for link, bounds in zip(links.all(), data["provider_rects"], strict=True):
        assert bounds["height"] >= 47.5 and bounds["width"] >= 47.5
        assert bounds["top"] >= data["frame_bottom"] - 1, ("directions below the map", bounds, data)
        assert link.get_attribute("target") == "_blank"
        assert link.get_attribute("rel") == "noopener noreferrer"
        assert link.get_attribute("href").startswith((
            "https://map.kakao.com/", "https://map.naver.com/", "https://www.google.com/maps/"
        ))
        assert link.locator("svg[aria-hidden='true']").count() == 1, "functional map icon missing"

    if mode == "failure":
        assert map_surface.get_by_role("button", name="지도 확대·이동").count() == 0
        assert map_surface.get_by_text("지도를 불러오지 못했습니다.", exact=True).is_visible()
        if width == 390 and provider_case == "default" and not font_x2:
            copy.click()
            map_surface.get_by_text("주소를 복사했습니다.", exact=True).wait_for(state="visible")
            assert page.evaluate("navigator.clipboard.readText()") == section.locator("address").inner_text()
        if width == 390:
            record["screens"].append(capture(page, theme, width, mode, "fallback", map_surface, provider_case))
        return

    if provider_case == "naver":
        # Inspect the real new tab without making an external map request.
        expected = "https://map.naver.com/p/entry/subway-station/216"
        naver = map_surface.get_by_role("link", name="네이버 지도")
        assert naver.get_attribute("href") == expected
        page.context.route("https://map.naver.com/**", lambda route: route.fulfill(
            status=200, content_type="text/html", body="<title>Test station</title>"
        ))
        with page.context.expect_page(timeout=15000) as opened:
            naver.click(timeout=15000)
        destination = opened.value
        destination.wait_for_url(expected, timeout=15000)
        assert destination.title() == "Test station"
        record["intercepted_naver_url"] = destination.url
        destination.close()
        print("UI07D_NAVER_PLACE_OK", theme, record["intercepted_naver_url"], flush=True)

    assert data["sdk_created"] == 1, "SDK test-double should initialize exactly one map"
    assert data["map_pointer_events"] == "none", "static map should allow page scrolling"
    assert map_surface.locator('[data-ui07d-synthetic-map="true"]').count() == 1
    assert map_surface.locator('button[aria-pressed]').count() == 1, "single move control"
    button = map_surface.locator('button[aria-pressed]').first
    assert "지도 확대·이동" in button.inner_text(), "initial movement button label"
    rect = button.bounding_box()
    assert rect and rect["height"] >= 47.5 and rect["width"] >= 47.5, "48px map control"
    assert button.get_attribute("aria-pressed") == "false"
    assert map_surface.locator('[class*="mapHint"]').is_visible()

    directions = map_surface.get_by_role("link", name="카카오맵")
    if "카카오맵" in labels:
        assert directions.is_visible()
        assert "/link/to/" in directions.get_attribute("href")
    if "구글 지도" in labels:
        assert "/maps/dir/" in map_surface.get_by_role("link", name="구글 지도").get_attribute("href")
    if mode == "geocode":
        assert data["geocoder_queries"] == 1, "address fallback should geocode once"
        if "카카오맵" in labels:
            assert "37.50002,127.00002" in directions.get_attribute("href")
    else:
        assert data["geocoder_queries"] == 0, "valid saved coordinates must avoid geocoder"
        if "카카오맵" in labels:
            assert "37.50001,127.00001" in directions.get_attribute("href")

    if width in (390, 1440) and not font_x2:
        page.evaluate("document.activeElement?.blur()")
        record["screens"].append(capture(page, theme, width, mode, "map-ready", map_surface, provider_case))

    button.click(timeout=15000)
    assert button.get_attribute("aria-pressed") == "true"
    assert "지도 조작 마치기" in button.inner_text(), "active movement button label"
    assert map_surface.locator('[role="img"]').evaluate(
        "(el) => getComputedStyle(el).pointerEvents"
    ) == "auto"
    assert "지도 조작" in map_surface.locator('[class*="mapHint"]').inner_text()
    state = page.evaluate("""() => ({
      zoom: window.__ui07dMock.maps[0].zoomable,
      drag: window.__ui07dMock.maps[0].draggable
    })""")
    assert state == {"zoom": True, "drag": True}, state
    button.focus()
    page.keyboard.press("Escape")
    assert button.get_attribute("aria-pressed") == "false", "Escape should restore static map"
    assert map_surface.locator('[role="img"]').evaluate(
        "(el) => getComputedStyle(el).pointerEvents"
    ) == "none"
    state = page.evaluate("""() => ({
      zoom: window.__ui07dMock.maps[0].zoomable,
      drag: window.__ui07dMock.maps[0].draggable
    })""")
    assert state == {"zoom": False, "drag": False}, state
    if font_x2:
        record["screens"].append(capture(page, theme, width, mode, "text200", map_surface, provider_case))


with sync_playwright() as engine:
    browser = engine.chromium.launch(
        headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"]
    )
    try:
        cases = [(theme, width, height, "coordinates", False)
                 for theme in THEMES for width, height in SIZES]
        cases += [(theme, 390, 844, "geocode", False) for theme in THEMES]
        cases += [(theme, 390, 844, "failure", False) for theme in THEMES]
        cases += [(theme, 390, 844, "coordinates", True) for theme in THEMES]
        cases = [(theme, width, height, mode, font_x2, 'default')
                 for theme, width, height, mode, font_x2 in cases]
        cases += [(theme, 390, 844, 'coordinates', False, variant)
                  for theme in THEMES for variant in ('none', 'naver', 'naver-kakao')]
        cases += [(theme, 390, 844, 'failure', False, variant)
                  for theme in THEMES for variant in ('none', 'naver', 'naver-kakao')]
        limit = int(os.environ.get("INVITATION_UI07D_LIMIT", "0"))
        if limit > 0:
            cases = cases[:limit]

        for theme, width, height, mode, font_x2, provider_case in cases:
            record = {
                "theme": theme, "width": width, "mode": mode,
                "font_200": font_x2, "providers": provider_case,
                "passed": False, "screens": [], "attempts": [],
            }
            for attempt in range(1, 3):
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=1 if width >= 768 else 2,
                    locale="ko-KR", color_scheme="light", reduced_motion="reduce",
                    permissions=["clipboard-read", "clipboard-write"],
                )
                context.add_init_script(
                    script="(" + FAKE_KAKAO_SDK + ")({ fail: " +
                           ("true" if mode == "failure" else "false") + " })"
                )
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)[:350]))
                attempt_info = {"attempt": attempt}
                retry_loading = False
                try:
                    query = urlencode({
                        "theme": theme, "qaUI07": "1",
                        "qaUI07Case": "full",
                        "qaUI07Map": "geocode" if mode == "geocode" else "coordinates",
                        "embed": "1",
                        "qaMapProviders": provider_case,
                    })
                    response = page.goto(
                        BASE + "/sample-invitation/?" + query,
                        wait_until="domcontentloaded", timeout=90000
                    )
                    assert response and response.status == 200, "isolated fixture status"
                    verify(page, theme, width, mode, record, font_x2, provider_case)
                    assert not errors, errors
                    record["passed"] = True
                    record.pop("error", None)
                    print("UI07D_OK", theme, width, mode, provider_case,
                          "text200" if font_x2 else "normal", "attempt", attempt, flush=True)
                except Exception as error:
                    attempt_info["error"] = type(error).__name__ + ": " + str(error)[:1400]
                    attempt_info["page_errors"] = errors[:8]
                    try:
                        attempt_info["map_diagnostics"] = page.evaluate("""() => {
                          const map = document.querySelector('main[data-design] [data-map-status]');
                          const rect = map?.getBoundingClientRect();
                          return {
                            map_status: map?.dataset.mapStatus ?? 'missing',
                            viewport: { width: innerWidth, height: innerHeight, scrollY },
                            map_rect: rect ? { top: rect.top, bottom: rect.bottom, height: rect.height } : null,
                            message: map?.querySelector('[role="status"]')?.textContent?.slice(0, 200),
                            initialized_maps: window.__ui07dMock?.maps?.length ?? null,
                            mock_available: Boolean(window.kakao?.maps),
                            geocoder_requests: window.__ui07dMock?.geocoderQueries?.length ?? null,
                          };
                        }""")
                    except Exception as diagnostic_error:
                        attempt_info["diagnostic_error"] = str(diagnostic_error)[:300]
                    retry_loading = (
                        attempt == 1
                        and isinstance(error, PlaywrightTimeoutError)
                        and attempt_info.get("map_diagnostics", {}).get("map_status") == "loading"
                    )
                    record["error"] = attempt_info["error"]
                    print("UI07D_FAIL", theme, width, mode, provider_case,
                          json.dumps(attempt_info, ensure_ascii=False)[:1900], flush=True)
                    try:
                        record["screens"].append(capture(
                            page, theme, width, mode, f"error-attempt-{attempt}",
                            page.locator("body"), provider_case
                        ))
                    except Exception:
                        pass
                finally:
                    record["attempts"].append(attempt_info)
                    context.close()
                if record["passed"] or not retry_loading:
                    break
                print("UI07D_RETRY_ONCE", theme, width, mode, provider_case, flush=True)
            report["cases"].append(record)
            if not record["passed"]:
                print("UI07D_ABORT_AFTER_FIRST_FAILURE", flush=True)
                break
    finally:
        browser.close()

report["summary"] = {
    "passed": sum(row["passed"] for row in report["cases"]),
    "total": len(report["cases"]),
    "images": sum(len(row["screens"]) for row in report["cases"]),
    "failures": [
        {"theme": row["theme"], "width": row["width"], "mode": row["mode"], "error": row.get("error")}
        for row in report["cases"] if not row["passed"]
    ],
    "production_writes": 0,
    "intercepted_naver_clicks": sum("intercepted_naver_url" in row for row in report["cases"]),
    "recovered_loading_timeouts": sum(
        len(row.get("attempts", [])) - 1
        for row in report["cases"] if row["passed"]
    ),
}
(OUT / "manifest.json").write_text(
    json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print("UI07D_SUMMARY", json.dumps(report["summary"], ensure_ascii=False), flush=True)
if report["summary"]["passed"] != report["summary"]["total"]:
    raise SystemExit("UI-07-D synthetic map QA failed")
