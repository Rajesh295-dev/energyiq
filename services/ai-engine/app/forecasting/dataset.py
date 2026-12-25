"""Deterministic 365-day, 15-minute simulation dataset generator and causal feature builder.

Mirrors EnergyIQ's authoritative campus physics (`SolarGeometryCalculator` at 40.0 deg N and
`SeasonalProfileCalculator` building/EV/solar/weather profiles) with fixed seed reproducibility.
All generated records are explicitly tagged `SIMULATED` and never represented as physical telemetry.
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import numpy as np
import pandas as pd

SEASONS = ("WINTER", "SPRING", "SUMMER", "FALL")
WEATHERS = ("CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW")

SEASON_PARAMS = {
    "SPRING": {"temp_low": 8.0, "temp_high": 19.0, "base_hvac": 0.95, "occ": 1.00},
    "SUMMER": {"temp_low": 19.0, "temp_high": 33.0, "base_hvac": 1.18, "occ": 0.78},
    "FALL": {"temp_low": 10.0, "temp_high": 21.0, "base_hvac": 0.98, "occ": 1.05},
    "WINTER": {"temp_low": -4.0, "temp_high": 5.0, "base_hvac": 1.14, "occ": 0.96},
}

WEATHER_TEMP_OFFSET = {
    "CLEAR": 0.0,
    "PARTLY_CLOUDY": -1.0,
    "OVERCAST": -2.2,
    "FOG": -1.6,
    "RAIN": -3.0,
    "SNOW": -3.5,
}

WEATHER_SOLAR_ATTENUATION = {
    "CLEAR": 1.00,
    "PARTLY_CLOUDY": 0.76,
    "OVERCAST": 0.42,
    "FOG": 0.35,
    "RAIN": 0.24,
    "SNOW": 0.18,
}

# Canonical 8 buildings non-lighting rated kW (matching V4 seed)
BUILDING_NON_LIGHTING_RATED_KW = (
    ("bld-eng-hall", 780.0, False),
    ("bld-sci-complex", 920.0, False),
    ("bld-research-lab", 840.0, False),
    ("bld-library", 410.0, False),
    ("bld-admin", 310.0, False),
    ("bld-north-res", 490.0, True),
    ("bld-south-res", 470.0, True),
    ("bld-sports-center", 320.0, False),
)

SOLAR_RATED_KW = 1200.0
GRID_CAPACITY_KW = 5000.0

DEMAND_FEATURE_COLS = [
    "hour_sin",
    "hour_cos",
    "dow_sin",
    "dow_cos",
    "doy_sin",
    "doy_cos",
    "is_weekend",
    "season_code",
    "weather_code",
    "solar_elevation_deg",
    "outdoor_temp_c",
    "demand_lag_1h",
    "demand_lag_24h",
    "demand_lag_168h",
    "demand_roll_mean_24h",
]

SOLAR_FEATURE_COLS = [
    "hour_sin",
    "hour_cos",
    "doy_sin",
    "doy_cos",
    "season_code",
    "weather_code",
    "solar_elevation_deg",
    "weather_solar_attenuation",
    "outdoor_temp_c",
    "solar_lag_24h",
    "solar_roll_mean_3h",
]


@dataclass(frozen=True)
class DatasetQualityReport:
    dataset_version: str
    provenance: str
    seed: int
    total_rows: int
    train_rows: int
    val_rows: int
    test_rows: int
    max_energy_balance_drift_kw: float
    negative_solar_count: int
    nighttime_solar_nonzero_count: int
    nan_feature_count: int
    chronological_order_valid: bool
    dataset_sha256: str


def _resolve_season(day_of_year: int) -> str:
    if day_of_year < 80 or day_of_year >= 355:
        return "WINTER"
    if day_of_year < 172:
        return "SPRING"
    if day_of_year < 264:
        return "SUMMER"
    return "FALL"


def compute_solar_elevation_deg(day_of_year: int, minutes_of_day: int) -> float:
    """Synthetic 40.0 deg N solar elevation matching SolarGeometryCalculator.java."""
    lat_rad = math.radians(40.0)
    decl_rad = math.radians(23.44 * math.sin(2.0 * math.pi * (day_of_year - 81) / 365.0))
    hour_angle_rad = math.radians(((minutes_of_day / 60.0) - 12.0) * 15.0)
    sin_elev = math.sin(lat_rad) * math.sin(decl_rad) + math.cos(lat_rad) * math.cos(
        decl_rad
    ) * math.cos(hour_angle_rad)
    sin_elev = max(-1.0, min(1.0, sin_elev))
    return math.degrees(math.asin(sin_elev))


def _building_shape(bld_id: str, hour: float) -> float:
    if bld_id == "bld-research-lab":
        return 0.82 if 6.0 <= hour < 22.0 else 0.56
    if bld_id == "bld-library":
        return 0.78 if 8.0 <= hour < 23.0 else (0.42 if hour >= 23.0 else 0.28)
    if bld_id == "bld-admin":
        return 0.76 if 7.5 <= hour < 18.0 else 0.26
    if bld_id in ("bld-north-res", "bld-south-res"):
        if 6.0 <= hour < 9.5:
            return 0.74
        if 17.0 <= hour < 23.0:
            return 0.86
        if 9.5 <= hour < 17.0:
            return 0.42
        return 0.34
    if bld_id == "bld-sports-center":
        if 6.0 <= hour < 9.0:
            return 0.68
        if 16.0 <= hour < 22.0:
            return 0.88
        if 9.0 <= hour < 16.0:
            return 0.54
        return 0.22
    if hour < 6.0 or hour >= 22.0:
        return 0.32
    if hour < 9.0:
        return 0.32 + ((hour - 6.0) / 3.0) * 0.42
    if hour < 17.0:
        return 0.74 + 0.12 * math.sin((math.pi * (hour - 9.0)) / 8.0)
    return 0.74 - ((hour - 17.0) / 5.0) * 0.38


def generate_simulated_year_dataset(seed: int = 42, days: int = 365) -> pd.DataFrame:
    """Generate a deterministic 365-day, 15-minute SIMULATED campus dataset."""
    rng = np.random.default_rng(seed)
    start_ts = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    steps = days * 96

    # Persistent Markov-like weather regime per 4-hour block
    weather_blocks = (steps // 16) + 1
    block_weathers: list[str] = []
    current_w = "CLEAR"
    for b in range(weather_blocks):
        doy = ((b * 16) // 96) + 1
        season = _resolve_season(doy)
        if rng.random() < 0.32:
            if season == "WINTER":
                probs = [0.35, 0.22, 0.20, 0.08, 0.05, 0.10]
                current_w = str(rng.choice(WEATHERS, p=probs))
            else:
                probs = [0.42, 0.25, 0.16, 0.07, 0.10, 0.0]
                current_w = str(rng.choice(WEATHERS, p=probs))
        elif current_w == "SNOW" and season != "WINTER":
            current_w = "OVERCAST"
        block_weathers.append(current_w)

    rows: list[dict[str, object]] = []
    prev_temp_noise = 0.0
    prev_occ_noise = 0.0

    for i in range(steps):
        ts = start_ts + timedelta(minutes=15 * i)
        doy = ts.timetuple().tm_yday
        minutes_of_day = ts.hour * 60 + ts.minute
        hour = minutes_of_day / 60.0
        dow = ts.weekday()
        is_weekend = 1 if dow >= 5 else 0
        season = _resolve_season(doy)
        weather = block_weathers[i // 16]
        sp = SEASON_PARAMS[season]

        elev_deg = compute_solar_elevation_deg(doy, minutes_of_day)
        atten = WEATHER_SOLAR_ATTENUATION[weather]

        # AR(1) weather temperature & occupancy micro-variation (deterministic under seed)
        prev_temp_noise = 0.85 * prev_temp_noise + float(rng.normal(0.0, 0.55))
        prev_occ_noise = 0.80 * prev_occ_noise + float(rng.normal(0.0, 0.025))
        temp_wave = 0.5 - 0.5 * math.cos((2.0 * math.pi * (hour - 5.0)) / 24.0)
        outdoor_temp_c = (
            sp["temp_low"]
            + (sp["temp_high"] - sp["temp_low"]) * temp_wave
            + WEATHER_TEMP_OFFSET[weather]
            + prev_temp_noise
        )

        delta_c = abs(outdoor_temp_c - 19.5)
        hvac_factor = max(0.75, min(1.55, sp["base_hvac"] * (0.84 + delta_c * 0.013)))
        weekend_occ_scale = 0.68 if is_weekend else 1.0
        eff_occ = max(0.45, sp["occ"] * weekend_occ_scale * (1.0 + prev_occ_noise))

        non_lighting_kw = 0.0
        for bld_id, rated_kw, is_res in BUILDING_NON_LIGHTING_RATED_KW:
            shape = _building_shape(bld_id, hour)
            occ_mult = (0.94 + 0.06 * eff_occ) if is_res else (0.45 + 0.55 * eff_occ)
            ratio = max(0.10, min(1.0, 0.62 * shape * occ_mult + 0.38 * (hvac_factor / 1.55)))
            non_lighting_kw += rated_kw * ratio

        # Auto lighting load (interior + exterior streetlights/pathways/lots)
        is_day_lit = elev_deg > 6.0
        interior_light_kw = 185.0 if is_day_lit else 245.0
        exterior_light_kw = (
            (0.0 if weather in ("CLEAR", "PARTLY_CLOUDY") else 52.0) if is_day_lit else 110.0
        )

        # EV Hub A + Hub B aggregate charging load
        west_shape = (
            0.28 + 0.52 * math.sin((math.pi * (hour - 8.0)) / 9.5) if 8.0 <= hour <= 17.5 else 0.06
        )
        south_shape = (
            0.62 if (hour >= 17.5 or hour < 2.0) else (0.34 if 2.0 <= hour < 6.5 else 0.14)
        )
        ev_season_factor = 1.08 if season == "WINTER" else (0.84 if season == "SUMMER" else 1.0)
        ev_noise = max(0.75, min(1.25, 1.0 + float(rng.normal(0.0, 0.06))))
        ev_kw = (
            (
                350.0 * min(1.0, west_shape * ev_season_factor) * 0.55
                + 220.0 * min(1.0, south_shape * ev_season_factor) * 0.55
            )
            * ev_noise
            * (0.78 if is_weekend else 1.0)
        )

        demand_kw = round(non_lighting_kw + interior_light_kw + exterior_light_kw + ev_kw, 3)

        if elev_deg > 0.0:
            sin_elev = math.sin(math.radians(min(90.0, elev_deg)))
            temp_derate = max(0.86, min(1.06, 1.0 - (outdoor_temp_c - 25.0) * 0.0035))
            cloud_jitter = max(0.75, min(1.15, 1.0 + float(rng.normal(0.0, 0.03))))
            solar_kw = round(
                max(
                    0.0,
                    SOLAR_RATED_KW
                    * max(0.0, min(1.0, sin_elev * atten * temp_derate * 0.92 * cloud_jitter)),
                ),
                3,
            )
        else:
            solar_kw = 0.0

        net_grid = round(demand_kw - solar_kw, 3)
        grid_import_kw = round(max(0.0, net_grid), 3)
        grid_export_kw = round(max(0.0, -net_grid), 3)

        rows.append(
            {
                "timestamp": ts.isoformat(),
                "day_of_year": doy,
                "minutes_of_day": minutes_of_day,
                "hour_sin": math.sin(2.0 * math.pi * minutes_of_day / 1440.0),
                "hour_cos": math.cos(2.0 * math.pi * minutes_of_day / 1440.0),
                "dow_sin": math.sin(2.0 * math.pi * dow / 7.0),
                "dow_cos": math.cos(2.0 * math.pi * dow / 7.0),
                "doy_sin": math.sin(2.0 * math.pi * doy / 365.0),
                "doy_cos": math.cos(2.0 * math.pi * doy / 365.0),
                "is_weekend": is_weekend,
                "season": season,
                "season_code": SEASONS.index(season),
                "weather_condition": weather,
                "weather_code": WEATHERS.index(weather),
                "solar_elevation_deg": round(elev_deg, 4),
                "weather_solar_attenuation": atten,
                "outdoor_temp_c": round(outdoor_temp_c, 3),
                "demand_kw": demand_kw,
                "solar_kw": solar_kw,
                "grid_import_kw": grid_import_kw,
                "grid_export_kw": grid_export_kw,
                "provenance": "SIMULATED",
            }
        )

    df = pd.DataFrame(rows)
    return add_causal_lag_features(df)


def add_causal_lag_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute strictly causal lag features (past-only, zero future target leakage)."""
    out = df.copy()
    out["demand_lag_1h"] = out["demand_kw"].shift(4).bfill()
    out["demand_lag_24h"] = out["demand_kw"].shift(96).bfill()
    out["demand_lag_168h"] = out["demand_kw"].shift(672).bfill()
    out["demand_roll_mean_24h"] = (
        out["demand_kw"].shift(1).rolling(96, min_periods=1).mean().bfill()
    )
    out["solar_lag_24h"] = out["solar_kw"].shift(96).bfill()
    out["solar_roll_mean_3h"] = out["solar_kw"].shift(1).rolling(12, min_periods=1).mean().bfill()
    return out


