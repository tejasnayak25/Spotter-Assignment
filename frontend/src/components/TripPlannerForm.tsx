import { ArrowUpDown, Loader2 } from 'lucide-react';
import type { CoordinateInput } from '../types/routing';
import { LocationAutocomplete } from './LocationAutocomplete';

interface TripPlannerFormProps {
  origin: CoordinateInput | null;
  destination: CoordinateInput | null;
  departureLocal: string;
  loadWeightLbs: number;
  samplingInterval: 10 | 25 | 50;
  isAnalyzing: boolean;
  onOriginChange: (val: CoordinateInput | null) => void;
  onDestinationChange: (val: CoordinateInput | null) => void;
  onSwapLocations: () => void;
  onDepartureChange: (val: string) => void;
  onLoadWeightChange: (val: number) => void;
  onSamplingChange: (val: 10 | 25 | 50) => void;
  onSubmit: () => void;
}

const SAMPLING_OPTIONS: (10 | 25 | 50)[] = [10, 25, 50];

export function TripPlannerForm({
  origin,
  destination,
  departureLocal,
  loadWeightLbs,
  samplingInterval,
  isAnalyzing,
  onOriginChange,
  onDestinationChange,
  onSwapLocations,
  onDepartureChange,
  onLoadWeightChange,
  onSamplingChange,
  onSubmit,
}: TripPlannerFormProps) {
  const canSubmit = Boolean(origin && destination && departureLocal && !isAnalyzing);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) onSubmit();
      }}
      className="space-y-4 border-b border-slate-200 px-5 py-5"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex-1 space-y-2.5">
          <LocationAutocomplete
            id="origin-input"
            label="Starting Location"
            placeholder="Starting city or address"
            value={origin}
            onChange={onOriginChange}
            dotColor="bg-emerald-600"
          />
          <LocationAutocomplete
            id="destination-input"
            label="Destination"
            placeholder="Where are you heading?"
            value={destination}
            onChange={onDestinationChange}
            dotColor="bg-rose-600"
          />
        </div>
        <button
          type="button"
          onClick={onSwapLocations}
          disabled={!origin && !destination}
          title="Swap start and destination"
          aria-label="Swap start and destination"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40"
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="departure-input"
            className="mb-1.5 block text-[13px] font-medium text-slate-700"
          >
            Departure Date &amp; Time
          </label>
          <input
            id="departure-input"
            type="datetime-local"
            value={departureLocal}
            onChange={(e) => onDepartureChange(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <div>
          <label
            htmlFor="load-weight-input"
            className="mb-1.5 block text-[13px] font-medium text-slate-700"
          >
            Truck Load Weight (lbs)
          </label>
          <input
            id="load-weight-input"
            type="number"
            min={0}
            max={120000}
            step={1000}
            value={loadWeightLbs}
            onChange={(e) => onLoadWeightChange(Math.max(0, Number(e.target.value) || 0))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>
      </div>

      {loadWeightLbs > 30000 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {loadWeightLbs > 40000
            ? 'Heavy load (>40,000 lbs): stricter crosswind safety limits applied.'
            : 'Heavy load (>30,000 lbs): 45+ mph winds marked Do Not Travel.'}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-[13px] font-medium text-slate-700">Check every</span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          {SAMPLING_OPTIONS.map((miles) => (
            <button
              key={miles}
              type="button"
              onClick={() => onSamplingChange(miles)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                samplingInterval === miles
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {miles} mi
            </button>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
      >
        {isAnalyzing && <Loader2 className="h-4 w-4 animate-spin" />}
        {isAnalyzing ? 'Checking Weather...' : 'Find Safest Route'}
      </button>
    </form>
  );
}
