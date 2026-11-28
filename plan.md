# Spotter — Round 2 Assessment

## Product & Engineering Execution Plan

**Project:** Weather-Aware Truck Routing  
**Assessment:** Full Stack Developer — Round 2  
**Technology:** React + Django  
**Objective:** Build a reliable, polished weather-aware truck routing application that helps drivers make safer route decisions while providing dispatchers with detailed route analysis.

---

# 1. Project Vision

Build a weather-aware truck routing platform that evaluates alternative routes based on weather conditions, estimated arrival times, truck load weight and travel duration.

The application should help users answer three fundamental questions:

1. Which route should I take?
2. Why is that route safer?
3. What weather conditions will I encounter throughout the journey?

The product must prioritize safety, clarity, accuracy and usability over unnecessary features.

## Product philosophy

**Dispatchers need to analyze. Drivers need to decide confidently.**

We will support both personas through one application and a shared analysis engine, without building two separate products.

---

# 2. Assessment Requirements

The following are explicit requirements from Spotter's assessment.

## User inputs

- Origin
- Destination
- Departure date and time
- Truck load weight

## Core functionality

1. Generate three route alternatives using a routing API.
2. Sample weather at 10, 25 or 50-mile intervals.
3. Evaluate weather using the truck's estimated arrival time at each checkpoint.
4. Calculate weather risk using the provided weather and load rules.
5. Recommend the best route, balancing weather risk and travel time.
6. Display all routes, checkpoints, risk levels, ETAs and route summaries on a map.
7. Display a weather heatmap along the trip corridor.
8. Provide a 0–48-hour forecast slider.

## Deliverables

- GitHub repository
- Hosted application
- 5–10 minute Loom walkthrough

## Evaluation criteria

| Category                                       | Weight |
| ---------------------------------------------- | -----: |
| Routes, weather, risk and recommendation logic |    40% |
| UI, map, heatmap smoothness and performance    |    40% |
| Code quality                                   |    15% |
| Documentation and walkthrough                  |     5% |

**Our priority:** Allocate the greatest engineering attention to correctness of the analysis engine and quality of the user experience.

---

# 3. Product Discovery & User Personas

The assessment explicitly identifies the truck driver as the intended user. However, it does not specify the device, driver's technical proficiency or whether dispatchers operate the application.

We will use the following product assumptions.

## Primary persona: Truck Driver

**Role:** Long-haul truck driver.

### Goals

- Reach destinations safely.
- Avoid hazardous weather conditions.
- Understand how load weight affects driving risk.
- Select an appropriate route.
- Minimize unnecessary delays.

### Knowledge level

Assume practical knowledge of:

- Trucking operations.
- Road navigation.
- Weather conditions.
- Distance, speed and load weight.

Do not require familiarity with:

- Weather models.
- Meteorological terminology.
- GIS coordinates.
- Risk scoring algorithms.
- Technical route analysis.

### Design implications

- Clear recommendations.
- Plain-language warnings.
- Understandable risk indicators.
- Minimal interaction complexity.
- Important information visible immediately.

## Secondary persona: Fleet Dispatcher / Route Planner

**Role:** Plans journeys and helps drivers make route decisions.

### Goals

- Compare alternative routes.
- Examine weather along the journey.
- Understand route-specific risks.
- Evaluate travel times.
- Explain route recommendations.

### Design implications

- Detailed route comparison.
- Comprehensive checkpoint inspection.
- Weather visualization.
- Risk distribution metrics.
- Detailed route information.

## Shared product strategy

Both personas use the same application and underlying analysis engine.

| Capability            | Driver          | Dispatcher        |
| --------------------- | --------------- | ----------------- |
| Route recommendation  | Essential       | Essential         |
| Route comparison      | Simplified      | Detailed          |
| Weather warnings      | Essential       | Detailed          |
| Checkpoint inspection | Essential       | Essential         |
| Risk distribution     | Simplified      | Detailed          |
| Heatmap               | Visual overview | Detailed analysis |
| ETA                   | Essential       | Essential         |

