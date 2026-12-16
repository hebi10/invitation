#!/usr/bin/env python3
"""Publish only the reviewed ko-KR title, feature graphic and phone screenshots."""

import argparse
import base64
import binascii
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

PACKAGE = "kr.msgnote.mobileinvitation"
LANGUAGE = "ko-KR"
IMAGE_TYPE = "phoneScreenshots"
ROOT = f"/androidpublisher/v3/applications/{PACKAGE}"
ENDPOINT = "https://androidpublisher.googleapis.com"
EXPECTED_NAMES = (
    "invitation-phone-01-overview-1080x1920.png",
    "invitation-phone-02-themes-1080x1920.png",
    "invitation-phone-03-create-1080x1920.png",
    "invitation-phone-04-media-1080x1920.png",
    "invitation-phone-05-venue-1080x1920.png",
    "invitation-phone-06-preview-1080x1920.png",
    "invitation-phone-07-share-1080x1920.png",
    "invitation-phone-08-manage-1080x1920.png",
)


def png_asset(path, record, width, height):
    data = path.read_bytes()
    if record.get("file") != path.name or not 100 <= len(data) <= 8_000_000:
        raise ValueError("Unexpected file name or size: " + path.name)
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or data[12:16] != b"IHDR":
        raise ValueError("Invalid PNG: " + path.name)
    if (int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big"),
            data[24], data[25]) != (width, height, 8, 2):
        raise ValueError("Incorrect PNG dimensions or color depth: " + path.name)
    sha = hashlib.sha256(data).hexdigest()
    if record.get("sha256") != sha or record.get("size_bytes") != len(data):
        raise ValueError("Image hash or size mismatch: " + path.name)
    return path.name, data, sha


def assets(root):
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    base = Path(__file__).resolve().parents[1]
    store = base / "apps/mobile/store/ko-KR" if root.resolve() == base / "store-assets/invitation/ko-KR" else root
    title = (store / "title.txt").read_text(encoding="utf-8").strip()
    if (manifest.get("language") != LANGUAGE or title != manifest.get("title")
            or not 1 <= len(title) <= 30 or not title.isprintable()):
        raise ValueError("Invalid Korean listing name or locale")
    banner = png_asset(store / "feature-graphic.png", manifest["feature_graphic"], 1024, 500)
    if len(manifest.get("assets", [])) != len(EXPECTED_NAMES):
        raise ValueError("Exactly eight approved screenshot assets are required")
    phones = []
    for index, (name, record) in enumerate(zip(EXPECTED_NAMES, manifest["assets"]), 1):
        if record.get("index") != index or record.get("file") != name:
            raise ValueError(f"Unexpected screenshot file order: {index}")
        phones.append(png_asset(root / name, record, 1080, 1920))
    if len({item[2] for item in phones}) != len(EXPECTED_NAMES):
        raise ValueError("Duplicate screenshot image detected")
    return title, banner, phones


def sha_matches(actual, expected):
    if not actual:
        return False
    actual = actual.strip()
    if re.fullmatch(r"[0-9a-fA-F]{64}", actual):
        return actual.lower() == expected
    try:
        return base64.b64decode(actual + "=" * (-len(actual) % 4), altchars=b"-_", validate=True).hex() == expected
    except (ValueError, binascii.Error):
        return False


