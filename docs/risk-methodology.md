# Risk & Recommendation Methodology

## 1. Weather Classification Thresholds

Each sampled checkpoint is evaluated independently for wind, rain, and snow at its estimated arrival time (UTC). To eliminate ambiguity at overlapping endpoints in the specification, all intervals use deterministic half-open bounds:

| Hazard | Low (1) | Moderate (2) | High (3) | Severe (4) | No Travel (5) |
| --- | --- | --- | --- | --- | --- |
| **Wind (mph)** | `< 25` | `25 <= w < 35` | `35 <= w < 45` | `45 <= w < 55` | `>= 55` |
| **Rain (in/hr)** | `< 0.10` | `0.10 <= r < 0.25` | `0.25 <= r < 0.50` | `0.50 <= r <= 1.00` | `> 1.00` |
| **Snow (in/hr)** | `< 0.50` | `0.50 <= s < 1.00` | `1.00 <= s < 2.00` | `2.00 <= s <= 3.00` | `> 3.00` |

## 2. Truck Load-Weight Wind Overrides

Heavy crosswinds disproportionately affect high-profile trailers depending on cargo weight:

- `wind >= 55 mph`: **No Travel** (all loads)
- `45 <= wind < 55 mph` and `load > 30,000 lb`: **No Travel**
- `35 <= wind < 45 mph` and `load > 40,000 lb`: **Severe**

The checkpoint's overall risk is `max(wind_risk, rain_risk, snow_risk)` using numeric severity `1..5`.

## 3. Route Metrics & Sampling

- Checkpoints are interpolated along the road `LineString` geometry at `10`, `25`, or `50` mile intervals, always including `0 mi` and the destination.
- Segment risk miles are estimated across each interval `[d_i, d_{i+1}]` using the higher severity of its bounding checkpoints.
- `average_risk` is the distance-weighted mean severity across all known segments.
- If a checkpoint's ETA falls outside the 4-day Open-Meteo forecast horizon, it is marked `forecast_available: false` rather than substituting departure-time weather.

## 4. Recommendation & No-Travel Safety Gate

1. **Safety Gate:** Routes with `no_travel_miles > 0` are excluded from safe recommendations. If every route encounters `No Travel` conditions, the system reports `has_safe_route: false` and `recommended_route_id: null`.
2. **Lexicographic Ranking (eligible routes):**
   1. Fewest `severe_miles`
   2. Fewest `high_miles`
   3. Lowest `average_risk`
   4. Shortest `duration_seconds`
