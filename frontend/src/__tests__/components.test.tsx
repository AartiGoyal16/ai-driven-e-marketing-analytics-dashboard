import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CampaignModal from '@/components/CampaignModal';
import ExportModal from '@/components/ExportModal';
import AnalyticsCharts from '@/components/AnalyticsCharts';

describe('CampaignModal Component', () => {
  it('renders modal with correct title and fields when open', () => {
    render(
      <CampaignModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        title="Create New Ad Campaign"
      />
    );

    expect(screen.getByText('Create New Ad Campaign')).toBeDefined();
    expect(screen.getByPlaceholderText(/e.g. Q4 Black Friday Awareness/i)).toBeDefined();
    expect(screen.getByText('Campaign Status')).toBeDefined();
  });

  it('validates required campaign name before submission', () => {
    const handleSubmit = vi.fn();
    render(
      <CampaignModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={handleSubmit}
        title="Create New Ad Campaign"
      />
    );

    const submitBtn = screen.getByRole('button', { name: /create campaign/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/campaign name is required/i)).toBeDefined();
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it('calls onSubmit with valid form data', () => {
    const handleSubmit = vi.fn();
    render(
      <CampaignModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={handleSubmit}
        title="Create New Ad Campaign"
      />
    );

    const nameInput = screen.getByPlaceholderText(/e.g. Q4 Black Friday Awareness/i);
    fireEvent.change(nameInput, { target: { value: 'Holiday Special' } });

    const submitBtn = screen.getByRole('button', { name: /create campaign/i });
    fireEvent.click(submitBtn);

    expect(handleSubmit).toHaveBeenCalledWith({
      id: undefined,
      name: 'Holiday Special',
      platform: 'Google',
      budget: 1000,
      status: 'active',
    });
  });
});

describe('ExportModal Component', () => {
  it('renders download options for CSV, JSON, and PDF', () => {
    render(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[{ id: '1', name: 'Test Campaign', platform: 'Google', budget: 1000, status: 'active' }]}
        metrics={[]}
      />
    );

    expect(screen.getByText(/Export as CSV/i)).toBeDefined();
    expect(screen.getByText(/Export as JSON/i)).toBeDefined();
    expect(screen.getByText(/Print \/ Save as PDF/i)).toBeDefined();
  });
});

describe('AnalyticsCharts Component', () => {
  it('renders empty state when metrics array is empty', () => {
    render(<AnalyticsCharts metrics={[]} />);
    expect(screen.getByText(/No performance records available/i)).toBeDefined();
  });

  it('renders interactive chart tabs when metric data is present', () => {
    const mockMetrics = [
      { id: 1, date: '2026-10-01', impressions: 10000, clicks: 500, spend: 300, conversions: 35 },
      { id: 2, date: '2026-10-02', impressions: 12000, clicks: 650, spend: 380, conversions: 45 },
    ];

    render(<AnalyticsCharts metrics={mockMetrics} />);
    expect(screen.getByText(/Spend Over Time/i)).toBeDefined();
    expect(screen.getByText(/Clicks & Conversions/i)).toBeDefined();
    expect(screen.getByText(/CTR & CPC/i)).toBeDefined();
  });
});
