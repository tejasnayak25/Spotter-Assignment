# Spotter — Weather-Aware Truck Routing

A weather-aware truck routing and dispatch decision-support platform built with **React, TypeScript, Tailwind CSS, MapLibre GL JS** and **Django, Django REST Framework, `httpx`, `pytest`**.

## Key Features

- **Up to 3 Route Alternatives:** Server-side Mapbox Directions integration returning normalized GeoJSON geometries and segment durations without fabricating missing alternatives.
- **Road-Geometry Checkpoints (`10 / 25 / 50 mi`):** Haversine polyline interpolation along actual route geometry, including origin and exact destination mileage.
- **ETA-Matched Weather Evaluation:** Evaluates wind (`mph`), rain (`in/hr`), snowfall (`cm → in/hr`), and temperature (`°F`) at each checkpoint's estimated arrival time via batched, `0.1°` grid-cached Open-Meteo requests.
- **Truck Load-Weight Risk Engine:** Deterministic 5-tier weather classification (`Low` → `No Travel`) with load-weight wind overrides (`>30,000 lb` and `>40,000 lb`).
- **Safety-First Recommendation:** Lexicographic ranking (`severe_miles`, `high_miles`, `average_risk`, `duration_seconds`) with a `No Travel` safety-eligibility gate.
- **60fps Weather Heatmap & 0–48h Timeline:** Native MapLibre `heatmap`, risk-colored route segments, hover/click checkpoint inspection, and a 48-hour forecast scrubber.

## Architecture

- `frontend/` — Vite + React + TypeScript + MapLibre GL JS (Carto Voyager basemap, zero API keys in browser)
- `backend/` — Django + DRF (`routes/`, `weather/`, `risk/`, `recommendations/`)
- `docs/risk-methodology.md` — Risk thresholds, load overrides, and recommendation logic

## API Endpoints

- `GET /api/health/` — Service health check
- `GET /api/geocode/?q=...` — Server-side place autocomplete proxy
- `POST /api/routes/analyze/` — Full routing, checkpoint weather, risk, recommendation, and 48h corridor forecast

## Local Development

### 1. Environment Variables
Copy `.env.example` to `.env` in the repository root and set `MAPBOX_ACCESS_TOKEN`.

### 2. Backend
```bash
cd backend
uv sync
uv run pytest -v
uv run python manage.py runserver 8000
```

### 3. Frontend
```bash
cd frontend
npm install
npm run dev -- --port 5173
```

## Deployment

- **Backend (Render):** Configured via [render.yaml](./render.yaml) and [backend/Procfile](./backend/Procfile) (`gunicorn`). Set `MAPBOX_ACCESS_TOKEN`, `CORS_ALLOWED_ORIGINS`, and `ALLOWED_HOSTS`.
- **Frontend (Vercel):** Deploy `frontend/` with [frontend/vercel.json](./frontend/vercel.json) and `VITE_API_BASE_URL` pointing to the deployed backend.
