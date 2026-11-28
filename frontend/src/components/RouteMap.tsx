import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoJSONSource,
  LngLatBounds,
  Map as MapLibreMap,
  type MapMouseEvent,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(maplibreWorkerUrl);
import { CloudRain, Flame, Maximize2, Snowflake, Thermometer, Wind, X } from 'lucide-react';
import type {
  AnalyzedRoute,
  CorridorForecast,
  RiskLevel,
} from '../types/routing';
import { RISK_COLORS, RISK_LABELS } from '../types/routing';
import { CorridorWeatherChart } from './CorridorWeatherChart';
import { ForecastSlider, type HeatmapMode } from './ForecastSlider';
import { formatEta } from './RouteComparisonPanel';

const CARTO_VOYAGER_STYLE =
  'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';

type GeoJSONFeature = {
  type: 'Feature';
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'LineString'; coordinates: [number, number][] };
  properties: Record<string, unknown>;
};

type GeoJSONFeatureCollection = {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
};

interface RouteMapProps {
  routes: AnalyzedRoute[];
  selectedRouteId: string | null;
  selectedCheckpointIndex: number | null;
  corridorForecast: CorridorForecast | null;
  activeHourIndex: number;
  isPlaying: boolean;
  onSelectRoute: (routeId: string) => void;
  onSelectCheckpoint: (index: number | null) => void;
  onHourChange: (idx: number) => void;
  onTogglePlay: () => void;
}

function buildHeatmapGeoJSON(
  corridor: CorridorForecast | null,
  hourIndex: number,
  mode: HeatmapMode
): GeoJSONFeatureCollection {
  if (!corridor || corridor.points.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: corridor.points.map((pt) => {
      const sev = pt.severities[hourIndex] ?? 1;
      const wind = pt.wind_mph[hourIndex] ?? 0;
      const weight =
        mode === 'wind'
          ? Math.min(1, Math.max(0.2, wind / 55))
          : sev <= 1
          ? 0.28
          : sev === 2
          ? 0.52
          : sev === 3
          ? 0.75
          : sev === 4
          ? 0.92
          : 1.0;

      return {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [pt.lng, pt.lat],
        },
        properties: {
          severity: sev,
          weight,
          wind_mph: wind,
        },
      };
    }),
  };
}

function findNearestCoordIndex(
  coords: [number, number][],
  lat: number,
  lng: number,
  startFrom: number
): number {
  let bestIdx = startFrom;
  let bestDist = Infinity;
  for (let i = startFrom; i < coords.length; i++) {
    const dx = coords[i][0] - lng;
    const dy = coords[i][1] - lat;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function buildSelectedSegmentsGeoJSON(
  route: AnalyzedRoute | null
): GeoJSONFeatureCollection {
  if (!route || route.geometry.coordinates.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }

  const coords = route.geometry.coordinates;
  const cps = route.checkpoints;
  if (cps.length < 2) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: route.geometry,
          properties: { color: RISK_COLORS.low },
        },
      ],
    };
  }

  const cpIndices: number[] = [];
  let cursor = 0;
  for (const cp of cps) {
    const idx = findNearestCoordIndex(coords, cp.lat, cp.lng, cursor);
    cpIndices.push(idx);
    cursor = idx;
  }

  const features: GeoJSONFeature[] = [];
  for (let i = 0; i < cps.length - 1; i++) {
    const startIdx = cpIndices[i];
    const endIdx = i === cps.length - 2 ? coords.length - 1 : cpIndices[i + 1];
    const segCoords = coords.slice(startIdx, Math.max(startIdx + 2, endIdx + 1));
    if (segCoords.length < 2) continue;

    const sev1 = cps[i].risk?.severity ?? 1;
    const sev2 = cps[i + 1].risk?.severity ?? 1;
    const maxSev = Math.max(sev1, sev2);
    const levelMap: Record<number, RiskLevel> = {
      1: 'low',
      2: 'moderate',
      3: 'high',
      4: 'severe',
      5: 'no_travel',
    };
    const color = RISK_COLORS[levelMap[maxSev] ?? 'low'];

    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: segCoords,
      },
      properties: { color },
    });
  }

  return { type: 'FeatureCollection', features };
}

