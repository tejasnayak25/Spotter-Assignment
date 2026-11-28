from dataclasses import dataclass
from enum import IntEnum


class RiskLevel(IntEnum):
    """Numeric severity ordering for weather risk levels."""

    LOW = 1
    MODERATE = 2
    HIGH = 3
    SEVERE = 4
    NO_TRAVEL = 5

    @property
    def slug(self) -> str:
        return {
            RiskLevel.LOW: 'low',
            RiskLevel.MODERATE: 'moderate',
            RiskLevel.HIGH: 'high',
            RiskLevel.SEVERE: 'severe',
            RiskLevel.NO_TRAVEL: 'no_travel',
        }[self]

    @property
    def label(self) -> str:
        return {
            RiskLevel.LOW: 'Low',
            RiskLevel.MODERATE: 'Moderate',
            RiskLevel.HIGH: 'High',
            RiskLevel.SEVERE: 'Severe',
            RiskLevel.NO_TRAVEL: 'No Travel',
        }[self]


@dataclass(frozen=True)
class RiskClassification:
    """Detailed risk classification for a single checkpoint."""

    level: RiskLevel
    wind_risk: RiskLevel
    rain_risk: RiskLevel
    snow_risk: RiskLevel
    primary_hazard: str
    reason: str


def classify_wind_risk(wind_mph: float, load_weight_lbs: float) -> tuple[RiskLevel, str]:
    """
    Classify wind speed (mph) with truck load-weight overrides.

    Base thresholds:
      < 25       -> Low
      25 - <35   -> Moderate
      35 - <45   -> High
      45 - <55   -> Severe
      >= 55      -> No Travel

    Load overrides:
      >= 55 mph                      -> No Travel (any load)
      45 - <55 mph & load > 30,000   -> No Travel
      35 - <45 mph & load > 40,000   -> Severe
    """
    if wind_mph >= 55:
        return RiskLevel.NO_TRAVEL, f'Extreme wind ({wind_mph:.1f} mph >= 55 mph)'

    if wind_mph >= 45:
        if load_weight_lbs > 30000:
            return (
                RiskLevel.NO_TRAVEL,
                f'High wind ({wind_mph:.1f} mph) with load > 30,000 lb',
            )
        return RiskLevel.SEVERE, f'Severe wind ({wind_mph:.1f} mph)'

    if wind_mph >= 35:
        if load_weight_lbs > 40000:
            return (
                RiskLevel.SEVERE,
                f'Strong wind ({wind_mph:.1f} mph) with heavy load > 40,000 lb',
            )
        return RiskLevel.HIGH, f'High wind ({wind_mph:.1f} mph)'

    if wind_mph >= 25:
        return RiskLevel.MODERATE, f'Moderate wind ({wind_mph:.1f} mph)'

    return RiskLevel.LOW, 'Calm wind'


def classify_rain_risk(rain_in_hr: float) -> tuple[RiskLevel, str]:
    """
    Classify rainfall intensity (inches/hour) using deterministic half-open bounds:
      < 0.10        -> Low
      0.10 - <0.25  -> Moderate
      0.25 - <0.50  -> High
      0.50 - <=1.00 -> Severe
      > 1.00        -> No Travel
    """
    if rain_in_hr > 1.00:
        return RiskLevel.NO_TRAVEL, f'Extreme rainfall ({rain_in_hr:.2f} in/hr)'
    if rain_in_hr >= 0.50:
        return RiskLevel.SEVERE, f'Severe rainfall ({rain_in_hr:.2f} in/hr)'
    if rain_in_hr >= 0.25:
        return RiskLevel.HIGH, f'Heavy rainfall ({rain_in_hr:.2f} in/hr)'
    if rain_in_hr >= 0.10:
        return RiskLevel.MODERATE, f'Moderate rainfall ({rain_in_hr:.2f} in/hr)'
    return RiskLevel.LOW, 'Light/no rain'


def classify_snow_risk(snow_in_hr: float) -> tuple[RiskLevel, str]:
    """
    Classify snowfall intensity (inches/hour) using deterministic half-open bounds:
      < 0.5       -> Low
      0.5 - <1.0  -> Moderate
      1.0 - <2.0  -> High
      2.0 - <=3.0 -> Severe
      > 3.0       -> No Travel
    """
    if snow_in_hr > 3.0:
        return RiskLevel.NO_TRAVEL, f'Extreme snowfall ({snow_in_hr:.2f} in/hr)'
    if snow_in_hr >= 2.0:
        return RiskLevel.SEVERE, f'Severe snowfall ({snow_in_hr:.2f} in/hr)'
    if snow_in_hr >= 1.0:
        return RiskLevel.HIGH, f'Heavy snowfall ({snow_in_hr:.2f} in/hr)'
    if snow_in_hr >= 0.5:
        return RiskLevel.MODERATE, f'Moderate snowfall ({snow_in_hr:.2f} in/hr)'
    return RiskLevel.LOW, 'Light/no snow'


def classify_checkpoint_risk(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lbs: float,
) -> RiskClassification:
    """Evaluate wind, rain, and snow independently and return the highest risk."""
    wind_level, wind_reason = classify_wind_risk(wind_mph, load_weight_lbs)
    rain_level, rain_reason = classify_rain_risk(rain_in_hr)
    snow_level, snow_reason = classify_snow_risk(snow_in_hr)

    candidates = [
        (wind_level, 'wind', wind_reason),
        (rain_level, 'rain', rain_reason),
        (snow_level, 'snow', snow_reason),
    ]
    top_level, primary_hazard, reason = max(candidates, key=lambda item: int(item[0]))

    if top_level == RiskLevel.LOW:
        primary_hazard = 'none'
        reason = 'Favorable driving conditions'

    return RiskClassification(
        level=top_level,
        wind_risk=wind_level,
        rain_risk=rain_level,
        snow_risk=snow_level,
        primary_hazard=primary_hazard,
        reason=reason,
    )
