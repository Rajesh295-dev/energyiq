"""Trusted model artifact loader and Phase 4B inference service."""

from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Literal

import joblib
import numpy as np
from pydantic import BaseModel, Field

from app.core.metrics import (
    record_operation,
    track_active_operation,
    update_model_metrics,
)
from app.forecasting.dataset import SEASONS, WEATHERS
from app.forecasting.train import DEFAULT_MODELS_DIR, build_anomaly_features
from app.physics.campus_physics import (
    compute_solar_position,
    load_physics_contract,
)

SeasonType = Literal["SPRING", "SUMMER", "FALL", "WINTER"]
WeatherType = Literal["CLEAR", "PARTLY_CLOUDY", "OVERCAST", "FOG", "RAIN", "SNOW"]


class ForecastRequest(BaseModel):
    target: Literal["DEMAND", "SOLAR"]
    horizonHours: int = Field(ge=1, le=48, default=24)
    timestepMinutes: Literal[15, 60] = 60
    season: SeasonType
    weatherCondition: WeatherType
    startTimestamp: datetime
    outdoorTempC: float | None = None
    recentDemandKw: list[float] = Field(default_factory=list, max_length=672)


class ForecastPoint(BaseModel):
    timestamp: str
    valueKw: float = Field(ge=0.0)
    lowerKw: float = Field(ge=0.0)
    upperKw: float = Field(ge=0.0)
    baselineKw: float = Field(ge=0.0)


class ForecastResponse(BaseModel):
    schemaVersion: str = "1.0.0"
    provenance: Literal["PREDICTED"] = "PREDICTED"
    unitSystem: Literal["SI"] = "SI"
    kind: Literal["FORECAST_RESPONSE"] = "FORECAST_RESPONSE"
    target: Literal["DEMAND", "SOLAR"]
    modelVersion: str
    baselineReference: str
    horizonHours: int
    timestepMinutes: int
    generatedAt: str
    inferenceLatencyMs: float
    metrics: dict[str, float]
    points: list[ForecastPoint]


class AnomalyObservation(BaseModel):
    timestamp: datetime
    observedDemandKw: float = Field(ge=0.0)
    season: SeasonType
    weatherCondition: WeatherType
    outdoorTempC: float
    lag1hDemandKw: float | None = None
    lag24hDemandKw: float | None = None


class AnomalyRequest(BaseModel):
    observations: list[AnomalyObservation] = Field(min_length=1, max_length=192)


class AnomalyFinding(BaseModel):
    timestamp: str
    observedDemandKw: float
    expectedDemandKw: float
    residualKw: float
    anomalyScore: float
    isAnomaly: bool
    severity: Literal["NORMAL", "LOW", "MEDIUM", "HIGH"]
    explanation: str


