#!/usr/bin/env python3
"""UI-07-F Android API35 Chrome emulator verification of fictional wedding pages.

This script runs INSIDE the Android Emulator Runner job. It is NOT an Android
or iOS physical device test, and does not run TalkBack, VoiceOver, phone/SMS,
payment, Kakao navigation, or real guestbook submissions.
"""
from __future__ import annotations

import hashlib
import json
import re
import shlex
import subprocess
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from PIL import Image, ImageChops, ImageStat

OUT = Path("artifacts/ui-07-f/android-api35")
OUT.mkdir(parents=True, exist_ok=True)
THEMES = ("simple", "hanji", "swiss", "magazine", "garden", "postcard")
BASE = "http://127.0.0.1:3000/sample-invitation/"

report = {
    "task": "UI-07-F Chrome on Android emulator",
    "created_utc": datetime.now(timezone.utc).isoformat(),
    "device_type": "Android API35 x86_64 Pixel 7 Pro emulator (not a physical device)",
    "actual_physical_device_tested": False,
    "talkback_or_voiceover_executed": False,
    "real_kakao_or_phone_sms_apps_executed": False,
    "firebase_customer_writes": 0,
    "cases": [],
}


def command(*args, timeout=40, check=True):
    p = subprocess.run(args, capture_output=True, timeout=timeout, check=False)
    if check and p.returncode:
        raise RuntimeError(f"Command failed {args[:3]}: " +
                           p.stderr.decode("utf-8", "replace")[-350:])
    return p.stdout.decode("utf-8", "replace")


def adb(*args, **kwargs):
    return command("adb", *args, **kwargs)