We will not implement accounts, role-based permissions or separate applications unless time and assessment requirements justify them.

---

# 4. Device & Usage Strategy

## Primary target: Desktop

Desktop is the primary design target because route comparison, map inspection, weather analysis and timeline interaction require substantial screen space.

## Secondary target: Tablet

The tablet experience should support pre-trip planning and reviewing route information while the vehicle is parked.

## Tertiary target: Smartphone

The mobile interface should provide:

- Simplified trip summaries.
- Recommended route.
- Important weather warnings.
- Upcoming checkpoint information.
- Readable route details.

Complex interactions should not be designed for use while driving.

## Usage scenarios

1. Pre-trip planning: primary workflow.
2. Dispatcher-assisted route planning: secondary workflow.
3. Parked-driver trip review: supporting workflow.
4. In-journey monitoring: potential future extension, not a core initial requirement.

**Design decision:** Desktop-first, tablet-friendly and mobile-responsive.

---

# 5. Application Experience & Information Architecture

The application should be structured around the actual trip-planning workflow.

## Main application sections

### A. Trip Planner

Inputs:

- Origin autocomplete.
- Destination autocomplete.
- Departure date.
- Departure time.
- Load weight.
- Sampling interval: 10 / 25 / 50 miles.

Primary action: Analyze Routes.

### B. Safety Recommendation

Display the recommended route prominently.

Information:

- Route name.
- Total distance.
- Estimated duration.
- Estimated arrival time.
- Severe-risk miles.
- High-risk miles.
- No Travel miles.
- Explanation of recommendation.

The user should understand the recommendation without inspecting every checkpoint.

### C. Route Comparison

Display three route alternatives.

Each route should provide:

- Distance.
- Travel duration.
- ETA.
- Low-risk miles.
- Moderate-risk miles.
- High-risk miles.
- Severe-risk miles.
- No Travel miles.
- Average risk.
- Recommendation status.

### D. Interactive Map

Display:

- All route geometries.
- Origin and destination.
- Weather checkpoints.
- Risk-colored route segments.
- Route selection.
- Checkpoint details.
- Weather corridor visualization.

### E. Weather Analysis

Display:

- Wind speed.
- Rain intensity.
- Snow intensity.
- Forecast timestamp.
- Checkpoint ETA.
- Risk classification.

### F. Weather Heatmap

Provide:

- Corridor-based weather visualization.
- Forecast timeline.
- 0–48-hour slider.
- Dynamic visualization updates.
- Weather intensity legend.

---

# 6. Technical Architecture

## Frontend

| Technology     | Responsibility            |
| -------------- | ------------------------- |
| React          | UI architecture           |
| TypeScript     | Type safety               |
| Vite           | Development and bundling  |
| Tailwind CSS   | Styling                   |
| MapLibre GL JS | Interactive maps          |
| GeoJSON        | Route and geographic data |

## Backend

| Technology            | Responsibility             |
| --------------------- | -------------------------- |
| Python                | Core processing            |
| Django                | Backend framework          |
| Django REST Framework | REST API                   |
| Async HTTP client     | External API communication |

## External services

| Service           | Responsibility                   |
| ----------------- | -------------------------------- |
| Routing API       | Generate route alternatives      |
| Weather API       | Forecast data                    |
| Geocoding API     | Convert locations to coordinates |
| Map tile provider | Map rendering                    |

### Suggested providers

- Routing: Mapbox Directions API or another provider supporting alternative routes.
- Weather: Open-Meteo.
- Geocoding: Provider-compatible geocoding service.
- Maps: MapLibre with a suitable tile provider.

Provider selection must account for API access, forecast coverage, alternative-route availability, usage limits and deployment costs.

## Deployment

- Frontend: Vercel.
- Backend: Render or Railway.
- Repository: GitHub.

API keys must remain server-side whenever possible.

---

# 7. System Architecture

The application will use a centralized backend analysis pipeline.

**Request flow:**