def request(token, method, path, *, data=None, mime=None, params=None, timeout=90):
    if params:
        path += "?" + urllib.parse.urlencode(params)
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if mime:
        headers["Content-Type"] = mime
    if data is not None and mime == "application/json":
        data = json.dumps(data).encode("utf-8")
    url = ENDPOINT + path
    req = urllib.request.Request(url, method=method, headers=headers, data=data)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read(2_000_000)
        result = json.loads(body) if body else {}
        if not isinstance(result, dict):
            raise ValueError("Malformed Play JSON response")
        return result
    except urllib.error.HTTPError as e:
        code = e.code
        status, reason, explanation = "UNKNOWN", "UNKNOWN", ""
        try:
            payload = json.loads(e.read(8192).decode("utf-8", "replace"))
            detail = payload.get("error", {}) if isinstance(payload, dict) else {}
            candidate = detail.get("status", "")
            if isinstance(candidate, str) and re.fullmatch(r"[A-Z_]{2,60}", candidate):
                status = candidate
            reasons = detail.get("errors", [])
            if isinstance(reasons, list) and reasons and isinstance(reasons[0], dict):
                candidate = reasons[0].get("reason", "")
                if isinstance(candidate, str) and re.fullmatch(r"[A-Za-z_]{2,80}", candidate):
                    reason = candidate
            for entry in detail.get("details", []) if isinstance(detail.get("details"), list) else []:
                if isinstance(entry, dict) and reason == "UNKNOWN":
                    candidate = entry.get("reason", "")
                    if isinstance(candidate, str) and re.fullmatch(r"[A-Z_]{2,80}", candidate):
                        reason = candidate
            explanation = detail.get("message", "")
            if isinstance(explanation, str):
                explanation = " ".join(explanation.split())[:360]
                explanation = re.sub(r"https?://[^\s]+", "[url]", explanation)
                explanation = re.sub(r"[\w.+-]+@[\w.-]+", "[email]", explanation)
                if re.search(r"(?i)(bearer|token|password|secret|private.?key|credential|authorization|api.?key)", explanation):
                    explanation = "[redacted]"
                explanation = explanation.replace("::", ":").replace("\r", " ").replace("\n", " ")
            else:
                explanation = ""
        except (ValueError, UnicodeError, OSError):
            explanation = ""
        finally:
            e.close()
        operation = path.partition("?")[0].split("/")[-1]
        if operation.endswith(":validate"):
            operation = "edits.validate"
        elif operation.endswith(":commit"):
            operation = "edits.commit"
        else:
            operation = f"{method} Play resource"
        raise RuntimeError(f"Google Play {operation} failed: HTTP {code} / {status} / {reason}; message={explanation[:240] or 'unavailable'}") from None
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise RuntimeError("Google Play connection or response could not be verified") from None


