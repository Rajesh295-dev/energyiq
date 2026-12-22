# ADR-0005: Location-Aware, Session-Isolated Environment & Open-Meteo Weather Proxy

- **Status**: Accepted *(Phase 2D enhancement — additive on top of `V4` and `ADR-0004`)*
- **Date**: 2026-12-22
- **Applies to**: `services/core-api`, `apps/web`, `contracts/openapi/core-api-v1.yaml` (`1.3.0`)

## Context

EnergyIQ previously initialized all visitors to a shared persistent `Spring 12:00 CLEAR` database singleton (`phase2bc-full-campus`). Visitors needed automatic synchronization to their real local date/time, IANA timezone (DST-aware), hemisphere-appropriate season, solar geometry, and optional local weather — without cross-visitor state bleed, unnecessary permissions, paid APIs, or idle background simulation loops.

## Decision

1. **Zero-permission default sync (`POST /api/v1/simulation/campus/sync`)**: Automatically reads `Intl.DateTimeFormat().resolvedOptions().timeZone` in the browser and maps it via `LocationCatalog` to safe representative coordinates spanning Northern/Southern hemispheres. Optional low-accuracy browser geolocation (`navigator.geolocation`) and a 10-city selector are offered in the timeline popover. Precise coordinates are rounded to `0.1°` (~11 km) and never persisted or logged.
2. **Weather provider — Open-Meteo (free non-commercial tier, CC BY 4.0)**: Evaluated `https://api.open-meteo.com/v1/forecast` (`600`/min, `5,000`/hr, `10,000`/day free non-commercial limits; no API key required; public non-commercial portfolio demos permitted with visible `Weather data by Open-Meteo.com` CC BY 4.0 attribution). Implemented via Java 21's built-in `HttpClient` (`WeatherProxyService`) with `2.5s`/`3.5s` timeouts, bounded in-memory cache (`256` entries, `15m` TTL), zero new Maven/npm dependencies, and graceful `SIMULATED_FALLBACK`.
3. **Independent visitor sessions (`X-Session-Id`)**: Requests carrying a validated per-tab `X-Session-Id` (`sessionStorage`, never cross-tab shared) execute inside a bounded in-memory `ConcurrentHashMap` (`max 1024`, `2h` lazy TTL eviction). Legacy requests without `X-Session-Id` continue using the PostgreSQL `phase2bc-full-campus` singleton so `V1`–`V4` migrations and acceptance scripts remain 100% intact.
4. **Natural local clock progression**: Active tabs in `LIVE` mode check local minute changes every `30s` and re-sync only when the minute advances; manual edits switch the session into `EXPLORE` mode (`SIMULATED · EXPLORE`) with an explicit `Sync with My Environment` / `Return to Live Campus` reset. Zero idle server background threads.
5. **Hemisphere-aware solar & season math**: Added `SolarGeometryCalculator.computeAtLocation` (NOAA Equation of Time, DST-aware `ZoneId` offset, north-pointing Southern Hemisphere solar noon azimuth) and `SeasonalProfileCalculator.resolveSeasonForLocation` / `computeEnvironmentWithTemp` (decoupling `EXTERNAL` observed temperature inputs from `SIMULATED` energy consumption).

## Consequences

- Zero new dependencies, zero DB migration (`V1`–`V4` preserved), zero paid API requirements.
- Concurrent visitors never interfere with one another's time, season, city, weather, or lighting controls.
- Requires visible Open-Meteo CC BY 4.0 attribution when `weatherSource === "EXTERNAL_OPEN_METEO"`.
- Shared hosting IP pools (e.g., Vercel/Railway egress) share Open-Meteo rate limits; `15m` rounded-coordinate caching mitigates quota consumption.
- If EnergyIQ is ever commercialized, Open-Meteo's free tier must be replaced with a commercial license or alternative provider.
