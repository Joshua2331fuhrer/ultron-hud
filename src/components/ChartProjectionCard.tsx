import { useMemo, useState } from "react";
import { BarChart3, X } from "lucide-react";
import type { ChartCardData, ThemePalette } from "../types/assistant";

interface ChartProjectionCardProps {
  card: ChartCardData;
  palette: ThemePalette;
  onDismiss: (id: string) => void;
}

const SLICE_COLORS = [
  "#22d3ee",
  "#3b82f6",
  "#fbbf24",
  "#34d399",
  "#a78bfa",
  "#fb7185",
  "#38bdf8",
  "#f97316",
];

function formatValue(val: number, unit?: string): string {
  const formatted = Number.isInteger(val) ? val.toLocaleString() : val.toFixed(1);
  if (!unit) return formatted;
  return unit === "$" ? `$${formatted}` : `${formatted}${unit}`;
}

export function ChartProjectionCard({
  card,
  palette,
  onDismiss,
}: ChartProjectionCardProps) {
  const [mode, setMode] = useState<"bar" | "line" | "donut">(card.chartType);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const safeSeries = useMemo(
    () =>
      card.series
        .filter((d) => typeof d.value === "number" && !Number.isNaN(d.value))
        .slice(0, 12),
    [card.series]
  );

  const maxVal = useMemo(
    () => Math.max(1, ...safeSeries.map((d) => d.value)),
    [safeSeries]
  );
  const totalVal = useMemo(
    () => safeSeries.reduce((acc, d) => acc + Math.max(0, d.value), 0),
    [safeSeries]
  );

  const activeItem =
    hoveredIdx !== null && safeSeries[hoveredIdx]
      ? safeSeries[hoveredIdx]
      : safeSeries[0];

  return (
    <div>
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
          <h3 className="font-display text-sm font-semibold text-white truncate">
            {card.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onDismiss(card.id)}
          aria-label="Dismiss chart"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mode Switcher + Inspected Point Readout */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="inline-flex rounded-lg bg-black/45 p-0.5 border border-white/10">
          {(["bar", "line", "donut"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setMode(t)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono-hud uppercase transition-colors cursor-pointer ${
                mode === t
                  ? `${palette.bgSoftClass} ${palette.textClass}`
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {activeItem && (
          <div className="text-[11px] font-mono-hud text-slate-200 truncate">
            <span className="text-slate-400">{activeItem.label}: </span>
            <span style={{ color: palette.accentHex }}>
              {formatValue(activeItem.value, card.unit)}
            </span>
          </div>
        )}
      </div>

      {/* Chart Viewport */}
      <div className="rounded-lg border border-white/10 bg-black/50 p-3">
        {safeSeries.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">
            No numeric data points provided.
          </p>
        ) : mode === "bar" ? (
          <div className="space-y-2">
            {safeSeries.map((pt, idx) => {
              const pct = Math.max(4, Math.round((Math.max(0, pt.value) / maxVal) * 100));
              const isHighlighted = hoveredIdx === idx;
              return (
                <div
                  key={`${pt.label}-${idx}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-300 truncate pr-2">{pt.label}</span>
                    <span className="font-mono-hud text-slate-200 shrink-0">
                      {formatValue(pt.value, card.unit)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          idx === 0 || isHighlighted ? palette.accentHex : palette.secondaryHex,
                        opacity: hoveredIdx !== null && !isHighlighted ? 0.55 : 1,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : mode === "line" ? (
          <div>
            <svg viewBox="0 0 280 120" className="w-full h-32 overflow-visible">
              {/* Grid lines */}
              {[0.25, 0.5, 0.75, 1].map((g) => (
                <line
                  key={g}
                  x1="10"
                  x2="270"
                  y1={100 - g * 82}
                  y2={100 - g * 82}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="3 3"
                />
              ))}
              {(() => {
                const coords = safeSeries.map((pt, i) => {
                  const x =
                    safeSeries.length === 1
                      ? 140
                      : 14 + (i / (safeSeries.length - 1)) * 252;
                  const y = 100 - (Math.max(0, pt.value) / maxVal) * 82;
                  return { x, y, pt, i };
                });
                const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
                const areaPoints = `14,100 ${polylinePoints} ${coords[coords.length - 1].x},100`;
                return (
                  <>
                    <polygon points={areaPoints} fill={palette.glowRgba} />
                    <polyline
                      fill="none"
                      stroke={palette.accentHex}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polylinePoints}
                    />
                    {coords.map((c) => (
                      <g
                        key={c.i}
                        onMouseEnter={() => setHoveredIdx(c.i)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={hoveredIdx === c.i ? 5.5 : 3.5}
                          fill="#ffffff"
                          stroke={palette.accentHex}
                          strokeWidth="2"
                        />
                        <text
                          x={c.x}
                          y={114}
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize="8.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {c.pt.label.slice(0, 6)}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 110 110" className="w-28 h-28 shrink-0 -rotate-90">
              {(() => {
                const radius = 38;
                const circumference = 2 * Math.PI * radius;
                let cumulativeOffset = 0;
                return safeSeries.map((pt, idx) => {
                  const share = totalVal > 0 ? Math.max(0, pt.value) / totalVal : 0;
                  const segLength = share * circumference;
                  const strokeOffset = -cumulativeOffset;
                  cumulativeOffset += segLength;
                  const color = SLICE_COLORS[idx % SLICE_COLORS.length];
                  return (
                    <circle
                      key={`${pt.label}-${idx}`}
                      cx="55"
                      cy="55"
                      r={radius}
                      fill="none"
                      stroke={color}
                      strokeWidth={hoveredIdx === idx ? 16 : 13}
                      strokeDasharray={`${segLength} ${circumference}`}
                      strokeDashoffset={strokeOffset}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="cursor-pointer transition-all duration-200"
                    />
                  );
                });
              })()}
            </svg>
            <div className="min-w-0 flex-1 space-y-1.5">
              {safeSeries.slice(0, 6).map((pt, idx) => (
                <div
                  key={`${pt.label}-${idx}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                    />
                    <span className="truncate text-slate-300">{pt.label}</span>
                  </div>
                  <span className="font-mono-hud text-slate-200 shrink-0">
                    {formatValue(pt.value, card.unit)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {card.summary && (
        <p className="mt-2 text-xs text-slate-300 leading-relaxed">{card.summary}</p>
      )}
    </div>
  );
}