def write_report(report):
    output = Path("artifacts/play-store-screenshots/report.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in {"previous_images", "new_images"}}, ensure_ascii=False))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"Google Play {LANGUAGE} · {PACKAGE} · {report['title']}\n\n")
            f.write(f"- 상태: {report['status']}\n- 변경 대상: {', '.join(report['changed'])}\n")
            f.write(f"- 등록정보 재조회: {report['readback']}\n")


def open_edit(token):
    created = request(token, "POST", ROOT + "/edits", data={}, mime="application/json")
    edit_id = created.get("id", "")
    if not isinstance(edit_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", edit_id):
        raise RuntimeError("Play did not issue a valid edit ID")
    return ROOT + "/edits/" + edit_id


def read_listing(token, path):
    value = request(token, "GET", path)
    if value.get("language") != LANGUAGE or not value.get("title"):
        raise RuntimeError("Expected an existing ko-KR listing")
    return value


def read_images(token, path, limit):
    images = request(token, "GET", path).get("images", [])
    if (not isinstance(images, list) or len(images) > limit
            or not all(isinstance(img, dict) and img.get("id") for img in images)):
        raise RuntimeError("Unexpected Play listing image count or identity")
    return [{"id": img["id"], "sha256": img.get("sha256")} for img in images]


def matches(images, files):
    return len(images) == len(files) and all(
        sha_matches(img["sha256"], file[2]) for img, file in zip(images, files))


def replace_images(token, path, previous, files):
    if previous:
        request(token, "DELETE", path)
    ids = []
    for name, data, sha in files:
        result = request(token, "POST", "/upload" + path, data=data, mime="image/png",
                         params={"uploadType": "media"}, timeout=150)
        img = result.get("image") or result
        if not isinstance(img, dict) or not img.get("id"):
            raise RuntimeError("Missing Play image identity: " + name)
        if img.get("sha256") and not sha_matches(img["sha256"], sha):
            raise RuntimeError("Play image hash mismatch: " + name)
        ids.append(img["id"])
    staged = read_images(token, path, len(files))
    if [x["id"] for x in staged] != ids or not matches(staged, files):
        raise RuntimeError("Cannot verify staged image order and hashes")
    return staged


def check_text(token, path, title, original):
    current = read_listing(token, path)
    fields = ("shortDescription", "fullDescription", "video")
    if current["title"] != title or any(current.get(k, "") != original.get(k, "") for k in fields):
        raise RuntimeError("Korean title or preserved description/video mismatch")


def publish(title, banner, phones):
    token = os.environ.get("PLAY_ACCESS_TOKEN", "")
    if not token or "\n" in token or "\r" in token:
        raise ValueError("Missing protected Google Play short-lived access token")
    report = {"package": PACKAGE, "language": LANGUAGE, "title": title,
              "sourceSha": os.environ.get("GITHUB_SHA", ""), "status": "preflight",
              "committed": False, "readback": False, "changed": []}
    groups = {"featureGraphic": [banner], IMAGE_TYPE: phones}
    edit_path = None
    commit_attempted = False
    try:
        edit_path = open_edit(token)
        path = edit_path + "/listings/" + LANGUAGE
        original = read_listing(token, path)
        previous = {kind: read_images(token, path + "/" + kind, len(files))
                    for kind, files in groups.items()}
        report["previous_images"] = previous
        staged = dict(previous)
        if original["title"] != title:
            request(token, "PATCH", path, data={"title": title}, mime="application/json")
            check_text(token, path, title, original)
            report["changed"].append("title")
        for kind, files in groups.items():
            if not matches(previous[kind], files):
                staged[kind] = replace_images(token, path + "/" + kind, previous[kind], files)
                report["changed"].append(kind)
        report["new_images"] = staged
        if not report["changed"]:
            report.update(status="already_up_to_date", readback=True)
            write_report(report)
            return
        request(token, "POST", edit_path + ":validate", data={}, mime="application/json")
        report.update(status="commit_attempted")
        commit_attempted = True
        request(token, "POST", edit_path + ":commit", data={}, mime="application/json",
                params={"changesInReviewBehavior": "ERROR_IF_IN_REVIEW"})
        report.update(status="submitted_for_review_or_publication", committed=True)

        # A committed edit cannot be queried. Inspect a fresh edit and discard it
        # without submitting anything. Never retry an uncertain commit.
        probe = open_edit(token)
        try:
            path = probe + "/listings/" + LANGUAGE
            check_text(token, path, title, original)
            for kind, files in groups.items():
                if not matches(read_images(token, path + "/" + kind, len(files)), files):
                    raise RuntimeError("Cannot verify submitted " + kind)
            report["readback"] = True
        finally:
            request(token, "DELETE", probe)
        write_report(report)
    except Exception:
        if report["committed"]:
            report["status"] = "committed_verification_incomplete"
        else:
            report["status"] = "commit_state_uncertain" if commit_attempted else "not_committed"
        write_report(report)
        raise
    finally:
        if edit_path and not commit_attempted:
            try:
                request(token, "DELETE", edit_path)
            except Exception:
                pass


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--assets", type=Path, default=Path("store-assets/invitation/ko-KR"))
    cli.add_argument("--publish", action="store_true")
    args = cli.parse_args()
    try:
        title, banner, phones = assets(args.assets)
        if args.publish:
            publish(title, banner, phones)
        else:
            print("PASS: ko-KR title, 1024x500 feature graphic and 8 distinct 1080x1920 RGB screenshots")
    except Exception as e:
        print(str(e), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
