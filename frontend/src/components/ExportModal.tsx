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

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPrintableReportHtml(campaigns: Campaign[], metrics: DailyMetric[]): string {
  const generatedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const totalBudget = campaigns.reduce((sum, c) => sum + Number(c.budget || 0), 0);
  const activeCount = campaigns.filter((c) => c.status?.toLowerCase() === 'active').length;

  const totalSpend = metrics.reduce((sum, m) => sum + Number(m.spend || 0), 0);
  const totalImpressions = metrics.reduce((sum, m) => sum + Number(m.impressions || 0), 0);
  const totalClicks = metrics.reduce((sum, m) => sum + Number(m.clicks || 0), 0);
  const totalConversions = metrics.reduce((sum, m) => sum + Number(m.conversions || 0), 0);
  const avgCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';
  const avgCpc = totalClicks > 0 ? (totalSpend / totalClicks).toFixed(2) : '0.00';

  const campaignRows =
    campaigns.length === 0
      ? `<tr><td colspan="6" class="empty">No campaigns recorded.</td></tr>`
      : campaigns
          .map((c) => {
            const created = c.created_at
              ? new Date(Number(c.created_at) || c.created_at).toLocaleDateString('en-US')
              : 'N/A';
            const status = (c.status || 'active').toLowerCase();
            return `
              <tr>
                <td class="mono">#${escapeHtml(c.id)}</td>
                <td class="bold">${escapeHtml(c.name)}</td>
                <td>${escapeHtml(c.platform)}</td>
                <td class="mono right">$${Number(c.budget || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td><span class="badge badge-${escapeHtml(status)}">${escapeHtml(c.status)}</span></td>
                <td>${escapeHtml(created)}</td>
              </tr>
            `;
          })
          .join('');

  const sortedMetrics = [...metrics].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const metricRows =
    sortedMetrics.length === 0
      ? `<tr><td colspan="7" class="empty">No daily telemetry records available for the current filter.</td></tr>`
      : sortedMetrics
          .map((m) => {
            const imp = Number(m.impressions || 0);
            const clicks = Number(m.clicks || 0);
            const spend = Number(m.spend || 0);
            const conv = Number(m.conversions || 0);
            const rowCtr = imp > 0 ? ((clicks / imp) * 100).toFixed(2) : '0.00';
            return `
              <tr>
                <td class="mono">${escapeHtml(m.date)}</td>
                <td class="mono">#${escapeHtml(m.campaign_id)}</td>
                <td class="mono right">${imp.toLocaleString('en-US')}</td>
                <td class="mono right">${clicks.toLocaleString('en-US')}</td>
                <td class="mono right">$${spend.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="mono right">${conv.toLocaleString('en-US')}</td>
                <td class="mono right">${rowCtr}%</td>
              </tr>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>MarketPulse AI — Analytics Report</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #2563eb;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 800; color: #0f172a; margin: 0; }
    .subtitle { font-size: 11px; color: #475569; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 10px; color: #64748b; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 20px;
    }
    .kpi-card {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      background: #f8fafc;
      break-inside: avoid;
    }
    .kpi-label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      font-weight: 700;
      margin: 0;
    }
    .kpi-value {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 4px 0 2px;
    }
    .kpi-sub { font-size: 9px; color: #64748b; margin: 0; }
    h2 {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
      margin: 18px 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #e2e8f0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
      font-size: 10.5px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      text-transform: uppercase;
      font-size: 9px;
      letter-spacing: 0.04em;
      text-align: left;
      padding: 7px 8px;
      border-bottom: 1px solid #cbd5e1;
    }
    td {
      padding: 7px 8px;
      border-bottom: 1px solid #e2e8f0;
      color: #1e293b;
    }
    tr { break-inside: avoid; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .bold { font-weight: 600; }
    .empty { text-align: center; color: #64748b; padding: 16px; font-style: italic; }
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .badge-active { background: #dcfce7; color: #166534; }
    .badge-paused { background: #fef3c7; color: #92400e; }
    .badge-completed, .badge-draft { background: #f1f5f9; color: #475569; }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 9px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="brand">MarketPulse AI — Analytics Report</h1>
      <p class="subtitle">Campaign Portfolio & Performance Telemetry Summary</p>
    </div>
    <div class="meta">
      <div>Generated: ${escapeHtml(generatedAt)}</div>
      <div>Records: ${campaigns.length} Campaigns • ${metrics.length} Daily Metrics</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card">
      <p class="kpi-label">Total Campaigns</p>
      <p class="kpi-value">${campaigns.length}</p>
      <p class="kpi-sub">${activeCount} currently active</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Allocated Budget</p>
      <p class="kpi-value">$${totalBudget.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
      <p class="kpi-sub">Across all platforms</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Total Ad Spend</p>
      <p class="kpi-value">$${totalSpend.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
      <p class="kpi-sub">Avg CPC: $${avgCpc}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Clicks & Conversions</p>
      <p class="kpi-value">${totalClicks.toLocaleString('en-US')} / ${totalConversions.toLocaleString('en-US')}</p>
      <p class="kpi-sub">Avg CTR: ${avgCtr}%</p>
    </div>
  </div>

  <h2>Campaign Portfolio (${campaigns.length})</h2>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Campaign Name</th>
        <th>Platform</th>
        <th class="right">Budget ($ USD)</th>
        <th>Status</th>
        <th>Created Date</th>
      </tr>
    </thead>
    <tbody>
      ${campaignRows}
    </tbody>
  </table>

  <h2>Daily Performance Telemetry (${metrics.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Campaign</th>
        <th class="right">Impressions</th>
        <th class="right">Clicks</th>
        <th class="right">Spend ($ USD)</th>
        <th class="right">Conversions</th>
        <th class="right">CTR</th>
      </tr>
    </thead>
    <tbody>
      ${metricRows}
    </tbody>
  </table>

  <div class="footer">
    <span>MarketPulse AI Marketing Analytics Platform</span>
    <span>Confidential Performance Report</span>
  </div>
</body>
</html>`;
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
    const html = buildPrintableReportHtml(campaigns, metrics);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(cleanup, 1000);
      }
    };

    if (doc.readyState === 'complete') {
      setTimeout(triggerPrint, 100);
    } else {
      iframe.onload = triggerPrint;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fadeIn print:hidden"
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
                  Generates a formatted KPI & data table report for PDF export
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
