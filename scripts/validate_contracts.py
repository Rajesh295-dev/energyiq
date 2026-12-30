"""Validate active OpenAPI contracts, active WS schema, reserved JSON schemas, and canonical road-graph parity."""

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

ACTIVE_SCHEMAS = [
    ROOT / "contracts" / "schemas" / "ws-telemetry-v1.schema.json",
]

RESERVED_SCHEMAS = [
    ROOT / "contracts" / "schemas" / "ai-forecast-optimize-v1.schema.json",
    ROOT / "contracts" / "schemas" / "mcp-tools-v1.schema.json",
]

CANONICAL_ROAD_GRAPH = ROOT / "contracts" / "data" / "campus-road-graph-v1.json"
MIRRORED_ROAD_GRAPHS = [
    ROOT / "services" / "core-api" / "src" / "main" / "resources" / "campus-road-graph-v1.json",
    ROOT / "apps" / "web" / "src" / "features" / "campus-twin" / "scene" / "campus-road-graph-v1.json",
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


def validate_road_graph() -> list[str]:
    errors: list[str] = []
    if not CANONICAL_ROAD_GRAPH.is_file():
        return [f"Missing canonical road graph: {CANONICAL_ROAD_GRAPH}"]
    canonical_bytes = CANONICAL_ROAD_GRAPH.read_bytes()
    data = json.loads(canonical_bytes.decode("utf-8"))
    for key in ("schemaVersion", "provenance", "unitSystem", "nodes", "segments", "routes", "evHubs"):
        if key not in data:
            errors.append(f"campus-road-graph-v1.json: missing '{key}'")
    hubs = data.get("evHubs", [])
    total_ports = sum(len(h.get("ports", [])) for h in hubs)
    if total_ports != 26:
        errors.append(f"campus-road-graph-v1.json: expected 26 EV charging ports, got {total_ports}")
    for mirror in MIRRORED_ROAD_GRAPHS:
        if not mirror.is_file():
            errors.append(f"Missing mirrored road graph copy: {mirror.relative_to(ROOT)}")
        elif mirror.read_bytes() != canonical_bytes:
            errors.append(f"Mirrored road graph drifted from canonical: {mirror.relative_to(ROOT)}")
    return errors


def main() -> int:
    all_errors: list[str] = []
    print("Validating ACTIVE OpenAPI contracts:")
    for path in ACTIVE_OPENAPI:
        errs = validate_openapi(path)
        all_errors.extend(errs)
        print(f"  [{'FAIL' if errs else 'PASS'}] {path.relative_to(ROOT)}")

    print("Validating ACTIVE WebSocket telemetry schema:")
    for path in ACTIVE_SCHEMAS:
        errs = validate_json_schema(path)
        all_errors.extend(errs)
        print(f"  [{'FAIL' if errs else 'PASS'}] {path.relative_to(ROOT)}")

    print("Validating CANONICAL road graph & service mirrors (26 EV ports):")
    rg_errs = validate_road_graph()
    all_errors.extend(rg_errs)
    print(f"  [{'FAIL' if rg_errs else 'PASS'}] {CANONICAL_ROAD_GRAPH.relative_to(ROOT)} (+2 mirrors)")

    print("Validating AUTHORITATIVE campus physics & deterministic profile mirrors:")
    physics_pairs = [
        (ROOT / "contracts/data/campus-physics-v1.json", ROOT / "services/ai-engine/app/data/campus-physics-v1.json"),
        (
            ROOT / "contracts/data/campus-deterministic-profiles-v1.json",
            ROOT / "services/ai-engine/app/data/campus-deterministic-profiles-v1.json",
        ),
    ]
    phys_errs: list[str] = []
    for canon, mirror in physics_pairs:
        if not canon.exists():
            phys_errs.append(f"Missing canonical physics artifact: {canon.relative_to(ROOT)}")
        elif not mirror.exists():
            phys_errs.append(f"Missing physics mirror: {mirror.relative_to(ROOT)}")
        elif canon.read_bytes() != mirror.read_bytes():
            phys_errs.append(f"Physics mirror drifted: {mirror.relative_to(ROOT)}")
        else:
            json.loads(canon.read_text(encoding="utf-8"))
    parity_fixture = ROOT / "contracts/data/campus-physics-parity-v1.json"
    if not parity_fixture.exists():
        phys_errs.append("Missing golden parity fixture: contracts/data/campus-physics-parity-v1.json")
    else:
        pdata = json.loads(parity_fixture.read_text(encoding="utf-8"))
        if len(pdata.get("cases", [])) < 100:
            phys_errs.append("Golden parity fixture has fewer than 100 cases")
    all_errors.extend(phys_errs)
    print(f"  [{'FAIL' if phys_errs else 'PASS'}] campus-physics-v1.json + profiles + parity fixture")

    print("Validating ACTIVE AI, optimization, and MCP JSON schemas:")
    for path in RESERVED_SCHEMAS:
        errs = validate_json_schema(path)
        all_errors.extend(errs)
        print(f"  [{'FAIL' if errs else 'PASS'}] {path.relative_to(ROOT)}")

    if all_errors:
        print("\nValidation errors:", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("\nAll 9 contract/data artifacts validated successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
