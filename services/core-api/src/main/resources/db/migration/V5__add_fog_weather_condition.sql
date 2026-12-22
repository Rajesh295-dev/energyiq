-- EnergyIQ Forward-Only Migration V5: Add FOG weather condition (preserves V1-V4 untouched)
ALTER TABLE simulation_run DROP CONSTRAINT chk_simrun_weather;
ALTER TABLE simulation_run ADD CONSTRAINT chk_simrun_weather
    CHECK (weather_condition IN ('CLEAR', 'PARTLY_CLOUDY', 'OVERCAST', 'FOG', 'RAIN', 'SNOW'));
