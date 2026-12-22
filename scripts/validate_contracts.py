"""Validate active Phase 1 OpenAPI contracts and reserved future JSON schemas."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent

ACTIVE_OPENAPI = [
    ROOT / "contracts" / "openapi" / "core-api-v1.yaml",
    ROOT / "contracts" / "openapi" / "ai-engine-v1.yaml",
]

RESERVED_SCHEMAS = [
    ROOT / "contracts" / "schemas" / "ws-telemetry-v1.schema.json",
    ROOT / "contracts" / "schemas" / "ai-forecast-optimize-v1.schema.json",
    ROOT / "contracts" / "schemas" / "mcp-tools-v1.schema.json",
]

PROVENANCE_TOKENS = {
    "SIMULATED",
    "HISTORICAL",
    "PREDICTED",
    "EXTERNAL",
    "OPTIMIZED_RECOMMENDATION",
}


def validate_openapi(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.is_file():
        return [f"Missing active contract: {path}"]
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return [f"{path.name}: root document must be a YAML mapping"]
    for key in ("openapi", "info", "paths", "components"):
        if key not in data:
            errors.append(f"{path.name}: missing required OpenAPI key '{key}'")
    version = str(data.get("openapi", ""))
    if not version.startswith("3.1"):
        errors.append(f"{path.name}: expected OpenAPI 3.1.x, got '{version}'")
    text = path.read_text(encoding="utf-8")
    missing_prov = sorted(p for p in PROVENANCE_TOKENS if p not in text)
    if missing_prov:
        errors.append(f"{path.name}: missing provenance enum values {missing_prov}")
    if "unitSystem" not in text:
        errors.append(f"{path.name}: missing explicit unitSystem field")

    # Guard against YAML 1.1 scalar coercion (e.g. unquoted ON/OFF parsed as bool True/False)
    schemas = data.get("components", {}).get("schemas", {})
    for schema_name, schema in schemas.items():
        if not isinstance(schema, dict):
            continue
        enum_vals = schema.get("enum")
        if enum_vals is not None and schema.get("type") == "string":
            bad = [v for v in enum_vals if not isinstance(v, str)]
            if bad:
                errors.append(
                    f"{path.name}: schema '{schema_name}' string enum contains non-string values {bad!r} "
                    "(quote YAML 1.1 boolean-like scalars such as 'ON'/'OFF')"
                )
    if path.name == "core-api-v1.yaml":
        expected_enums = {
            "LightingControlMode": ["AUTO", "ON", "OFF"],
            "LightingEffectiveMode": ["AUTO", "ON", "OFF", "DIM"],
        }
        for name, expected in expected_enums.items():
            actual = schemas.get(name, {}).get("enum")
            if actual != expected or not all(isinstance(v, str) for v in (actual or [])):
                errors.append(f"{path.name}: schema '{name}' enum mismatch: got {actual!r}, expected {expected!r}")
    return errors


def validate_json_schema(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.is_file():
        return [f"Missing reserved draft schema: {path}"]
    schema = json.loads(path.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    text = path.read_text(encoding="utf-8")
    if "provenance" not in text:
        errors.append(f"{path.name}: missing provenance field")
    if "unitSystem" not in text:
        errors.append(f"{path.name}: missing explicit unitSystem field")
    if "schemaVersion" not in text:
        errors.append(f"{path.name}: missing explicit schemaVersion field")
    return errors


def main() -> int:
    all_errors: list[str] = []
    print("Validating ACTIVE Phase 1 OpenAPI contracts:")
    for path in ACTIVE_OPENAPI:
        errs = validate_openapi(path)
        all_errors.extend(errs)
        print(f"  [{'FAIL' if errs else 'PASS'}] {path.relative_to(ROOT)}")

    print("Validating RESERVED future contract drafts (syntax/schema only):")
    for path in RESERVED_SCHEMAS:
        errs = validate_json_schema(path)
        all_errors.extend(errs)
        print(f"  [{'FAIL' if errs else 'PASS'}] {path.relative_to(ROOT)}")

    if all_errors:
        print("\nValidation errors:", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("\nAll 5 contract files validated successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
