import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
import threading
import time
from typing import Any, Sequence
import httpx

OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
CM_TO_INCHES = 1.0 / 2.54
CACHE_TTL_SECONDS = 1800  # 30 minutes
BATCH_SIZE = 50
MAX_RETRIES = 3


class WeatherProviderError(Exception):
    """Raised when the weather API fails or returns unusable data."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class LocationForecast:
    """Hourly weather time series for a single coordinate."""

    timestamps: list[datetime]
    wind_mph: list[float]
    rain_in_hr: list[float]
    snow_in_hr: list[float]
    temp_f: list[float]


def grid_key(lat: float, lng: float) -> tuple[float, float]:
    """Round coordinates to a 0.25-deg (~17 mi) grid matching NWP model resolution."""
    return (round(lat * 4.0) / 4.0, round(lng * 4.0) / 4.0)


class OpenMeteoClient:
    """Batched, async, grid-cached Open-Meteo forecast client."""

    def __init__(self, ttl_seconds: int = CACHE_TTL_SECONDS) -> None:
        self._ttl = ttl_seconds
        self._cache: dict[tuple[float, float], tuple[float, LocationForecast]] = {}
        self._lock = threading.Lock()

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()

    def _get_cached(self, key: tuple[float, float]) -> LocationForecast | None:
        now = time.monotonic()
        with self._lock:
            entry = self._cache.get(key)
            if entry is None:
                return None
            expires_at, forecast = entry
            if now > expires_at:
                del self._cache[key]
                return None
            return forecast

    def _set_cached(self, key: tuple[float, float], forecast: LocationForecast) -> None:
        with self._lock:
            self._cache[key] = (time.monotonic() + self._ttl, forecast)

    @staticmethod
    def _parse_location(raw: dict[str, Any]) -> LocationForecast:
        hourly = raw.get('hourly') or {}
        raw_times = hourly.get('time') or []
        timestamps = [
            datetime.fromisoformat(t).replace(tzinfo=timezone.utc) for t in raw_times
        ]
        winds = [float(v or 0.0) for v in (hourly.get('wind_speed_10m') or [])]
        rains = [float(v or 0.0) for v in (hourly.get('rain') or [])]
        snows_cm = [float(v or 0.0) for v in (hourly.get('snowfall') or [])]
        snows_in = [round(s * CM_TO_INCHES, 4) for s in snows_cm]
        temps = [float(v or 0.0) for v in (hourly.get('temperature_2m') or [])]

        return LocationForecast(
            timestamps=timestamps,
            wind_mph=winds,
            rain_in_hr=rains,
            snow_in_hr=snows_in,
            temp_f=temps,
        )

    async def _fetch_batch(
        self,
        client: httpx.AsyncClient,
        keys: list[tuple[float, float]],
    ) -> list[tuple[tuple[float, float], LocationForecast]]:
        params = {
            'latitude': ','.join(str(k[0]) for k in keys),
            'longitude': ','.join(str(k[1]) for k in keys),
            'hourly': 'wind_speed_10m,rain,snowfall,temperature_2m',
            'wind_speed_unit': 'mph',
            'precipitation_unit': 'inch',
            'temperature_unit': 'fahrenheit',
            'timezone': 'UTC',
            'forecast_days': '4',
        }
        payload = None
        for attempt in range(MAX_RETRIES):
            try:
                resp = await client.get(OPEN_METEO_URL, params=params)
                if resp.status_code == 429 and attempt < MAX_RETRIES - 1:
                    retry_after = float(resp.headers.get('Retry-After', 0) or 0)
                    await asyncio.sleep(max(retry_after, 1.0 * (2**attempt)))
                    continue
                resp.raise_for_status()
                payload = resp.json()
                break
            except httpx.TimeoutException as exc:
                if attempt < MAX_RETRIES - 1:
                    await asyncio.sleep(0.8 * (2**attempt))
                    continue
                raise WeatherProviderError('Weather API request timed out.', status_code=504) from exc
            except httpx.HTTPError as exc:
                status = getattr(getattr(exc, 'response', None), 'status_code', 502)
                if status == 429:
                    raise WeatherProviderError(
                        'Weather provider rate limit reached. Please wait a moment and try again.',
                        status_code=429,
                    ) from exc
                raise WeatherProviderError(f'Weather API error: {exc}', status_code=502) from exc

        if payload is None:
            raise WeatherProviderError('Weather API did not return a response.', status_code=502)

        items = payload if isinstance(payload, list) else [payload]
        if len(items) != len(keys):
            raise WeatherProviderError(
                'Weather API returned unexpected coordinate count.',
                status_code=502,
            )

        results: list[tuple[tuple[float, float], LocationForecast]] = []
        for key, item in zip(keys, items):
            forecast = self._parse_location(item)
            self._set_cached(key, forecast)
            results.append((key, forecast))
        return results

    async def _fetch_all_missing(
        self,
        missing_keys: list[tuple[float, float]],
    ) -> dict[tuple[float, float], LocationForecast]:
        batches = [
            missing_keys[i : i + BATCH_SIZE]
            for i in range(0, len(missing_keys), BATCH_SIZE)
        ]
        fetched: dict[tuple[float, float], LocationForecast] = {}
        async with httpx.AsyncClient(timeout=15.0) as client:
            for idx, batch in enumerate(batches):
                if idx > 0:
                    await asyncio.sleep(0.35)
                pairs = await self._fetch_batch(client, batch)
                for key, forecast in pairs:
                    fetched[key] = forecast
        return fetched

    def fetch_forecasts(
        self,
        coordinates: Sequence[tuple[float, float]],
    ) -> dict[tuple[float, float], LocationForecast]:
        """
        Fetch 4-day hourly forecasts for all (lat, lng) pairs, deduplicated by
        0.1-degree grid and cached in memory.
        """
        unique_keys = list(dict.fromkeys(grid_key(lat, lng) for lat, lng in coordinates))
        results: dict[tuple[float, float], LocationForecast] = {}
        missing: list[tuple[float, float]] = []

        for key in unique_keys:
            cached = self._get_cached(key)
            if cached is not None:
                results[key] = cached
            else:
                missing.append(key)

        if missing:
            fetched = asyncio.run(self._fetch_all_missing(missing))
            for key, forecast in fetched.items():
                self._set_cached(key, forecast)
                results[key] = forecast

        return results


weather_client = OpenMeteoClient()
