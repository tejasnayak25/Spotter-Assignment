from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
import threading
import time
from typing import Any, Sequence
import httpx

OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
MET_NO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'
MET_NO_HEADERS = {'User-Agent': 'SpotterWeatherRouting/1.0 (https://github.com/spotter)'}
CM_TO_INCHES = 1.0 / 2.54
MM_TO_INCHES = 1.0 / 25.4
MPS_TO_MPH = 2.23694
CACHE_TTL_SECONDS = 1800  # 30 minutes
BATCH_SIZE = 50
MAX_RETRIES = 2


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
    """Batched, grid-cached Open-Meteo forecast client with bounded retries."""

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

    @staticmethod
    def _parse_met_no_location(raw: dict[str, Any]) -> LocationForecast:
        """Parse MET Norway Locationforecast 2.0 compact JSON into LocationForecast."""
        series = (raw.get('properties') or {}).get('timeseries') or []
        timestamps: list[datetime] = []
        winds: list[float] = []
        rains: list[float] = []
        snows: list[float] = []
        temps: list[float] = []

        for entry in series:
            raw_t = entry.get('time')
            if not raw_t:
                continue
            ts = datetime.fromisoformat(raw_t.replace('Z', '+00:00')).astimezone(timezone.utc)
            data = entry.get('data') or {}
            instant = (data.get('instant') or {}).get('details') or {}
            next_1h = data.get('next_1_hours') or {}
            next_6h = data.get('next_6_hours') or {}

            wind_mps = float(instant.get('wind_speed') or 0.0)
            temp_c = float(instant.get('air_temperature') or 0.0)
            precip_mm = float(
                ((next_1h.get('details') or {}).get('precipitation_amount'))
                or (((next_6h.get('details') or {}).get('precipitation_amount') or 0.0) / 6.0)
                or 0.0
            )
            symbol = str((next_1h.get('summary') or {}).get('symbol_code') or '')
            is_snow = 'snow' in symbol or temp_c <= 0.0

            timestamps.append(ts)
            winds.append(round(wind_mps * MPS_TO_MPH, 2))
            temps.append(round(temp_c * 9.0 / 5.0 + 32.0, 1))
            if is_snow:
                rains.append(0.0)
                # 10:1 snow-to-liquid ratio when converting liquid-equivalent mm to snow inches
                snows.append(round(precip_mm * MM_TO_INCHES * 10.0, 4))
            else:
                rains.append(round(precip_mm * MM_TO_INCHES, 4))
                snows.append(0.0)

        return LocationForecast(
            timestamps=timestamps,
            wind_mph=winds,
            rain_in_hr=rains,
            snow_in_hr=snows,
            temp_f=temps,
        )

    def _fetch_met_no_fallback(
        self,
        keys: list[tuple[float, float]],
    ) -> list[tuple[tuple[float, float], LocationForecast]]:
        """Fallback to MET Norway (global, no shared-IP rate block) when Open-Meteo 429s."""
        def fetch_one(client: httpx.Client, key: tuple[float, float]):
            resp = client.get(
                MET_NO_URL,
                params={'lat': key[0], 'lon': key[1]},
                headers=MET_NO_HEADERS,
            )
            resp.raise_for_status()
            forecast = self._parse_met_no_location(resp.json())
            self._set_cached(key, forecast)
            return (key, forecast)

        try:
            with httpx.Client(timeout=8.0) as client:
                with ThreadPoolExecutor(max_workers=8) as pool:
                    return list(pool.map(lambda k: fetch_one(client, k), keys))
        except httpx.HTTPError as exc:
            raise WeatherProviderError(
                'Weather services are temporarily unavailable. Please try again shortly.',
                status_code=503,
            ) from exc

    def _fetch_batch(
        self,
        client: httpx.Client,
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
            'forecast_days': '3',
        }

        payload = None
        for attempt in range(MAX_RETRIES):
            try:
                resp = client.get(OPEN_METEO_URL, params=params)
                if resp.status_code == 429 and attempt < MAX_RETRIES - 1:
                    retry_after = float(resp.headers.get('Retry-After', 0) or 0)
                    time.sleep(min(max(retry_after, 1.0), 1.5))
                    continue
                resp.raise_for_status()
                payload = resp.json()
                break
            except httpx.TimeoutException as exc:
                if attempt < MAX_RETRIES - 1:
                    time.sleep(0.5)
                    continue
                return self._fetch_met_no_fallback(keys)
            except httpx.HTTPError as exc:
                status = getattr(getattr(exc, 'response', None), 'status_code', 502)
                if status == 429 or status >= 500:
                    return self._fetch_met_no_fallback(keys)
                raise WeatherProviderError(f'Weather API error: {exc}', status_code=502) from exc

        if payload is None:
            return self._fetch_met_no_fallback(keys)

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

    def _fetch_all_missing(
        self,
        missing_keys: list[tuple[float, float]],
    ) -> dict[tuple[float, float], LocationForecast]:
        batches = [
            missing_keys[i : i + BATCH_SIZE]
            for i in range(0, len(missing_keys), BATCH_SIZE)
        ]
        fetched: dict[tuple[float, float], LocationForecast] = {}
        with httpx.Client(timeout=8.0) as client:
            for idx, batch in enumerate(batches):
                if idx > 0:
                    time.sleep(0.25)
                pairs = self._fetch_batch(client, batch)
                for key, forecast in pairs:
                    fetched[key] = forecast
        return fetched

    def fetch_forecasts(
        self,
        coordinates: Sequence[tuple[float, float]],
    ) -> dict[tuple[float, float], LocationForecast]:
        """
        Fetch 3-day hourly forecasts for all (lat, lng) pairs, deduplicated by
        0.25-degree grid and cached in memory.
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
            fetched = self._fetch_all_missing(missing)
            for key, forecast in fetched.items():
                self._set_cached(key, forecast)
                results[key] = forecast

        return results


weather_client = OpenMeteoClient()