function buildCheckpointsGeoJSON(
  route: AnalyzedRoute | null,
  selectedCheckpointIndex: number | null
): GeoJSONFeatureCollection {
  if (!route) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: route.checkpoints.map((cp) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [cp.lng, cp.lat],
      },
      properties: {
        index: cp.index,
        distanceMiles: cp.distance_from_start_miles,
        riskLabel: cp.risk ? cp.risk.label : 'No forecast',
        windMph: cp.weather ? cp.weather.wind_speed_mph : null,
        color: cp.risk ? RISK_COLORS[cp.risk.level] : '#64748b',
        isEndpoint: cp.index === 0 || cp.index === route.checkpoints.length - 1,
        endpointLabel:
          cp.index === 0
            ? 'A'
            : cp.index === route.checkpoints.length - 1
            ? 'B'
            : '',
        isSelected: cp.index === selectedCheckpointIndex,
      },
    })),
  };
}

export function RouteMap({
  routes,
  selectedRouteId,
  selectedCheckpointIndex,
  corridorForecast,
  activeHourIndex,
  isPlaying,
  onSelectRoute,
  onSelectCheckpoint,
  onHourChange,
  onTogglePlay,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('risk');

  const fitAllRoutes = useCallback(() => {
    const map = mapRef.current;
    if (!map || routes.length === 0) return;
    const bounds = new LngLatBounds();
    for (const r of routes) {
      for (const coord of r.geometry.coordinates) {
        bounds.extend(coord as [number, number]);
      }
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: 70, maxZoom: 10, duration: 600 });
    }
  }, [routes]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId]
  );

  const selectedCheckpoint = useMemo(() => {
    if (!selectedRoute || selectedCheckpointIndex === null) return null;
    return (
      selectedRoute.checkpoints.find((c) => c.index === selectedCheckpointIndex) ??
      null
    );
  }, [selectedRoute, selectedCheckpointIndex]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: CARTO_VOYAGER_STYLE,
      center: [-98.5795, 39.8283],
      zoom: 3.8,
      attributionControl: false,
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-left');

    map.on('load', () => {
      setMapReady(true);

      map.addSource('corridor-heatmap', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('alt-routes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('selected-route-segments', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('route-checkpoints', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'weather-heatmap-layer',
        type: 'heatmap',
        source: 'corridor-heatmap',
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 3, 1.35, 8, 2.1],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 3, 24, 6, 38, 10, 58],
          'heatmap-opacity': 0.78,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(22, 163, 74, 0)',
            0.08,
            'rgba(22, 163, 74, 0.30)',
            0.25,
            'rgba(22, 163, 74, 0.50)',
            0.45,
            'rgba(234, 179, 8, 0.72)',
            0.65,
            'rgba(249, 115, 22, 0.85)',
            0.85,
            'rgba(220, 38, 38, 0.92)',
            1,
            'rgba(127, 29, 29, 0.98)',
          ],
        },
      });

      map.addLayer({
        id: 'alt-routes-layer',
        type: 'line',
        source: 'alt-routes',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#94a3b8',
          'line-width': 4,
          'line-opacity': 0.65,
        },
      });

      map.addLayer({
        id: 'selected-route-casing',
        type: 'line',
        source: 'selected-route-segments',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 8,
          'line-opacity': 0.95,
        },
      });

      map.addLayer({
        id: 'selected-route-layer',
        type: 'line',
        source: 'selected-route-segments',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5,
          'line-opacity': 0.95,
        },
      });

      map.addLayer({
        id: 'checkpoints-layer',
        type: 'circle',
        source: 'route-checkpoints',
        paint: {
          'circle-radius': [
            'case',
            ['get', 'isSelected'],
            9,
            ['get', 'isEndpoint'],
            10,
            4.5,
          ],
          'circle-color': [
            'case',
            ['==', ['get', 'endpointLabel'], 'A'],
            '#059669',
            ['==', ['get', 'endpointLabel'], 'B'],
            '#e11d48',
            ['get', 'color'],
          ],
          'circle-stroke-width': ['case', ['get', 'isSelected'], 2.5, 1.5],
          'circle-stroke-color': ['case', ['get', 'isSelected'], '#0f172a', '#ffffff'],
        },
      });

      map.addLayer({
        id: 'endpoint-labels-layer',
        type: 'symbol',
        source: 'route-checkpoints',
        filter: ['get', 'isEndpoint'],
        layout: {
          'text-field': ['get', 'endpointLabel'],
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });

      const hoverPopup = new Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
      });
      popupRef.current = hoverPopup;

      map.on('mousemove', 'checkpoints-layer', (e) => {
        map.getCanvas().style.cursor = 'pointer';
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const props = feat.properties ?? {};
        const coords = feat.geometry.coordinates as [number, number];
        const mile = Number(props.distanceMiles ?? 0).toFixed(0);
        const riskLabel = String(props.riskLabel ?? 'Unknown');
        const wind = props.windMph !== null && props.windMph !== undefined ? ` · ${props.windMph} mph` : '';
        hoverPopup
          .setLngLat(coords)
          .setHTML(
            `<div style="font-family:Inter,sans-serif;font-size:12px;color:#0f172a;padding:2px 4px;">
              <strong>Mile ${mile}</strong> · ${riskLabel}${wind}
            </div>`
          )
          .addTo(map);
      });
      map.on('mouseleave', 'checkpoints-layer', () => {
        map.getCanvas().style.cursor = '';
        hoverPopup.remove();
      });
      map.on('mouseenter', 'alt-routes-layer', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'alt-routes-layer', () => {
        map.getCanvas().style.cursor = '';
      });
    });

    const observer = new ResizeObserver(() => {
      map.resize();
    });
    observer.observe(containerRef.current);

    mapRef.current = map;
    return () => {
      observer.disconnect();
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleCheckpointClick = (e: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: ['checkpoints-layer'],
      });
      if (!features.length) return;
      const idx = features[0].properties?.index;
      if (typeof idx === 'number') {
        onSelectCheckpoint(idx);
      }
    };

    const handleAltRouteClick = (e: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: ['alt-routes-layer'],
      });
      if (!features.length) return;
      const rid = features[0].properties?.routeId;
      if (typeof rid === 'string') {
        onSelectRoute(rid);
      }
    };

    map.on('click', 'checkpoints-layer', handleCheckpointClick);
    map.on('click', 'alt-routes-layer', handleAltRouteClick);
    return () => {
      map.off('click', 'checkpoints-layer', handleCheckpointClick);
      map.off('click', 'alt-routes-layer', handleAltRouteClick);
    };
  }, [onSelectRoute, onSelectCheckpoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const altFeatures: GeoJSONFeature[] = routes
      .filter((r) => r.id !== selectedRoute?.id)
      .map((r) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: { routeId: r.id },
      }));

    (map.getSource('alt-routes') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: altFeatures,
    });

    (
      map.getSource('selected-route-segments') as GeoJSONSource | undefined
    )?.setData(buildSelectedSegmentsGeoJSON(selectedRoute));

    if (routes.length > 0) {
      fitAllRoutes();
    }
  }, [routes, selectedRoute, fitAllRoutes, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    (
      map.getSource('route-checkpoints') as GeoJSONSource | undefined
    )?.setData(buildCheckpointsGeoJSON(selectedRoute, selectedCheckpointIndex));

    if (selectedCheckpoint) {
      map.easeTo({
        center: [selectedCheckpoint.lng, selectedCheckpoint.lat],
        duration: 350,
      });
    }
  }, [selectedRoute, selectedCheckpointIndex, selectedCheckpoint, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    map.setLayoutProperty(
      'weather-heatmap-layer',
      'visibility',
      showHeatmap ? 'visible' : 'none'
    );

    (
      map.getSource('corridor-heatmap') as GeoJSONSource | undefined
    )?.setData(buildHeatmapGeoJSON(corridorForecast, activeHourIndex, heatmapMode));
  }, [corridorForecast, activeHourIndex, showHeatmap, heatmapMode, mapReady]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right Unified Toolbar: Legend + Fit + Heatmap */}
      <div className="pointer-events-auto absolute right-3 top-3 z-10 flex max-w-[calc(100%-4rem)] flex-wrap items-center justify-end gap-2 sm:right-4 sm:top-4 sm:gap-2.5">
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-sm backdrop-blur-md sm:gap-3 sm:px-3.5 sm:py-2 sm:text-[13px]">
          {(['low', 'moderate', 'high', 'severe', 'no_travel'] as RiskLevel[]).map(
            (lvl) => (
              <span key={lvl} className="inline-flex items-center gap-1.5 text-slate-700">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: RISK_COLORS[lvl] }}
                />
                <span className="hidden font-medium lg:inline">
                  {RISK_LABELS[lvl]}
                </span>
              </span>
            )
          )}
        </div>

        {corridorForecast && (
          <>
            {routes.length > 0 && (
              <button
                type="button"
                onClick={fitAllRoutes}
                title="Fit route to view"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-md transition hover:bg-slate-50 sm:px-3.5 sm:py-2 sm:text-[13px]"
              >
                <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Fit
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition sm:px-3.5 sm:py-2 sm:text-[13px] ${
                showHeatmap
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Flame className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {showHeatmap ? 'Heatmap' : 'Off'}
            </button>
          </>
        )}
      </div>

      {/* Checkpoint Inspector Card */}
      {selectedCheckpoint && (
        <div className="pointer-events-auto absolute left-3 right-3 top-16 z-20 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-md sm:left-14 sm:right-auto sm:top-4 sm:w-80">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 tabular-nums">
                Mile {selectedCheckpoint.distance_from_start_miles.toFixed(1)}
              </span>
              <h4 className="text-[15px] font-semibold text-slate-900 tabular-nums">
                ETA {formatEta(selectedCheckpoint.estimated_arrival)}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => onSelectCheckpoint(null)}
              aria-label="Close checkpoint details"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedCheckpoint.risk ? (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
                  style={{
                    backgroundColor: RISK_COLORS[selectedCheckpoint.risk.level],
                  }}
                >
                  {selectedCheckpoint.risk.label}
                </span>
                <span className="text-[13px] text-slate-700">
                  {selectedCheckpoint.risk.reason}
                </span>
              </div>

              {selectedCheckpoint.weather && (
                <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-100 bg-slate-50 p-3 text-[13px] text-slate-700 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Wind className="h-4 w-4 text-slate-500" />
                    {selectedCheckpoint.weather.wind_speed_mph} mph
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Thermometer className="h-4 w-4 text-slate-500" />
                    {selectedCheckpoint.weather.temperature_f} °F
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CloudRain className="h-4 w-4 text-slate-500" />
                    {selectedCheckpoint.weather.rain_in_hr} in/hr
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Snowflake className="h-4 w-4 text-slate-500" />
                    {selectedCheckpoint.weather.snow_in_hr} in/hr
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-amber-700">
              Forecast unavailable for this arrival time (outside 4-day horizon).
            </p>
          )}
        </div>
      )}

      {/* Bottom Weather Profile (expandable) + 0-48h Forecast Slider */}
      {corridorForecast && corridorForecast.hours.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-2.5 right-2.5 z-10 mx-auto max-w-3xl space-y-2 sm:bottom-5 sm:left-4 sm:right-4 sm:space-y-2.5">
          {showProfile && selectedRoute && (
            <CorridorWeatherChart
              route={selectedRoute}
              selectedCheckpointIndex={selectedCheckpointIndex}
              onSelectCheckpoint={(idx) => onSelectCheckpoint(idx)}
            />
          )}
          <ForecastSlider
            corridorForecast={corridorForecast}
            activeHourIndex={activeHourIndex}
            isPlaying={isPlaying}
            heatmapMode={heatmapMode}
            showProfile={showProfile}
            onHourChange={onHourChange}
            onTogglePlay={onTogglePlay}
            onHeatmapModeChange={setHeatmapMode}
            onToggleProfile={() => setShowProfile((v) => !v)}
          />
        </div>
      )}
    </div>
  );
}
