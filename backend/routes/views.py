from datetime import datetime, timedelta, timezone
from django.conf import settings
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from recommendations.engine import (
    CheckpointRiskSample,
    RouteCandidate,
    calculate_route_metrics,
    recommend_routes,
)
from risk.engine import classify_checkpoint_risk
from routes.checkpoints import generate_checkpoints
from routes.eta import match_forecast_hour_index
from routes.providers import ProviderError, fetch_route_alternatives, geocode_place
from routes.serializers import AnalyzeRoutesRequestSerializer
from weather.client import WeatherProviderError, grid_key, weather_client

METERS_TO_MILES = 0.000621371


@api_view(['GET'])
def health_check(request):
    """Return service health status without exposing secret credentials."""
    return Response(
        {
            'status': 'ok',
            'service': 'spotter-weather-routing',
            'mapbox_configured': bool(settings.MAPBOX_ACCESS_TOKEN),
        }
    )


@api_view(['GET'])
def geocode(request):
    """Proxy place autocomplete to Mapbox Geocoding without exposing API keys."""
    query = request.query_params.get('q', '')
    try:
        suggestions = geocode_place(query)
    except ProviderError as exc:
        return Response({'detail': exc.message}, status=exc.status_code)

    return Response(
        {
            'results': [
                {
                    'id': s.id,
                    'label': s.label,
                    'lat': s.latitude,
                    'lng': s.longitude,
                }
                for s in suggestions
            ]
        }
    )


def _floor_hour_utc(dt: datetime) -> datetime:
    dt_utc = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return dt_utc.replace(minute=0, second=0, microsecond=0)