1. React collects trip inputs.
2. Django validates the request.
3. Backend geocodes the locations if necessary.
4. Routing service returns route alternatives.
5. Backend normalizes route geometry.
6. Checkpoint generator samples each route.
7. ETA estimator calculates checkpoint arrival times.
8. Weather service retrieves forecast data.
9. Risk engine classifies weather conditions.
10. Route metrics are calculated.
11. Recommendation engine ranks eligible routes.
12. Backend returns normalized results.
13. React renders routes, checkpoints, summaries and heatmap.

The frontend should never implement its own competing recommendation logic.

---

# 8. Core Engineering Modules

## Module 1: Routing Engine

Responsibilities:

- Accept origin and destination.
- Request three alternative routes.
- Normalize external route responses.
- Decode route geometry.
- Extract distance and duration.
- Handle missing alternatives.

Internal route structure:

```ts
interface Route {
  id: string;
  geometry: GeoJSON.LineString;
  distanceMeters: number;
  durationSeconds: number;
  checkpoints: Checkpoint[];
  metrics: RouteMetrics;
}
```

Important: The system must handle cases where the routing provider cannot return three alternatives. It must not fabricate routes.

## Module 2: Checkpoint Generator

Generate checkpoints at the selected sampling interval.

Recommended default: 25 miles.

Process:

1. Decode route geometry.
2. Calculate cumulative segment distances.
3. Determine target distances.
4. Locate corresponding geometry segments.
5. Interpolate coordinates along those segments.
6. Include the route destination.

Do not interpolate directly between origin and destination coordinates because checkpoints must follow the road geometry.

Example:

412-mile route, 25-mile sampling:

0 → 25 → 50 → 75 → ... → 400 → 412 miles.

Checkpoint structure:

```ts
interface Checkpoint {
  index: number;
  distanceFromStartMiles: number;
  latitude: number;
  longitude: number;
  estimatedArrival: string;
}
```

## Module 3: ETA Estimator

Weather must be evaluated at the estimated arrival time at each checkpoint.

Basic approximation:

\[
t_i = t_0 + T \times \frac{d_i}{D}
\]

Where:

- \(t_i\): Checkpoint arrival time.
- \(t_0\): Departure time.
- \(T\): Total route duration.
- \(d_i\): Distance from route origin.
- \(D\): Total route distance.

Prefer segment-duration-based interpolation when the routing API provides sufficient information.

Account for:

- Time zones.
- UTC conversions.
- Forecast timestamp resolution.
- Forecast availability.
- Missing data.

Do not silently substitute departure-time weather for unavailable arrival-time weather.

## Module 4: Weather Service

Retrieve:

- Wind speed.
- Rainfall intensity.
- Snowfall intensity.
- Temperature.
- Forecast timestamp.

Normalize weather data into a consistent internal format.

```ts
interface WeatherData {
  windSpeedMph: number;
  rainInchesPerHour: number;
  snowInchesPerHour: number;
  temperatureF: number;
  forecastTime: string;
}
```

Optimize using:

- Batched requests where supported.
- Duplicate coordinate/time caching.
- Asynchronous processing.
- Selective weather variables.
- Appropriate API error handling.

## Module 5: Risk Engine

Implement the exact assessment thresholds.

### Weather classification

| Condition | Low   | Moderate  | High      | Severe    | No Travel |
| --------- | ----- | --------- | --------- | --------- | --------- |
| Wind      | <25   | 25–34     | 35–44     | 45–54     | ≥55       |
| Rain      | <0.10 | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | >1.00     |
| Snow      | <0.5  | 0.5–1.0   | 1.0–2.0   | 2.0–3.0   | >3.0      |

Wind is in mph; rain and snow are in inches/hour.

### Load-specific rules

- Wind ≥55 mph: No Travel for any load.
- Wind 45–54 mph and load >30,000 lb: No Travel.
- Wind 35–44 mph and load >40,000 lb: Severe.

Apply load-specific overrides to the general wind classification.

Rain and snow must also be classified independently.

Checkpoint risk should reflect the highest resulting weather risk.

Use a numeric severity ordering rather than comparing strings.

