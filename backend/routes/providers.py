from dataclasses import dataclass
from typing import Any
from urllib.parse import quote
import httpx
from django.conf import settings


class ProviderError(Exception):
    """Raised when an external routing or geocoding provider fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class GeocodeSuggestion:
    id: str
    label: str
    latitude: float
    longitude: float


@dataclass(frozen=True)
class ExternalRoute:
    id: str
    name: str
    coordinates: list[list[float]]  # GeoJSON [lng, lat] pairs
    distance_meters: float
    duration_seconds: float
    segment_durations_seconds: list[float] | None


def _require_mapbox_token() -> str:
    token = getattr(settings, 'MAPBOX_ACCESS_TOKEN', '') or ''
    if not token:
        raise ProviderError(
            'MAPBOX_ACCESS_TOKEN is not configured on the server.',
            status_code=503,
        )
    return token


def geocode_place(query: str, limit: int = 5) -> list[GeocodeSuggestion]:
    """Search places via Mapbox Geocoding API."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return []

    token = _require_mapbox_token()
    url = f'https://api.mapbox.com/geocoding/v5/mapbox.places/{quote(cleaned)}.json'
    params = {
        'access_token': token,
        'autocomplete': 'true',
        'limit': str(limit),
        'types': 'place,locality,region,address,poi',
    }

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(url, params=params)
            resp.raise_for_status()
            payload: dict[str, Any] = resp.json()
    except httpx.TimeoutException as exc:
        raise ProviderError('Geocoding request timed out.', status_code=504) from exc
    except httpx.HTTPError as exc:
        raise ProviderError(f'Geocoding provider error: {exc}', status_code=502) from exc

    suggestions: list[GeocodeSuggestion] = []
    for feat in payload.get('features', []):
        center = feat.get('center')
        if not center or len(center) < 2:
            continue
        suggestions.append(
            GeocodeSuggestion(
                id=str(feat.get('id', '')),
                label=str(feat.get('place_name', '')),
                longitude=float(center[0]),
                latitude=float(center[1]),
            )
        )
    return suggestions


def fetch_route_alternatives(
    origin: tuple[float, float],
    destination: tuple[float, float],
) -> list[ExternalRoute]:
    """
    Fetch up to 3 route alternatives from Mapbox Directions API.
    origin and destination are (lat, lng) tuples.
    """
    token = _require_mapbox_token()
    orig_lat, orig_lng = origin
    dest_lat, dest_lng = destination

    url = (
        'https://api.mapbox.com/directions/v5/mapbox/driving/'
        f'{orig_lng},{orig_lat};{dest_lng},{dest_lat}'
    )
    params = {
        'access_token': token,
        'alternatives': 'true',
        'geometries': 'geojson',
        'overview': 'full',
        'annotations': 'duration',
        'steps': 'false',
    }

    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.get(url, params=params)
            resp.raise_for_status()
            payload: dict[str, Any] = resp.json()
    except httpx.TimeoutException as exc:
        raise ProviderError('Routing request timed out.', status_code=504) from exc
    except httpx.HTTPError as exc:
        raise ProviderError(f'Routing provider error: {exc}', status_code=502) from exc

    raw_routes = payload.get('routes', [])
    if not raw_routes:
        raise ProviderError(
            'No drivable routes found between the selected locations.',
            status_code=404,
        )

    routes: list[ExternalRoute] = []
    for idx, raw in enumerate(raw_routes[:3]):
        geom = raw.get('geometry') or {}
        coords = geom.get('coordinates') or []
        if len(coords) < 2:
            continue

        legs = raw.get('legs') or []
        summary = ''
        seg_durations: list[float] | None = None
        if legs:
            summary = str(legs[0].get('summary') or '').strip()
            ann = legs[0].get('annotation') or {}
            raw_durs = ann.get('duration')
            if isinstance(raw_durs, list) and len(raw_durs) == len(coords) - 1:
                seg_durations = [float(d) for d in raw_durs]

        name = f'Route {idx + 1}' + (f' ({summary})' if summary else '')
        routes.append(
            ExternalRoute(
                id=f'route_{idx + 1}',
                name=name,
                coordinates=[[float(c[0]), float(c[1])] for c in coords],
                distance_meters=float(raw.get('distance', 0.0)),
                duration_seconds=float(raw.get('duration', 0.0)),
                segment_durations_seconds=seg_durations,
            )
        )

    if not routes:
        raise ProviderError('Routing provider returned invalid route geometry.', status_code=502)

    return routes
