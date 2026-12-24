"""Validate live Phase 1 + Phase 2 + Phase 3A (V5 / OpenAPI 1.5.0) HTTP responses against active OpenAPI 3.1 contracts and domain assertions.

Uses stdlib urllib + pyyaml/jsonschema already installed in services/ai-engine/.venv (zero installs).
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
CORE_CONTRACT = ROOT / "contracts" / "openapi" / "core-api-v1.yaml"
AI_CONTRACT = ROOT / "contracts" / "openapi" / "ai-engine-v1.yaml"

CORE_BASE = os.environ.get("ENERGYIQ_CORE_API_BASE", "http://127.0.0.1:8081")
AI_BASE = os.environ.get("ENERGYIQ_AI_ENGINE_BASE", "http://127.0.0.1:8000")

EXPECTED_CATEGORIES = {
    "ACADEMIC",
    "RESIDENCE",
    "LIBRARY",
    "RESEARCH",
    "ADMINISTRATIVE",
    "RECREATION",
    "SOLAR_PV",
    "BATTERY_STORAGE",
    "EV_CHARGING",
    "UTILITY_GRID",
}


def load_spec(path: Path) -> dict[str, Any]:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def validate_schema(
    spec: dict[str, Any], schema_name: str, payload: Any, label: str
) -> list[str]:
    wrapper = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "components": spec["components"],
        "$ref": f"#/components/schemas/{schema_name}",
    }
    validator = Draft202012Validator(wrapper, format_checker=FormatChecker())
    errs = sorted(validator.iter_errors(payload), key=lambda e: list(e.path))
    return [f"{label} ({schema_name}): {e.message} at {'/'.join(map(str, e.path))}" for e in errs]


def fetch_json(
    url: str, expected_status: int, timeout_s: float = 5.0
) -> tuple[int, dict[str, str], Any]:
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "X-Correlation-Id": "accept-check-0001"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            status = resp.status
            headers = {k.lower(): v for k, v in resp.headers.items()}
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        status = exc.code
        headers = {k.lower(): v for k, v in exc.headers.items()}
        body = json.loads(exc.read().decode("utf-8"))
    if status != expected_status:
        raise AssertionError(f"{url}: expected HTTP {expected_status}, got {status}")
    return status, headers, body


def main() -> int:
    core_spec = load_spec(CORE_CONTRACT)
    ai_spec = load_spec(AI_CONTRACT)
    errors: list[str] = []

    core_checks = [
        ("/api/v1/campus", 200, "CampusResponse"),
        ("/api/v1/assets", 200, "AssetListResponse"),
        ("/api/v1/assets/bess-central-01", 200, "AssetDetailResponse"),
        ("/api/v1/assets/missing-asset-99", 404, "ErrorResponse"),
        ("/api/v1/links", 200, "LinkListResponse"),
        ("/api/v1/scenarios", 200, "ScenarioListResponse"),
        ("/api/v1/system/status", 200, "SystemStatusResponse"),
        ("/api/v1/system/dashboards", 200, "ObservabilityDashboardsResponse"),
        ("/api/v1/lighting/zones", 200, "LightingZoneListResponse"),
        ("/api/v1/lighting/zones?scope=vertical-slice", 200, "LightingZoneListResponse"),
        ("/api/v1/simulation/lighting", 200, "VerticalSliceLightingResponse"),
        ("/api/v1/simulation/campus", 200, "CampusSimulationResponse"),
        ("/api/v1/simulation/ev", 200, "EvSimulationSnapshotDto"),
    ]
    bodies: dict[str, Any] = {}
    for path, expected_status, schema_name in core_checks:
        url = f"{CORE_BASE}{path}"
        _, headers, body = fetch_json(url, expected_status)
        if headers.get("x-correlation-id") != "accept-check-0001":
            errors.append(f"{path}: missing or mismatched echoed X-Correlation-Id")
        errs = validate_schema(core_spec, schema_name, body, path)
        errors.extend(errs)
        bodies[path] = body
        print(f"  [{'FAIL' if errs else 'PASS'}] core-api {path} ({expected_status}) -> {schema_name}")

    ai_checks = [
        ("/health/live", 200, "HealthResponse"),
        ("/health/ready", 200, "ReadinessResponse"),
        ("/api/v1/capabilities", 200, "CapabilitiesResponse"),
    ]
    for path, expected_status, schema_name in ai_checks:
        url = f"{AI_BASE}{path}"
        _, headers, body = fetch_json(url, expected_status)
        if headers.get("x-correlation-id") != "accept-check-0001":
            errors.append(f"ai-engine {path}: missing or mismatched echoed X-Correlation-Id")
        errs = validate_schema(ai_spec, schema_name, body, f"ai-engine {path}")
        errors.extend(errs)
        bodies[f"ai:{path}"] = body
        print(f"  [{'FAIL' if errs else 'PASS'}] ai-engine {path} ({expected_status}) -> {schema_name}")

    # Domain & count assertions
    campus = bodies["/api/v1/campus"]
    assets = bodies["/api/v1/assets"]["assets"]
    bess = bodies["/api/v1/assets/bess-central-01"]
    links = bodies["/api/v1/links"]["links"]
    scenarios = bodies["/api/v1/scenarios"]["scenarios"]
    sys_status = bodies["/api/v1/system/status"]
    caps = bodies["ai:/api/v1/capabilities"]
    all_zones = bodies["/api/v1/lighting/zones"]["zones"]
    slice_zones = bodies["/api/v1/lighting/zones?scope=vertical-slice"]["zones"]
    sim_light = bodies["/api/v1/simulation/lighting"]
    campus_sim = bodies["/api/v1/simulation/campus"]
    asset_by_id = {a["id"]: a for a in assets}
    bld_ids = {b["assetId"] for b in campus_sim["buildings"]}

    checks = [
        (campus["id"] == "gautam-university", "campus.id == gautam-university"),
        (campus["isFictional"] is True, "campus.isFictional is True"),
        (campus["provenance"] == "SIMULATED", "campus.provenance == SIMULATED"),
        (campus["assetCount"] == 14, f"campus.assetCount == 14 (got {campus['assetCount']})"),
        (campus["linkCount"] == 14, f"campus.linkCount == 14 (got {campus['linkCount']})"),
        (campus["scenarioCount"] == 7, f"campus.scenarioCount == 7 (got {campus['scenarioCount']})"),
        (len(assets) == 14, f"len(assets) == 14 (got {len(assets)})"),
        ({a["category"] for a in assets} == EXPECTED_CATEGORIES, "all 10 asset categories present"),
        (all(a["provenance"] == "SIMULATED" and a["unitSystem"] == "SI" for a in assets), "assets SIMULATED + SI"),
        (asset_by_id["bld-science"]["name"] == "Curie Science & Mathematics Complex", "bld-science ID preserved + renamed"),
        ("bld-sports-center" in asset_by_id and asset_by_id["bld-sports-center"]["category"] == "RECREATION", "bld-sports-center RECREATION present"),
        (bess["asset"]["energyCapacityKwh"] == 2000, "bess capacity == 2000 kWh"),
        (len(bess["inboundLinks"]) == 1 and len(bess["outboundLinks"]) == 2, "bess links 1 in / 2 out"),
        (len(links) == 14 and all(lnk["provenance"] == "SIMULATED" for lnk in links), "14 SIMULATED links"),
        (len(scenarios) == 7 and all(s["provenance"] == "SIMULATED" for s in scenarios), "7 SIMULATED scenarios"),
        (sys_status["overallStatus"] == "UP", f"overallStatus == UP (got {sys_status['overallStatus']})"),
        (caps["requiresPaidLlm"] is False, "ai-engine requiresPaidLlm is False"),
        (len(all_zones) == 20, f"len(lighting_zones) == 20 (got {len(all_zones)})"),
        (len(slice_zones) == 4, f"len(vertical_slice_zones) == 4 (got {len(slice_zones)})"),
        (sim_light["buildingRatedLoadKw"] == 850.0, f"eng rated == 850.0 kW (got {sim_light['buildingRatedLoadKw']})"),
        (sim_light["buildingNonLightingRatedKw"] == 697.0, f"eng base rated == 697.0 kW (got {sim_light['buildingNonLightingRatedKw']})"),
        (sim_light["buildingLightingDoubleCountErrorKw"] == 0.0, f"eng double-count drift == 0.0 kW (got {sim_light['buildingLightingDoubleCountErrorKw']})"),
        (campus_sim["schemaVersion"] == "1.5.0", f"campus_sim.schemaVersion == 1.5.0 (got {campus_sim['schemaVersion']})"),
        (campus_sim["campusRatedNonCoincidentKw"] == 4975.44, f"campus rated non-coincident == 4975.44 kW (got {campus_sim['campusRatedNonCoincidentKw']})"),
        (campus_sim["gridImportCapacityKw"] == 5000.0, f"grid capacity == 5000.0 kW (got {campus_sim['gridImportCapacityKw']})"),
        (campus_sim["campusDoubleCountErrorKw"] == 0.0, f"campus double-count drift == 0.0 kW (got {campus_sim['campusDoubleCountErrorKw']})"),
        (len(campus_sim["buildings"]) == 8 and "bld-sports-center" in bld_ids, f"8 buildings incl. bld-sports-center (got {len(campus_sim['buildings'])})"),
        (len(campus_sim["energyAssets"]) == 6, f"6 energyAssets (got {len(campus_sim['energyAssets'])})"),
        (len(campus_sim["zones"]) == 20, f"20 campus_sim zones (got {len(campus_sim['zones'])})"),
        (isinstance(campus_sim.get("evSimulation"), dict), "campus_sim.evSimulation present"),
        (bodies["/api/v1/simulation/ev"]["totalPorts"] == 26, f"ev totalPorts == 26 (got {bodies['/api/v1/simulation/ev']['totalPorts']})"),
        (bodies["/api/v1/simulation/ev"]["evEnergyBalanceErrorKw"] == 0.0, f"ev balance drift == 0.0 kW (got {bodies['/api/v1/simulation/ev']['evEnergyBalanceErrorKw']})"),
    ]
    for ok, msg in checks:
        print(f"  [{'PASS' if ok else 'FAIL'}] assert {msg}")
        if not ok:
            errors.append(f"Assertion failed: {msg}")

    if errors:
        print("\nLive contract validation errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("\nAll active Phase 1 + Phase 2 + Phase 3A (V5 / OpenAPI 1.5.0) live contract checks and domain assertions PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
