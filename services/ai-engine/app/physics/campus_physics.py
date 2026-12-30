"""Authoritative shared campus physics & tariff loader (SYS-01 Hybrid architecture).

Reads the versioned JSON contract (`contracts/data/campus-physics-v1.json` mirrored in `app/data/`)
and Java-exported 96-step deterministic profiles (`campus-deterministic-profiles-v1.json`).
Python remains completely stateless with zero database credentials and zero duplicated
building/HVAC/lighting formulas.
"""

from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
PHYSICS_PATH = DATA_DIR / "campus-physics-v1.json"
PROFILES_PATH = DATA_DIR / "campus-deterministic-profiles-v1.json"


@lru_cache(maxsize=1)
def load_physics_contract() -> dict[str, Any]:
    return json.loads(PHYSICS_PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_deterministic_profiles() -> dict[str, Any]:
    return json.loads(PROFILES_PATH.read_text(encoding="utf-8"))


def compute_solar_position(day_of_year: int, time_of_day_minutes: int) -> tuple[float, float]:
    """Matches `SolarGeometryCalculator.compute` at canonical 40.0 deg N local solar time."""
    cfg = load_physics_contract()
    lat_deg = float(cfg["latitudeDeg"])
    lat_rad = math.radians(lat_deg)
    decl_deg = 23.44 * math.sin(2.0 * math.pi * (day_of_year - 81) / 365.0)
    decl_rad = math.radians(decl_deg)

    hour_angle_deg = (time_of_day_minutes / 60.0 - 12.0) * 15.0
    hour_angle_rad = math.radians(hour_angle_deg)

    sin_elev = math.sin(lat_rad) * math.sin(decl_rad) + (
        math.cos(lat_rad) * math.cos(decl_rad) * math.cos(hour_angle_rad)
    )
    sin_elev = max(-1.0, min(1.0, sin_elev))
    elev_deg = math.degrees(math.asin(sin_elev))

    y = -math.cos(decl_rad) * math.sin(hour_angle_rad)
    x = math.sin(decl_rad) * math.cos(lat_rad) - (
        math.cos(decl_rad) * math.sin(lat_rad) * math.cos(hour_angle_rad)
    )
    azim_deg = math.degrees(math.atan2(y, x))
    if azim_deg < 0.0:
        azim_deg += 360.0

    return round(elev_deg, 2), round(azim_deg, 2)


def compute_outdoor_temp_c(season: str, weather: str, time_of_day_minutes: int) -> float:
    cfg = load_physics_contract()
    sp = cfg["seasons"][season]
    wp = cfg["weathers"][weather]
    hour = time_of_day_minutes / 60.0
    temp_wave = 0.5 - 0.5 * math.cos(2.0 * math.pi * ((hour - 5.0) / 24.0))
    return round(
        float(sp["tempLowC"])
        + (float(sp["tempHighC"]) - float(sp["tempLowC"])) * temp_wave
        + float(wp["tempOffsetC"]),
        2,
    )


def compute_solar_generation_kw(
    solar_elevation_deg: float,
    weather: str,
    outdoor_temp_c: float,
) -> float:
    if solar_elevation_deg <= 0.0:
        return 0.0
    cfg = load_physics_contract()
    rated = float(cfg["solarRatedKw"])
    atten = float(cfg["weathers"][weather]["solarAttenuation"])
    derate = float(cfg["solarDerateFactor"])
    t_ref = float(cfg["solarTempRefC"])
    t_coeff = float(cfg["solarTempCoeffPerC"])
    t_min = float(cfg["solarTempFactorMin"])
    t_max = float(cfg["solarTempFactorMax"])
    sin_elev = math.sin(math.radians(min(90.0, solar_elevation_deg)))
    temp_factor = max(t_min, min(t_max, 1.0 - (outdoor_temp_c - t_ref) * t_coeff))
    ratio = max(0.0, min(1.0, sin_elev * atten * temp_factor * derate))
    return round(rated * ratio, 3)


def tou_tariff_rate(
    hour: int,
    season: str = "SPRING",
    profile_id: str | None = None,
) -> float:
    cfg = load_physics_contract()
    pid = profile_id or str(cfg["defaultTariffProfileId"])
    tariff = cfg["tariffs"][pid]
    h = hour % 24
    if h in tariff["onPeakHours"]:
        base = float(tariff["onPeakUsdPerKwh"])
    elif h in tariff["midPeakHours"]:
        base = float(tariff["midPeakUsdPerKwh"])
    else:
        base = float(tariff["offPeakUsdPerKwh"])
    if tariff.get("applySeasonFactor", False):
        base *= float(cfg["seasons"][season]["tariffSeasonFactor"])
    return round(base, 3)


def get_tariff_metadata(profile_id: str | None = None) -> dict[str, Any]:
    cfg = load_physics_contract()
    pid = profile_id or str(cfg["defaultTariffProfileId"])
    t = cfg["tariffs"][pid]
    return {
        "profileId": pid,
        "classification": t["classification"],
        "isVerifiedUtilityTariff": bool(t.get("isVerifiedUtilityTariff", False)),
        "applySeasonFactor": bool(t.get("applySeasonFactor", False)),
        "offPeakUsdPerKwh": float(t["offPeakUsdPerKwh"]),
        "midPeakUsdPerKwh": float(t["midPeakUsdPerKwh"]),
        "onPeakUsdPerKwh": float(t["onPeakUsdPerKwh"]),
        "onPeakHours": list(t["onPeakHours"]),
        "modeledDemandChargeUsdPerKwDay": float(t["modeledDemandChargeUsdPerKwDay"]),
    }


def get_deterministic_profile(
    season: str,
    weather: str,
    horizon_hours: int,
    timestep_minutes: int,
    start_hour: int = 0,
) -> tuple[list[float], list[float]]:
    """Returns Java-authoritative (base_demand_kw, solar_kw) with zero duplicated math."""
    # Caller validates season/weather compatibility; fallback cleanly if SNOW outside WINTER.
    key = f"{season}_{weather}"
    profiles = load_deterministic_profiles()["profiles"]
    if key not in profiles:
        key = f"{season}_OVERCAST"
    entry = profiles[key]
    raw_base: list[float] = entry["baseDemandKw"]
    raw_solar: list[float] = entry["solarKw"]
    step_stride = 1 if timestep_minutes == 15 else 4
    start_idx = (start_hour % 24) * 4
    n_steps = horizon_hours * (60 // timestep_minutes)
    base_out = [float(raw_base[(start_idx + i * step_stride) % 96]) for i in range(n_steps)]
    solar_out = [float(raw_solar[(start_idx + i * step_stride) % 96]) for i in range(n_steps)]
    return base_out, solar_out
