import pytest

from risk.engine import (
    RiskLevel,
    classify_checkpoint_risk,
    classify_rain_risk,
    classify_snow_risk,
    classify_wind_risk,
)


@pytest.mark.parametrize(
    'wind_mph,expected',
    [
        (24.0, RiskLevel.LOW),
        (25.0, RiskLevel.MODERATE),
        (34.0, RiskLevel.MODERATE),
        (35.0, RiskLevel.HIGH),
        (44.0, RiskLevel.HIGH),
        (45.0, RiskLevel.SEVERE),
        (54.0, RiskLevel.SEVERE),
        (55.0, RiskLevel.NO_TRAVEL),
    ],
)
def test_wind_base_thresholds(wind_mph, expected):
    level, _ = classify_wind_risk(wind_mph, load_weight_lbs=20000)
    assert level == expected


def test_wind_load_overrides():
    # 46 mph: >30,000 -> No Travel; <=30,000 -> Severe
    assert classify_wind_risk(46.0, 31000)[0] == RiskLevel.NO_TRAVEL
    assert classify_wind_risk(46.0, 30000)[0] == RiskLevel.SEVERE

    # 40 mph: >40,000 -> Severe; <=40,000 -> High
    assert classify_wind_risk(40.0, 41000)[0] == RiskLevel.SEVERE
    assert classify_wind_risk(40.0, 40000)[0] == RiskLevel.HIGH

    # >= 55 mph: No Travel regardless of load
    assert classify_wind_risk(55.0, 0)[0] == RiskLevel.NO_TRAVEL


@pytest.mark.parametrize(
    'rain,expected',
    [
        (0.09, RiskLevel.LOW),
        (0.10, RiskLevel.MODERATE),
        (0.24, RiskLevel.MODERATE),
        (0.25, RiskLevel.HIGH),
        (0.49, RiskLevel.HIGH),
        (0.50, RiskLevel.SEVERE),
        (1.00, RiskLevel.SEVERE),
        (1.01, RiskLevel.NO_TRAVEL),
    ],
)
def test_rain_thresholds(rain, expected):
    assert classify_rain_risk(rain)[0] == expected


@pytest.mark.parametrize(
    'snow,expected',
    [
        (0.49, RiskLevel.LOW),
        (0.50, RiskLevel.MODERATE),
        (0.99, RiskLevel.MODERATE),
        (1.00, RiskLevel.HIGH),
        (1.99, RiskLevel.HIGH),
        (2.00, RiskLevel.SEVERE),
        (3.00, RiskLevel.SEVERE),
        (3.01, RiskLevel.NO_TRAVEL),
    ],
)
def test_snow_thresholds(snow, expected):
    assert classify_snow_risk(snow)[0] == expected


def test_combined_checkpoint_risk_takes_maximum():
    res = classify_checkpoint_risk(
        wind_mph=20.0,
        rain_in_hr=0.60,  # Severe
        snow_in_hr=0.50,  # Moderate
        load_weight_lbs=25000,
    )
    assert res.level == RiskLevel.SEVERE
    assert res.primary_hazard == 'rain'
    assert res.wind_risk == RiskLevel.LOW
    assert res.rain_risk == RiskLevel.SEVERE
    assert res.snow_risk == RiskLevel.MODERATE
