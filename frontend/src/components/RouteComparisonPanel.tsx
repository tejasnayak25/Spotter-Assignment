import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import type { AnalyzedRoute, DepartureAdvice } from '../types/routing';
import { RISK_COLORS } from '../types/routing';

interface RouteComparisonPanelProps {
  routes: AnalyzedRoute[];
  recommendedRouteId: string | null;
  hasSafeRoute: boolean;
  recommendationExplanation: string;
  departureAdvice: DepartureAdvice | null;
  selectedRouteId: string | null;
  selectedCheckpointIndex: number | null;
  onSelectRoute: (routeId: string) => void;
  onSelectCheckpoint: (index: number | null) => void;
  onApplyDepartureAdvice: (isoTime: string) => void;
}

export function formatDuration(seconds: number): string {
  const totalMins = Math.round(seconds / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function formatEta(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function summarizeRouteWeather(route: AnalyzedRoute): string {
  const m = route.metrics;
  if (m.no_travel_miles > 0) {
    return `${m.no_travel_miles.toFixed(0)} mi of Do Not Travel weather`;
  }
  if (m.severe_miles > 0) {
    return `${m.severe_miles.toFixed(0)} mi of severe weather`;
  }
  if (m.high_miles > 0) {
    return `${m.high_miles.toFixed(0)} mi of high-risk weather`;
  }
  if (m.moderate_miles > 0) {
    return `${m.moderate_miles.toFixed(0)} mi of moderate weather`;
  }
  return 'Clear weather expected all the way';
}

function RiskBar({ route }: { route: AnalyzedRoute }) {
  const { metrics } = route;
  const total =
    metrics.low_miles +
      metrics.moderate_miles +
      metrics.high_miles +
      metrics.severe_miles +
      metrics.no_travel_miles || 1;

  const segments = [
    { key: 'low', miles: metrics.low_miles, color: RISK_COLORS.low, label: 'Low' },
    {
      key: 'moderate',
      miles: metrics.moderate_miles,
      color: RISK_COLORS.moderate,
      label: 'Moderate',
    },
    { key: 'high', miles: metrics.high_miles, color: RISK_COLORS.high, label: 'High' },
    { key: 'severe', miles: metrics.severe_miles, color: RISK_COLORS.severe, label: 'Severe' },
    {
      key: 'no_travel',
      miles: metrics.no_travel_miles,
      color: RISK_COLORS.no_travel,
      label: 'No Travel',
    },
  ].filter((s) => s.miles > 0);

  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
        {segments.map((seg) => (
          <div
            key={seg.key}
            style={{
              width: `${(seg.miles / total) * 100}%`,
              backgroundColor: seg.color,
            }}
            title={`${seg.label}: ${seg.miles.toFixed(1)} mi`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-slate-600 tabular-nums">
        {segments.map((seg) => (
          <span key={seg.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: seg.color }}
            />
            {seg.label}: {seg.miles.toFixed(0)} mi
          </span>
        ))}
      </div>
    </div>
  );
}

export function RouteComparisonPanel({
  routes,
  recommendedRouteId,
  hasSafeRoute,
  departureAdvice,
  selectedRouteId,
  selectedCheckpointIndex,
  onSelectRoute,
  onSelectCheckpoint,
  onApplyDepartureAdvice,
}: RouteComparisonPanelProps) {
  const [showCheckpoints, setShowCheckpoints] = useState(false);
  const [hazardsOnly, setHazardsOnly] = useState(false);
  const recommendedRoute = routes.find((r) => r.id === recommendedRouteId) ?? null;
  const selectedRoute =
    routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

  const visibleCheckpoints = selectedRoute
    ? hazardsOnly
      ? selectedRoute.checkpoints.filter((cp) => (cp.risk?.severity ?? 1) >= 2)
      : selectedRoute.checkpoints
    : [];
  const hazardCount = selectedRoute
    ? selectedRoute.checkpoints.filter((cp) => (cp.risk?.severity ?? 1) >= 2).length
    : 0;

  return (
    <div className="divide-y divide-slate-200">
      {/* Plain-Language Decision Banner */}
      <div
        className={`px-5 py-4 ${
          hasSafeRoute ? 'bg-emerald-50/70' : 'bg-red-50/80'
        }`}
      >
        <div className="flex items-center gap-2">
          {hasSafeRoute ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-red-600" />
          )}
          <span
            className={`text-xs font-bold uppercase tracking-wider ${
              hasSafeRoute ? 'text-emerald-800' : 'text-red-800'
            }`}
          >
            {hasSafeRoute ? 'Safest Route Recommended' : 'Do Not Travel Warning'}
          </span>
        </div>

        {recommendedRoute ? (
          <>
            <p className="mt-1.5 text-base font-semibold text-slate-900">
              Take {recommendedRoute.name}
            </p>
            <p className="mt-1 text-sm text-slate-700">
              {summarizeRouteWeather(recommendedRoute)} · Arrives{' '}
              <span className="font-medium">
                {formatEta(recommendedRoute.estimated_arrival)}
              </span>
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-sm font-medium text-red-900">
            All routes hit dangerous Do Not Travel conditions for this departure time.
          </p>
        )}

        {departureAdvice && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2.5 text-xs text-slate-700">
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              <span>
                Leaving <strong>+{departureAdvice.recommended_offset_hours}h later</strong>{' '}
                gives smoother weather along this corridor.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onApplyDepartureAdvice(departureAdvice.recommended_departure_time)
              }
              className="shrink-0 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Try +{departureAdvice.recommended_offset_hours}h
            </button>
          </div>
        )}
      </div>

      {/* Route Options */}
      <div className="px-5 py-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Route Options ({routes.length})
          </h2>
          <span className="text-xs text-slate-400">Click a route to view</span>
        </div>

        <div className="space-y-3">
          {routes.map((route) => {
            const isSelected = route.id === selectedRoute?.id;
            const isRecommended = route.id === recommendedRouteId;
            const hasNoTravel = route.metrics.no_travel_miles > 0;

            return (
              <button
                key={route.id}
                type="button"
                onClick={() => onSelectRoute(route.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <div className="mb-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold text-slate-900">
                        {route.name}
                      </span>
                      {isRecommended && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          Best
                        </span>
                      )}
                      {hasNoTravel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          No Travel
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-slate-600 tabular-nums">
                      <span className="font-medium text-slate-800">
                        {formatDuration(route.duration_seconds)}
                      </span>
                      <span>·</span>
                      <span>{route.distance_miles.toFixed(0)} mi</span>
                      <span>·</span>
                      <span>ETA {formatEta(route.estimated_arrival)}</span>
                    </div>
                  </div>
                </div>

                <RiskBar route={route} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Checkpoint List */}
      {selectedRoute && (
        <div>
          <button
            type="button"
            onClick={() => setShowCheckpoints((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <span>
              Stops &amp; Weather ({selectedRoute.checkpoints.length})
            </span>
            {showCheckpoints ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {showCheckpoints && (
            <div className="border-t border-slate-200">
              <div className="flex items-center justify-between bg-slate-50 px-5 py-2.5 text-xs">
                <span className="text-slate-600 tabular-nums">
                  {hazardCount} weather alert{hazardCount === 1 ? '' : 's'}
                </span>
                <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setHazardsOnly(false)}
                    className={`rounded px-2.5 py-1 font-medium ${
                      !hazardsOnly
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({selectedRoute.checkpoints.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHazardsOnly(true)}
                    className={`rounded px-2.5 py-1 font-medium ${
                      hazardsOnly
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Alerts ({hazardCount})
                  </button>
                </div>
              </div>

              {visibleCheckpoints.length === 0 ? (
                <p className="px-5 py-4 text-center text-sm text-slate-500">
                  Clear weather across all checkpoints on this route.
                </p>
              ) : (
                <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                  {visibleCheckpoints.map((cp) => {
                    const isActive = cp.index === selectedCheckpointIndex;
                    const color = cp.risk ? RISK_COLORS[cp.risk.level] : '#94a3b8';
                    return (
                      <button
                        key={cp.index}
                        type="button"
                        onClick={() => onSelectCheckpoint(cp.index)}
                        className={`flex w-full items-center justify-between gap-2 px-5 py-2.5 text-left text-[13px] transition ${
                          isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {cp.distance_from_start_miles.toFixed(0)} mi
                          </span>
                          <span className="truncate text-slate-600">
                            {cp.risk ? cp.risk.reason : 'No forecast'}
                          </span>
                        </div>
                        <div className="shrink-0 text-right font-medium text-slate-600 tabular-nums">
                          {cp.weather ? `${cp.weather.wind_speed_mph} mph` : '—'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