Important: The assessment has overlapping endpoint notation for rainfall and snowfall. Establish deterministic boundary handling and document the chosen interpretation.

## Module 6: Route Metrics

Calculate the distance associated with each risk category.

Metrics:

```ts
interface RouteMetrics {
  lowMiles: number;
  moderateMiles: number;
  highMiles: number;
  severeMiles: number;
  noTravelMiles: number;
  averageRisk: number;
}
```

Risk miles should be estimated from the checkpoint intervals, with appropriate handling of route boundaries and shorter final segments.

Clearly document that these are estimates based on sampled conditions rather than continuous measurements.

## Module 7: Recommendation Engine

Follow the exact ranking priority specified in the assessment:

1. Fewest Severe miles.
2. Fewest High miles.
3. Lowest average risk.
4. Shortest travel time.

Implement lexicographic sorting.

```python
def route_sort_key(route):
    return (
        route.severe_miles,
        route.high_miles,
        route.average_risk,
        route.duration_seconds
    )
```

### No Travel handling

The assessment defines No Travel classifications but does not explicitly place No Travel miles in the recommendation ranking.

Our safety-conscious interpretation:

- Identify routes containing No Travel conditions.
- Clearly display No Travel miles.
- Exclude such routes from unqualified safe recommendations.
- Rank eligible routes using the specified assessment criteria.
- If every route contains No Travel conditions, report that no route is safety-eligible.

This safety eligibility rule should be documented separately from the explicitly provided ranking rules.

---

# 9. API Design

Primary endpoint:

`POST /api/routes/analyze/`

Example request:

```json
{
  "origin": {
    "lat": 37.7749,
    "lng": -122.4194
  },
  "destination": {
    "lat": 34.0522,
    "lng": -118.2437
  },
  "departure_time": "2026-11-28T08:00:00",
  "load_weight_lbs": 35000,
  "sampling_interval_miles": 25
}
```

Example response structure:

```json
{
  "routes": [],
  "recommended_route_id": "route_1",
  "departure_time": "...",
  "analysis_metadata": {
    "sampling_interval_miles": 25
  }
}
```

The response should contain:

- Normalized route geometry.
- Route metrics.
- Checkpoints.
- Weather data.
- Checkpoint arrival times.
- Risk classifications.
- Recommendation information.
- Forecast metadata.

The frontend should consume this normalized response rather than provider-specific structures.

---

# 10. UI & Visual Design

## Visual direction

Professional logistics and fleet-management aesthetic.

Suggested style:

- Dark navy or slate interface.
- Neutral typography.
- Subtle borders.
- Clear spacing.
- Strong visual hierarchy.
- Minimal decorative effects.

## Risk color system

| Risk      | Color    |
| --------- | -------- |
| Low       | Green    |
| Moderate  | Yellow   |
| High      | Orange   |
| Severe    | Red      |
| No Travel | Deep red |

Use the same color mapping across the map, route cards, checkpoint details, heatmap and legends.

## Map performance

Use MapLibre native layers for:

- Route lines.
- Checkpoint markers.
- Risk-colored segments.
- Heatmap rendering.

Avoid unnecessarily rendering hundreds of React DOM markers.

Use zoom-dependent detail and clustering or aggregation where appropriate.

## Heatmap implementation

Stage 1:

- Checkpoint-based weather intensity.
- Color-coded route segments.
- Weather corridor visualization.

Stage 2:

- Smooth interpolated corridor visualization.
- Forecast slider.
- Dynamic weather intensity updates.

The slider should update visualization data without reloading route geometry.

---

# 11. Performance & Reliability

## Backend

- Batch weather requests.
- Cache duplicate forecast queries.
- Use appropriate request timeouts.
- Validate all input.
- Handle provider errors.
- Avoid unnecessary API calls.

## Frontend

- Reuse route geometries.
- Avoid unnecessary map reinitialization.
- Update map layers independently of unrelated React state.
- Memoize expensive calculations.
- Debounce autocomplete.
- Keep the map responsive.

## Data integrity