@api_view(['POST'])
def analyze_routes(request):
    """Run routing, checkpoint sampling, ETA weather evaluation, risk & recommendation."""
    serializer = AnalyzeRoutesRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    origin = data['origin']
    destination = data['destination']
    departure_time: datetime = data['departure_time']
    dep_utc = (
        departure_time.replace(tzinfo=timezone.utc)
        if departure_time.tzinfo is None
        else departure_time.astimezone(timezone.utc)
    )
    load_weight_lbs: float = float(data['load_weight_lbs'])
    sampling_miles: int = int(data['sampling_interval_miles'])

    try:
        external_routes = fetch_route_alternatives(
            origin=(origin['lat'], origin['lng']),
            destination=(destination['lat'], destination['lng']),
        )
    except ProviderError as exc:
        return Response({'detail': exc.message}, status=exc.status_code)

    # Generate checkpoints for every returned route first so we can batch all weather calls
    route_checkpoints = []
    all_coords: list[tuple[float, float]] = []
    for ext in external_routes:
        cps, geom_miles = generate_checkpoints(
            coordinates=ext.coordinates,
            total_duration_seconds=ext.duration_seconds,
            sampling_interval_miles=sampling_miles,
            departure_time=dep_utc,
            segment_durations_seconds=ext.segment_durations_seconds,
        )
        route_checkpoints.append((ext, cps, geom_miles))
        for cp in cps:
            all_coords.append((cp.latitude, cp.longitude))

    try:
        forecasts_by_grid = weather_client.fetch_forecasts(all_coords)
    except WeatherProviderError as exc:
        return Response({'detail': exc.message}, status=exc.status_code)

    analyzed_routes_payload = []
    candidates: list[RouteCandidate] = []
    corridor_points_seen: set[tuple[float, float]] = set()
    corridor_grid_keys: list[tuple[float, float]] = []

    for ext, cps, geom_miles in route_checkpoints:
        total_miles = round(ext.distance_meters * METERS_TO_MILES, 2) or geom_miles
        risk_samples: list[CheckpointRiskSample] = []
        serialized_cps = []

        for cp in cps:
            g_key = grid_key(cp.latitude, cp.longitude)
            if g_key not in corridor_points_seen:
                corridor_points_seen.add(g_key)
                corridor_grid_keys.append(g_key)

            forecast = forecasts_by_grid.get(g_key)
            hour_idx = (
                match_forecast_hour_index(cp.estimated_arrival, forecast.timestamps)
                if forecast is not None
                else None
            )

            if forecast is not None and hour_idx is not None:
                wind = forecast.wind_mph[hour_idx]
                rain = forecast.rain_in_hr[hour_idx]
                snow = forecast.snow_in_hr[hour_idx]
                temp_f = forecast.temp_f[hour_idx]
                forecast_ts = forecast.timestamps[hour_idx].isoformat()
                classification = classify_checkpoint_risk(wind, rain, snow, load_weight_lbs)

                risk_samples.append(
                    CheckpointRiskSample(
                        distance_from_start_miles=cp.distance_from_start_miles,
                        risk_level=classification.level,
                    )
                )
                serialized_cps.append(
                    {
                        'index': cp.index,
                        'distance_from_start_miles': cp.distance_from_start_miles,
                        'lat': cp.latitude,
                        'lng': cp.longitude,
                        'estimated_arrival': cp.estimated_arrival.isoformat(),
                        'forecast_available': True,
                        'forecast_time': forecast_ts,
                        'weather': {
                            'wind_speed_mph': round(wind, 1),
                            'rain_in_hr': round(rain, 3),
                            'snow_in_hr': round(snow, 3),
                            'temperature_f': round(temp_f, 1),
                        },
                        'risk': {
                            'level': classification.level.slug,
                            'label': classification.level.label,
                            'severity': int(classification.level),
                            'primary_hazard': classification.primary_hazard,
                            'reason': classification.reason,
                        },
                    }
                )
            else:
                risk_samples.append(
                    CheckpointRiskSample(
                        distance_from_start_miles=cp.distance_from_start_miles,
                        risk_level=None,
                    )
                )
                serialized_cps.append(
                    {
                        'index': cp.index,
                        'distance_from_start_miles': cp.distance_from_start_miles,
                        'lat': cp.latitude,
                        'lng': cp.longitude,
                        'estimated_arrival': cp.estimated_arrival.isoformat(),
                        'forecast_available': False,
                        'forecast_time': None,
                        'weather': None,
                        'risk': None,
                    }
                )

        metrics = calculate_route_metrics(risk_samples, total_miles)
        candidates.append(
            RouteCandidate(
                id=ext.id,
                name=ext.name,
                distance_miles=total_miles,
                duration_seconds=ext.duration_seconds,
                metrics=metrics,
            )
        )
        eta = dep_utc + timedelta(seconds=ext.duration_seconds)
        analyzed_routes_payload.append(
            {
                'id': ext.id,
                'name': ext.name,
                'geometry': {
                    'type': 'LineString',
                    'coordinates': ext.coordinates,
                },
                'distance_miles': total_miles,
                'duration_seconds': round(ext.duration_seconds),
                'estimated_arrival': eta.isoformat(),
                'metrics': {
                    'low_miles': metrics.low_miles,
                    'moderate_miles': metrics.moderate_miles,
                    'high_miles': metrics.high_miles,
                    'severe_miles': metrics.severe_miles,
                    'no_travel_miles': metrics.no_travel_miles,
                    'unknown_miles': metrics.unknown_miles,
                    'average_risk': metrics.average_risk,
                },
                'checkpoints': serialized_cps,
            }
        )

    rec = recommend_routes(candidates)
    routes_by_id = {r['id']: r for r in analyzed_routes_payload}
    ordered_routes = [routes_by_id[rid] for rid in rec.ranked_route_ids if rid in routes_by_id]

    # Build 48-hour corridor matrix for the 0-48h slider
    slider_start = _floor_hour_utc(dep_utc)
    slider_hours = [slider_start + timedelta(hours=h) for h in range(49)]
    corridor_points = []
    for g_key in corridor_grid_keys:
        forecast = forecasts_by_grid.get(g_key)
        if forecast is None:
            continue
        ts_to_idx = {ts: i for i, ts in enumerate(forecast.timestamps)}
        severities: list[int] = []
        winds: list[float] = []
        for h_dt in slider_hours:
            idx = ts_to_idx.get(h_dt)
            if idx is None:
                severities.append(0)
                winds.append(0.0)
            else:
                cls = classify_checkpoint_risk(
                    forecast.wind_mph[idx],
                    forecast.rain_in_hr[idx],
                    forecast.snow_in_hr[idx],
                    load_weight_lbs,
                )
                severities.append(int(cls.level))
                winds.append(round(forecast.wind_mph[idx], 1))
        corridor_points.append(
            {
                'lat': g_key[0],
                'lng': g_key[1],
                'severities': severities,
                'wind_mph': winds,
            }
        )

    # Compute best departure window across +0h, +2h, +4h, +6h, +12h offsets
    best_window = None
    best_score: tuple[float, float, float] | None = None
    baseline_score: tuple[float, float, float] | None = None

    for offset_hrs in (0, 2, 4, 6, 12):
        shifted_dep = dep_utc + timedelta(hours=offset_hrs)
        offset_best: tuple[float, float, float] | None = None
        for ext, cps, geom_miles in route_checkpoints:
            total_miles = round(ext.distance_meters * METERS_TO_MILES, 2) or geom_miles
            samples: list[CheckpointRiskSample] = []
            all_covered = True
            for cp in cps:
                g_key = grid_key(cp.latitude, cp.longitude)
                forecast = forecasts_by_grid.get(g_key)
                shifted_arrival = cp.estimated_arrival + timedelta(hours=offset_hrs)
                h_idx = (
                    match_forecast_hour_index(shifted_arrival, forecast.timestamps)
                    if forecast is not None
                    else None
                )
                if forecast is None or h_idx is None:
                    all_covered = False
                    break
                cls = classify_checkpoint_risk(
                    forecast.wind_mph[h_idx],
                    forecast.rain_in_hr[h_idx],
                    forecast.snow_in_hr[h_idx],
                    load_weight_lbs,
                )
                samples.append(
                    CheckpointRiskSample(
                        distance_from_start_miles=cp.distance_from_start_miles,
                        risk_level=cls.level,
                    )
                )
            if not all_covered or not samples:
                continue
            m = calculate_route_metrics(samples, total_miles)
            score = (m.no_travel_miles, m.severe_miles, m.high_miles, m.average_risk)
            if offset_best is None or score < offset_best:
                offset_best = score

        if offset_best is None:
            continue
        if offset_hrs == 0:
            baseline_score = offset_best
        if best_score is None or offset_best < best_score:
            best_score = offset_best
            best_window = {
                'offset_hours': offset_hrs,
                'departure_time': shifted_dep.isoformat(),
                'no_travel_miles': offset_best[0],
                'severe_miles': offset_best[1],
                'high_miles': offset_best[2],
                'average_risk': offset_best[3],
            }

    departure_advice = None
    if best_window and baseline_score and best_window['offset_hours'] > 0:
        sev_saved = (baseline_score[0] + baseline_score[1]) - (
            best_window['no_travel_miles'] + best_window['severe_miles']
        )
        high_saved = baseline_score[2] - best_window['high_miles']
        if sev_saved >= 5 or high_saved >= 10 or (baseline_score[3] - best_window['average_risk']) >= 0.15:
            departure_advice = {
                'recommended_offset_hours': best_window['offset_hours'],
                'recommended_departure_time': best_window['departure_time'],
                'message': (
                    f"Delaying departure +{best_window['offset_hours']}h improves corridor safety "
                    f"(avg risk {baseline_score[3]:.2f} → {best_window['average_risk']:.2f})."
                ),
            }

    return Response(
        {
            'routes': ordered_routes,
            'recommended_route_id': rec.recommended_route_id,
            'has_safe_route': rec.has_safe_route,
            'recommendation_explanation': rec.explanation,
            'departure_advice': departure_advice,
            'departure_time': dep_utc.isoformat(),
            'corridor_forecast': {
                'hours': [h.isoformat() for h in slider_hours],
                'points': corridor_points,
            },
            'analysis_metadata': {
                'sampling_interval_miles': sampling_miles,
                'load_weight_lbs': load_weight_lbs,
                'routes_returned': len(ordered_routes),
                'unique_weather_grid_points': len(corridor_points),
            },
        }
    )
