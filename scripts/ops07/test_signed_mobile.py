from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import signed_mobile_smoke as smoke
from verify_mobile_source import verify


class SignedMobileTests(unittest.TestCase):
    def test_moved_main_or_different_checkout_rejected(self):
        sha = "a" * 40
        verify(sha, sha, sha, sha)
        for n in range(4):
            args = [sha] * 4
            args[n] = "b" * 40
            with self.assertRaises(SystemExit):
                verify(*args)

    def test_version_exact_match_and_expo_refused(self):
        info = "versionCode=1234 minSdk=24\nversionName=1.0.1\n"
        smoke.validate_version(info, "1234", "1.0.1")
        for code, name in [("123", "1.0.1"), ("1234", "1.0")]:
            with self.assertRaises(RuntimeError):
                smoke.validate_version(info, code, name)
        with patch.object(smoke, "adb", return_value="package:host.exp.exponent\n"):
            with self.assertRaisesRegex(RuntimeError, "Expo Go"):
                smoke.run()

    def test_real_visible_application_action_only(self):
        xml = ('<hierarchy><node package="kr.msgnote.mobileinvitation" text="예시 청첩장 열기" '
               'clickable="true" enabled="true" bounds="[20,20][80,80]"/></hierarchy>')
        with patch.object(smoke, "adb", return_value=xml) as adb:
            smoke.tap(smoke.screen("예시 청첩장 열기"), "예시 청첩장 열기")
            adb.assert_called_with("shell", "input", "tap", "50", "50")
            adb.return_value = xml.replace(smoke.PACKAGE, "host.exp.exponent")
            self.assertIsNone(smoke.screen("예시 청첩장 열기"))
