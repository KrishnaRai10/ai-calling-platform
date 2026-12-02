"use client";

import React, { useState } from "react";
import { formatCurrency } from "@/lib/validators";
import type { MonthlyRevenueCostPoint } from "@/types";

export function RevenueCostChart({
  data,
}: {
  data: MonthlyRevenueCostPoint[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showProfitLine, setShowProfitLine] = useState(true);

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-500">
        No monthly revenue data available.
      </div>
    );
  }

  const width = 820;
  const height = 280;
  const padLeft = 58;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 38;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(
    100,
    ...data.map((d) => Math.max(d.revenue_usd, d.cost_usd))
  );
  const yCeiling = Math.ceil(maxVal / 50) * 50;

  const groupW = chartW / data.length;
  const barW = Math.min(18, Math.max(8, groupW * 0.28));

  const yPos = (val: number) =>
    padTop + chartH - (Math.max(0, val) / yCeiling) * chartH;

  const profitPoints = data
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = yPos(d.profit_usd);
      return `${cx},${cy}`;
    })
    .join(" ");

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-500" />
            Revenue
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
            Carrier &amp; AI Cost
          </span>
          {showProfitLine && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-emerald-500" />
              Net Profit
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowProfitLine((p) => !p)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          {showProfitLine ? "Hide Profit Line" : "Show Profit Line"}
        </button>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[600px] h-auto select-none"
          role="img"
          aria-label="Monthly Revenue vs Cost Chart"
        >
          {/* Horizontal Grid Lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const val = yCeiling * ratio;
            const y = yPos(val);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray={ratio === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                >
                  ${Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* Grouped Bars */}
          {data.map((d, i) => {
            const gx = padLeft + i * groupW + groupW / 2;
            const revX = gx - barW - 2;
            const costX = gx + 2;
            const revY = yPos(d.revenue_usd);
            const costY = yPos(d.cost_usd);
            const baseY = yPos(0);
            const isHovered = hoverIdx === i;

            return (
              <g
                key={d.month}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                {/* Hover highlight column */}
                <rect
                  x={padLeft + i * groupW + 2}
                  y={padTop}
                  width={Math.max(4, groupW - 4)}
                  height={chartH}
                  rx={6}
                  className={
                    isHovered
                      ? "fill-slate-100/80 dark:fill-slate-800/60"
                      : "fill-transparent"
                  }
                />

                {/* Revenue Bar */}
                <rect
                  x={revX}
                  y={revY}
                  width={barW}
                  height={Math.max(2, baseY - revY)}
                  rx={4}
                  className={
                    isHovered
                      ? "fill-indigo-500 dark:fill-indigo-400 transition-colors"
                      : "fill-indigo-600 dark:fill-indigo-500 transition-colors"
                  }
                />

                {/* Cost Bar */}
                <rect
                  x={costX}
                  y={costY}
                  width={barW}
                  height={Math.max(2, baseY - costY)}
                  rx={4}
                  className={
                    isHovered
                      ? "fill-slate-400 dark:fill-slate-500 transition-colors"
                      : "fill-slate-300 dark:fill-slate-700 transition-colors"
                  }
                />

                {/* Month Label */}
                <text
                  x={gx}
                  y={height - 12}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${
                    isHovered
                      ? "fill-slate-900 dark:fill-white font-semibold"
                      : "fill-slate-500 dark:fill-slate-400"
                  }`}
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          {/* Profit Trend Line Overlay */}
          {showProfitLine && data.length > 1 && (
            <g className="pointer-events-none">
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={profitPoints}
              />
              {data.map((d, i) => {
                const cx = padLeft + i * groupW + groupW / 2;
                const cy = yPos(d.profit_usd);
                return (
                  <circle
                    key={d.month}
                    cx={cx}
                    cy={cy}
                    r={hoverIdx === i ? 4.5 : 3}
                    className="fill-emerald-500 stroke-white dark:stroke-slate-900"
                    strokeWidth={1.5}
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Interactive Summary Bar below SVG */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 text-xs">
          {activePoint ? (
            <>
              <span className="font-semibold text-slate-900 dark:text-white">
                {activePoint.label} ({activePoint.calls_count.toLocaleString()} calls)
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                  Rev: {formatCurrency(activePoint.revenue_usd)}
                </span>
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  Cost: {formatCurrency(activePoint.cost_usd)}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Profit: {formatCurrency(activePoint.profit_usd)}
                </span>
              </div>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Hover over any month column to inspect revenue, cost, profit, and call volume.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
