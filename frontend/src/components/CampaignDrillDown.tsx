'use client';

import React from 'react';
import { useQuery } from '@apollo/client/react';
import { X } from 'lucide-react';
import { GET_DAILY_METRICS } from '@/graphql/campaignMutations';
import { Campaign, DailyMetric, DailyMetricsData } from '@/types/graphql';
import DataSourceBadge from '@/components/DataSourceBadge';

interface CampaignDrillDownProps {
  campaign: Campaign;
  onClose: () => void;
}

export default function CampaignDrillDown({ campaign, onClose }: CampaignDrillDownProps) {
  const { data, loading } = useQuery<DailyMetricsData>(GET_DAILY_METRICS, {
    variables: { campaignId: campaign.id },
    fetchPolicy: 'cache-and-network',
  });

  const metrics = data?.getDailyMetrics || [];

  // Aggregates
  const totalSpend = metrics.reduce((acc: number, m: DailyMetric) => acc + Number(m.spend || 0), 0);
  const totalClicks = metrics.reduce((acc: number, m: DailyMetric) => acc + Number(m.clicks || 0), 0);
  const totalImpressions = metrics.reduce((acc: number, m: DailyMetric) => acc + Number(m.impressions || 0), 0);
  const totalConversions = metrics.reduce((acc: number, m: DailyMetric) => acc + Number(m.conversions || 0), 0);
  const totalRevenue = metrics.reduce(
    (acc: number, m: DailyMetric) => acc + (m.revenue !== null && m.revenue !== undefined ? Number(m.revenue) : 0),
    0
  );
  const hasReportedRevenue = metrics.some((m: DailyMetric) => m.revenue !== null && m.revenue !== undefined);
  const reportedRois = metrics
    .map((m: DailyMetric) => m.reportedRoi)
    .filter((v): v is number => v !== null && v !== undefined);
  const ctr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';
  const cpc = totalClicks > 0 ? (totalSpend / totalClicks).toFixed(2) : '0.00';

  let roiDisplay = '—';
  let roiLabel = 'Calculated ROI';
  if (hasReportedRevenue && totalSpend > 0) {
    roiDisplay = `${(totalRevenue / totalSpend).toFixed(2)}x`;
    roiLabel = 'Realized ROI';
  } else if (reportedRois.length > 0) {
    const avgRep = reportedRois.reduce((a, b) => a + b, 0) / reportedRois.length;
    roiDisplay = `${avgRep.toFixed(2)}x`;
    roiLabel = 'Reported ROI';
  } else if (totalSpend > 0 && totalConversions > 0) {
    roiDisplay = `${((totalConversions * 45.0) / totalSpend).toFixed(2)}x`;
    roiLabel = 'Est. ROI (Benchmark)';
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
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{campaign.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                {campaign.platform}
              </span>
              <DataSourceBadge source={campaign.dataSource} version={campaign.datasetVersion} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Campaign ID #{campaign.id} • Allocated Budget: ${Number(campaign.budget).toLocaleString()}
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
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Total Spend</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">${totalSpend.toFixed(2)}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Total Clicks</p>
            <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">{totalClicks.toLocaleString()}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Avg CTR / CPC</p>
            <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {ctr}% <span className="text-slate-400 font-normal">/</span> ${cpc}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">{roiLabel}</p>
            <p className="text-xl font-bold text-purple-600 dark:text-purple-400 mt-1">{roiDisplay}</p>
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                  {metrics.map((m: DailyMetric) => {
                    const rowCtr = m.impressions > 0 ? ((m.clicks / m.impressions) * 100).toFixed(2) : '0.00';
                    return (
                      <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/20">
                        <td className="py-2.5 px-4 text-slate-900 dark:text-white font-mono">{m.date}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                          {Number(m.impressions).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-blue-600 dark:text-blue-400 font-mono">
                          {Number(m.clicks).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-emerald-600 dark:text-emerald-400 font-mono">
                          ${Number(m.spend).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-4 text-purple-600 dark:text-purple-400 font-mono">{m.conversions}</td>
                        <td className="py-2.5 px-4 text-amber-600 dark:text-amber-400 font-mono">{rowCtr}%</td>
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
