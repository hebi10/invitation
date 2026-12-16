"""Offline checks for the scoped Korean Google Play listing edit."""
import hashlib
import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("listing", ROOT / "scripts/publish-play-screenshots.py")
listing = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(listing)


class ListingTest(unittest.TestCase):
    def setUp(self):
        self.title = "맞춤모청 - 모바일 청첩장 · 초대장 만들기"
        self.banner = ("feature-graphic.png", b"banner", hashlib.sha256(b"banner").hexdigest())
        self.phones = [(name, name.encode(), hashlib.sha256(name.encode()).hexdigest())
                       for name in listing.EXPECTED_NAMES]
        self.current = dict(language="ko-KR", title=self.title, shortDescription="short",
                            fullDescription="full", video="video")
        self.images = {
            "featureGraphic": [{"id": "banner", "sha256": self.banner[2]}],
            "phoneScreenshots": [{"id": name, "sha256": sha} for name, _, sha in self.phones],
        }
        self.calls = []
        self.path = listing.ROOT + "/edits/offline"
        self.ko = self.path + "/listings/ko-KR"
        self.bad_order = self.bad_copy = self.fail_commit = self.bad_readback = False

    def request(self, token, method, path, **kw):
        self.calls.append((method, path))
        if (method, path) == ("POST", listing.ROOT + "/edits"):
            return {"id": "offline"}
        if path == self.ko:
            if method == "PATCH":
                self.assertEqual(kw["data"], {"title": self.title})
                self.current.update(kw["data"])
                if self.bad_copy:
                    self.current["video"] = ""
            else:
                self.assertEqual(method, "GET")
            return dict(self.current)
        for kind in self.images:
            url = self.ko + "/" + kind
            if path == url and method == "GET":
                return {"images": list(self.images[kind])}
            if path == url and method == "DELETE":
                self.images[kind] = []
                return {}
            if path == "/upload" + url and method == "POST":
                sha = hashlib.sha256(kw["data"]).hexdigest()
                image = {"id": "new-" + sha[:8], "sha256": sha}
                self.images[kind].append(image)
                if self.bad_order:
                    self.images[kind].reverse()
                return {"image": image}
        if path == self.path + ":commit":
            self.assertEqual(kw["params"], {"changesInReviewBehavior": "ERROR_IF_IN_REVIEW"})
            if self.fail_commit:
                raise RuntimeError("uncertain")
            if self.bad_readback:
                self.images["phoneScreenshots"].reverse()
            return {}
        if (method, path) in (("POST", self.path + ":validate"), ("DELETE", self.path)):
            return {}
        self.fail((method, path))

    def run_publish(self):
        with patch.dict(os.environ, {"PLAY_ACCESS_TOKEN": "offline"}, clear=True), \
                patch.object(listing, "request", side_effect=self.request), \
                patch.object(listing, "write_report") as report:
            listing.publish(self.title, self.banner, self.phones)
            return report.call_args.args[0]

    def test_approved_inputs(self):
        title, banner, phones = listing.assets(ROOT / "store-assets/invitation/ko-KR")
        self.assertEqual(title, self.title)
        self.assertEqual(banner[0], "feature-graphic.png")
        self.assertEqual([f[0] for f in phones], list(listing.EXPECTED_NAMES))

    def test_unchanged_is_noop(self):
        self.assertEqual(self.run_publish()["status"], "already_up_to_date")
        self.assertEqual(self.calls[-1], ("DELETE", self.path))
        self.assertNotIn(("POST", self.path + ":commit"), self.calls)

    def test_same_screens_do_not_skip_title_and_banner(self):
        self.current["title"] = "기존 이름"
        self.images["featureGraphic"] = []
        self.assertTrue(self.run_publish()["committed"])
        self.assertEqual(self.current["title"], self.title)
        self.assertNotIn(("DELETE", self.ko + "/phoneScreenshots"), self.calls)
        self.assertEqual(self.images["featureGraphic"][0]["sha256"], self.banner[2])
        self.assertEqual(self.calls.count(("POST", self.path + ":commit")), 1)

    def test_replace_all_in_one_edit(self):
        self.current["title"] = "기존 이름"
        for items in self.images.values():
            items[0]["sha256"] = "0" * 64
        self.assertTrue(self.run_publish()["committed"])
        self.assertEqual(self.calls.count(("POST", self.path + ":commit")), 1)
        self.assertLess(self.calls.index(("POST", self.path + ":validate")),
                        self.calls.index(("POST", self.path + ":commit")))
        self.assertEqual([x["sha256"] for x in self.images["phoneScreenshots"]],
                         [x[2] for x in self.phones])

    def test_wrong_order_discards_edit(self):
        self.images["phoneScreenshots"] = []
        self.bad_order = True
        with self.assertRaises(RuntimeError):
            self.run_publish()
        self.assertEqual(self.calls[-1], ("DELETE", self.path))
        self.assertNotIn(("POST", self.path + ":commit"), self.calls)

    def test_description_change_discards_edit(self):
        self.current["title"] = "기존 이름"
        self.bad_copy = True
        with self.assertRaises(RuntimeError):
            self.run_publish()
        self.assertNotIn(("POST", self.path + ":commit"), self.calls)
        self.assertEqual(self.calls[-1], ("DELETE", self.path))

    def test_uncertain_commit_is_not_retried_or_deleted(self):
        self.current["title"] = "기존 이름"
        self.fail_commit = True
        with self.assertRaises(RuntimeError):
            self.run_publish()
        self.assertEqual(self.calls.count(("POST", self.path + ":commit")), 1)
        self.assertNotIn(("DELETE", self.path), self.calls)

    def test_submitted_order_mismatch_is_reported_without_resubmitting(self):
        self.current["title"] = "기존 이름"
        self.bad_readback = True
        with self.assertRaisesRegex(RuntimeError, "Cannot verify submitted phoneScreenshots"):
            self.run_publish()
        self.assertEqual(self.calls.count(("POST", self.path + ":commit")), 1)
        self.assertEqual(self.calls.count(("POST", listing.ROOT + "/edits")), 2)
        self.assertEqual(self.calls[-1], ("DELETE", self.path))
