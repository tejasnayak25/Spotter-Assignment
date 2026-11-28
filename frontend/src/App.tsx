import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Map as MapIcon, SlidersHorizontal } from 'lucide-react';
import { analyzeRoutes, checkHealth } from './services/api';
import type {
  AnalyzeRoutesResponse,
  CoordinateInput,
  HealthResponse,
} from './types/routing';
import { TripPlannerForm } from './components/TripPlannerForm';
import { RouteComparisonPanel } from './components/RouteComparisonPanel';
import { RouteMap } from './components/RouteMap';

function defaultDepartureLocal(): string {
  const now = new Date();
  now.setHours(now.getHours() + 1, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:00`;
}

interface SampleCorridor {
  title: string;
  subtitle: string;
  origin: CoordinateInput;
  destination: CoordinateInput;
  loadWeightLbs: number;
}

const SAMPLE_CORRIDORS: SampleCorridor[] = [
  {
    title: 'Denver, CO → Chicago, IL',
    subtitle: 'I-80 / I-76 Corridor · 35,000 lbs',
    origin: { lat: 39.7392, lng: -104.9903, label: 'Denver, Colorado, United States' },
    destination: { lat: 41.8781, lng: -87.6298, label: 'Chicago, Illinois, United States' },
    loadWeightLbs: 35000,
  },
  {
    title: 'Seattle, WA → Salt Lake City, UT',
    subtitle: 'Mountain Pass & Heavy Freight · 44,000 lbs',
    origin: { lat: 47.6062, lng: -122.3321, label: 'Seattle, Washington, United States' },
    destination: { lat: 40.7608, lng: -111.891, label: 'Salt Lake City, Utah, United States' },
    loadWeightLbs: 44000,
  },
  {
    title: 'Dallas, TX → Atlanta, GA',
    subtitle: 'I-20 Freight Lane · 28,000 lbs',
    origin: { lat: 32.7767, lng: -96.797, label: 'Dallas, Texas, United States' },
    destination: { lat: 33.749, lng: -84.388, label: 'Atlanta, Georgia, United States' },
    loadWeightLbs: 28000,
  },
];

function SpotterLogo() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="6" fill="#0F172A" />
      <path
        d="M7 19L12.5 9L16.5 15.5L21 9"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21" cy="9" r="2" fill="#10B981" />
    </svg>
  );
}

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [origin, setOrigin] = useState<CoordinateInput | null>(null);
  const [destination, setDestination] = useState<CoordinateInput | null>(null);
  const [departureLocal, setDepartureLocal] = useState<string>(defaultDepartureLocal);
  const [loadWeightLbs, setLoadWeightLbs] = useState<number>(35000);
  const [samplingInterval, setSamplingInterval] = useState<10 | 25 | 50>(25);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeRoutesResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedCheckpointIndex, setSelectedCheckpointIndex] = useState<number | null>(
    null
  );

  const [activeHourIndex, setActiveHourIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mobileView, setMobileView] = useState<'panel' | 'map'>('panel');

  useEffect(() => {
    checkHealth()
      .then(setHealth)
      .catch((err: unknown) => {
        setHealthError(err instanceof Error ? err.message : 'API unreachable');
      });
  }, []);

  async function runAnalysis(
    orig: CoordinateInput,
    dest: CoordinateInput,
    weight: number,
    customIsoDeparture?: string
  ) {
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setIsPlaying(false);
    setActiveHourIndex(0);
    setSelectedCheckpointIndex(null);

    try {
      const isoDeparture =
        customIsoDeparture ?? new Date(departureLocal).toISOString();
      const result = await analyzeRoutes({
        origin: orig,
        destination: dest,
        departure_time: isoDeparture,
        load_weight_lbs: weight,
        sampling_interval_miles: samplingInterval,
      });
      setAnalysis(result);
      setSelectedRouteId(
        result.recommended_route_id ?? result.routes[0]?.id ?? null
      );
      setMobileView('map');
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'Failed to analyze routes'
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  function handleAnalyze() {
    if (!origin || !destination) return;
    runAnalysis(origin, destination, loadWeightLbs);
  }

  function handleSampleCorridor(sample: SampleCorridor) {
    setOrigin(sample.origin);
    setDestination(sample.destination);
    setLoadWeightLbs(sample.loadWeightLbs);
    runAnalysis(sample.origin, sample.destination, sample.loadWeightLbs);
  }

  function handleSelectRoute(routeId: string) {
    setSelectedRouteId(routeId);
    setSelectedCheckpointIndex(null);
  }

  function handleSwap() {
    setOrigin(destination);
    setDestination(origin);
  }

  function handleApplyDepartureAdvice(isoTime: string) {
    if (!origin || !destination) return;
    const d = new Date(isoTime);
    const pad = (n: number) => String(n).padStart(2, '0');
    const localStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
      d.getDate()
    )}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    setDepartureLocal(localStr);
    runAnalysis(origin, destination, loadWeightLbs, isoTime);
  }

  function handleReset() {
    setAnalysis(null);
    setAnalyzeError(null);
    setSelectedRouteId(null);
    setSelectedCheckpointIndex(null);
    setOrigin(null);
    setDestination(null);
    setIsPlaying(false);
    setActiveHourIndex(0);
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      {/* Clean Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 sm:h-16 sm:px-6">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <SpotterLogo />
            <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              spotter
            </span>
            <span className="hidden text-sm font-medium text-slate-400 sm:inline">
              Route Weather
            </span>
          </div>

          {analysis && origin && destination && (
            <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-4 text-sm text-slate-500 lg:flex">
              <span className="max-w-52 truncate font-medium text-slate-800">
                {origin.label.split(',')[0]}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="max-w-52 truncate font-medium text-slate-800">
                {destination.label.split(',')[0]}
              </span>
              <span className="text-slate-300">·</span>
              <span className="tabular-nums">
                {loadWeightLbs.toLocaleString()} lbs
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {analysis && (
            <button
              type="button"
              onClick={handleReset}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 sm:px-3.5 sm:text-sm"
            >
              Reset
            </button>
          )}
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 md:hidden">
            <button
              type="button"
              onClick={() => setMobileView('panel')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium sm:px-3 sm:text-sm ${
                mobileView === 'panel'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Routes
            </button>
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium sm:px-3 sm:text-sm ${
                mobileView === 'map'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Map
            </button>
          </div>

          {healthError && (
            <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">
              Backend Offline
            </span>
          )}
          {health && !health.mapbox_configured && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              Mapbox Token Needed
            </span>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left Dispatch Panel */}
        <aside
          className={`${
            mobileView === 'panel' ? 'flex' : 'hidden'
          } h-full w-full shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white md:flex md:w-[370px] lg:w-[450px]`}
        >
          <TripPlannerForm
            origin={origin}
            destination={destination}
            departureLocal={departureLocal}
            loadWeightLbs={loadWeightLbs}
            samplingInterval={samplingInterval}
            isAnalyzing={isAnalyzing}
            onOriginChange={setOrigin}
            onDestinationChange={setDestination}
            onSwapLocations={handleSwap}
            onDepartureChange={setDepartureLocal}
            onLoadWeightChange={setLoadWeightLbs}
            onSamplingChange={setSamplingInterval}
            onSubmit={handleAnalyze}
          />

          {analyzeError && (
            <div className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{analyzeError}</span>
            </div>
          )}

          {analysis ? (
            <RouteComparisonPanel
              routes={analysis.routes}
              recommendedRouteId={analysis.recommended_route_id}
              hasSafeRoute={analysis.has_safe_route}
              recommendationExplanation={analysis.recommendation_explanation}
              departureAdvice={analysis.departure_advice}
              selectedRouteId={selectedRouteId}
              selectedCheckpointIndex={selectedCheckpointIndex}
              onSelectRoute={handleSelectRoute}
              onSelectCheckpoint={setSelectedCheckpointIndex}
              onApplyDepartureAdvice={handleApplyDepartureAdvice}
            />
          ) : (
            <div className="px-5 py-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Try a Sample Route
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {SAMPLE_CORRIDORS.map((sample) => (
                  <button
                    key={sample.title}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => handleSampleCorridor(sample)}
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left transition first:rounded-t-xl last:rounded-b-xl hover:bg-slate-50 disabled:opacity-50"
                  >
                    <div>
                      <div className="text-[15px] font-semibold text-slate-900">
                        {sample.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {sample.subtitle}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Right Map Canvas */}
        <main
          className={`${
            mobileView === 'map' ? 'block' : 'hidden'
          } min-h-0 flex-1 md:block`}
        >
          <RouteMap
            routes={analysis?.routes ?? []}
            selectedRouteId={selectedRouteId}
            selectedCheckpointIndex={selectedCheckpointIndex}
            corridorForecast={analysis?.corridor_forecast ?? null}
            activeHourIndex={activeHourIndex}
            isPlaying={isPlaying}
            onSelectRoute={handleSelectRoute}
            onSelectCheckpoint={setSelectedCheckpointIndex}
            onHourChange={setActiveHourIndex}
            onTogglePlay={() => setIsPlaying((p) => !p)}
          />
        </main>
      </div>
    </div>
  );
}

export default App;
