"""Cross-service parity tests against Java-exported golden fixtures (SYS-01 Hybrid)."""

from __future__ import annotations

import json
import pathlib

from app.physics.campus_physics import (
    compute_outdoor_temp_c,
    compute_solar_generation_kw,
    compute_solar_position,
    get_deterministic_profile,
    load_physics_contract,
    tou_tariff_rate,
)

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]


def test_python_physics_matches_java_golden_parity_fixture() -> None:
    parity = json.loads(
        (REPO_ROOT / "contracts" / "data" / "campus-physics-parity-v1.json").read_text(
            encoding="utf-8"
        )
    )
    tol = parity["tolerances"]
    cases = parity["cases"]
    assert len(cases) >= 100

    for c in cases:
        elev, azim = compute_solar_position(c["dayOfYear"], c["timeOfDayMinutes"])
        temp = compute_outdoor_temp_c(c["season"], c["weatherCondition"], c["timeOfDayMinutes"])
        solar_kw = compute_solar_generation_kw(elev, c["weatherCondition"], temp)
        tariff = tou_tariff_rate(c["timeOfDayMinutes"] // 60, c["season"], "tariff-campus-java-v1")
        assert abs(elev - c["solarElevationDeg"]) <= tol["solarElevationDeg"], c
        assert abs(azim - c["solarAzimuthDeg"]) <= tol["solarAzimuthDeg"], c
        assert abs(temp - c["outdoorTempC"]) <= tol["outdoorTempC"], c
        assert abs(solar_kw - c["solarGenerationKw"]) <= tol["solarGenerationKw"], c
        assert abs(tariff - c["activeTariffUsdPerKwh"]) <= tol["activeTariffUsdPerKwh"], c
        assert abs(c["energyBalanceDriftKw"]) <= tol["energyBalanceDriftKw"], c


def test_tariff_profiles_preserve_default_java_and_historical_spec007() -> None:
    cfg = load_physics_contract()
    assert cfg["defaultTariffProfileId"] == "tariff-campus-java-v1"
    # SUMMER 14:00: Java = 0.26 * 1.10 = 0.286; Historical spec-007 = 0.160
    assert tou_tariff_rate(14, "SUMMER", "tariff-campus-java-v1") == 0.286
    assert tou_tariff_rate(14, "SUMMER", "tariff-spec007-historical-v1") == 0.160
    assert tou_tariff_rate(17, "WINTER", "tariff-campus-java-v1") == 0.273
    assert tou_tariff_rate(17, "WINTER", "tariff-spec007-historical-v1") == 0.280

    base, solar = get_deterministic_profile("WINTER", "SNOW", 24, 60)
    assert len(base) == 24 and len(solar) == 24
    assert all(b > 0 for b in base)
    assert solar[0] == 0.0 and max(solar) > 0.0
