# Spotter — Engineering Execution Roadmap

**Project:** Weather-Aware Truck Routing (`React + TypeScript + MapLibre` & `Django + DRF`)  
**Source Plan:** [plan.md](./plan.md)  
**Core Strategy:** Build and unit-test the deterministic domain engine first, wire batched/cached external APIs second, and build the high-performance MapLibre UI on top of a single normalized backend contract.

---

## Architecture & Data-Flow Overview

```mermaid
flowchart LR
    UI["React + MapLibre UI"] -->|"POST /api/routes/analyze/"| API["Django REST API"]
    API --> Geo["Geocoding & Routing"]
    Geo -->|"<= 3 GeoJSON routes"| CP["Checkpoint Generator (10/25/50 mi)"]
    CP --> ETA["ETA Estimator (UTC)"]
    ETA --> WX["Open-Meteo Batched Client (48h window + grid cache)"]
    WX --> Risk["Risk Engine (Wind/Rain/Snow + Load Overrides)"]
    Risk --> Metrics["Distance-Weighted Route Metrics"]
    Metrics --> Rec["Recommendation Engine (Lexicographic + No-Travel Gate)"]
    Rec -->|"Normalized Routes + 48h Corridor Matrix"| UI
```

---

## Phase 1 — Repository & Project Foundation
**Goal:** Working local monorepo with React/Vite/Tailwind/MapLibre on the frontend and Django/DRF/pytest on the backend, talking over `/api/health/`.

- [ ] **1.1 Repo & Environment Setup**
  - Initialize `git`, `.gitignore`, `.env.example`, and top-level `README.md` skeleton.
  - Lock in routing/geocoding/tile provider (Mapbox token vs. zero-key OSRM + Photon + Carto Dark Matter).
- [ ] **1.2 Backend Scaffold (`backend/`)**
  - Set up Python virtualenv / `uv` with Django, `djangorestframework`, `django-cors-headers`, `httpx`, `python-dotenv`, and `pytest` / `pytest-django`.
  - Create Django apps: `routes/`, `weather/`, `risk/`, `recommendations/`.
  - Add `GET /api/health/` endpoint and structured error handler.
- [ ] **1.3 Frontend Scaffold (`frontend/`)**
  - Scaffold Vite + React + TypeScript + Tailwind CSS + `maplibre-gl`.
  - Set up `src/types/`, `src/services/api.ts`, and dark logistics theme tokens (navy/slate palette + consistent 5-tier risk colors).
  - Verify `frontend` ↔ `backend` round-trip on `/api/health/`.

**Gate:** Both dev servers start cleanly; `/api/health/` returns `200 OK` from the React app.

---

## Phase 2 — Pure Domain Engine & Unit Tests (Offline Core)
**Goal:** 100% deterministic, provider-independent backend logic for checkpoints, ETAs, risk classification, route metrics, and recommendations—fully unit-tested before any external API calls.

- [ ] **2.1 Checkpoint Generator (`routes/checkpoints.py`)**
  - Haversine distance calculation along GeoJSON `LineString` coordinates.
  - Cumulative distance interpolation at `10`, `25`, or `50` mile intervals, always including `0 mi` (origin) and exact final destination mileage.
- [ ] **2.2 ETA Estimator (`routes/eta.py`)**
  - Segment-duration interpolation when step/annotation durations are available; linear `t_0 + T * (d_i / D)` fallback otherwise.
  - Normalize departure time to UTC ISO-8601 and match to nearest/interpolated hourly forecast slot without silently substituting departure weather for missing arrival forecasts.
- [ ] **2.3 Risk Engine (`risk/engine.py`)**
  - Implement numeric severity scale (`1=Low`, `2=Moderate`, `3=High`, `4=Severe`, `5=No Travel`).
  - Implement deterministic half-open boundary intervals for Wind (`mph`), Rain (`in/hr`), and Snow (`in/hr`).
  - Implement load-weight overrides:
    - Wind `>= 55 mph` → `No Travel` (any load)
    - Wind `45–54 mph` and `load > 30,000 lb` → `No Travel`
    - Wind `35–44 mph` and `load > 40,000 lb` → `Severe`
  - Checkpoint risk = `max(wind_risk, rain_risk, snow_risk)`.
- [ ] **2.4 Route Metrics & Recommendation Engine (`recommendations/engine.py`)**
  - Compute `lowMiles`, `moderateMiles`, `highMiles`, `severeMiles`, `noTravelMiles` from checkpoint interval lengths (handling shorter final segments accurately).
  - Compute distance-weighted `averageRisk`.
  - Implement safety eligibility gate (`noTravelMiles > 0` excluded from safe recommendation; explicit status if all routes have `No Travel`).
  - Implement lexicographic sort: `(severe_miles, high_miles, average_risk, duration_seconds)`.
- [ ] **2.5 Domain Test Suite (`backend/tests/`)**
  - Test all boundary values (`24/25/34/35/44/45/54/55 mph`, `0.10/0.25/0.50/1.00 in/hr`, `0.5/1.0/2.0/3.0 in/hr`).
  - Test load override edges (`30,000` vs `30,001 lb`, `40,000` vs `40,001 lb`).
  - Test checkpoint interpolation on short/long routes and tie-breakers in recommendation ranking.

**Gate:** `pytest` passes 100% of domain unit tests with zero network calls.

---

## Phase 3 — External Services Integration (Routing, Geocoding & Weather)
**Goal:** Connect real-world routing, geocoding, and Open-Meteo 48-hour forecasts to the domain engine behind `POST /api/routes/analyze/`.

