"""API 35 fresh installation. Do not persist invitation, credentials, XML or logcat."""
import os
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "kr.msgnote.mobileinvitation"


def adb(*args):
    try:
        result = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=40)
    except subprocess.TimeoutExpired:
        raise RuntimeError("ADB timeout") from None
    if result.returncode:
        raise RuntimeError("ADB command failed")
    return result.stdout


def wait(check, title):
    for _ in range(18):
        result = check()
        if result:
            return result
        time.sleep(1)
    raise RuntimeError(f"Installed APK did not reach {title}")


def screen(*labels):
    xml = adb("exec-out", "uiautomator", "dump", "/dev/tty")
    if "</hierarchy>" not in xml:
        return None
    root = ET.fromstring(xml.split("</hierarchy>")[0] + "</hierarchy>")
    nodes = [n for n in root.iter("node") if n.get("package") == PACKAGE]
    values = [n.get(k, "") for n in nodes for k in ("content-desc", "text")]
    if all(any(label in v for v in values) for label in labels):
        return nodes
    return None


def tap(nodes, text):
    for node in nodes:
        if not any(text in node.get(k, "") for k in ("content-desc", "text")):
            continue
        if node.get("enabled") == "true" and node.get("clickable") == "true":
            x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds", "")))
            if right > x and bottom > y:
                adb("shell", "input", "tap", str((x + right) // 2), str((y + bottom) // 2))
                return
    raise RuntimeError("Expected a clickable sample or editor action")


def link(route):
    adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW",
        "-d", "mobileinvitation://" + route, "-p", PACKAGE)


def validate_version(info, code, version):
    if not (re.search(r"\bversionCode=" + re.escape(code) + r"\b", info)
            and re.search(r"\bversionName=" + re.escape(version) + r"(?:\s|$)", info)):
        raise RuntimeError("Installed package version mismatch")


def run():
    packages = adb("shell", "pm", "list", "packages").splitlines()
    if any("package:" + p in packages for p in (PACKAGE, "host.exp.exponent")):
        raise RuntimeError("A clean emulator without Expo Go is required")
    if "Success" not in adb("install", "signed/" + os.environ["BASE_NAME"] + ".apk"):
        raise RuntimeError("Signed APK installation failed")
    validate_version(adb("shell", "dumpsys", "package", PACKAGE),
                     os.environ["VERSION_CODE"], os.environ["VERSION_NAME"])
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
    home = wait(lambda: screen("맞춤모청", "새 청첩장 만들기", "예시 청첩장 열기"), "home")
    tap(home, "예시 청첩장 열기")
    wait(lambda: re.search(r"https://(?:www\.)?msgnote\.kr/sample-invitation/",
                           adb("shell", "dumpsys", "activity", "activities")), "sample URL intent")
    link("create")
    wait(lambda: screen("청첩장 만들기", "고객 계정 로그인"), "create deep link")
    token = os.environ.get("MOBILE_QA_LINK_TOKEN", "")
    if token:
        if not re.fullmatch(r"[A-Za-z0-9._~-]{10,1024}", token):
            raise RuntimeError("Invalid disposable QA token format")
        link("login?linkToken=" + token)
        linked = wait(lambda: screen("내용 수정"), "linked test invitation")
        tap(linked, "내용 수정")
        wait(lambda: screen("청첩장 편집", "기본 정보"), "editor")
    else:
        print("::warning::No disposable test invitation token. Editor is unverified.")
    with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a") as report:
        report.write("서명 APK 신규 설치, 버전, 홈, 샘플 링크 전달, 만들기 딥링크 확인\n\n")
        report.write("테스트 청첩장 편집기 " + ("열기 확인" if token else "미검증 (전용 1회 토큰 없음)") + "\n")


if __name__ == "__main__":
    run()
