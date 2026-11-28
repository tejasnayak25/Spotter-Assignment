import { useMemo } from 'react';
import type { AnalyzedRoute } from '../types/routing';
import { RISK_COLORS } from '../types/routing';

interface CorridorWeatherChartProps {
  route: AnalyzedRoute;
  selectedCheckpointIndex: number | null;
  onSelectCheckpoint: (index: number) => void;
}

export function CorridorWeatherChart({
  route,
  selectedCheckpointIndex,
  onSelectCheckpoint,
}: CorridorWeatherChartProps) {
  const points = useMemo(() => {
    return route.checkpoints.map((cp) => ({
      index: cp.index,
      miles: cp.distance_from_start_miles,
      wind: cp.weather?.wind_speed_mph ?? 0,
      rain: cp.weather?.rain_in_hr ?? 0,
      snow: cp.weather?.snow_in_hr ?? 0,
      color: cp.risk ? RISK_COLORS[cp.risk.level] : '#94a3b8',
      label: cp.risk?.label ?? 'Unknown',
    }));
  }, [route]);

  if (points.length < 2) return null;

  const width = 560;
  const height = 92;
  const padX = 14;
  const padTop = 12;
  const padBottom = 18;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const maxMiles = Math.max(1, points[points.length - 1].miles);
  const maxWind = Math.max(50, ...points.map((p) => p.wind + 5));

  const coords = points.map((p) => {
    const x = padX + (p.miles / maxMiles) * plotW;
    const y = padTop + plotH - (p.wind / maxWind) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
    padTop + plotH
  ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const y35 = padTop + plotH - (35 / maxWind) * plotH;

  return (
    <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 px-5 py-3 shadow-lg backdrop-blur-md">
      <div className="mb-1.5 flex items-center justify-between text-[13px]">
        <span className="font-semibold text-slate-800">
          Wind &amp; Risk Profile · {route.name}
        </span>
        <span className="text-slate-600 tabular-nums">
          Peak {Math.max(...points.map((p) => p.wind)).toFixed(0)} mph ·{' '}
          {maxMiles.toFixed(0)} mi
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-24 w-full overflow-visible"
        role="img"
        aria-label="Mile-by-mile wind speed and weather risk profile"
      >
        <defs>
          <linearGradient id="windAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f172a" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* 35 mph high-wind reference line */}
        <line
          x1={padX}
          y1={y35}
          x2={width - padX}
          y2={y35}
          stroke="#ea580c"
          strokeWidth="1"
          strokeDasharray="3 3"
          strokeOpacity="0.55"
        />
        <text
          x={width - padX}
          y={y35 - 3}
          textAnchor="end"
          fontSize="8.5"
          fill="#ea580c"
        >
          35 mph
        </text>

        <path d={areaPath} fill="url(#windAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#334155"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />

        {coords.map((c) => {
          const isSelected = c.index === selectedCheckpointIndex;
          return (
            <g
              key={c.index}
              onClick={() => onSelectCheckpoint(c.index)}
              className="cursor-pointer"
            >
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5.5 : 3.5}
                fill={c.color}
                stroke={isSelected ? '#0f172a' : '#ffffff'}
                strokeWidth={isSelected ? 2 : 1.25}
              />
            </g>
          );
        })}

        {/* Mile axis labels */}
        <text x={padX} y={height - 3} fontSize="9" fill="#64748b">
          0 mi
        </text>
        <text
          x={padX + plotW / 2}
          y={height - 3}
          textAnchor="middle"
          fontSize="9"
          fill="#64748b"
        >
          {(maxMiles / 2).toFixed(0)} mi
        </text>
        <text
          x={width - padX}
          y={height - 3}
          textAnchor="end"
          fontSize="9"
          fill="#64748b"
        >
          {maxMiles.toFixed(0)} mi
        </text>
      </svg>
    </div>
  );
}
