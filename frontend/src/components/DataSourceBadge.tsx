'use client';

import React from 'react';

interface DataSourceBadgeProps {
  source?: string | null;
  version?: string | null;
}

const SOURCE_STYLES: Record<string, { label: string; className: string }> = {
  historical_demo: {
    label: 'Historical Demo',
    className:
      'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  },
  kaggle_import: {
    label: 'Kaggle Import',
    className:
      'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  },
  preview_tracking: {
    label: 'Live Preview',
    className:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  },
};

export default function DataSourceBadge({ source, version }: DataSourceBadgeProps) {
  const key = (source || 'historical_demo').toLowerCase();
  const cfg = SOURCE_STYLES[key] || {
    label: source || 'Unknown Source',
    className: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
  };

  return (
    <span
      title={version ? `Dataset version: ${version}` : undefined}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
