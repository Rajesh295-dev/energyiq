package com.energyiq.core.ai;

import com.energyiq.core.simulation.SeasonalProfileCalculator.Season;
import com.energyiq.core.simulation.SeasonalProfileCalculator.WeatherCondition;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * Typed, Bean-Validated request DTOs for Core API's `/api/v1/ai/{forecast,anomalies,optimize}`
 * endpoints, mirroring `services/ai-engine` Pydantic schemas and `contracts/openapi/core-api-v1.yaml`.
 */
public final class AiIntelligenceDtos {
    private AiIntelligenceDtos() {}

    public enum ForecastTarget {
        DEMAND,
        SOLAR
    }

    @JsonInclude(Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = false)
    public record ForecastRequestDto(
            @NotNull(message = "target is required (DEMAND or SOLAR).")
            ForecastTarget target,
            @Min(value = 1, message = "horizonHours must be between 1 and 48.")
            @Max(value = 48, message = "horizonHours must be between 1 and 48.")
            Integer horizonHours,
            Integer timestepMinutes,
            @NotNull(message = "season is required.")
            Season season,
            @NotNull(message = "weatherCondition is required.")
            WeatherCondition weatherCondition,
            @NotNull(message = "startTimestamp is required.")
            OffsetDateTime startTimestamp,
            Double outdoorTempC,
            @Size(max = 672, message = "recentDemandKw cannot exceed 672 entries.")
            List<@NotNull @DecimalMin("0.0") Double> recentDemandKw
    ) {
        public ForecastRequestDto {
            horizonHours = horizonHours != null ? horizonHours : 24;
            timestepMinutes = timestepMinutes != null ? timestepMinutes : 60;
        }

        @AssertTrue(message = "timestepMinutes must be 15 or 60.")
        public boolean isTimestepValid() {
            return timestepMinutes != null && (timestepMinutes == 15 || timestepMinutes == 60);
        }
    }

    @JsonInclude(Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AnomalyObservationDto(
            @NotNull(message = "timestamp is required.")
            OffsetDateTime timestamp,
            @NotNull(message = "observedDemandKw is required.")
            @DecimalMin(value = "0.0", message = "observedDemandKw must be >= 0.")
            Double observedDemandKw,
            @NotNull(message = "season is required.")
            Season season,
            @NotNull(message = "weatherCondition is required.")
            WeatherCondition weatherCondition,
            @NotNull(message = "outdoorTempC is required.")
            Double outdoorTempC,
            @DecimalMin("0.0")
            Double lag1hDemandKw,
            @DecimalMin("0.0")
            Double lag24hDemandKw
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AnomalyRequestDto(
            @NotEmpty(message = "observations must contain 1 to 192 entries.")
            @Size(max = 192, message = "observations cannot exceed 192 entries.")
            List<@Valid @NotNull AnomalyObservationDto> observations
    ) {}

    @JsonInclude(Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = false)
    public record OptimizationRequestDto(
            @NotNull(message = "season is required.")
            Season season,
            @NotNull(message = "weatherCondition is required.")
            WeatherCondition weatherCondition,
            @DecimalMin(value = "10.0", message = "initialSocPct must be between 10 and 95.")
            @DecimalMax(value = "95.0", message = "initialSocPct must be between 10 and 95.")
            Double initialSocPct,
            @DecimalMin(value = "0.0", message = "evHubATargetKwh must be between 0 and 10000.")
            @DecimalMax(value = "10000.0", message = "evHubATargetKwh must be between 0 and 10000.")
            Double evHubATargetKwh,
            @DecimalMin(value = "0.0", message = "evHubBTargetKwh must be between 0 and 10000.")
            @DecimalMax(value = "10000.0", message = "evHubBTargetKwh must be between 0 and 10000.")
            Double evHubBTargetKwh,
            @DecimalMin(value = "500.0", message = "gridCapacityKw must be between 500 and 20000.")
            @DecimalMax(value = "20000.0", message = "gridCapacityKw must be between 500 and 20000.")
            Double gridCapacityKw,
            Integer horizonHours,
            Integer timestepMinutes,
            Boolean useMlForecast,
            OffsetDateTime startTimestamp,
            Double outdoorTempC,
            @Size(max = 672, message = "recentDemandKw cannot exceed 672 entries.")
            List<@NotNull @DecimalMin("0.0") Double> recentDemandKw,
            @Size(min = 6, max = 96, message = "baseDemandKw must contain 6 to 96 entries when provided.")
            List<@NotNull @DecimalMin("0.0") Double> baseDemandKw,
            @Size(min = 6, max = 96, message = "solarKw must contain 6 to 96 entries when provided.")
            List<@NotNull @DecimalMin("0.0") Double> solarKw
    ) {
        public OptimizationRequestDto {
            initialSocPct = initialSocPct != null ? initialSocPct : 50.0;
            evHubATargetKwh = evHubATargetKwh != null ? evHubATargetKwh : 1800.0;
            evHubBTargetKwh = evHubBTargetKwh != null ? evHubBTargetKwh : 1100.0;
            gridCapacityKw = gridCapacityKw != null ? gridCapacityKw : 5000.0;
            horizonHours = horizonHours != null ? horizonHours : 24;
            timestepMinutes = timestepMinutes != null ? timestepMinutes : 60;
            useMlForecast = useMlForecast != null ? useMlForecast : false;
        }

        @AssertTrue(message = "horizonHours must be 6 or 24.")
        public boolean isHorizonValid() {
            return horizonHours != null && (horizonHours == 6 || horizonHours == 24);
        }

        @AssertTrue(message = "timestepMinutes must be 15 or 60.")
        public boolean isTimestepValid() {
            return timestepMinutes != null && (timestepMinutes == 15 || timestepMinutes == 60);
        }
    }
}
