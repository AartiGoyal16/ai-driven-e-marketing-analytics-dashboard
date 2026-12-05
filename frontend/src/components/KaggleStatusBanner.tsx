'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  RefreshCw,
} from 'lucide-react';
import { KaggleDatasetStatus } from '@/types/graphql';

interface KaggleStatusBannerProps {
  status?: KaggleDatasetStatus | null;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSwitchToAppSource: () => void;
}

export default function KaggleStatusBanner({
  status,
  loading,
  refreshing,
  onRefresh,
  onSwitchToAppSource,
}: KaggleStatusBannerProps) {
  if (loading && !status) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 flex items-center justify-between gap-4 text-xs shadow-xs">
        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
          <RefreshCw className="w-4 h-4 text-blue-500 animate-spin shrink-0" />
          <span>Retrieving and normalizing external Kaggle dataset in memory...</span>
        </div>
      </div>
    );
  }

  if (!status) return null;

  if (!status.available) {
    return (
      <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
                Kaggle Source Unavailable — {status.datasetName}
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                {status.errorMessage || 'Unable to retrieve dataset from Kaggle API.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Retrying...' : 'Retry Fetch'}
            </button>
            <button
              type="button"
              onClick={onSwitchToAppSource}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition"
            >
              Switch to App Data
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fetchedLabel = status.fetchedAt
    ? new Date(status.fetchedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Recently';

  return (
    <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 space-y-2.5 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {status.freshness === 'live' ? 'Live Kaggle Fetch' : 'Redis Cached'}
          </span>

          <span className="text-xs font-bold text-slate-900 dark:text-white">
            {status.datasetName}
          </span>

          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Database className="w-3.5 h-3.5 text-indigo-500" />
            {status.validRows.toLocaleString()} valid rows • {status.datasetVersion} ({status.cacheLayer})
          </span>

          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-blue-500" />
            Fetched {fetchedLabel}
            {status.minDate && status.maxDate ? ` • Covers ${status.minDate} to ${status.maxDate}` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh Kaggle Cache'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        {status.mlCompatibility && (
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-purple-500" />
            <strong className="text-slate-700 dark:text-slate-300">ML Compatibility:</strong>{' '}
            {status.mlCompatibility.summary}
          </span>
        )}
        {status.missingFields.length > 0 && (
          <span>
            <strong className="text-slate-700 dark:text-slate-300">Absent Columns (not fabricated):</strong>{' '}
            {status.missingFields.join(', ')}
          </span>
        )}
      </div>
    </div>
  );
}
