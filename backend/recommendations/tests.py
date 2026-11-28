import pytest

from recommendations.engine import (
    CheckpointRiskSample,
    RouteCandidate,
    RouteMetrics,
    calculate_route_metrics,
    recommend_routes,
)
from risk.engine import RiskLevel


def test_calculate_route_metrics_handles_short_final_segment():
    samples = [
        CheckpointRiskSample(0.0, RiskLevel.LOW),
        CheckpointRiskSample(25.0, RiskLevel.MODERATE),
        CheckpointRiskSample(40.0, RiskLevel.HIGH),
    ]
    metrics = calculate_route_metrics(samples, total_distance_miles=40.0)
    # Segment 0->25: max(LOW, MODERATE) = MODERATE (25 mi)
    # Segment 25->40: max(MODERATE, HIGH) = HIGH (15 mi)
    assert metrics.low_miles == 0.0
    assert metrics.moderate_miles == 25.0
    assert metrics.high_miles == 15.0
    assert metrics.severe_miles == 0.0
    assert metrics.no_travel_miles == 0.0
    assert metrics.average_risk == pytest.approx((2 * 25 + 3 * 15) / 40.0, abs=0.001)


def test_recommendation_lexicographic_order_and_no_travel_gate():
    r1 = RouteCandidate(
        id='r1',
        name='Route A (No Travel)',
        distance_miles=100,
        duration_seconds=3600,
        metrics=RouteMetrics(90, 0, 0, 0, 10, 0, 1.4),
    )
    r2 = RouteCandidate(
        id='r2',
        name='Route B (10 Severe)',
        distance_miles=100,
        duration_seconds=3500,
        metrics=RouteMetrics(90, 0, 0, 10, 0, 0, 1.3),
    )
    r3 = RouteCandidate(
        id='r3',
        name='Route C (0 Severe, 20 High)',
        distance_miles=100,
        duration_seconds=4200,
        metrics=RouteMetrics(80, 0, 20, 0, 0, 0, 1.4),
    )
    r4 = RouteCandidate(
        id='r4',
        name='Route D (0 Severe, 10 High)',
        distance_miles=100,
        duration_seconds=4500,
        metrics=RouteMetrics(90, 0, 10, 0, 0, 0, 1.2),
    )

    result = recommend_routes([r1, r2, r3, r4])
    assert result.has_safe_route is True
    assert result.recommended_route_id == 'r4'
    assert result.ranked_route_ids == ['r4', 'r3', 'r2', 'r1']


def test_recommendation_all_no_travel():
    r1 = RouteCandidate(
        id='r1',
        name='Route A',
        distance_miles=100,
        duration_seconds=3600,
        metrics=RouteMetrics(80, 0, 0, 0, 20, 0, 1.8),
    )
    result = recommend_routes([r1])
    assert result.has_safe_route is False
    assert result.recommended_route_id is None
    assert 'No route is safety-eligible' in result.explanation
