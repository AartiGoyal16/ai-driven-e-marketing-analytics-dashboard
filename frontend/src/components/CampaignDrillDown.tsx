'use client';

import React from 'react';
import { useQuery } from '@apollo/client/react';
import { X } from 'lucide-react';
import { GET_DAILY_METRICS } from '@/graphql/campaignMutations';
import { Campaign, DailyMetric, DailyMetricsData } from '@/types/graphql';
import DataSourceBadge from '@/components/DataSourceBadge';
import { formatUsd, summarizeReturnMetrics } from '@/lib/formatters';

export type DrillDownDateRange = 'all' | 'today' | '7d' | '30d' | '90d' | 'custom';

interface CampaignDrillDownProps {
  campaign: Campaign;
  kaggleDatasetId?: string | null;
  range?: DrillDownDateRange;
  startDate?: string;
  endDate?: string;
  onClose: () => void;
}

const RANGE_LABELS: Record<Exclude<DrillDownDateRange, 'custom'>, string> = {
  all: 'All Time',
  today: 'Today',
  '7d': 'Last 7 Days',
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
};

export default function CampaignDrillDown({
  campaign,
  kaggleDatasetId,
  range,
  startDate,
  endDate,
  onClose,
}: CampaignDrillDownProps) {
  const isInvalidCustomRange = range === 'custom' && Boolean(startDate && endDate && startDate > endDate);

  const { data, loading } = useQuery<DailyMetricsData>(GET_DAILY_METRICS, {
    variables: {
      campaignId: campaign.id,
      kaggleDatasetId: kaggleDatasetId || undefined,
      range: range && range !== 'custom' ? range : undefined,
      startDate: range === 'custom' && startDate ? startDate : undefined,
      endDate: range === 'custom' && endDate ? endDate : undefined,
    },
    skip: isInvalidCustomRange,
    fetchPolicy: 'cache-and-network',
  });

  const dateScopeLabel =
    range === 'custom'
      ? `${startDate || 'Start'} to ${endDate || 'End'}`
      : range
      ? RANGE_LABELS[range]
      : 'All Time';

  const metrics = isInvalidCustomRange ? [] : data?.getDailyMetrics || [];

  const summary = summarizeReturnMetrics(metrics);
  const {
    totalSpend,
    totalClicks,
    totalConversions,
    totalRevenue,
    ctr: aggCtr,
    cpc: aggCpc,
    conversionRate: aggConvRate,
    cpa: aggCpa,
    revenueRowCount,
    metricRowCount,
    reportedRoiCount,
    revenueCoverage,
    roas,
    roiPct,
    statusReason,
  } = summary;

  const ctr = aggCtr !== null ? `${aggCtr.toFixed(2)}%` : 'Unavailable';
  const cpc = aggCpc !== null ? formatUsd(aggCpc) : 'Unavailable';
  const convRate = aggConvRate !== null ? `${aggConvRate.toFixed(2)}%` : 'Unavailable';
  const cpa = aggCpa !== null ? formatUsd(aggCpa) : 'Unavailable';

  let roasDisplay = 'Unavailable';
  let roiDisplay = 'Unavailable';
  let roiSubtitle = 'No reported revenue';

  if (revenueCoverage === 'complete' && roas !== null && roiPct !== null) {
    roasDisplay = `${roas.toFixed(2)}x`;
    roiDisplay = `${roiPct.toFixed(2)}%`;
    roiSubtitle = `Revenue: ${formatUsd(totalRevenue)}`;
  } else if (statusReason === 'partial_revenue') {
    roiSubtitle = `Incomplete revenue (${revenueRowCount}/${metricRowCount} rows: ${formatUsd(totalRevenue)}; missing not zeroed)`;
  } else if (statusReason === 'zero_spend') {
    roiSubtitle = `Revenue: ${formatUsd(totalRevenue)} (Zero spend — ROAS/ROI undefined)`;
  } else if (statusReason === 'reported_roi_unaggregated') {
    roiSubtitle = `Source has ${reportedRoiCount} row reported_roi entries only (revenue missing)`;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-start pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{campaign.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                {campaign.platform}
              </span>
              <DataSourceBadge source={campaign.dataSource} version={campaign.datasetVersion} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {campaign.isAggregate ? 'Aggregate Record (no campaign_id in source)' : `Campaign ID #${campaign.id}`}
              {' • '}
              {campaign.budget !== null && campaign.budget !== undefined
                ? `Allocated Budget: ${formatUsd(campaign.budget)}`
                : 'Allocated Budget: Unavailable (Spend only)'}
              {campaign.country ? ` • ${campaign.country}` : ''}
              {campaign.industry ? ` • ${campaign.industry}` : ''}
              {' • '}
              Date Filter: {dateScopeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drill-down"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Aggregated KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Total Spend</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatUsd(totalSpend)}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Clicks / Conversions</p>
            <p className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-1">
              {totalClicks.toLocaleString()} <span className="text-slate-400 font-normal">/</span> {totalConversions.toLocaleString()}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">CTR / CPC</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              {ctr} <span className="text-slate-400 font-normal">/</span> {cpc}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Conv. Rate / CPA</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              {convRate} <span className="text-slate-400 font-normal">/</span> {cpa}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">ROAS</p>
            <p className="text-lg font-bold text-indigo-600 dark:text-indigo-400 mt-1">{roasDisplay}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">ROI</p>
            <p className="text-lg font-bold text-purple-600 dark:text-purple-400 mt-1">{roiDisplay}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">{roiSubtitle}</p>
          </div>
        </div>

        {/* Daily Metrics Log Table */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
            Historical Daily Performance Telemetry
          </h4>
          {loading ? (
            <div className="p-8 text-center text-slate-500 text-xs">Loading campaign metrics...</div>
          ) : metrics.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No daily telemetry entries logged yet for this campaign.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Impressions</th>
                    <th className="py-2.5 px-4">Clicks</th>
                    <th className="py-2.5 px-4">Spend</th>
                    <th className="py-2.5 px-4">Conversions</th>
                    <th className="py-2.5 px-4">CTR</th>
                    <th className="py-2.5 px-4">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                  {metrics.map((m: DailyMetric) => {
                    const hasRowImp = m.impressions !== null && m.impressions !== undefined && Number(m.impressions) > 0;
                    const hasRowClicks = m.clicks !== null && m.clicks !== undefined;
                    const rowCtr =
                      hasRowImp && hasRowClicks
                        ? `${((Number(m.clicks) / Number(m.impressions)) * 100).toFixed(2)}%`
                        : 'Unavailable';
                    return (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/20">
                        <td className="py-2.5 px-4 text-slate-900 dark:text-white font-mono">{m.date}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                          {m.impressions !== null && m.impressions !== undefined ? Number(m.impressions).toLocaleString() : 'Unavailable'}
                        </td>
                        <td className="py-2.5 px-4 text-blue-600 dark:text-blue-400 font-mono">
                          {m.clicks !== null && m.clicks !== undefined ? Number(m.clicks).toLocaleString() : 'Unavailable'}
                        </td>
                        <td className="py-2.5 px-4 text-emerald-600 dark:text-emerald-400 font-mono">
                          {formatUsd(m.spend)}
                        </td>
                        <td className="py-2.5 px-4 text-purple-600 dark:text-purple-400 font-mono">
                          {m.conversions !== null && m.conversions !== undefined ? m.conversions : 'Unavailable'}
                        </td>
                        <td className="py-2.5 px-4 text-amber-600 dark:text-amber-400 font-mono">{rowCtr}</td>
                        <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 font-mono">
                          {m.revenue !== null && m.revenue !== undefined ? formatUsd(m.revenue) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-white rounded-xl transition"
          >
            Close Drill-Down
          </button>
        </div>
      </div>
    </div>
  );
}