class AnomalyResponse(BaseModel):
    schemaVersion: str = "1.0.0"
    provenance: Literal["PREDICTED"] = "PREDICTED"
    unitSystem: Literal["SI"] = "SI"
    kind: Literal["ANOMALY_RESPONSE"] = "ANOMALY_RESPONSE"
    modelVersion: str
    generatedAt: str
    inferenceLatencyMs: float
    anomalyCount: int
    findings: list[AnomalyFinding]


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class IntelligenceService:
    def __init__(self, models_dir: Path = DEFAULT_MODELS_DIR) -> None:
        self.models_dir = models_dir
        self.manifest: dict[str, object] = {}
        self.models: dict[str, object] = {}
        self.available = False
        self.load_error: str | None = None
        self._load_trusted_artifacts()

    def _load_trusted_artifacts(self) -> None:
        manifest_path = self.models_dir / "manifest.json"
        if not manifest_path.exists():
            self.load_error = "Model manifest not found."
            update_model_metrics(False)
            return
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            artifacts = manifest.get("artifacts", {})
            loaded: dict[str, object] = {}
            for fname, meta in artifacts.items():
                fpath = (self.models_dir / fname).resolve()
                if fpath.parent != self.models_dir.resolve() or not fpath.exists():
                    raise ValueError(f"Missing or invalid artifact path: {fname}")
                expected_hash = meta.get("sha256")
                if not expected_hash or _sha256_file(fpath) != expected_hash:
                    raise ValueError(f"SHA-256 verification failed for {fname}")
                loaded[fname.removesuffix(".joblib")] = joblib.load(fpath)
            self.manifest = manifest
            self.models = loaded
            self.available = True
            update_model_metrics(True, self.models_dir)
        except Exception as exc:
            self.available = False
            self.models = {}
            self.load_error = f"Artifact load failed: {type(exc).__name__}"
            update_model_metrics(False)

    def _ensure_available(self) -> None:
        if not self.available:
            raise RuntimeError(self.load_error or "Forecasting artifacts unavailable.")

    def _step_temp_c(
        self,
        season: SeasonType,
        weather: WeatherType,
        minutes_of_day: int,
        override_temp: float | None,
    ) -> float:
        if override_temp is not None:
            return override_temp
        cfg = load_physics_contract()
        sp = cfg["seasons"][season]
        hour = minutes_of_day / 60.0
        temp_wave = 0.5 - 0.5 * math.cos((2.0 * math.pi * (hour - 5.0)) / 24.0)
        return (
            float(sp["tempLowC"])
            + (float(sp["tempHighC"]) - float(sp["tempLowC"])) * temp_wave
            + float(cfg["weathers"][weather]["tempOffsetC"])
        )

    def forecast(self, req: ForecastRequest) -> ForecastResponse:
        op = "forecast_demand" if req.target == "DEMAND" else "forecast_solar"
        with track_active_operation(op):
            return self._forecast_impl(req, op)

    def _forecast_impl(self, req: ForecastRequest, op: str) -> ForecastResponse:
        self._ensure_available()
        started = time.perf_counter()

        steps = req.horizonHours * (60 // req.timestepMinutes)
        # Preserve simulated local timezone offset instead of silently converting to UTC (SYS-04).
        start_local = (
            req.startTimestamp
            if req.startTimestamp.tzinfo
            else req.startTimestamp.replace(tzinfo=UTC)
        )
        season_code = SEASONS.index(req.season)
        weather_code = WEATHERS.index(req.weatherCondition)
        atten = float(load_physics_contract()["weathers"][req.weatherCondition]["solarAttenuation"])

        steps_per_hour = 60 // req.timestepMinutes
        lag_1h_steps = steps_per_hour
        lag_24h_steps = 24 * steps_per_hour
        lag_168h_steps = 168 * steps_per_hour

        seed_demand = float(req.recentDemandKw[-1]) if req.recentDemandKw else 2150.0
        demand_history = (
            list(req.recentDemandKw) if req.recentDemandKw else [seed_demand] * lag_1h_steps
        )

        points: list[ForecastPoint] = []
        if req.target == "DEMAND":
            m_pt = self.models["demand_point"]
            m_lo = self.models["demand_p10"]
            m_hi = self.models["demand_p90"]
            eval_meta = self.manifest["demandEvaluation"]  # type: ignore[index]
            metrics = {
                "maeKw": float(eval_meta["histGradientBoosting"]["maeKw"]),
                "rmseKw": float(eval_meta["histGradientBoosting"]["rmseKw"]),
                "baselineMaeKw": float(eval_meta["seasonalNaive"]["maeKw"]),
                "baselineRmseKw": float(eval_meta["seasonalNaive"]["rmseKw"]),
                "intervalCoveragePct": float(eval_meta["p10p90CoveragePct"]),
            }
            baseline_ref = "Seasonal-Naive (t-24h)"
            demand_rows: list[list[float]] = []
            demand_pts: list[float] = []
            demand_meta: list[tuple[datetime, float]] = []

            for i in range(steps):
                ts = start_local + timedelta(minutes=req.timestepMinutes * i)
                doy = ts.timetuple().tm_yday
                mins = ts.hour * 60 + ts.minute
                dow = ts.weekday()
                elev, _ = compute_solar_position(doy, mins)
                temp_c = self._step_temp_c(
                    req.season, req.weatherCondition, mins, req.outdoorTempC if i == 0 else None
                )

                lag_1h = (
                    demand_history[-lag_1h_steps]
                    if len(demand_history) >= lag_1h_steps
                    else demand_history[-1]
                )
                lag_24h = (
                    demand_history[-lag_24h_steps]
                    if len(demand_history) >= lag_24h_steps
                    else seed_demand
                )
                lag_168h = (
                    demand_history[-lag_168h_steps]
                    if len(demand_history) >= lag_168h_steps
                    else seed_demand
                )
                roll_24h = float(np.mean(demand_history[-lag_24h_steps:]))

                row = [
                    math.sin(2.0 * math.pi * mins / 1440.0),
                    math.cos(2.0 * math.pi * mins / 1440.0),
                    math.sin(2.0 * math.pi * dow / 7.0),
                    math.cos(2.0 * math.pi * dow / 7.0),
                    math.sin(2.0 * math.pi * doy / 365.0),
                    math.cos(2.0 * math.pi * doy / 365.0),
                    1 if dow >= 5 else 0,
                    season_code,
                    weather_code,
                    elev,
                    temp_c,
                    lag_1h,
                    lag_24h,
                    lag_168h,
                    roll_24h,
                ]
                X = np.array([row], dtype=float)
                pt = max(0.0, float(m_pt.predict(X)[0]))  # type: ignore[attr-defined]
                demand_history.append(pt)
                demand_rows.append(row)
                demand_pts.append(pt)
                demand_meta.append((ts, lag_24h))

            # Batch P10/P90 quantile predictions (no feedback into demand_history).
            X_batch = np.array(demand_rows, dtype=float)
            lo_preds = m_lo.predict(X_batch)  # type: ignore[attr-defined]
            hi_preds = m_hi.predict(X_batch)  # type: ignore[attr-defined]
            for (ts, lag_24h), pt, raw_lo, raw_hi in zip(
                demand_meta, demand_pts, lo_preds, hi_preds, strict=True
            ):
                lo = min(max(0.0, float(raw_lo)), pt)
                hi = max(pt, float(raw_hi))
                points.append(
                    ForecastPoint(
                        timestamp=ts.isoformat(),
                        valueKw=round(pt, 2),
                        lowerKw=round(lo, 2),
                        upperKw=round(hi, 2),
                        baselineKw=round(max(0.0, lag_24h), 2),
                    )
                )
        else:
            m_pt = self.models["solar_point"]
            m_lo = self.models["solar_p10"]
            m_hi = self.models["solar_p90"]
            eval_meta = self.manifest["solarEvaluation"]  # type: ignore[index]
            metrics = {
                "maeKw": float(eval_meta["histGradientBoosting"]["maeKw"]),
                "rmseKw": float(eval_meta["histGradientBoosting"]["rmseKw"]),
                "baselineMaeKw": float(eval_meta["seasonalNaive"]["maeKw"]),
                "baselineRmseKw": float(eval_meta["seasonalNaive"]["rmseKw"]),
                "intervalCoveragePct": float(eval_meta["daytimeP10p90CoveragePct"]),
            }
            baseline_ref = "Clear-Sky / Persistence (t-24h)"
            solar_history = [0.0] * 12

            for i in range(steps):
                ts = start_local + timedelta(minutes=req.timestepMinutes * i)
                doy = ts.timetuple().tm_yday
                mins = ts.hour * 60 + ts.minute
                elev, _ = compute_solar_position(doy, mins)
                temp_c = self._step_temp_c(
                    req.season, req.weatherCondition, mins, req.outdoorTempC if i == 0 else None
                )

                lag_24h = (
                    max(0.0, 1200.0 * math.sin(math.radians(max(0.0, elev))) * atten * 0.90)
                    if elev > 0.0
                    else 0.0
                )
                roll_3h = float(np.mean(solar_history[-12:]))

                if elev <= 0.0:
                    pt = lo = hi = 0.0
                else:
                    X = np.array(
                        [
                            [
                                math.sin(2.0 * math.pi * mins / 1440.0),
                                math.cos(2.0 * math.pi * mins / 1440.0),
                                math.sin(2.0 * math.pi * doy / 365.0),
                                math.cos(2.0 * math.pi * doy / 365.0),
                                season_code,
                                weather_code,
                                elev,
                                atten,
                                temp_c,
                                lag_24h,
                                roll_3h,
                            ]
                        ],
                        dtype=float,
                    )
                    pt = max(0.0, float(m_pt.predict(X)[0]))  # type: ignore[attr-defined]
                    lo = max(0.0, min(pt, float(m_lo.predict(X)[0])))  # type: ignore[attr-defined]
                    hi = max(pt, float(m_hi.predict(X)[0]))  # type: ignore[attr-defined]
                solar_history.append(pt)
                points.append(
                    ForecastPoint(
                        timestamp=ts.isoformat(),
                        valueKw=round(pt, 2),
                        lowerKw=round(lo, 2),
                        upperKw=round(hi, 2),
                        baselineKw=round(lag_24h, 2),
                    )
                )

        elapsed_s = max(0.0, time.perf_counter() - started)
        latency_ms = round(elapsed_s * 1000.0, 2)
        record_operation(op, "success", elapsed_s)
        return ForecastResponse(
            target=req.target,
            modelVersion=str(self.manifest.get("modelVersion", "unknown")),
            baselineReference=baseline_ref,
            horizonHours=req.horizonHours,
            timestepMinutes=req.timestepMinutes,
            generatedAt=datetime.now(UTC).isoformat(),
            inferenceLatencyMs=latency_ms,
            metrics=metrics,
            points=points,
        )

    def detect_anomalies(self, req: AnomalyRequest) -> AnomalyResponse:
        with track_active_operation("anomalies"):
            return self._detect_anomalies_impl(req)

    def _detect_anomalies_impl(self, req: AnomalyRequest) -> AnomalyResponse:
        self._ensure_available()
        started = time.perf_counter()

        m_pt = self.models["demand_point"]
        iforest = self.models["anomaly_iforest"]
        residual_std = float(self.manifest.get("residualStdKw", 60.0))

        X_rows = []
        observed = []
        h_sin = []
        h_cos = []
        timestamps = []

        for obs in req.observations:
            ts = (
                obs.timestamp.astimezone(UTC)
                if obs.timestamp.tzinfo
                else obs.timestamp.replace(tzinfo=UTC)
            )
            doy = ts.timetuple().tm_yday
            mins = ts.hour * 60 + ts.minute
            dow = ts.weekday()
            elev, _ = compute_solar_position(doy, mins)
            hs = math.sin(2.0 * math.pi * mins / 1440.0)
            hc = math.cos(2.0 * math.pi * mins / 1440.0)
            lag_1h = obs.lag1hDemandKw if obs.lag1hDemandKw is not None else obs.observedDemandKw
            lag_24h = obs.lag24hDemandKw if obs.lag24hDemandKw is not None else obs.observedDemandKw

            X_rows.append(
                [
                    hs,
                    hc,
                    math.sin(2.0 * math.pi * dow / 7.0),
                    math.cos(2.0 * math.pi * dow / 7.0),
                    math.sin(2.0 * math.pi * doy / 365.0),
                    math.cos(2.0 * math.pi * doy / 365.0),
                    1 if dow >= 5 else 0,
                    SEASONS.index(obs.season),
                    WEATHERS.index(obs.weatherCondition),
                    elev,
                    obs.outdoorTempC,
                    lag_1h,
                    lag_24h,
                    lag_24h,
                    lag_24h,
                ]
            )
            observed.append(obs.observedDemandKw)
            h_sin.append(hs)
            h_cos.append(hc)
            timestamps.append(ts.isoformat())

        X_d = np.array(X_rows, dtype=float)
        obs_arr = np.array(observed, dtype=float)
        exp_arr = np.maximum(0.0, m_pt.predict(X_d))  # type: ignore[attr-defined]
        X_anom = build_anomaly_features(
            obs_arr, exp_arr, np.array(h_sin), np.array(h_cos), residual_std
        )

        raw_preds = iforest.predict(X_anom)  # type: ignore[attr-defined]
        scores = -iforest.score_samples(X_anom)  # type: ignore[attr-defined]

        findings: list[AnomalyFinding] = []
        anom_count = 0
        for i in range(len(observed)):
            res_kw = float(obs_arr[i] - exp_arr[i])
            z = abs(res_kw) / max(1.0, residual_std)
            is_anom = bool(raw_preds[i] == -1 and z >= 3.5)
            if is_anom:
                anom_count += 1
            if not is_anom:
                sev: Literal["NORMAL", "LOW", "MEDIUM", "HIGH"] = "NORMAL"
                expl = "Observed campus demand is within expected seasonal/weather bounds."
            elif z >= 6.0:
                sev = "HIGH"
                direction = "above" if res_kw > 0 else "below"
                expl = (
                    f"High-severity demand residual ({abs(res_kw):.1f} kW {direction} "
                    f"expected; z={z:.1f})."
                )
            elif z >= 4.5:
                sev = "MEDIUM"
                direction = "above" if res_kw > 0 else "below"
                expl = (
                    f"Moderate demand deviation ({abs(res_kw):.1f} kW {direction} "
                    f"expected; z={z:.1f})."
                )
            else:
                sev = "LOW"
                direction = "above" if res_kw > 0 else "below"
                expl = (
                    f"Mild demand outlier ({abs(res_kw):.1f} kW {direction} expected; z={z:.1f})."
                )

            findings.append(
                AnomalyFinding(
                    timestamp=timestamps[i],
                    observedDemandKw=round(float(obs_arr[i]), 2),
                    expectedDemandKw=round(float(exp_arr[i]), 2),
                    residualKw=round(res_kw, 2),
                    anomalyScore=round(float(scores[i]), 4),
                    isAnomaly=is_anom,
                    severity=sev,
                    explanation=expl,
                )
            )

        elapsed_s = max(0.0, time.perf_counter() - started)
        latency_ms = round(elapsed_s * 1000.0, 2)
        record_operation("anomalies", "success", elapsed_s)
        return AnomalyResponse(
            modelVersion=str(self.manifest.get("modelVersion", "unknown")),
            generatedAt=datetime.now(UTC).isoformat(),
            inferenceLatencyMs=latency_ms,
            anomalyCount=anom_count,
            findings=findings,
        )


@lru_cache(maxsize=1)
def get_intelligence_service() -> IntelligenceService:
    return IntelligenceService()
