'use client';

import React, { useState } from 'react';
import { BarChart3, DollarSign, Globe, MousePointerClick, TrendingUp, Zap } from 'lucide-react';
import { formatUsd, summarizeReturnMetrics } from '@/lib/formatters';

export interface MetricItem {
  id: string | number;
  date: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
}

export interface PlatformItem {
  platform: string;
  totalBudget?: number | null;
  totalSpend: number;
  totalClicks: number;
  totalConversions: number;
  totalRevenue?: number | null;
  metricRowCount?: number | null;
  revenueRowCount?: number | null;
  revenueCoveredSpend?: number | null;
  revenueCoverage?: string | null;
  avgCtr: number | null;
  avgCpc: number | null;
  conversionRate?: number | null;
  cpa?: number | null;
  roas?: number | null;
  roi?: number | null;
  avgRoi?: number | null;
  roiSource?: string | null;
}

interface AnalyticsChartsProps {
  metrics: MetricItem[];
  platformData?: PlatformItem[];
  onResetFilters?: () => void;
}

export default function AnalyticsCharts({ metrics, platformData = [], onResetFilters }: AnalyticsChartsProps) {
  const [activeChart, setActiveChart] = useState<'spend' | 'traffic' | 'efficiency' | 'platforms'>('spend');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Aggregate by date chronologically so multiple campaigns on the same day sum cleanly on the timeline
  const dailyAggMap = new Map<string, { id: string; date: string; impressions: number; clicks: number; spend: number; conversions: number }>();
  for (const m of metrics) {
    const dt = String(m.date).slice(0, 10);
    const cur = dailyAggMap.get(dt) || { id: dt, date: dt, impressions: 0, clicks: 0, spend: 0, conversions: 0 };
    cur.impressions += Number(m.impressions || 0);
    cur.clicks += Number(m.clicks || 0);
    cur.spend += Number(m.spend || 0);
    cur.conversions += Number(m.conversions || 0);
    dailyAggMap.set(dt, cur);
  }
  const sortedMetrics = Array.from(dailyAggMap.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  if (sortedMetrics.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-slate-500 dark:text-slate-400 shadow-xs space-y-3">
        <p className="font-medium">No performance records available for this selected date filter.</p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition"
          >
            Show All Time Records
          </button>
        )}
      </div>
    );
  }

  // Aggregated totals & undefined-safe ratio metrics (CTR, CPC, Conv. Rate, CPA)
  const ratioSummary = summarizeReturnMetrics(metrics);
  const aggCtr = ratioSummary.ctr !== null ? `${ratioSummary.ctr.toFixed(2)}%` : 'Unavailable';
  const aggCpc = ratioSummary.cpc !== null ? formatUsd(ratioSummary.cpc) : 'Unavailable';
  const aggConvRate = ratioSummary.conversionRate !== null ? `${ratioSummary.conversionRate.toFixed(2)}%` : 'Unavailable';
  const aggCpa = ratioSummary.cpa !== null ? formatUsd(ratioSummary.cpa) : 'Unavailable';

  // Dimension helpers
  const width = 800;
  const height = 260;
  const padding = { top: 20, right: 30, bottom: 40, left: 60 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const maxSpend = Math.max(...sortedMetrics.map((m) => m.spend), 10);
  const maxClicks = Math.max(...sortedMetrics.map((m) => m.clicks), 10);
  const maxConv = Math.max(...sortedMetrics.map((m) => m.conversions), 5);

  const getX = (idx: number) =>
    sortedMetrics.length === 1 ? padding.left + chartW / 2 : padding.left + (idx / (sortedMetrics.length - 1)) * chartW;
  const getY = (val: number, maxVal: number) => padding.top + chartH - (val / (maxVal || 1)) * chartH;

  const spendPoints = sortedMetrics.map((m, i) => `${getX(i)},${getY(m.spend, maxSpend)}`);
  const spendPath = `M ${spendPoints.join(' L ')}`;
  const spendArea =
    sortedMetrics.length > 1
      ? `${spendPath} L ${getX(sortedMetrics.length - 1)},${padding.top + chartH} L ${getX(0)},${padding.top + chartH} Z`
      : '';

  const clicksPoints = sortedMetrics.map((m, i) => `${getX(i)},${getY(m.clicks, maxClicks)}`);
  const clicksPath = `M ${clicksPoints.join(' L ')}`;

  const convPoints = sortedMetrics.map((m, i) => `${getX(i)},${getY(m.conversions, maxConv)}`);
  const convPath = `M ${convPoints.join(' L ')}`;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-500" />
            Performance & Marketing Trends
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Interactive telemetry curves aggregated across campaign days
          </p>
        </div>

        <div className="flex flex-wrap bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveChart('spend')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition ${
              activeChart === 'spend'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Spend Over Time
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('traffic')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition ${
              activeChart === 'traffic'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            Clicks & Conversions
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('efficiency')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition ${
              activeChart === 'efficiency'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            CTR & CPC
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('platforms')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition ${
              activeChart === 'platforms'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Platform Breakdown
          </button>
        </div>
      </div>

      {/* CHART 1: SPEND OVER TIME */}
      {activeChart === 'spend' && (
        <div className="space-y-3">
          <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400">
            <span>Daily Advertising Spend Trend ($ USD)</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Peak Day: {formatUsd(maxSpend)}
            </span>
          </div>

          <div className="relative w-full overflow-hidden">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 overflow-visible">
              <defs>
                <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = padding.top + chartH * (1 - pct);
                return (
                  <g key={i}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={padding.left + chartW}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padding.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      ${Math.round(maxSpend * pct)}
                    </text>
                  </g>
                );
              })}

              {spendArea && <path d={spendArea} fill="url(#spendGrad)" />}
              {sortedMetrics.length > 1 && (
                <path d={spendPath} fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" />
              )}

              {sortedMetrics.map((m, i) => {
                const cx = getX(i);
                const cy = getY(m.spend, maxSpend);
                return (
                  <g key={m.id || i} onMouseEnter={() => setHoverIndex(i)} onMouseLeave={() => setHoverIndex(null)}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hoverIndex === i ? 6 : 4}
                      className="fill-blue-500 stroke-white dark:stroke-slate-950 stroke-2 cursor-pointer transition-all"
                    />
                    {(i === 0 || i === Math.floor(sortedMetrics.length / 2) || i === sortedMetrics.length - 1) && (
                      <text
                        x={cx}
                        y={padding.top + chartH + 20}
                        textAnchor="middle"
                        className="fill-slate-400 dark:fill-slate-500 text-[10px]"
                      >
                        {m.date}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoverIndex !== null && sortedMetrics[hoverIndex] && (
              <div className="absolute top-2 right-4 bg-white/95 dark:bg-slate-950/90 border border-blue-500/40 rounded-xl p-3 shadow-xl backdrop-blur-md text-xs pointer-events-none">
                <p className="font-semibold text-slate-900 dark:text-white">{sortedMetrics[hoverIndex].date}</p>
                <p className="text-blue-600 dark:text-blue-400 mt-1">
                  Spend: ${sortedMetrics[hoverIndex].spend.toFixed(2)}
                </p>
                <p className="text-slate-600 dark:text-slate-300">Clicks: {sortedMetrics[hoverIndex].clicks}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CHART 2: CLICKS & CONVERSIONS */}
      {activeChart === 'traffic' && (
        <div className="space-y-3">
          <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400">
            <div className="flex gap-4">
              <span className="flex items-center gap-1.5">
                <strong className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> Clicks
              </span>
              <span className="flex items-center gap-1.5">
                <strong className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block" /> Conversions
              </span>
            </div>
            <span>
              Peak Clicks: {maxClicks.toLocaleString()} | Peak Conversions: {maxConv}
            </span>
          </div>

          <div className="relative w-full overflow-hidden">
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 overflow-visible">
              {[0, 0.5, 1].map((pct, i) => {
                const y = padding.top + chartH * (1 - pct);
                return (
                  <line
                    key={i}
                    x1={padding.left}
                    y1={y}
                    x2={padding.left + chartW}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray="3 3"
                  />
                );
              })}

              {sortedMetrics.length > 1 && (
                <>
                  <path d={clicksPath} fill="none" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" />
                  <path d={convPath} fill="none" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="round" />
                </>
              )}

              {sortedMetrics.map((m, i) => (
                <g key={i}>
                  <circle cx={getX(i)} cy={getY(m.clicks, maxClicks)} r="3.5" className="fill-blue-500" />
                  <circle cx={getX(i)} cy={getY(m.conversions, maxConv)} r="3.5" className="fill-purple-500" />
                  {(i === 0 || i === Math.floor(sortedMetrics.length / 2) || i === sortedMetrics.length - 1) && (
                    <text
                      x={getX(i)}
                      y={padding.top + chartH + 20}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px]"
                    >
                      {m.date}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* CHART 3: CTR, CPC, CONV RATE & CPA EFFICIENCY */}
      {activeChart === 'efficiency' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              Click-Through Rate (CTR)
            </p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{aggCtr}</p>
            <p className="text-[11px] text-slate-500">Total Clicks / Total Impressions</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              Cost Per Click (CPC)
            </p>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{aggCpc}</p>
            <p className="text-[11px] text-slate-500">Total Spend / Total Clicks</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              Conversion Rate
            </p>
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{aggConvRate}</p>
            <p className="text-[11px] text-slate-500">Total Conversions / Total Clicks</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
              Cost Per Acquisition (CPA)
            </p>
            <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{aggCpa}</p>
            <p className="text-[11px] text-slate-500">Total Spend / Total Conversions</p>
          </div>
        </div>
      )}

      {/* CHART 4: PLATFORM BREAKDOWN */}
      {activeChart === 'platforms' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-blue-500" />
            Platform Spend & Efficiency Matrix
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {platformData.map((p) => {
              const isPartialRev = p.revenueCoverage === 'partial' || p.roiSource === 'partial_revenue';
              const isZeroSpend = p.roiSource === 'zero_spend';
              const isUnaggSourceRoi = p.roiSource === 'reported_roi_unaggregated';
              const hasValidRoas = p.roas !== null && p.roas !== undefined;
              const hasValidRoi = p.roi !== null && p.roi !== undefined;

              return (
                <div
                  key={p.platform}
                  className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{p.platform}</span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                        hasValidRoas
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                          : isPartialRev
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                          : 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20'
                      }`}
                    >
                      {hasValidRoas
                        ? `${p.roas!.toFixed(2)}x ROAS`
                        : isPartialRev
                        ? `ROAS Unavailable (Partial ${p.revenueRowCount ?? '?'}/${p.metricRowCount ?? '?'})`
                        : isZeroSpend
                        ? 'ROAS Unavailable (Zero Spend)'
                        : 'ROAS / ROI Unavailable'}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex justify-between">
                      <span>Spend:</span>
                      <span className="text-slate-900 dark:text-white font-mono">{formatUsd(p.totalSpend)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Net ROI (%):</span>
                      <span
                        className={`font-mono font-semibold ${
                          hasValidRoi
                            ? p.roi! < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400 font-sans font-normal'
                        }`}
                      >
                        {hasValidRoi
                          ? `${p.roi!.toFixed(2)}%`
                          : isPartialRev
                          ? 'Incomplete Revenue'
                          : isUnaggSourceRoi
                          ? 'Source ROI Only (Unaggregated)'
                          : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Conversions:</span>
                      <span className="text-purple-600 dark:text-purple-400 font-mono">{p.totalConversions.toLocaleString('en-US')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>CTR:</span>
                      <span className="text-blue-600 dark:text-blue-400 font-mono">
                        {p.avgCtr !== null && p.avgCtr !== undefined ? `${p.avgCtr.toFixed(2)}%` : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>CPC:</span>
                      <span className="text-amber-600 dark:text-amber-400 font-mono">
                        {p.avgCpc !== null && p.avgCpc !== undefined ? formatUsd(p.avgCpc) : 'Unavailable'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
