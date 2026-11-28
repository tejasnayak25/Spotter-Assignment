from datetime import datetime, timezone
from typing import Sequence


def match_forecast_hour_index(
    arrival_time: datetime,
    forecast_timestamps: Sequence[datetime],
    max_tolerance_seconds: int = 3600,
) -> int | None:
    """
    Return the index of the closest forecast timestamp within max_tolerance_seconds.
    Returns None if the arrival time falls outside available forecast coverage
    so missing forecasts are never silently replaced with departure weather.
    """
    if not forecast_timestamps:
        return None

    target = (
        arrival_time.replace(tzinfo=timezone.utc)
        if arrival_time.tzinfo is None
        else arrival_time.astimezone(timezone.utc)
    )

    best_idx: int | None = None
    best_diff = float('inf')

    for idx, ts in enumerate(forecast_timestamps):
        ts_utc = (
            ts.replace(tzinfo=timezone.utc)
            if ts.tzinfo is None
            else ts.astimezone(timezone.utc)
        )
        diff = abs((target - ts_utc).total_seconds())
        if diff < best_diff:
            best_diff = diff
            best_idx = idx

    if best_idx is not None and best_diff <= max_tolerance_seconds:
        return best_idx
    return None