- [ ] **3.1 Geocoding & Routing Adapter (`routes/providers.py`)**
  - Normalize provider response into internal `Route` objects (geometry, distance, duration, optional segment durations).
  - Request up to 3 alternatives; gracefully handle `1` or `2` returned routes without fabricating data.
  - Add `GET /api/geocode/?q=...` proxy endpoint so API keys never leak to the browser.
- [ ] **3.2 Batched & Cached Open-Meteo Client (`weather/client.py`)**
  - Fetch `wind_speed_10m`, `rain`, `snowfall`, `temperature_2m` for a 48-hour window (`wind_speed_unit=mph`, `precipitation_unit=inch`, and convert `snowfall` `cm → in` via `/ 2.54`).
  - Deduplicate checkpoints onto a spatial grid (e.g., `0.1°` rounding) and chunk multi-coordinate requests (~50 coords/call) concurrently via `httpx.AsyncClient`.
  - Add in-memory/TTL cache for `(grid_lat, grid_lng, forecast_hour)` and handle timeouts/unavailable forecast horizons cleanly.
- [ ] **3.3 End-to-End Analysis Endpoint (`POST /api/routes/analyze/`)**
  - Validate inputs (`origin`, `destination`, `departure_time`, `load_weight_lbs`, `sampling_interval_miles`).
  - Return normalized `routes[]`, `recommended_route_id`, `recommendation_summary`, and a compact `corridor_forecast` (48-hour hourly intensity array for the heatmap slider).

**Gate:** `POST /api/routes/analyze/` returns real multi-route weather analysis for a cross-state trip in `< 2–3s` (and `< 300ms` on warm cache).

---

## Phase 4 — Core Frontend: Trip Planner, Route Cards & MapLibre Canvas
**Goal:** Functional desktop-first split workspace displaying real routes, safety recommendation, and interactive checkpoints.

- [ ] **4.1 Trip Planner Sidebar (`features/planner/`)**
  - Debounced origin/destination autocomplete.
  - Departure date/time picker, load weight input (`lbs`), and `10 / 25 / 50 mi` sampling toggle.
  - Loading, validation, and API-error states.
- [ ] **4.2 Safety Recommendation & Route Comparison (`features/routes/`)**
  - Prominent Recommended Route banner explaining *why* it won (Severe/High/No-Travel miles, duration, ETA) or warning if no route is safety-eligible.
  - 3 Route Comparison cards with risk-mile breakdown bars, average risk, ETA, and click-to-select/highlight behavior.
- [ ] **4.3 MapLibre Interactive Map (`features/map/`)**
  - Initialize MapLibre GL JS once; manage GeoJSON sources cleanly without re-creating the map on state changes.
  - Render alternative routes (dimmed) vs. selected/recommended route (highlighted, risk-colored segments).
  - Render native MapLibre `circle` layer for checkpoints + click/hover popup showing ETA, wind, rain, snow, temperature, and risk classification.

**Gate:** User can enter any two cities, inspect all returned routes on the map, click checkpoints, and see the recommended route update when load weight or departure time changes.

---

## Phase 5 — Weather Corridor Heatmap & 0–48h Forecast Slider
**Goal:** Smooth, 60fps corridor weather visualization across the 48-hour forecast window.

- [ ] **5.1 Corridor Weather Heatmap Layer**
  - Add MapLibre `heatmap` layer positioned below route lines and checkpoints, weighted by hourly weather severity/intensity.
  - Sync unified color ramp and legend across map, heatmap, and route cards.
- [ ] **5.2 0–48h Forecast Slider**
  - Build timeline scrubber (`+0h` to `+48h` with play/pause or step controls and formatted timestamp readout).
  - Update MapLibre GeoJSON source / `setData` directly on slider change without re-fetching routes or triggering full React tree re-renders.

**Gate:** Dragging the 0–48h slider smoothly animates the weather heatmap along the route corridor at 60fps.

---

## Phase 6 — QA, Responsive Polish & Edge-Case Hardening
**Goal:** Verify correctness, responsiveness, and failure resilience across all edge cases.

- [ ] **6.1 Responsive Layout**
  - Desktop split-pane (`sidebar + full map`), tablet collapsible drawer, and mobile stacked summary + map view.
- [ ] **6.2 Edge-Case & Resilience Testing**
  - Short routes (`< 25 miles`), very long routes (`> 1,500 miles` at `10 mi` sampling), `< 3` alternatives returned, `No Travel` on all routes, departure times near the 48h forecast boundary, and simulated upstream API timeouts.
- [ ] **6.3 Code & Performance Audit**
  - Verify no API keys in frontend bundle, clean TypeScript types, and zero console errors.

**Gate:** All checklist items in [plan.md §17](./plan.md#L950-L975) pass.

---

## Phase 7 — Deployment, Documentation & Loom Walkthrough
**Goal:** Live hosted application, clean GitHub repository, and walkthrough video.

- [ ] **7.1 Production Deployment**
  - Deploy Django backend (Render or Railway) with production `ALLOWED_HOSTS`, CORS, and env vars.
  - Deploy React frontend (Vercel) pointing to production backend URL.
  - Smoke-test full flow on live URLs.
- [ ] **7.2 Documentation**
  - Finalize `README.md` (setup, architecture, API docs, risk/load rules, known limitations) and `docs/risk-methodology.md`.
  - Add application screenshots.
- [ ] **7.3 Loom Walkthrough (7–8 min)**
  - Record live demo following the script in [plan.md §16](./plan.md#L930-L946) (trip input → 3 routes → ETA checkpoints → load-weight override → recommendation → heatmap + 48h slider → architecture).
