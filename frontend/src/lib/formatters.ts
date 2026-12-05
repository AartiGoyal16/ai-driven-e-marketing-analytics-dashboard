const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats numeric monetary values consistently as USD with thousand separators and 2 decimals.
 */
export function formatUsd(value: number | null | undefined, unavailableLabel = 'Unavailable'): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return unavailableLabel;
  }
  return usdFormatter.format(Number(value));
}

export interface ReturnMetricRow {
  impressions?: number | null;
  clicks?: number | null;
  spend?: number | null;
  conversions?: number | null;
  revenue?: number | null;
  reportedRoi?: number | null;
}

export interface ReturnSummary {
  totalSpend: number;
  totalImpressions: number;
  totalClicks: number;
  totalConversions: number;
  ctr: number | null;
  cpc: number | null;
  conversionRate: number | null;
  cpa: number | null;
  totalRevenue: number | null;
  revenueCoveredSpend: number;
  revenueRowCount: number;
  metricRowCount: number;
  reportedRoiCount: number;
  revenueCoverage: 'complete' | 'partial' | 'none';
  roas: number | null;
  roiPct: number | null;
  statusReason:
    | 'reported_revenue'
    | 'zero_spend'
    | 'partial_revenue'
    | 'reported_roi_unaggregated'
    | 'unavailable';
}

/**
 * Filters telemetry metrics to stay strictly synchronized with filtered campaigns,
 * preserving Kaggle aggregate groupings (where externalCampaignId may be null).
 */
export function scopeMetricsToCampaigns<
  C extends { id: string | number },
  M extends { campaign_id: string | number }
>(campaigns: C[], metrics: M[]): M[] {
  if (!campaigns || campaigns.length === 0 || !metrics || metrics.length === 0) {
    return [];
  }
  const campaignIds = new Set(campaigns.map((c) => String(c.id)));
  return metrics.filter((m) => campaignIds.has(String(m.campaign_id)));
}

/**
 * Summarizes spend, revenue coverage, ROAS, and net ROI (%) across metric rows without
 * treating missing revenue as zero, substituting spend for budget, or averaging daily ROI ratios.
 */
export function summarizeReturnMetrics(metrics: ReturnMetricRow[]): ReturnSummary {
  let totalSpend = 0;
  let totalImpressions = 0;
  let totalClicks = 0;
  let totalConversions = 0;
  let totalRevenue = 0;
  let hasImpressions = false;
  let hasClicks = false;
  let hasSpend = false;
  let hasConversions = false;
  let revenueCoveredSpend = 0;
  let revenueRowCount = 0;
  let reportedRoiCount = 0;
  const metricRowCount = metrics.length;

  for (const m of metrics) {
    const rowSpend = Number(m.spend || 0);
    totalSpend += rowSpend;
    if (m.spend !== null && m.spend !== undefined && Number.isFinite(Number(m.spend))) {
      hasSpend = true;
    }
    if (m.impressions !== null && m.impressions !== undefined && Number.isFinite(Number(m.impressions))) {
      totalImpressions += Number(m.impressions);
      hasImpressions = true;
    }
    if (m.clicks !== null && m.clicks !== undefined && Number.isFinite(Number(m.clicks))) {
      totalClicks += Number(m.clicks);
      hasClicks = true;
    }
    if (m.conversions !== null && m.conversions !== undefined && Number.isFinite(Number(m.conversions))) {
      totalConversions += Number(m.conversions);
      hasConversions = true;
    }
    if (m.revenue !== null && m.revenue !== undefined && Number.isFinite(Number(m.revenue))) {
      totalRevenue += Number(m.revenue);
      revenueCoveredSpend += rowSpend;
      revenueRowCount += 1;
    }
    if (m.reportedRoi !== null && m.reportedRoi !== undefined && Number.isFinite(Number(m.reportedRoi))) {
      reportedRoiCount += 1;
    }
  }

  const ctr = hasImpressions && totalImpressions > 0 && hasClicks ? (totalClicks / totalImpressions) * 100 : null;
  const cpc = hasClicks && totalClicks > 0 && hasSpend ? totalSpend / totalClicks : null;
  const conversionRate = hasClicks && totalClicks > 0 && hasConversions ? (totalConversions / totalClicks) * 100 : null;
  const cpa = hasConversions && totalConversions > 0 && hasSpend ? totalSpend / totalConversions : null;

  let revenueCoverage: 'complete' | 'partial' | 'none' = 'none';
  if (metricRowCount > 0 && revenueRowCount === metricRowCount) {
    revenueCoverage = 'complete';
  } else if (revenueRowCount > 0) {
    revenueCoverage = 'partial';
  }

  let roas: number | null = null;
  let roiPct: number | null = null;
  let statusReason: ReturnSummary['statusReason'] = 'unavailable';

  if (revenueCoverage === 'complete') {
    if (totalSpend > 0) {
      roas = totalRevenue / totalSpend;
      roiPct = ((totalRevenue - totalSpend) / totalSpend) * 100;
      statusReason = 'reported_revenue';
    } else {
      statusReason = 'zero_spend';
    }
  } else if (revenueCoverage === 'partial') {
    statusReason = 'partial_revenue';
  } else if (reportedRoiCount > 0) {
    statusReason = 'reported_roi_unaggregated';
  }

  return {
    totalSpend,
    totalImpressions,
    totalClicks,
    totalConversions,
    ctr,
    cpc,
    conversionRate,
    cpa,
    totalRevenue: revenueRowCount > 0 ? totalRevenue : null,
    revenueCoveredSpend,
    revenueRowCount,
    metricRowCount,
    reportedRoiCount,
    revenueCoverage,
    roas,
    roiPct,
    statusReason,
  };
}
