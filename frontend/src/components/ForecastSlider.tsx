import { useEffect, useMemo } from 'react';
import { Pause, Play } from 'lucide-react';
import type { CorridorForecast, RiskLevel } from '../types/routing';
import { RISK_COLORS, RISK_LABELS } from '../types/routing';

export type HeatmapMode = 'risk' | 'wind';

interface ForecastSliderProps {
  corridorForecast: CorridorForecast;
  activeHourIndex: number;
  isPlaying: boolean;
  heatmapMode: HeatmapMode;
  showProfile: boolean;
  onHourChange: (index: number) => void;
  onTogglePlay: () => void;
  onHeatmapModeChange: (mode: HeatmapMode) => void;
  onToggleProfile: () => void;
}

const SEV_TO_LEVEL: Record<number, RiskLevel> = {
  1: 'low',
  2: 'moderate',
  3: 'high',
  4: 'severe',
  5: 'no_travel',
};

export function ForecastSlider({
  corridorForecast,
  activeHourIndex,
  isPlaying,
  heatmapMode,
  showProfile,
  onHourChange,
  onTogglePlay,
  onHeatmapModeChange,
  onToggleProfile,
}: ForecastSliderProps) {
  const { hours, points } = corridorForecast;
  const maxIndex = Math.max(0, hours.length - 1);

  useEffect(() => {
    if (!isPlaying || maxIndex === 0) return;
    const interval = window.setInterval(() => {
      onHourChange(activeHourIndex >= maxIndex ? 0 : activeHourIndex + 1);
    }, 450);
    return () => window.clearInterval(interval);
  }, [isPlaying, activeHourIndex, maxIndex, onHourChange]);

  const telemetry = useMemo(() => {
    let peakWind = 0;
    let maxSev = 1;
    for (const pt of points) {
      const w = pt.wind_mph[activeHourIndex] ?? 0;
      const s = pt.severities[activeHourIndex] ?? 1;
      if (w > peakWind) peakWind = w;
      if (s > maxSev) maxSev = s;
    }
    const level = SEV_TO_LEVEL[maxSev] ?? 'low';
    return { peakWind, level };
  }, [points, activeHourIndex]);

  if (hours.length === 0) return null;

  const activeIso = hours[activeHourIndex] ?? hours[0];
  const formattedTime = new Date(activeIso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-md sm:px-5 sm:py-3.5">
      <div className="flex items-center gap-2.5 sm:gap-4">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause forecast animation' : 'Play forecast animation'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition hover:bg-slate-800 sm:h-10 sm:w-10"
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 text-xs sm:gap-2 sm:text-sm">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="hidden font-semibold text-slate-900 sm:inline">
                Weather Timeline
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                +{activeHourIndex}h
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums sm:px-2.5 sm:text-xs"
                style={{ backgroundColor: RISK_COLORS[telemetry.level] }}
              >
                {RISK_LABELS[telemetry.level]} · {telemetry.peakWind.toFixed(0)} mph
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onToggleProfile}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition sm:px-2.5 sm:text-xs ${
                  showProfile
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {showProfile ? 'Hide Profile' : 'Profile'}
              </button>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px] sm:text-xs">
                <button
                  type="button"
                  onClick={() => onHeatmapModeChange('risk')}
                  className={`rounded px-1.5 py-0.5 font-medium sm:px-2 ${
                    heatmapMode === 'risk'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Risk
                </button>
                <button
                  type="button"
                  onClick={() => onHeatmapModeChange('wind')}
                  className={`rounded px-1.5 py-0.5 font-medium sm:px-2 ${
                    heatmapMode === 'wind'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Wind
                </button>
              </div>
              <span className="hidden text-xs font-medium text-slate-600 tabular-nums sm:inline">
                {formattedTime}
              </span>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={maxIndex}
            step={1}
            value={activeHourIndex}
            onChange={(e) => onHourChange(Number(e.target.value))}
            aria-label="Forecast hour offset (0 to 48 hours)"
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-slate-900"
          />
          <div className="mt-1 flex justify-between text-xs font-medium text-slate-500 tabular-nums">
            <span>Departure</span>
            <span>+12h</span>
            <span>+24h</span>
            <span>+36h</span>
            <span>+48h</span>
          </div>
        </div>
      </div>
    </div>
  );
}
