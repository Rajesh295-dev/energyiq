"""Lightweight repository secret pattern scanner used by GitHub Actions CI."""

from __future__ import annotations

import argparse
import pathlib
import re
import subprocess
import sys

EXCLUDED_DIRS = {".git", "node_modules", ".venv", "target", ".tools", "dist", "__pycache__"}
MAX_FILE_BYTES = 2_000_000

SECRET_PATTERN = re.compile(
    r"("
    r"AKIA[0-9A-Z]{16}"
    r"|ghp_[A-Za-z0-9]{20,}"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|sk-[A-Za-z0-9]{20,}"
    r"|gsk_[A-Za-z0-9]{20,}"
    r"|BEGIN (RSA|EC|OPENSSH|PRIVATE) KEY"
    r")"
)


def _iter_files(root: pathlib.Path, tracked_only: bool):
    if tracked_only:
        res = subprocess.run(
            ["git", "-C", str(root), "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
            check=True,
            capture_output=True,
        )
        for rel in res.stdout.decode("utf-8").split("\0"):
            if rel:
                yield root / rel
        return
    yield from sorted(root.rglob("*"))


def scan_directory(root: pathlib.Path, tracked_only: bool = False) -> list[str]:
    hits: list[str] = []
    for path in _iter_files(root, tracked_only=tracked_only):
        if any(part in EXCLUDED_DIRS for part in path.parts):
            continue
        if not path.is_file():
            continue
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                continue
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for line_no, line in enumerate(text.splitlines(), 1):
            if SECRET_PATTERN.search(line):
                hits.append(f"{path.relative_to(root)}:{line_no}")
    return hits


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Scan repository text files for secret patterns.")
    parser.add_argument("--root", type=pathlib.Path, default=pathlib.Path("."))
    parser.add_argument(
        "--tracked-only",
        action="store_true",
        help="Scan only git-tracked and non-ignored untracked files (safe for local dev with .env).",
    )
    args = parser.parse_args(argv)
    hits = scan_directory(args.root.resolve(), tracked_only=args.tracked_only)
    if hits:
        print("Potential secret patterns detected:", hits, file=sys.stderr)
        return 1
    print("Secret pattern scan clean.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
