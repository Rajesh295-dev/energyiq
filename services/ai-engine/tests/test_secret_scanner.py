"""Unit tests for the repository secret scanner using synthetic non-real fixtures."""

from __future__ import annotations

import importlib.util
import pathlib

SCRIPT_PATH = pathlib.Path(__file__).resolve().parents[3] / "scripts" / "check_secrets.py"


def _load_scanner():
    spec = importlib.util.spec_from_file_location("check_secrets", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_secret_scanner_detects_synthetic_credentials(tmp_path: pathlib.Path) -> None:
    scanner = _load_scanner()
    # Build synthetic tokens dynamically so this test file itself never triggers pattern scans.
    samples = {
        "groq.env": "GROQ_API_KEY=" + "gsk_" + "AbCdEf0123456789GhIjKlMn",
        "aws.env": "AWS_ACCESS_KEY_ID=" + "AKIA" + "0123456789ABCDEF",
        "gh_classic.env": "TOKEN=" + "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2",
        "gh_fine.env": "TOKEN=" + "github_pat_" + "11ABCDEF0_1234567890abcd",
        "generic.env": "API_KEY=" + "sk-" + "9876543210abcdefghijklmno",
        "pem.txt": "-----" + "BEGIN " + "PRIVATE KEY" + "-----",
    }
    for name, content in samples.items():
        (tmp_path / name).write_text(content + "\n", encoding="utf-8")

    hits = scanner.scan_directory(tmp_path)
    hit_files = {h.split(":")[0] for h in hits}
    assert hit_files == set(samples.keys())


def test_secret_scanner_allows_clean_placeholders_and_skips_excluded_dirs(
    tmp_path: pathlib.Path,
) -> None:
    scanner = _load_scanner()
    (tmp_path / ".env.example").write_text(
        "GROQ_API_KEY=\nAI_ENGINE_LLM_PROVIDER=groq\n",
        encoding="utf-8",
    )
    ignored = tmp_path / "node_modules"
    ignored.mkdir()
    (ignored / "fixture.txt").write_text("gsk_" + "Z" * 24 + "\n", encoding="utf-8")

    assert scanner.scan_directory(tmp_path) == []
