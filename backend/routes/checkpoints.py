from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import math
from typing import Sequence

EARTH_RADIUS_MILES = 3958.7613


@dataclass(frozen=True)
class Checkpoint:
    """A sampled point along a route geometry with its distance and ETA."""

    index: int
    distance_from_start_miles: float
    latitude: float
    longitude: float
    estimated_arrival: datetime


def haversine_miles(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in miles between two (lat, lng) points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_MILES * c


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def generate_checkpoints(
    coordinates: Sequence[Sequence[float]],
    total_duration_seconds: float,
    sampling_interval_miles: float,
    departure_time: datetime,
    segment_durations_seconds: Sequence[float] | None = None,
) -> tuple[list[Checkpoint], float]:
    """
    Sample checkpoints along a GeoJSON LineString ([lng, lat] pairs) at the given
    mile interval, always including origin (0 mi) and destination.
    """
    if len(coordinates) < 2:
        raise ValueError('Route geometry must contain at least two coordinates.')
    if sampling_interval_miles <= 0:
        raise ValueError('Sampling interval must be positive.')

    dep_utc = _ensure_utc(departure_time)

    # Build cumulative distances (miles) and cumulative durations (seconds)
    cum_distances: list[float] = [0.0]
    for i in range(len(coordinates) - 1):
        lng1, lat1 = coordinates[i][0], coordinates[i][1]
        lng2, lat2 = coordinates[i + 1][0], coordinates[i + 1][1]
        cum_distances.append(cum_distances[-1] + haversine_miles(lat1, lng1, lat2, lng2))

    total_distance = cum_distances[-1]

    use_segment_durations = (
        segment_durations_seconds is not None
        and len(segment_durations_seconds) == len(coordinates) - 1
    )
    cum_durations: list[float] = [0.0]
    if use_segment_durations and segment_durations_seconds is not None:
        for seg_dur in segment_durations_seconds:
            cum_durations.append(cum_durations[-1] + max(0.0, float(seg_dur)))
    else:
        for d in cum_distances[1:]:
            ratio = (d / total_distance) if total_distance > 0 else 0.0
            cum_durations.append(total_duration_seconds * ratio)

    if total_distance <= 1e-6:
        lng0, lat0 = coordinates[0][0], coordinates[0][1]
        return (
            [
                Checkpoint(
                    index=0,
                    distance_from_start_miles=0.0,
                    latitude=lat0,
                    longitude=lng0,
                    estimated_arrival=dep_utc,
                )
            ],
            0.0,
        )

    targets: list[float] = [0.0]
    current = float(sampling_interval_miles)
    while current < total_distance - 1e-6:
        targets.append(current)
        current += sampling_interval_miles
    targets.append(total_distance)

    checkpoints: list[Checkpoint] = []
    seg_idx = 0
    num_segments = len(coordinates) - 1

    for idx, target_dist in enumerate(targets):
        while seg_idx < num_segments - 1 and cum_distances[seg_idx + 1] < target_dist - 1e-9:
            seg_idx += 1

        seg_start_d = cum_distances[seg_idx]
        seg_end_d = cum_distances[seg_idx + 1]
        seg_len = seg_end_d - seg_start_d
        frac = ((target_dist - seg_start_d) / seg_len) if seg_len > 1e-9 else 0.0
        frac = min(1.0, max(0.0, frac))

        lng1, lat1 = coordinates[seg_idx][0], coordinates[seg_idx][1]
        lng2, lat2 = coordinates[seg_idx + 1][0], coordinates[seg_idx + 1][1]
        lat = lat1 + (lat2 - lat1) * frac
        lng = lng1 + (lng2 - lng1) * frac

        t_start = cum_durations[seg_idx]
        t_end = cum_durations[seg_idx + 1]
        eta_seconds = t_start + (t_end - t_start) * frac
        eta = dep_utc + timedelta(seconds=eta_seconds)

        checkpoints.append(
            Checkpoint(
                index=idx,
                distance_from_start_miles=round(target_dist, 2),
                latitude=round(lat, 6),
                longitude=round(lng, 6),
                estimated_arrival=eta,
            )
        )

    return checkpoints, round(total_distance, 2)
