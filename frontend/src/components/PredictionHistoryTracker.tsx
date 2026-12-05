'use client';

import React, { useState } from 'react';
import { useQuery, useMutation } from '@apollo/client/react';
import { Check, ChevronLeft, ChevronRight, History, X } from 'lucide-react';
import { GET_PREDICTION_HISTORY, GET_PREDICTION_STATS, UPDATE_ACTUAL_ROI_MUTATION } from '@/graphql/campaignMutations';
import { PredictionStatsData, PredictionHistoryData, PredictionHistoryItem } from '@/types/graphql';
import DataSourceBadge from '@/components/DataSourceBadge';
import { formatUsd } from '@/lib/formatters';
import { canMutatePredictions, normalizeRoleKey } from '@/lib/roles';

interface PredictionHistoryTrackerProps {
  activeDataSource?: string;
  userRole?: string;
}

export default function PredictionHistoryTracker({
  activeDataSource,
  userRole,
}: PredictionHistoryTrackerProps) {
  const canAudit = userRole ? canMutatePredictions(userRole) : true;
  const roleKey = userRole ? normalizeRoleKey(userRole) : 'analyst';
  const initialSource = activeDataSource && activeDataSource !== 'All' ? activeDataSource : 'All';
  const [page, setPage] = useState(1);
  const [sourceFilter, setSourceFilter] = useState(initialSource);
  const [prevExternalSource, setPrevExternalSource] = useState(activeDataSource);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actualRoiInput, setActualRoiInput] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (activeDataSource !== prevExternalSource) {
    setPrevExternalSource(activeDataSource);
    setSourceFilter(activeDataSource && activeDataSource !== 'All' ? activeDataSource : 'All');
    setPage(1);
  }

  const queryDataSource = sourceFilter !== 'All' ? sourceFilter : undefined;

  const { data: statsData, refetch: refetchStats } = useQuery<PredictionStatsData>(GET_PREDICTION_STATS, {
    variables: { dataSource: queryDataSource },
    fetchPolicy: 'cache-and-network',
  });

  const { data: historyData, loading, error, refetch: refetchHistory } = useQuery<PredictionHistoryData>(GET_PREDICTION_HISTORY, {
    variables: {
      page,
      limit: 10,
      dataSource: queryDataSource,
    },
    fetchPolicy: 'cache-and-network',
  });

  const [updateActualRoi, { loading: updating }] = useMutation(UPDATE_ACTUAL_ROI_MUTATION, {
    onCompleted: () => {
      setEditingId(null);
      setActualRoiInput('');
      setActionError(null);
      refetchHistory();
      refetchStats();
    },
    onError: (err) => {
      setActionError(err.message);
    },
  });

  const stats = statsData?.getPredictionStats;
  const historyConn = historyData?.getPredictionHistory;
  const historyItems = historyConn?.items || [];
  const currentPage = historyConn?.currentPage || page;
  const totalPages = historyConn?.totalPages || 1;
  const totalCount = historyConn?.totalCount || historyItems.length;

  const handleSaveActualRoi = (id: string) => {
    const val = parseFloat(actualRoiInput);
    if (isNaN(val) || val < 0) {
      setActionError('Actual ROI must be a valid non-negative number.');
      return;
    }
    setActionError(null);
    updateActualRoi({ variables: { id, actualRoi: val } });
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-blue-500" />
            Prediction History & Actual ROI Tracker
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {roleKey === 'super_admin'
              ? 'Platform owner forecast history: audit AI forecasts against realized post-campaign ROI.'
              : roleKey === 'org_admin' || roleKey === 'admin' || roleKey === 'marketing_head'
              ? 'Organization-wide scope: audit team AI forecasts against realized post-campaign ROI multipliers.'
              : 'Audit historical AI forecasts against verified post-campaign realized ROI multipliers.'}
          </p>
        </div>

        <select
          aria-label="Filter prediction history by source"
          value={sourceFilter}
          onChange={(e) => {
            setSourceFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="All">All Prediction Sources</option>
          <option value="preview_tracking">Live Preview</option>
          <option value="historical_demo">Historical Demo</option>
          <option value="kaggle:global_ads_performance">Kaggle: Global Ads Performance</option>
          <option value="kaggle:marketing_spending">Kaggle: Marketing Spending</option>
        </select>
      </div>

      {(error || actionError) && (
        <div className="p-3 bg-rose-50 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-200 text-xs">
          {actionError || error?.message}
        </div>
      )}

      {/* Aggregate Stats Bar */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Total Logged Forecasts</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.totalPredictions}</p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Avg Predicted ROI</p>
            <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">
              {stats.totalPredictions > 0 ? `${stats.avgPredictedRoi.toFixed(2)}x` : '—'}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Avg Realized ROI</p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {stats.completedComparisons > 0 ? `${stats.avgActualRoi.toFixed(2)}x` : 'Unavailable'}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Completed Comparisons</p>
            <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">{stats.completedComparisons}</p>
          </div>
        </div>
      )}

      {/* History Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4">Source / Version</th>
              <th className="py-3 px-4">Budget</th>
              <th className="py-3 px-4">Predicted ROI (x)</th>
              <th className="py-3 px-4">Confidence</th>
              <th className="py-3 px-4">Actual Realized ROI (x)</th>
              <th className="py-3 px-4">Variance (x)</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  Loading prediction telemetry...
                </td>
              </tr>
            ) : historyItems.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  No prediction history recorded for this filter yet.
                </td>
              </tr>
            ) : (
              historyItems.map((item: PredictionHistoryItem) => {
                const hasActual = item.actualRoi !== null && item.actualRoi !== undefined;
                const delta = hasActual && item.actualRoi != null ? item.actualRoi - item.predictedRoi : null;
                const isEditing = editingId === item.id;

                return (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{item.platform}</td>
                    <td className="py-3 px-4 space-y-1">
                      <DataSourceBadge source={item.dataSource || 'preview_tracking'} version={item.datasetVersion} />
                      {item.modelVersion && (
                        <div className="text-[10px] text-slate-400 font-mono">{item.modelVersion}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-blue-600 dark:text-blue-400">{formatUsd(item.budget)}</td>
                    <td className="py-3 px-4 font-mono text-purple-600 dark:text-purple-400 font-bold">
                      {item.predictedRoi.toFixed(2)}x
                    </td>
                    <td className="py-3 px-4 text-amber-600 dark:text-amber-400 font-mono">
                      {(item.confidenceScore * 100).toFixed(0)}%
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="e.g. 1.65"
                            value={actualRoiInput}
                            onChange={(e) => setActualRoiInput(e.target.value)}
                            className="w-20 px-2 py-1 bg-slate-50 dark:bg-slate-900 border border-blue-500 rounded text-xs text-slate-900 dark:text-white outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveActualRoi(item.id)}
                            disabled={updating}
                            aria-label="Save actual ROI"
                            className="p-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setActionError(null);
                            }}
                            aria-label="Cancel editing actual ROI"
                            className="p-1 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : hasActual && item.actualRoi != null ? (
                        <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                          {item.actualRoi.toFixed(2)}x
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Unavailable (Pending)</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {delta !== null ? (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                            delta >= 0
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                          }`}
                        >
                          {delta >= 0 ? `+${delta.toFixed(2)}x` : `${delta.toFixed(2)}x`}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!isEditing && (
                        canAudit ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setActualRoiInput(hasActual && item.actualRoi != null ? item.actualRoi.toString() : '');
                            }}
                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] rounded-lg transition"
                          >
                            {hasActual ? 'Edit Actual' : '+ Log Actual'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Read-only</span>
                        )
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
        <span>
          Showing page {currentPage} of {totalPages} ({totalCount} total forecasts)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 transition"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={currentPage >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 transition"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