- Never fabricate route alternatives.
- Never fabricate forecast data.
- Distinguish missing forecasts from low-risk conditions.
- Display forecast timestamps.
- Clearly communicate forecast limitations.

---

# 12. Testing Strategy

## Risk engine tests

Test all category boundaries, including:

- Wind at 24, 25, 34, 35, 44, 45, 54 and 55 mph.
- Rain at 0.10, 0.25, 0.50 and 1.00 in/hr.
- Snow at 0.5, 1.0, 2.0 and 3.0 in/hr.
- Load weights around 30,000 and 40,000 lb.

Test load overrides:

- 46 mph with 31,000 lb → No Travel.
- 46 mph with 30,000 lb → Severe.
- 40 mph with 41,000 lb → Severe.
- 40 mph with 40,000 lb → High.

## Route engine tests

- Alternative routes.
- Missing alternatives.
- Invalid route geometry.
- Short routes.
- Long routes.
- Sampling interval changes.
- Destination checkpoint inclusion.

## ETA and weather tests

- Different checkpoint arrival times.
- Forecast resolution matching.
- Time zone conversion.
- Missing forecast data.
- Forecast horizon limitations.
- Weather API failures.

## Recommendation tests

- Different severe-mile totals.
- Equal severe miles.
- Different high-mile totals.
- Equal high miles.
- Average-risk comparisons.
- Travel-time tie-breakers.
- No Travel conditions.
- No safety-eligible routes.

---

# 13. Development Roadmap

Development should proceed in dependency order.

## Phase 1 — Foundation

- Initialize GitHub repository.
- Set up React, TypeScript and Vite.
- Set up Django and DRF.
- Establish frontend/backend communication.
- Configure environment variables.
- Create the basic UI shell.

## Phase 2 — Routing

- Integrate geocoding.
- Integrate routing API.
- Retrieve alternative routes.
- Normalize route responses.
- Decode geometries.
- Render route alternatives on the map.

## Phase 3 — Weather Pipeline

- Implement checkpoint generation.
- Implement 10/25/50-mile sampling.
- Implement ETA estimation.
- Integrate weather provider.
- Retrieve weather at checkpoint arrival times.
- Implement batching and caching.

## Phase 4 — Risk & Recommendation

- Implement weather classifications.
- Implement load-specific overrides.
- Calculate checkpoint risk.
- Calculate risk miles.
- Implement route ranking.
- Add safety eligibility handling.
- Write unit tests.

## Phase 5 — UI & Visualization

- Build trip planner.
- Build route recommendation view.
- Build route comparison cards.
- Build map interactions.
- Display checkpoint details.
- Implement weather corridor heatmap.
- Implement 0–48-hour slider.
- Optimize responsiveness.

## Phase 6 — Quality Assurance

- Test edge cases.
- Verify calculations.
- Test external API failures.
- Test responsiveness.
- Optimize map performance.
- Verify the complete trip-planning workflow.

## Phase 7 — Deployment & Submission

- Deploy Django backend.
- Deploy React frontend.
- Configure production environment variables.
- Test production API integration.
- Prepare GitHub README.
- Capture application screenshots.
- Record Loom walkthrough.

### Suggested time allocation

| Phase                   | Allocation |
| ----------------------- | ---------: |
| Foundation              |        10% |
| Routing                 |        15% |
| Weather pipeline        |        20% |
| Risk and recommendation |        20% |
| UI and visualization    |        20% |
| QA and submission       |        15% |

These are planning allocations, not fixed deadlines.

---

# 14. Scope Control

## Must have

- Three route alternatives when supported by the provider.
- Weather sampling.
- ETA-based weather evaluation.
- Correct risk classifications.
- Load-specific rules.
- Route recommendation.
- Route comparison.
- Interactive map.
- Weather checkpoints.
- Heatmap.
- 0–48-hour slider.
- Deployment.

## Nice to have

- Simplified driver presentation.
- Dispatcher-friendly detailed presentation.
- Additional checkpoint filtering.
- Enhanced forecast visualization.
- Responsive layout refinements.

