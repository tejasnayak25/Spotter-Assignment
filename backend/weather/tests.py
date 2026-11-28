from datetime import datetime, timezone
import pytest

from weather.client import CM_TO_INCHES, OpenMeteoClient, grid_key


def test_grid_key_rounding():
    assert grid_key(37.7749, -122.4194) == (37.75, -122.5)


def test_open_meteo_parse_converts_snowfall_cm_to_inches():
    raw = {
        'hourly': {
            'time': ['2026-11-28T08:00', '2026-11-28T09:00'],
            'wind_speed_10m': [15.0, 42.0],
            'rain': [0.0, 0.25],
            'snowfall': [2.54, 5.08],
            'temperature_2m': [34.0, 30.0],
        }
    }
    parsed = OpenMeteoClient._parse_location(raw)
    assert parsed.timestamps[0] == datetime(2026, 11, 28, 8, 0, tzinfo=timezone.utc)
    assert parsed.snow_in_hr[0] == pytest.approx(1.0, abs=0.001)
    assert parsed.snow_in_hr[1] == pytest.approx(2.0, abs=0.001)
    assert parsed.wind_mph == [15.0, 42.0]
    assert parsed.rain_in_hr == [0.0, 0.25]


def test_open_meteo_client_uses_cache_on_repeat(monkeypatch):
    client = OpenMeteoClient(ttl_seconds=600)
    calls = 0

    def fake_fetch_all(missing):
        nonlocal calls
        calls += 1
        return {
            k: OpenMeteoClient._parse_location(
                {
                    'hourly': {
                        'time': ['2026-11-28T08:00'],
                        'wind_speed_10m': [10.0],
                        'rain': [0.0],
                        'snowfall': [0.0],
                        'temperature_2m': [55.0],
                    }
                }
            )
            for k in missing
        }

    monkeypatch.setattr(client, '_fetch_all_missing', fake_fetch_all)

    coords = [(37.7749, -122.4194), (37.7801, -122.4122)]  # Same 0.1-deg grid
    res1 = client.fetch_forecasts(coords)
    res2 = client.fetch_forecasts(coords)

    assert calls == 1
    assert len(res1) == 1
    assert res1 == res2


def test_met_no_parser_converts_units():
    raw = {
        'properties': {
            'timeseries': [
                {
                    'time': '2026-11-28T17:00:00Z',
                    'data': {
                        'instant': {'details': {'wind_speed': 10.0, 'air_temperature': 10.0}},
                        'next_1_hours': {
                            'summary': {'symbol_code': 'rain'},
                            'details': {'precipitation_amount': 2.54},
                        },
                    },
                }
            ]
        }
    }
    parsed = OpenMeteoClient._parse_met_no_location(raw)
    assert parsed.wind_mph[0] == pytest.approx(22.37, abs=0.05)
    assert parsed.temp_f[0] == pytest.approx(50.0, abs=0.1)
    assert parsed.rain_in_hr[0] == pytest.approx(0.1, abs=0.005)
    assert parsed.snow_in_hr[0] == 0.0