def screen(filename, since=None):
    elapsed = round(time.monotonic() - since, 3) if since is not None else None
    output = OUT / filename
    png = subprocess.run(
        ["adb", "exec-out", "screencap", "-p"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=40
    ).stdout
    assert png.startswith(b"\x89PNG\r\n\x1a\n"), "ADB screen capture invalid"
    output.write_bytes(png)
    item = {"file": filename, "bytes": len(png), "sha256": hashlib.sha256(png).hexdigest()}
    if elapsed is not None:
        item["start_seconds"] = elapsed
    return item


def hierarchy():
    adb("shell", "uiautomator", "dump", "/sdcard/ui07-f-accessibility.xml", timeout=40)
    raw = adb("exec-out", "cat", "/sdcard/ui07-f-accessibility.xml", timeout=30)
    return ET.fromstring(raw), raw


def text(tree):
    return " ".join(
        (node.get("text", "") + " " + node.get("content-desc", "")).strip()
        for node in tree.iter("node")
    )


def chrome_content_detached(tree, url):
    # Chrome sometimes exposes only its "Web View" container after switching tabs.
    # Never relaunch another site, or a rendered document missing expected content.
    nodes = [n for n in tree.iter("node") if n.get("package") == "com.android.chrome"]
    return (
        any(n.get("resource-id") == "com.android.chrome:id/url_bar"
            and n.get("text") in (url, url.removeprefix("http://")) for n in nodes)
        and any(n.get("content-desc") == "Web View" for n in nodes)
        and not any(n.get("class") == "android.webkit.WebView" for n in nodes)
    )


def replay_button(tree):
    # Android may expose the underlying sample navigation during the first opening.
    labels = text(tree)
    if "translate page?" in labels.lower() or not all(label in labels for label in ("이서준", "김하은")):
        return None
    button = None
    for node in tree.iter("node"):
        if node.get("bounds", "") in ("", "[0,0][0,0]"):
            continue
        label = (node.get("text") or node.get("content-desc") or "").strip()
        if label in ("봉투를 눌러 열어 주세요", "건너뛰기") or "translate" in node.get("resource-id", "").lower():
            return None
        if (label == "다시 보기" and node.get("package") == "com.android.chrome"
                and node.get("enabled") == "true" and node.get("clickable") == "true"):
            button = node
    return button


def tap(node):
    bounds = re.fullmatch(
        r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",
        node.get("bounds", "")
    )
    if not bounds:
        return False
    x1, y1, x2, y2 = [int(x) for x in bounds.groups()]
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
    return True


def dismiss_onboarding(tree):
    labels = text(tree).lower()
    if "pixel launcher isn't responding" in labels:
        for node in tree.iter("node"):
            label = (node.get("text") or node.get("content-desc") or "").strip().lower()
            if label == "close app" and node.get("enabled") == "true":
                return tap(node)
        return False
    if "enhanced ad privacy in chrome" in labels:
        for name in ("got it", "done", "more", "continue", "no thanks"):
            for node in tree.iter("node"):
                label = (node.get("text") or node.get("content-desc") or "").strip().lower()
                if label == name and node.get("enabled") == "true" and tap(node):
                    return True
        adb("shell", "input", "swipe", "520", "1480", "520", "540", "450")
        return True

    names = {
        "accept & continue", "continue", "use without an account",
        "no thanks", "no, thanks", "not now", "continue without an account",
        "got it", "ok", "skip", "accept", "next"
    }
    for node in tree.iter("node"):
        label = (node.get("text") or node.get("content-desc") or "").strip().lower()
        if label in names and node.get("enabled") == "true" and tap(node):
            return True
    return False


def visit(theme, scale, intro=False):
    if intro:
        query = {"theme": theme, "qaUI07": "1", "qaUI07Case": "full",
                 "intro": "envelope-tap", "embed": "0"}
    else:
        query = {"theme": theme, "qaUI07": "1", "qaUI07Case": "full",
                 "qaMusic": "1", "embed": "1"}
    url = BASE + "?" + urlencode(query)
    record = {"theme": theme, "font_scale_setting": scale,
              "intro": intro, "passed": False, "screens": []}
    adb("shell", "settings", "put", "system", "font_scale", str(scale))
    record["readback_font_scale"] = adb(
        "shell", "settings", "get", "system", "font_scale"
    ).strip()
    try:
        assert abs(float(record["readback_font_scale"]) - scale) < 0.01
        adb("shell",
            "am start -W -a android.intent.action.VIEW -d " + shlex.quote(url),
            timeout=65)
        loaded = False
        last = ""
        restarted = False
        invite_button = None
        previous_bounds = None
        for attempt in range(23):
            time.sleep(2)
            try:
                tree, raw = hierarchy()
                last = text(tree)
                if intro:
                    # A translation banner can arrive after the first accessibility dump.
                    # Require two settled cover observations before taking the reference.
                    invite_button = replay_button(tree)
                    bounds = invite_button.get("bounds") if invite_button is not None else None
                    loaded = bounds is not None and previous_bounds == bounds
                    previous_bounds = bounds
                    if not loaded and (bounds or "translate page?" in last.lower()
                                       or "건너뛰기" in last or "봉투를 눌러 열어 주세요" in last):
                        continue
                else:
                    loaded = "이서준" in last and "김하은" in last
                if loaded:
                    xml_file = OUT / (f"{theme}-{str(scale).replace('.', '_')}" +
                                      ("-intro" if intro else "") + "-accessibility.xml")
                    xml_file.write_text(raw, encoding="utf-8")
                    break
                if dismiss_onboarding(tree):
                    time.sleep(1)
                elif attempt >= 4 and not restarted and chrome_content_detached(tree, url):
                    # Only the hosted emulator's Chrome, once, within the existing retry budget.
                    restarted = True
                    record["chrome_restarted_for_detached_tree"] = True
                    print("UI07F_CHROME_RESTART", theme, scale, attempt, flush=True)
                    adb("shell", "am start -W -S -p com.android.chrome -a android.intent.action.VIEW -d "
                        + shlex.quote(url), timeout=65)
                elif attempt in (4, 9, 15):
                    adb("shell",
                        "am start -a android.intent.action.VIEW -d " + shlex.quote(url),
                        check=False)
            except (ET.ParseError, subprocess.TimeoutExpired, RuntimeError, ValueError):
                previous_bounds = None
                loaded = False
        record["native_accessibility_tree_has_fictional_couple"] = loaded
        record["screens"].append(screen(
            f"{theme}-{str(scale).replace('.', '_')}" +
            ("-intro" if intro else "") + "-top.png"
        ))
        if not loaded:
            if intro:
                raise RuntimeError("No stable Korean cover with an unobstructed replay button")
            raise RuntimeError("Chrome native hierarchy does not expose both fictional names")

        if intro:
            # A textured envelope may compress as poorly as a photograph. Compare
            # rendered pixels against this theme's actual cover on both sides of replay.
            cover = Image.open(OUT / record["screens"][-1]["file"]).convert("RGB")
            width, height = cover.size
            region = (int(width * 0.10), int(height * 0.20), int(width * 0.90), int(height * 0.85))

            def transition_mae(item):
                record["screens"].append(item)
                with Image.open(OUT / item["file"]) as frame:
                    assert cover.size == frame.size, "Emulator viewport changed mid-test"
                    delta = ImageChops.difference(cover.crop(region), frame.crop(region).convert("RGB"))
                    return round(sum(ImageStat.Stat(delta).mean) / 3, 2)

            # Accessibility polling can outlast the whole three-second opening.
            # Start a second run from its visible, keyboard-accessible replay control.
            if invite_button is None or not tap(invite_button):
                raise RuntimeError("Envelope replay inaccessible on emulator")
            # On a busy emulator the first composited envelope may arrive after 1.8 s.
            # Keep sampling the same tap while full-resolution PNGs are in flight.
            started = time.monotonic()
            frame_deltas = []
            starts = []

            def collect(frame):
                item = frame.result()
                starts.append(item["start_seconds"])
                frame_deltas.append(transition_mae(item))

            with ThreadPoolExecutor(max_workers=3) as executor:
                frames = []
                for index, offset in enumerate((0.5, 1.1, 1.8, 2.5, 3.2, 4.0, 5.0, 6.0, 7.0), 1):
                    time.sleep(max(0, started + offset - time.monotonic()))
                    while frames and frames[0].done():
                        collect(frames.pop(0))
                    if index > 3 and frame_deltas and max(frame_deltas) >= 25:
                        break
                    if len(frames) < 3:
                        suffix = "" if index == 1 else f"-{index}"
                        frames.append(executor.submit(screen, f"{theme}-intro-envelope{suffix}.png", started))
                for frame in frames:
                    collect(frame)
            record["envelope_frame_start_seconds"] = starts
            record["envelope_frame_mae"] = frame_deltas
            changed = max(frame_deltas)
            time.sleep(3)
            accessible_cover = False
            for _ in range(3):
                time.sleep(1)
                tree, raw = hierarchy()
                if replay_button(tree) is not None:
                    accessible_cover = True
                    break
            (OUT / f"{theme}-intro-after-open-accessibility.xml").write_text(raw, encoding="utf-8")
            restored = transition_mae(screen(f"{theme}-intro-after-open.png"))
            record["cover_to_envelope_mae"] = changed
            record["cover_after_replay_mae"] = restored
            record["accessible_cover_after_replay"] = accessible_cover
            opened = changed >= 25 and restored <= 6 and accessible_cover
            record["envelope_opened_to_cover"] = opened
            print("UI07F_REPLAY", theme, starts, frame_deltas, restored, accessible_cover, flush=True)
            if not opened:
                reason = "No visible envelope" if changed < 25 else "Cover not restored"
                raise RuntimeError(f"{reason}: {changed=}, {restored=}, {accessible_cover=}")
        else:
            adb("shell", "input", "swipe", "520", "1650", "520", "560", "520")
            time.sleep(1)
            record["screens"].append(screen(
                f"{theme}-{str(scale).replace('.', '_')}-scrolled.png"
            ))
        record["passed"] = True
        print("UI07F_ANDROID_OK", theme, scale, "intro" if intro else "page", flush=True)
    except Exception as exc:
        record["error"] = type(exc).__name__ + ": " + str(exc)[:550]
        record["last_visible_labels"] = last[:180]
        print("UI07F_ANDROID_FAIL", theme, scale, record["error"], flush=True)
    report["cases"].append(record)


report["device"] = {
    "android_api": adb("shell", "getprop", "ro.build.version.sdk").strip(),
    "hardware_model": adb("shell", "getprop", "ro.product.model").strip(),
    "wm_size": adb("shell", "wm", "size").strip(),
    "wm_density": adb("shell", "wm", "density").strip(),
    "chrome_installed": "package:com.android.chrome" in adb(
        "shell", "pm", "list", "packages"
    ).splitlines(),
}
assert report["device"]["android_api"] == "35", "Expected API35 emulator"
assert report["device"]["chrome_installed"], "Chrome not installed"
adb("reverse", "tcp:3000", "tcp:3000")
try:
    for value in (1.0, 1.6):
        for name in THEMES:
            visit(name, value)
    for name in THEMES:
        visit(name, 1.0, intro=True)
finally:
    adb("shell", "settings", "put", "system", "font_scale", "1.0", check=False)

report["summary"] = {
    "total": len(report["cases"]),
    "passed": sum(row["passed"] for row in report["cases"]),
    "native_accessibility_xml_files": len(list(OUT.glob("*-accessibility.xml"))),
    "screenshots": len(list(OUT.glob("*.png"))),
    "failed": [
        {"theme": row["theme"], "scale": row["font_scale_setting"], "intro": row["intro"],
         "error": row.get("error")}
        for row in report["cases"] if not row["passed"]
    ],
}
(OUT / "manifest.json").write_text(
    json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print("UI07F_ANDROID_SUMMARY", json.dumps(report["summary"], ensure_ascii=False), flush=True)
if report["summary"]["passed"] != report["summary"]["total"]:
    raise SystemExit("UI-07-F Android emulator QA has unverified states")
