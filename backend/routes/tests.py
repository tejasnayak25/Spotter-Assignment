from datetime import datetime, timedelta, timezone
import pytest
from rest_framework.test import APIClient

from routes.checkpoints import generate_checkpoints, haversine_miles
from routes.eta import match_forecast_hour_index


@pytest.mark.django_db
def test_health_check():
    client = APIClient()
    response = client.get('/api/health/')
    assert response.status_code == 200
    data = response.json()
    assert data['status'] == 'ok'
    assert data['service'] == 'spotter-weather-routing'
    assert 'mapbox_configured' in data


def test_generate_checkpoints_intervals_and_destination():
    # Roughly ~69 miles per degree of latitude
    coords = [
        [-122.0, 37.0],
        [-122.0, 38.0],
        [-122.0, 39.0],
    ]
    dep = datetime(2026, 11, 28, 8, 0, tzinfo=timezone.utc)
    checkpoints, total_miles = generate_checkpoints(
        coordinates=coords,
        total_duration_seconds=7200,
        sampling_interval_miles=25,
        departure_time=dep,
    )

    assert total_miles == pytest.approx(
        haversine_miles(37.0, -122.0, 38.0, -122.0)
        + haversine_miles(38.0, -122.0, 39.0, -122.0),
        abs=0.1,
    )
    assert checkpoints[0].distance_from_start_miles == 0.0
    assert checkpoints[0].estimated_arrival == dep
    assert checkpoints[-1].distance_from_start_miles == total_miles
    assert checkpoints[-1].estimated_arrival == dep + timedelta(seconds=7200)
    # Check 25-mile increments
    assert [cp.distance_from_start_miles for cp in checkpoints[:-1]] == [
        0.0,
        25.0,
        50.0,
        75.0,
        100.0,
        125.0,
    ]


def test_generate_checkpoints_uses_segment_durations():
    coords = [
        [-122.0, 37.0],
        [-122.0, 38.0],  # Half distance, slow urban leg (3000s)
        [-122.0, 39.0],  # Half distance, fast highway leg (1000s)
    ]
    dep = datetime(2026, 11, 28, 8, 0, tzinfo=timezone.utc)
    checkpoints, _ = generate_checkpoints(
        coordinates=coords,
        total_duration_seconds=4000,
        sampling_interval_miles=200,  # Only origin + destination
        departure_time=dep,
        segment_durations_seconds=[3000, 1000],
    )
    assert len(checkpoints) == 2
    assert checkpoints[-1].estimated_arrival == dep + timedelta(seconds=4000)


def test_match_forecast_hour_index_handles_horizon():
    base = datetime(2026, 11, 28, 8, 0, tzinfo=timezone.utc)
    hours = [base + timedelta(hours=h) for h in range(48)]

    assert match_forecast_hour_index(base + timedelta(minutes=20), hours) == 0
    assert match_forecast_hour_index(base + timedelta(hours=5, minutes=40), hours) == 6
    # Outside 48h horizon -> None (never silently substitute departure weather)
    assert match_forecast_hour_index(base + timedelta(hours=55), hours) is None


@pytest.mark.django_db
def test_analyze_routes_endpoint_end_to_end(monkeypatch):
    from routes.providers import ExternalRoute
    from weather.client import LocationForecast, weather_client

    dep = datetime(2026, 11, 28, 8, 0, tzinfo=timezone.utc)
    hours = [dep + timedelta(hours=h) for h in range(49)]

    fake_routes = [
        ExternalRoute(
            id='route_1',
            name='Route 1 (I-5)',
            coordinates=[[-122.0, 37.0], [-121.4, 37.5], [-122.0, 38.0]],
            distance_meters=130000.0,
            duration_seconds=3600.0,
            segment_durations_seconds=[1800.0, 1800.0],
        ),
        ExternalRoute(
            id='route_2',
            name='Route 2 (US-101)',
            coordinates=[[-122.0, 37.0], [-122.6, 37.5], [-122.0, 38.0]],
            distance_meters=135000.0,
            duration_seconds=4200.0,
            segment_durations_seconds=[2100.0, 2100.0],
        ),
    ]

    def fake_fetch_routes(origin, destination):
        return fake_routes

    def fake_fetch_forecasts(coords):
        return {
            (round(lat, 1), round(lng, 1)): LocationForecast(
                timestamps=hours,
                # Route 1 eastern detour (-121.4) has 46 mph wind; Route 2 & endpoints are calm
                wind_mph=[46.0 if lng > -121.7 else 12.0 for _ in hours],
                rain_in_hr=[0.0 for _ in hours],
                snow_in_hr=[0.0 for _ in hours],
                temp_f=[52.0 for _ in hours],
            )
            for lat, lng in coords
        }

    monkeypatch.setattr('routes.views.fetch_route_alternatives', fake_fetch_routes)
    monkeypatch.setattr(weather_client, 'fetch_forecasts', fake_fetch_forecasts)

    client = APIClient()
    resp = client.post(
        '/api/routes/analyze/',
        {
            'origin': {'lat': 37.0, 'lng': -122.0, 'label': 'Origin'},
            'destination': {'lat': 38.0, 'lng': -122.0, 'label': 'Dest'},
            'departure_time': '2026-11-28T08:00:00Z',
            'load_weight_lbs': 35000,
            'sampling_interval_miles': 25,
        },
        format='json',
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body['routes']) == 2
    assert body['has_safe_route'] is True
    # Route 1 has 46 mph wind + 35,000 lb -> No Travel, so Route 2 wins!
    assert body['recommended_route_id'] == 'route_2'
    assert len(body['corridor_forecast']['hours']) == 49
    assert len(body['corridor_forecast']['points']) >= 2
