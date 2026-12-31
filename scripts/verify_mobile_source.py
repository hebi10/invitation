"""Check approved source without reading signing or Play credentials."""
import os
import re
import subprocess


def verify(expected, event, head, main):
    if not re.fullmatch("[0-9a-f]{40}", expected) or (event, head, main) != (expected,) * 3:
        raise SystemExit("승인 SHA와 실행 SHA, 체크아웃 또는 현재 main이 다릅니다.")


if __name__ == "__main__":
    verify(os.environ["EXPECTED_MAIN_SHA"], os.environ["GITHUB_SHA"],
           subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
           subprocess.check_output(["gh", "api", "repos/" + os.environ["GITHUB_REPOSITORY"] +
                                    "/git/ref/heads/main", "--jq", ".object.sha"], text=True, timeout=30).strip())
    print("Verified builder run", os.environ["GITHUB_RUN_ID"], os.environ["GITHUB_SHA"])
