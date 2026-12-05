import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import WhatIfSimulator from '@/components/WhatIfSimulator';
import RecommendationCard from '@/components/RecommendationCard';
import PredictionHistoryTracker from '@/components/PredictionHistoryTracker';
import CampaignDrillDown from '@/components/CampaignDrillDown';
import {
  GET_WHAT_IF_ANALYSIS,
  GET_RECOMMENDATION,
  GET_PREDICTION_HISTORY,
  GET_PREDICTION_STATS,
  GET_DAILY_METRICS,
} from '@/graphql/campaignMutations';

const { mockUseQuery, mockUseMutation } = vi.hoisted(() => ({
  mockUseQuery: vi.fn(),
  mockUseMutation: vi.fn(),
}));

vi.mock('@apollo/client/react', () => ({
  useQuery: mockUseQuery,
  useMutation: mockUseMutation,
}));

describe('Milestone 2 Dashboard Components', () => {
  beforeEach(() => {
    mockUseQuery.mockReset();
    mockUseMutation.mockReset();
    mockUseMutation.mockReturnValue([vi.fn(), { loading: false }]);
  });

  it('WhatIfSimulator renders objective & status controls and displays Fallback Scenario Curve notice', () => {
    mockUseQuery.mockImplementation((doc) => {
      if (doc === GET_WHAT_IF_ANALYSIS) {
        return {
          loading: false,
          error: undefined,
          data: {
            getWhatIfAnalysis: {
              status: 'fallback',
              isFallback: true,
              platform: 'Google',
              optimal_budget: 7500,
              optimal_roi: 2.35,
              scenarios: [
                { budget: 1000, predicted_roi: 1.85, predicted_clicks: 500, predicted_conversions: 30, marginal_efficiency: 3.0 },
                { budget: 5000, predicted_roi: 2.1, predicted_clicks: 2400, predicted_conversions: 140, marginal_efficiency: 2.8 },
                { budget: 7500, predicted_roi: 2.35, predicted_clicks: 3500, predicted_conversions: 210, marginal_efficiency: 2.8 },
              ],
            },
          },
        };
      }
      return { loading: false, data: undefined };
    });

    render(<WhatIfSimulator />);
    expect(screen.getByLabelText('Simulator Objective')).toBeDefined();
    expect(screen.getByLabelText('Simulator Status')).toBeDefined();
    expect(screen.getByText(/Fallback Scenario Curve:/i)).toBeDefined();
    expect(screen.getAllByText('$7,500').length).toBeGreaterThanOrEqual(1);

    fireEvent.change(screen.getByLabelText('Simulator Objective'), { target: { value: 'lead_generation' } });
    fireEvent.change(screen.getByLabelText('Simulator Status'), { target: { value: 'paused' } });
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      GET_WHAT_IF_ANALYSIS,
      expect.objectContaining({
        variables: expect.objectContaining({
          campaignObjective: 'lead_generation',
          status: 'paused',
        }),
      })
    );
  });

  it('RecommendationCard shows Fallback Heuristic badge and invokes onApplyPlatform with platform, budget, and payload', () => {
    const onApplyPlatform = vi.fn();
    const recPayload = {
      status: 'fallback',
      isFallback: true,
      recommendedPlatform: 'LinkedIn',
      recommendedBudgetRange: '$4,000 – $6,750',
      bestPredictedRoi: 2.42,
      comparativeAdvantage: 'LinkedIn leads for B2B lead generation.',
      platformRankings: [
        { platform: 'LinkedIn', predicted_roi: 2.42, predicted_clicks: 1200, predicted_conversions: 96 },
        { platform: 'Google', predicted_roi: 2.15, predicted_clicks: 2100, predicted_conversions: 85 },
      ],
    };

    mockUseQuery.mockImplementation((doc) => {
      if (doc === GET_RECOMMENDATION) {
        return { loading: false, error: undefined, data: { getRecommendation: recPayload } };
      }
      return { loading: false, data: undefined };
    });

    render(
      <RecommendationCard
        budget={5000}
        objective="lead_generation"
        audience="b2b_professionals"
        onApplyPlatform={onApplyPlatform}
      />
    );

    expect(screen.getByText(/Fallback Heuristic/i)).toBeDefined();
    expect(screen.getByText(/Best Pick: LinkedIn/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Apply Recommendation/i }));
    expect(onApplyPlatform).toHaveBeenCalledWith('LinkedIn', 5000, recPayload);
    expect(screen.getByText(/Applied LinkedIn \(\$5,000\) to Predictor for review\./i)).toBeDefined();
  });

  it('PredictionHistoryTracker displays source filter, pagination controls, and clear (x) variance units', () => {
    mockUseQuery.mockImplementation((doc) => {
      if (doc === GET_PREDICTION_STATS) {
        return {
          loading: false,
          refetch: vi.fn(),
          data: {
            getPredictionStats: {
              totalPredictions: 12,
              avgPredictedRoi: 2.25,
              avgActualRoi: 0,
              completedComparisons: 0,
            },
          },
        };
      }
      if (doc === GET_PREDICTION_HISTORY) {
        return {
          loading: false,
          error: undefined,
          refetch: vi.fn(),
          data: {
            getPredictionHistory: {
              totalCount: 12,
              currentPage: 1,
              totalPages: 2,
              items: [
                {
                  id: '101',
                  platform: 'Google',
                  budget: 5000,
                  status: 'active',
                  predictedRoi: 2.35,
                  predictedClicks: 2200,
                  predictedConversions: 120,
                  confidenceScore: 0.9,
                  actualRoi: null,
                  dataSource: 'preview_tracking',
                  datasetVersion: 'live-preview',
                  modelVersion: 'v2.0-synthetic',
                  createdAt: '2026-12-01T10:00:00.000Z',
                },
              ],
            },
          },
        };
      }
      return { loading: false, data: undefined };
    });

    render(<PredictionHistoryTracker />);
    expect(screen.getByLabelText('Filter prediction history by source')).toBeDefined();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Predicted ROI \(x\)/i)).toBeDefined();
    expect(screen.getByText(/Variance \(x\)/i)).toBeDefined();
    expect(screen.getByText(/Showing page 1 of 2 \(12 total forecasts\)/i)).toBeDefined();

    // Switching sourceFilter passes dataSource identically to BOTH GET_PREDICTION_STATS and GET_PREDICTION_HISTORY
    fireEvent.change(screen.getByLabelText('Filter prediction history by source'), {
      target: { value: 'historical_demo' },
    });
    expect(mockUseQuery).toHaveBeenCalledWith(
      GET_PREDICTION_STATS,
      expect.objectContaining({
        variables: { dataSource: 'historical_demo' },
      })
    );
    expect(mockUseQuery).toHaveBeenCalledWith(
      GET_PREDICTION_HISTORY,
      expect.objectContaining({
        variables: expect.objectContaining({ dataSource: 'historical_demo' }),
      })
    );
  });

  it('CampaignDrillDown computes CTR, CPC, Conv. Rate, CPA without $45 ROI fabrication and formats USD with commas', () => {
    mockUseQuery.mockImplementation((doc) => {
      if (doc === GET_DAILY_METRICS) {
        return {
          loading: false,
          data: {
            getDailyMetrics: [
              {
                id: '1',
                campaign_id: '7',
                date: '2026-12-01',
                impressions: 10000,
                clicks: 250,
                spend: 1629525.61,
                conversions: 25,
                revenue: null,
                reportedRoi: null,
              },
            ],
          },
        };
      }
      return { loading: false, data: undefined };
    });

    render(
      <CampaignDrillDown
        campaign={{ id: '7', name: 'Spring Meta Push', platform: 'Meta', budget: 3000, status: 'active' }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getAllByText('$1,629,525.61').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el?.textContent === '2.50% / $6,518.10')).toBeDefined();
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el?.textContent === '10.00% / $65,181.02')).toBeDefined();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('No reported revenue')).toBeDefined();
  });

  it('CampaignDrillDown distinguishes partial revenue, negative ROI, zero spend, and unaggregated reported_roi', () => {
    // 1. Partial revenue -> withhold ROAS/ROI with explicit coverage message
    mockUseQuery.mockReturnValue({
      loading: false,
      data: {
        getDailyMetrics: [
          { id: '1', campaign_id: '9', date: '2026-12-01', impressions: 1000, clicks: 50, spend: 100, conversions: 5, revenue: 300, reportedRoi: null },
          { id: '2', campaign_id: '9', date: '2026-12-02', impressions: 1000, clicks: 50, spend: 100, conversions: 5, revenue: null, reportedRoi: null },
        ],
      },
    });
    const { rerender } = render(
      <CampaignDrillDown campaign={{ id: '9', name: 'Partial Camp', platform: 'Google', budget: 500, status: 'active' }} onClose={vi.fn()} />
    );
    expect(screen.getByText(/Incomplete revenue \(1\/2 rows: \$300\.00; missing not zeroed\)/i)).toBeDefined();

    // 2. Complete negative ROI ($250 revenue / $500 spend => 0.50x ROAS, -50.00% ROI)
    mockUseQuery.mockReturnValue({
      loading: false,
      data: {
        getDailyMetrics: [
          { id: '1', campaign_id: '10', date: '2026-12-01', impressions: 1000, clicks: 50, spend: 500, conversions: 5, revenue: 250, reportedRoi: null },
        ],
      },
    });
    rerender(<CampaignDrillDown campaign={{ id: '10', name: 'Neg Camp', platform: 'Meta', budget: 500, status: 'active' }} onClose={vi.fn()} />);
    expect(screen.getByText('0.50x')).toBeDefined();
    expect(screen.getByText('-50.00%')).toBeDefined();

    // 3. Unaggregated reported_roi without revenue -> must NOT take unweighted mean
    mockUseQuery.mockReturnValue({
      loading: false,
      data: {
        getDailyMetrics: [
          { id: '1', campaign_id: '11', date: '2026-12-01', impressions: 1000, clicks: 50, spend: 100, conversions: 5, revenue: null, reportedRoi: -25 },
          { id: '2', campaign_id: '11', date: '2026-12-02', impressions: 1000, clicks: 50, spend: 900, conversions: 15, revenue: null, reportedRoi: 120 },
        ],
      },
    });
    rerender(<CampaignDrillDown campaign={{ id: '11', name: 'Source ROI Only', platform: 'Google', budget: 1000, status: 'active' }} onClose={vi.fn()} />);
    expect(screen.getByText(/Source has 2 row reported_roi entries only \(revenue missing\)/i)).toBeDefined();
  });

  it('CampaignDrillDown synchronizes active dashboard date ranges and handles zero denominators + exact-zero ROI/ROAS', () => {
    // 1. Synchronizes 90d preset & explicit $0 revenue (-100.00% ROI, 0.00x ROAS) + 0 impressions/clicks -> Unavailable
    mockUseQuery.mockReturnValue({
      loading: false,
      data: {
        getDailyMetrics: [
          { id: '1', campaign_id: '20', date: '2026-10-01', impressions: 0, clicks: 0, spend: 200, conversions: 0, revenue: 0, reportedRoi: null },
        ],
      },
    });
    const { rerender } = render(
      <CampaignDrillDown
        campaign={{ id: '20', name: 'Zero Denom Camp', platform: 'Google', budget: 500, status: 'active' }}
        range="90d"
        onClose={vi.fn()}
      />
    );
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      GET_DAILY_METRICS,
      expect.objectContaining({
        variables: expect.objectContaining({ campaignId: '20', range: '90d', startDate: undefined, endDate: undefined }),
        skip: false,
      })
    );
    expect(screen.getByText(/Date Filter: Last 90 Days/i)).toBeDefined();
    expect(screen.getByText('0.00x')).toBeDefined();
    expect(screen.getByText('-100.00%')).toBeDefined();
    // Both CTR / CPC and Conv. Rate / CPA and row CTR show Unavailable rather than 0.00% / $0.00
    expect(screen.getAllByText(/Unavailable/i).length).toBeGreaterThanOrEqual(3);

    // 2. Custom range sync + valid nonzero denominator with zero numerator ($0 CPC & 0.00% Conv Rate)
    mockUseQuery.mockReturnValue({
      loading: false,
      data: {
        getDailyMetrics: [
          { id: '2', campaign_id: '20', date: '2026-10-05', impressions: 1000, clicks: 0, spend: 0, conversions: 0, revenue: null, reportedRoi: null },
        ],
      },
    });
    rerender(
      <CampaignDrillDown
        campaign={{ id: '20', name: 'Zero Denom Camp', platform: 'Google', budget: 500, status: 'active' }}
        range="custom"
        startDate="2026-10-01"
        endDate="2026-10-10"
        onClose={vi.fn()}
      />
    );
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      GET_DAILY_METRICS,
      expect.objectContaining({
        variables: expect.objectContaining({ campaignId: '20', range: undefined, startDate: '2026-10-01', endDate: '2026-10-10' }),
        skip: false,
      })
    );
    expect(screen.getByText(/Date Filter: 2026-10-01 to 2026-10-10/i)).toBeDefined();
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el?.textContent === '0.00% / Unavailable')).toBeDefined();
  });

  it('PredictionHistoryTracker displays exact 0.00x Avg Realized ROI when completedComparisons > 0', () => {
    mockUseQuery.mockImplementation((doc) => {
      if (doc === GET_PREDICTION_STATS) {
        return {
          loading: false,
          refetch: vi.fn(),
          data: {
            getPredictionStats: {
              totalPredictions: 2,
              avgPredictedRoi: 1.5,
              avgActualRoi: 0,
              completedComparisons: 1,
            },
          },
        };
      }
      if (doc === GET_PREDICTION_HISTORY) {
        return { loading: false, error: undefined, refetch: vi.fn(), data: { getPredictionHistory: { items: [], totalCount: 0, currentPage: 1, totalPages: 1 } } };
      }
      return { loading: false, data: undefined };
    });

    render(<PredictionHistoryTracker />);
    expect(screen.getByText('0.00x')).toBeDefined();
  });
});