## Explicitly out of scope for the initial release

- User authentication.
- Fleet account management.
- Multiple truck management.
- Saved journeys.
- Live GPS tracking.
- AI chatbot.
- Traffic prediction.
- Custom routing engine.
- Native mobile application.
- Notification infrastructure.

Do not sacrifice required functionality to implement optional features.

---

# 15. GitHub Repository & Documentation

Suggested structure:

```text
spotter-weather-routing/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── types/
│   │   └── pages/
│   └── package.json
│
├── backend/
│   ├── config/
│   ├── routes/
│   ├── weather/
│   ├── risk/
│   ├── recommendations/
│   ├── tests/
│   └── manage.py
│
├── docs/
│   ├── architecture.md
│   └── risk-methodology.md
│
├── README.md
└── .gitignore
```

README sections:

1. Project overview.
2. Features.
3. Screenshots.
4. Technology stack.
5. Architecture.
6. Risk methodology.
7. Load-specific rules.
8. Recommendation algorithm.
9. API documentation.
10. Environment setup.
11. Local development.
12. Deployment.
13. Known limitations.

---

# 16. Loom Walkthrough

Target duration: approximately 7–8 minutes.

| Time      | Demonstration                                     |
| --------- | ------------------------------------------------- |
| 0:00–0:40 | Introduce the problem and solution                |
| 0:40–1:30 | Enter trip details                                |
| 1:30–2:30 | Generate three route alternatives                 |
| 2:30–4:00 | Explain checkpoint sampling and ETA-based weather |
| 4:00–5:30 | Demonstrate weather and load risk rules           |
| 5:30–6:30 | Explain route recommendation                      |
| 6:30–7:30 | Demonstrate heatmap and forecast slider           |
| 7:30–8:30 | Explain architecture and implementation           |
| 8:30–9:00 | Conclusion                                        |

The walkthrough should demonstrate a real working application, not just screenshots or mock data.

---

# 17. Definition of Done

The project is ready for submission when:

- [ ] All required trip inputs work.
- [ ] Three route alternatives are retrieved when supported.
- [ ] Route geometry is displayed correctly.
- [ ] Checkpoints follow the actual route geometry.
- [ ] All three sampling intervals work.
- [ ] Checkpoint arrival times are calculated.
- [ ] Weather is evaluated at estimated arrival times.
- [ ] Weather risk thresholds are implemented.
- [ ] Load-specific wind rules are implemented.
- [ ] Risk miles are calculated and explained.
- [ ] Recommendation follows the specified ranking.
- [ ] No Travel conditions are handled transparently.
- [ ] Route summaries are visible.
- [ ] Map interactions work smoothly.
- [ ] Weather heatmap works.
- [ ] Forecast slider works from 0 to 48 hours.
- [ ] Frontend is responsive.
- [ ] Backend is deployed.
- [ ] Frontend is deployed.
- [ ] README is complete.
- [ ] Loom walkthrough is recorded.

---

# 18. Final Product Strategy

Our objective is not to build the largest application possible.

We want to build a focused, dependable decision-support tool that demonstrates strong full-stack engineering.

Our priorities, in order:

1. Correct weather and risk calculations.
2. Reliable route generation and ETA estimation.
3. Explainable safety recommendations.
4. Excellent map and weather visualization.
5. Smooth, intuitive user experience.
6. Clean, maintainable architecture.
7. Professional deployment and presentation.

**Primary user:** Truck driver.

**Secondary user:** Fleet dispatcher.

**Primary device:** Desktop.

**Secondary devices:** Tablet and smartphone.

**Primary workflow:** Pre-trip route planning.

**Product philosophy:** The dispatcher needs to analyze. The driver needs to decide confidently.

**Engineering philosophy:** Correctness first, clarity second, polish third, extras last.

---

## The mission

Build a product that feels like a genuine logistics solution, not a collection of assessment features.

Every major engineering decision should serve the actual user, and every required feature should be demonstrably functional.

**We are optimizing for a technically correct, professionally presented and trustworthy submission.**
