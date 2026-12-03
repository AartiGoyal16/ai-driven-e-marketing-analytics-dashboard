'use client';

import React from 'react';
import { Download, FileJson, FileSpreadsheet, Printer, X } from 'lucide-react';
import { Campaign, DailyMetric } from '@/types/graphql';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  metrics: DailyMetric[];
}

export default function ExportModal({ isOpen, onClose, campaigns, metrics }: ExportModalProps) {
  if (!isOpen) return null;

  const downloadCSV = () => {
    const headers = ['Campaign ID', 'Name', 'Platform', 'Budget', 'Status', 'Created Date'];
    const rows = campaigns.map((c) => [
      c.id,
      `"${(c.name || '').replace(/"/g, '""')}"`,
      c.platform,
      c.budget,
      c.status,
      c.created_at || 'N/A',
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `marketing_campaigns_report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ campaigns, metrics }, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', dataStr);
    dlAnchorElem.setAttribute('download', `marketing_analytics_data_${new Date().toISOString().slice(0, 10)}.json`);
    dlAnchorElem.click();
  };

  const handlePrintPDF = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-500" />
            Export Analytics Report
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Export your campaign database, performance metrics, and prediction forecasts into industry-standard reporting formats.
        </p>

        <div className="space-y-3">
          <button
            type="button"
            onClick={downloadCSV}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl text-left transition group"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-blue-500 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
                  Export as CSV (.csv)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Comma-separated campaign records for Excel & Sheets
                </p>
              </div>
            </div>
            <span className="text-xs text-blue-600 dark:text-blue-400">Download →</span>
          </button>

          <button
            type="button"
            onClick={downloadJSON}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl text-left transition group"
          >
            <div className="flex items-center gap-3">
              <FileJson className="w-5 h-5 text-purple-500 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400 transition">
                  Export as JSON (.json)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Full structured object tree with campaigns and daily metrics
                </p>
              </div>
            </div>
            <span className="text-xs text-purple-600 dark:text-purple-400">Download →</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPDF}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl text-left transition group"
          >
            <div className="flex items-center gap-3">
              <Printer className="w-5 h-5 text-emerald-500 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
                  Print / Save as PDF
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Opens browser print dialog configured for high-res PDF generation
                </p>
              </div>
            </div>
            <span className="text-xs text-emerald-600 dark:text-emerald-400">Print →</span>
          </button>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-800 dark:text-white rounded-xl transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
