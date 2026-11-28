from dataclasses import dataclass
from typing import Sequence

from risk.engine import RiskLevel


@dataclass(frozen=True)
class CheckpointRiskSample:
    """Minimal checkpoint risk view needed to aggregate route metrics."""

    distance_from_start_miles: float
    risk_level: RiskLevel | None


@dataclass(frozen=True)
class RouteMetrics:
    """Distance-weighted risk breakdown across a route."""

    low_miles: float
    moderate_miles: float
    high_miles: float
    severe_miles: float
    no_travel_miles: float
    unknown_miles: float
    average_risk: float


@dataclass(frozen=True)
class RouteCandidate:
    """Route candidate evaluated by the recommendation engine."""

    id: str
    name: str
    distance_miles: float
    duration_seconds: float
    metrics: RouteMetrics


@dataclass(frozen=True)
class RecommendationResult:
    """Recommendation outcome including safety-eligibility status and explanation."""

    recommended_route_id: str | None
    has_safe_route: bool
    ranked_route_ids: list[str]
    explanation: str


def calculate_route_metrics(
    samples: Sequence[CheckpointRiskSample],
    total_distance_miles: float,
) -> RouteMetrics:
    """
    Estimate risk miles from sampled checkpoint intervals.

    Each interval [d_i, d_{i+1}] is assigned the higher risk of its two bounding
    checkpoints so both origin and destination weather are represented.
    """
    buckets: dict[RiskLevel, float] = {
        RiskLevel.LOW: 0.0,
        RiskLevel.MODERATE: 0.0,
        RiskLevel.HIGH: 0.0,
        RiskLevel.SEVERE: 0.0,
        RiskLevel.NO_TRAVEL: 0.0,
    }
    unknown_miles = 0.0
    weighted_sum = 0.0
    known_miles = 0.0

    if len(samples) == 1 and total_distance_miles > 0:
        level = samples[0].risk_level
        if level is None:
            unknown_miles = total_distance_miles
        else:
            buckets[level] = total_distance_miles
            weighted_sum = float(int(level)) * total_distance_miles
            known_miles = total_distance_miles
    elif len(samples) >= 2:
        for i in range(len(samples) - 1):
            seg_len = max(
                0.0,
                samples[i + 1].distance_from_start_miles
                - samples[i].distance_from_start_miles,
            )
            r1 = samples[i].risk_level
            r2 = samples[i + 1].risk_level
            if r1 is None and r2 is None:
                unknown_miles += seg_len
                continue
            seg_level = max(
                [r for r in (r1, r2) if r is not None],
                key=lambda lvl: int(lvl),
            )
            buckets[seg_level] += seg_len
            weighted_sum += float(int(seg_level)) * seg_len
            known_miles += seg_len

    avg_risk = (weighted_sum / known_miles) if known_miles > 0 else 0.0

    return RouteMetrics(
        low_miles=round(buckets[RiskLevel.LOW], 2),
        moderate_miles=round(buckets[RiskLevel.MODERATE], 2),
        high_miles=round(buckets[RiskLevel.HIGH], 2),
        severe_miles=round(buckets[RiskLevel.SEVERE], 2),
        no_travel_miles=round(buckets[RiskLevel.NO_TRAVEL], 2),
        unknown_miles=round(unknown_miles, 2),
        average_risk=round(avg_risk, 3),
    )


def route_sort_key(route: RouteCandidate) -> tuple[float, float, float, float]:
    """
    Assessment ranking priority:
    1. Fewest Severe miles
    2. Fewest High miles
    3. Lowest average risk
    4. Shortest travel time
    """
    return (
        route.metrics.severe_miles,
        route.metrics.high_miles,
        route.metrics.average_risk,
        route.duration_seconds,
    )


def recommend_routes(routes: Sequence[RouteCandidate]) -> RecommendationResult:
    """
    Rank safety-eligible routes (no_travel_miles == 0) using the assessment rules.
    Routes with No Travel conditions are excluded from safe recommendations.
    """
    if not routes:
        return RecommendationResult(
            recommended_route_id=None,
            has_safe_route=False,
            ranked_route_ids=[],
            explanation='No routes available to evaluate.',
        )

    eligible = [r for r in routes if r.metrics.no_travel_miles == 0]
    ineligible = [r for r in routes if r.metrics.no_travel_miles > 0]

    eligible_sorted = sorted(eligible, key=route_sort_key)
    ineligible_sorted = sorted(
        ineligible,
        key=lambda r: (r.metrics.no_travel_miles, *route_sort_key(r)),
    )

    ranked_ids = [r.id for r in eligible_sorted] + [r.id for r in ineligible_sorted]

    if not eligible_sorted:
        return RecommendationResult(
            recommended_route_id=None,
            has_safe_route=False,
            ranked_route_ids=ranked_ids,
            explanation=(
                'No route is safety-eligible: all alternatives encounter '
                'No Travel weather conditions.'
            ),
        )

    best = eligible_sorted[0]
    explanation = (
        f'{best.name} is recommended with {best.metrics.severe_miles:.1f} severe mi, '
        f'{best.metrics.high_miles:.1f} high-risk mi, and an average risk score of '
        f'{best.metrics.average_risk:.2f}.'
    )
    if ineligible_sorted:
        explanation += (
            f' ({len(ineligible_sorted)} alternative(s) excluded due to No Travel conditions.)'
        )

    return RecommendationResult(
        recommended_route_id=best.id,
        has_safe_route=True,
        ranked_route_ids=ranked_ids,
        explanation=explanation,
    )