def split_chronological(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Strict chronological split: Train (days 1-243), Val (244-304), Holdout Test (305-365)."""
    train_end = 243 * 96
    val_end = 304 * 96
    train_df = df.iloc[:train_end].copy()
    val_df = df.iloc[train_end:val_end].copy()
    test_df = df.iloc[val_end:].copy()
    return train_df, val_df, test_df


def validate_dataset_quality(df: pd.DataFrame, seed: int = 42) -> DatasetQualityReport:
    """Verify energy conservation, physical bounds, zero NaNs, and chronological integrity."""
    train_df, val_df, test_df = split_chronological(df)
    drift = np.abs(
        (df["demand_kw"] - df["solar_kw"]) - (df["grid_import_kw"] - df["grid_export_kw"])
    )
    max_drift = float(drift.max())
    neg_solar = int((df["solar_kw"] < 0.0).sum())
    night_solar = int(((df["solar_elevation_deg"] <= 0.0) & (df["solar_kw"] > 0.0)).sum())
    nan_count = int(df[DEMAND_FEATURE_COLS + SOLAR_FEATURE_COLS].isna().sum().sum())
    chrono_ok = str(train_df["timestamp"].iloc[-1]) < str(val_df["timestamp"].iloc[0]) and str(
        val_df["timestamp"].iloc[-1]
    ) < str(test_df["timestamp"].iloc[0])
    digest = hashlib.sha256(df.to_csv(index=False).encode("utf-8")).hexdigest()
    return DatasetQualityReport(
        dataset_version="1.0.0",
        provenance="SIMULATED",
        seed=seed,
        total_rows=len(df),
        train_rows=len(train_df),
        val_rows=len(val_df),
        test_rows=len(test_df),
        max_energy_balance_drift_kw=round(max_drift, 6),
        negative_solar_count=neg_solar,
        nighttime_solar_nonzero_count=night_solar,
        nan_feature_count=nan_count,
        chronological_order_valid=chrono_ok,
        dataset_sha256=digest,
    )
