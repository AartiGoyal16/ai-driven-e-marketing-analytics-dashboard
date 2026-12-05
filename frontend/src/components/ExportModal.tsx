'use client';

import React from 'react';
import { Download, FileJson, FileSpreadsheet, Printer, X } from 'lucide-react';
import { Campaign, DailyMetric } from '@/types/graphql';
import { formatUsd, summarizeReturnMetrics } from '@/lib/formatters';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaigns: Campaign[];
  metrics: DailyMetric[];
  filterSummary?: string;
  metricsLoading?: boolean;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildPrintableReportHtml(campaigns: Campaign[], metrics: DailyMetric[], filterSummary?: string): string {
  const generatedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const budgetRows = campaigns.filter((c) => c.budget !== null && c.budget !== undefined);
  const totalBudget = budgetRows.reduce((sum, c) => sum + Number(c.budget || 0), 0);
  const activeCount = campaigns.filter((c) => c.status?.toLowerCase() === 'active').length;

  const summary = summarizeReturnMetrics(metrics);
  const {
    totalSpend,
    totalRevenue,
    ctr: aggCtr,
    cpc: aggCpc,
    conversionRate: aggConvRate,
    cpa: aggCpa,
    revenueRowCount,
    metricRowCount,
    revenueCoverage,
    roas,
    roiPct,
    statusReason,
  } = summary;

  const avgCtr = aggCtr !== null ? `${aggCtr.toFixed(2)}%` : 'Unavailable';
  const avgCpc = aggCpc !== null ? formatUsd(aggCpc) : 'Unavailable';
  const convRate = aggConvRate !== null ? `${aggConvRate.toFixed(2)}%` : 'Unavailable';
  const cpa = aggCpa !== null ? formatUsd(aggCpa) : 'Unavailable';

  const roasText =
    revenueCoverage === 'complete' && roas !== null
      ? `${roas.toFixed(2)}x`
      : statusReason === 'partial_revenue'
      ? `Unavailable (Partial ${revenueRowCount}/${metricRowCount})`
      : statusReason === 'zero_spend'
      ? 'Unavailable (Zero Spend)'
      : 'Unavailable';

  const roiText =
    revenueCoverage === 'complete' && roiPct !== null
      ? `${roiPct.toFixed(2)}%`
      : statusReason === 'partial_revenue'
      ? `Incomplete Revenue (${revenueRowCount}/${metricRowCount} rows: ${formatUsd(totalRevenue)})`
      : statusReason === 'zero_spend'
      ? 'Unavailable (Zero Spend)'
      : statusReason === 'reported_roi_unaggregated'
      ? 'Unavailable (Unaggregated Source ROI Only)'
      : 'Unavailable (No Revenue)';

  const campaignRows =
    campaigns.length === 0
      ? `<tr><td colspan="7" class="empty">No campaigns match the active filters.</td></tr>`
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
                <td>${escapeHtml(c.dataSource || 'historical_demo')}</td>
                <td class="mono right">${
                  c.budget !== null && c.budget !== undefined ? formatUsd(c.budget) : 'Unavailable'
                }</td>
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
      ? `<tr><td colspan="8" class="empty">No daily telemetry records available for the selected filter.</td></tr>`
      : sortedMetrics
          .map((m) => {
            const hasImp = m.impressions !== null && m.impressions !== undefined && Number(m.impressions) > 0;
            const hasClicks = m.clicks !== null && m.clicks !== undefined;
            const imp = Number(m.impressions || 0);
            const clicks = Number(m.clicks || 0);
            const spend = Number(m.spend || 0);
            const conv = Number(m.conversions || 0);
            const rowCtr = hasImp && hasClicks ? `${((clicks / imp) * 100).toFixed(2)}%` : 'Unavailable';
            const revText =
              m.revenue !== null && m.revenue !== undefined ? formatUsd(m.revenue) : '—';
            return `
              <tr>
                <td class="mono">${escapeHtml(m.date)}</td>
                <td class="mono">#${escapeHtml(m.campaign_id)}</td>
                <td class="mono right">${m.impressions !== null && m.impressions !== undefined ? imp.toLocaleString('en-US') : 'Unavailable'}</td>
                <td class="mono right">${m.clicks !== null && m.clicks !== undefined ? clicks.toLocaleString('en-US') : 'Unavailable'}</td>
                <td class="mono right">${formatUsd(spend)}</td>
                <td class="mono right">${m.conversions !== null && m.conversions !== undefined ? conv.toLocaleString('en-US') : 'Unavailable'}</td>
                <td class="mono right">${rowCtr}</td>
                <td class="mono right">${revText}</td>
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
      font-size: 16px;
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
      <p class="subtitle">Campaign Portfolio & Performance Telemetry Summary${filterSummary ? ` (${escapeHtml(filterSummary)})` : ''}</p>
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
      <p class="kpi-label">${budgetRows.length > 0 ? 'Allocated Budget' : 'Budget Status'}</p>
      <p class="kpi-value">${budgetRows.length > 0 ? formatUsd(totalBudget) : 'Unavailable'}</p>
      <p class="kpi-sub">Spend: ${formatUsd(totalSpend)}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">CTR / CPC / CPA</p>
      <p class="kpi-value">${avgCtr} / ${avgCpc}</p>
      <p class="kpi-sub">Conv Rate: ${convRate} • CPA: ${cpa}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">ROAS / ROI</p>
      <p class="kpi-value">${roasText}</p>
      <p class="kpi-sub">ROI: ${roiText}</p>
    </div>
  </div>

  <h2>Campaign Portfolio (${campaigns.length})</h2>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Campaign Name</th>
        <th>Platform</th>
        <th>Source</th>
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
        <th class="right">Revenue</th>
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

export default function ExportModal({
  isOpen,
  onClose,
  campaigns,
  metrics,
  filterSummary,
  metricsLoading = false,
}: ExportModalProps) {
  if (!isOpen) return null;

  const isEmptyExport = campaigns.length === 0 && metrics.length === 0;
  const isEmptyMetricsOnly = campaigns.length > 0 && metrics.length === 0 && !metricsLoading;
  const exportReturnSummary = summarizeReturnMetrics(metrics);
  const hasPartialRevenue = !metricsLoading && exportReturnSummary.revenueCoverage === 'partial';

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadCSV = () => {
    const headers = [
      'Campaign ID',
      'Name',
      'Platform',
      'Source',
      'Budget (USD)',
      'Spend (USD)',
      'Status',
      'Created Date',
      'Campaign Type',
      'Country',
      'Industry',
      'Record Grouping',
      'External Campaign ID',
    ];
    const rows = campaigns.map((c) => [
      escapeCsvCell(c.id),
      escapeCsvCell(c.name || ''),
      escapeCsvCell(c.platform),
      escapeCsvCell(c.dataSource || 'historical_demo'),
      escapeCsvCell(c.budget !== null && c.budget !== undefined ? Number(c.budget).toFixed(2) : 'Unavailable'),
      escapeCsvCell(c.spend !== null && c.spend !== undefined ? Number(c.spend).toFixed(2) : '—'),
      escapeCsvCell(c.status),
      escapeCsvCell(c.created_at || 'N/A'),
      escapeCsvCell(c.campaignType || ''),
      escapeCsvCell(c.country || ''),
      escapeCsvCell(c.industry || ''),
      escapeCsvCell(c.isAggregate ? 'Aggregate' : 'Campaign'),
      escapeCsvCell(c.externalCampaignId || ''),
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `marketing_campaigns_report_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const downloadMetricsCSV = () => {
    const headers = [
      'Date',
      'Campaign ID',
      'Platform',
      'Impressions',
      'Clicks',
      'Spend (USD)',
      'Conversions',
      'Revenue (USD)',
      'Source',
      'Campaign Type',
      'Country',
      'Industry',
      'ROAS (x)',
      'Reported ROI (Source)',
    ];
    const rows = metrics.map((m) => [
      escapeCsvCell(m.date),
      escapeCsvCell(m.campaign_id),
      escapeCsvCell(m.platform || ''),
      escapeCsvCell(m.impressions ?? 0),
      escapeCsvCell(m.clicks ?? 0),
      escapeCsvCell(Number(m.spend || 0).toFixed(2)),
      escapeCsvCell(m.conversions ?? 0),
      escapeCsvCell(m.revenue !== null && m.revenue !== undefined ? Number(m.revenue).toFixed(2) : 'Unavailable'),
      escapeCsvCell(m.dataSource || 'historical_demo'),
      escapeCsvCell(m.campaignType || ''),
      escapeCsvCell(m.country || ''),
      escapeCsvCell(m.industry || ''),
      escapeCsvCell(m.roas !== null && m.roas !== undefined ? Number(m.roas).toFixed(4) : 'Unavailable'),
      escapeCsvCell(m.reportedRoi !== null && m.reportedRoi !== undefined ? m.reportedRoi : 'Unavailable'),
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `marketing_telemetry_report_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const downloadJSON = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      filterSummary: filterSummary || 'Active View',
      totals: {
        campaignCount: campaigns.length,
        metricCount: metrics.length,
      },
      campaigns,
      metrics,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', url);
    dlAnchorElem.setAttribute('download', `marketing_analytics_data_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(dlAnchorElem);
    dlAnchorElem.click();
    document.body.removeChild(dlAnchorElem);
    URL.revokeObjectURL(url);
  };

  const handlePrintPDF = () => {
    const html = buildPrintableReportHtml(campaigns, metrics, filterSummary);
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

        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Exports reflect your active filters ({campaigns.length} campaigns,{' '}
            {metricsLoading ? 'loading metric records...' : `${metrics.length} metric records`}).
          </p>
          {filterSummary && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono break-words">{filterSummary}</p>
          )}
          {isEmptyExport && !metricsLoading && (
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2">
              No records match the current filters—exported files will contain headers/empty arrays only.
            </p>
          )}
          {isEmptyMetricsOnly && (
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2">
              No daily performance metric records match the selected date range—JSON and PDF reports will include campaigns only.
            </p>
          )}
          {hasPartialRevenue && (
            <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2">
              Incomplete revenue coverage ({exportReturnSummary.revenueRowCount}/{exportReturnSummary.metricRowCount} rows: {formatUsd(exportReturnSummary.totalRevenue)})—missing revenue rows are not treated as $0, so aggregate ROAS and ROI (%) remain unavailable.
            </p>
          )}
        </div>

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
                  Comma-separated campaign records ({campaigns.length}) for Excel & Sheets
                </p>
              </div>
            </div>
            <span className="text-xs text-blue-600 dark:text-blue-400">Download →</span>
          </button>

          <button
            type="button"
            disabled={metrics.length === 0 || metricsLoading}
            onClick={downloadMetricsCSV}
            className="w-full flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800/80 disabled:opacity-50 border border-slate-200 dark:border-slate-800 rounded-xl text-left transition group"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-cyan-500 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition">
                  Download Telemetry CSV (.csv)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Daily metric observations matching active range ({metrics.length} rows)
                </p>
              </div>
            </div>
            <span className="text-xs text-cyan-600 dark:text-cyan-400">Download →</span>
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
