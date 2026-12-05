import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CampaignModal from '@/components/CampaignModal';
import ExportModal from '@/components/ExportModal';
import AnalyticsCharts from '@/components/AnalyticsCharts';
import Sidebar from '@/components/Sidebar';
import ProfileModal from '@/components/ProfileModal';
import SettingsView from '@/components/SettingsView';
import DataSourceBadge from '@/components/DataSourceBadge';
import KaggleStatusBanner from '@/components/KaggleStatusBanner';
import { ThemeProvider, useTheme } from '@/components/ThemeProvider';
import { loadUserProfile, UserProfileDetails } from '@/lib/userProfile';
import { formatUsd, scopeMetricsToCampaigns, summarizeReturnMetrics } from '@/lib/formatters';

const mockUser = {
  id: '42',
  email: 'alex.morgan@marketpulse.ai',
  role: 'admin',
  created_at: '2026-01-15T10:00:00.000Z',
};

const mockProfile: UserProfileDetails = {
  displayName: 'Alex Morgan',
  jobTitle: 'Growth Lead',
  company: 'MarketPulse Labs',
  bio: 'Scaling multi-channel ROAS.',
  avatarAccent: 'blue',
};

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

  it('supports YouTube platform, completed status, $10M budget cap, and API error display', () => {
    const handleSubmit = vi.fn();
    render(
      <CampaignModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={handleSubmit}
        title="Create New Ad Campaign"
        apiError="Server rejected duplicate campaign name."
      />
    );

    expect(screen.getByText('Server rejected duplicate campaign name.')).toBeDefined();
    expect(screen.getByRole('option', { name: /YouTube Ads/i })).toBeDefined();
    expect(screen.getByRole('option', { name: /Completed/i })).toBeDefined();

    const nameInput = screen.getByPlaceholderText(/e.g. Q4 Black Friday Awareness/i);
    fireEvent.change(nameInput, { target: { value: 'Over Cap Test' } });
    const budgetInput = screen.getByDisplayValue('1000');
    fireEvent.change(budgetInput, { target: { value: '15000000' } });

    fireEvent.click(screen.getByRole('button', { name: /create campaign/i }));
    expect(screen.getByText(/up to \$10,000,000/i)).toBeDefined();
    expect(handleSubmit).not.toHaveBeenCalled();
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

  it('prints formatted campaign and metrics tables instead of the modal dialog', () => {
    const printSpy = vi.fn();
    const createElementOrig = document.createElement.bind(document);
    let capturedHtml = '';

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = createElementOrig(tagName);
      if (tagName.toLowerCase() === 'iframe') {
        const mockDoc = {
          readyState: 'complete',
          open: vi.fn(),
          write: (html: string) => {
            capturedHtml = html;
          },
          close: vi.fn(),
        };
        Object.defineProperty(el, 'contentWindow', {
          value: {
            document: mockDoc,
            focus: vi.fn(),
            print: printSpy,
          },
        });
      }
      return el;
    });

    render(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[
          { id: '1', name: 'Q4 Search Growth', platform: 'Google', budget: 5000, status: 'active' },
          { id: '2', name: 'Spend Only Campaign', platform: 'Meta', budget: null, spend: 1200, status: 'active' },
        ]}
        metrics={[
          { id: '10', campaign_id: '1', date: '2026-12-01', impressions: 12000, clicks: 480, spend: 640, conversions: 32 },
        ]}
      />
    );

    fireEvent.click(screen.getByText(/Print \/ Save as PDF/i));
    expect(capturedHtml).toContain('MarketPulse AI — Analytics Report');
    expect(capturedHtml).toContain('Q4 Search Growth');
    expect(capturedHtml).toContain('Spend Only Campaign');
    expect(capturedHtml).toContain('Unavailable');
    expect(capturedHtml).toContain('Daily Performance Telemetry (1)');
    expect(capturedHtml).toContain('$5,000.00');
    expect(capturedHtml).toContain('Unavailable (No Revenue)');

    vi.restoreAllMocks();
  });

  it('properly quotes CSV cells and displays empty-export notice when active filter matches zero records', async () => {
    let capturedBlob: Blob | null = null;
    const createObjectUrlSpy = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:mock-csv';
    });
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectUrlSpy, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectUrlSpy, configurable: true });

    const { rerender } = render(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[
          { id: '1', name: 'Q4, "Promo" Launch', platform: 'Meta', budget: 2500, status: 'active' },
        ]}
        metrics={[]}
        filterSummary="Platform: Meta"
      />
    );

    fireEvent.click(screen.getByText(/Export as CSV/i));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    const csvText = await (capturedBlob as unknown as Blob).text();
    expect(csvText).toContain('"Q4, ""Promo"" Launch"');
    expect(screen.getByText(/No daily performance metric records match the selected date range/i)).toBeDefined();

    rerender(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[{ id: '1', name: 'Camp', platform: 'Meta', budget: 2500, status: 'active' }]}
        metrics={[
          { id: '10', campaign_id: '1', date: '2026-10-01', impressions: 1000, clicks: 50, spend: 125.5, conversions: 5, revenue: 300 },
        ]}
      />
    );
    fireEvent.click(screen.getByText(/Download Telemetry CSV/i));
    const metricsCsvText = await (capturedBlob as unknown as Blob).text();
    expect(metricsCsvText).toContain('2026-10-01,1,,1000,50,125.50,5,300.00');

    rerender(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[]}
        metrics={[]}
      />
    );
    expect(screen.getByText(/No records match the current filters/i)).toBeDefined();
    expect(formatUsd(1629525.61)).toBe('$1,629,525.61');
    expect(formatUsd(1990781.8)).toBe('$1,990,781.80');
    expect(formatUsd(null)).toBe('Unavailable');

    // Export campaign scoping must keep matching Kaggle aggregates (externalCampaignId: null) while excluding others
    const scoped = scopeMetricsToCampaigns(
      [{ id: 'agg::google::search', name: 'Google — Search (Aggregate)', externalCampaignId: null }],
      [
        { campaign_id: 'agg::google::search', spend: 100, revenue: 300 },
        { campaign_id: 'agg::meta::social', spend: 200, revenue: 500 },
      ]
    );
    expect(scoped).toHaveLength(1);
    expect(scoped[0].campaign_id).toBe('agg::google::search');

    // Partial revenue detection must withhold ROAS & ROI rather than zeroing missing rows
    const partialSummary = summarizeReturnMetrics([
      { spend: 100, revenue: 300 },
      { spend: 100, revenue: null },
    ]);
    expect(partialSummary.revenueCoverage).toBe('partial');
    expect(partialSummary.roas).toBeNull();
    expect(partialSummary.roiPct).toBeNull();

    // Explicit $0 revenue across all rows with spend > 0 => 0.00x ROAS and -100.00% ROI
    const zeroRevSummary = summarizeReturnMetrics([{ spend: 200, revenue: 0 }]);
    expect(zeroRevSummary.revenueCoverage).toBe('complete');
    expect(zeroRevSummary.roas).toBe(0);
    expect(zeroRevSummary.roiPct).toBe(-100);

    // Partial revenue modal warning
    rerender(
      <ExportModal
        isOpen={true}
        onClose={vi.fn()}
        campaigns={[{ id: 'agg::google::search', name: 'Google — Search (Aggregate)', platform: 'Google', budget: null, spend: 200, status: 'active', isAggregate: true, campaignType: 'Search', country: 'Multi-Country (7)', industry: 'Multi-Industry (5)', externalCampaignId: null }]}
        metrics={[
          { id: 'm1', campaign_id: 'agg::google::search', date: '2024-01-01', impressions: 1000, clicks: 50, spend: 100, conversions: 5, revenue: 300, campaignType: 'Search', country: 'USA', industry: 'Tech' },
          { id: 'm2', campaign_id: 'agg::google::search', date: '2024-01-02', impressions: 1000, clicks: 50, spend: 100, conversions: 5, revenue: null, campaignType: 'Search', country: 'UK', industry: 'Retail' },
        ]}
      />
    );
    expect(screen.getByText(/Incomplete revenue coverage \(1\/2 rows: \$300\.00\)/i)).toBeDefined();
    vi.restoreAllMocks();
  });
});

describe('AnalyticsCharts Component', () => {
  it('renders empty state with reset action when metrics array is empty', () => {
    const onResetFilters = vi.fn();
    render(<AnalyticsCharts metrics={[]} onResetFilters={onResetFilters} />);
    expect(screen.getByText(/No performance records available/i)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Show All Time Records/i }));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('renders interactive chart tabs, Conv. Rate & CPA metrics, and ROI Unavailable notice', () => {
    const mockMetrics = [
      { id: 1, date: '2026-10-01', impressions: 10000, clicks: 500, spend: 300, conversions: 35 },
      { id: 2, date: '2026-10-02', impressions: 12000, clicks: 650, spend: 380, conversions: 45 },
    ];
    const platformData = [
      {
        platform: 'Google',
        totalBudget: 2000,
        totalSpend: 680,
        totalImpressions: 22000,
        totalClicks: 1150,
        totalConversions: 80,
        totalRevenue: null,
        avgCtr: 5.23,
        avgCpc: 0.59,
        conversionRate: 6.96,
        cpa: 8.5,
        roas: null,
        roi: null,
        avgRoi: null,
        roiSource: 'unavailable',
      },
    ];

    render(<AnalyticsCharts metrics={mockMetrics} platformData={platformData} />);
    expect(screen.getByText(/Spend Over Time/i)).toBeDefined();
    expect(screen.getByText(/Clicks & Conversions/i)).toBeDefined();
    fireEvent.click(screen.getByText(/CTR & CPC/i));
    expect(screen.getByText('6.96%')).toBeDefined();
    expect(screen.getByText('$8.50')).toBeDefined();

    fireEvent.click(screen.getByText(/Platform Breakdown/i));
    expect(screen.getByText(/ROAS \/ ROI Unavailable/i)).toBeDefined();
  });

  it('displays Unavailable for undefined zero-denominator CTR/CPC/Conv Rate and preserves valid zeroes', () => {
    const zeroDenomMetrics = [
      { id: 1, date: '2026-10-01', impressions: 0, clicks: 0, spend: 100, conversions: 0 },
    ];
    const zeroDenomPlatforms = [
      {
        platform: 'Instagram',
        totalBudget: 50000,
        totalSpend: 0,
        totalClicks: 0,
        totalConversions: 0,
        avgCtr: null,
        avgCpc: null,
        conversionRate: null,
        cpa: null,
        roas: null,
        roi: null,
        roiSource: 'unavailable',
      },
    ];
    const { rerender } = render(<AnalyticsCharts metrics={zeroDenomMetrics} platformData={zeroDenomPlatforms} />);
    fireEvent.click(screen.getByText(/CTR & CPC/i));
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(4);

    // Valid nonzero denominators with 0 numerator -> 0.00% CTR, $0.00 CPC, 0.00% CR
    const validZeroMetrics = [
      { id: 2, date: '2026-10-02', impressions: 500, clicks: 50, spend: 0, conversions: 0 },
    ];
    rerender(<AnalyticsCharts metrics={validZeroMetrics} platformData={[]} />);
    expect(screen.getByText('10.00%')).toBeDefined();
    expect(screen.getByText('$0.00')).toBeDefined();
    expect(screen.getByText('0.00%')).toBeDefined();
    expect(screen.getByText('Unavailable')).toBeDefined();

    // Missing impressions & missing clicks in summarizeReturnMetrics
    const missingSummary = summarizeReturnMetrics([
      { impressions: null, clicks: null, spend: 100, conversions: 0, revenue: 0 },
    ]);
    expect(missingSummary.ctr).toBeNull();
    expect(missingSummary.cpc).toBeNull();
    expect(missingSummary.conversionRate).toBeNull();
    expect(missingSummary.roas).toBe(0);
    expect(missingSummary.roiPct).toBe(-100);
  });
});

describe('Sidebar, Profile, Settings & Theme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.add('dark');
  });

  it('renders left panel navigation with bottom profile, settings, theme toggle, and logout', () => {
    const onSelectTab = vi.fn();
    const onOpenProfile = vi.fn();
    const onLogout = vi.fn();

    render(
      <ThemeProvider>
        <Sidebar
          activeTab="campaigns"
          onSelectTab={onSelectTab}
          user={mockUser}
          profile={mockProfile}
          onOpenProfile={onOpenProfile}
          onLogout={onLogout}
          collapsed={false}
          onToggleCollapse={vi.fn()}
          mobileOpen={false}
          onCloseMobile={vi.fn()}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /open user profile details/i }));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    expect(onSelectTab).toHaveBeenCalledWith('settings');

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('Sidebar hides marketing tabs for super_admin and shows only Platform Admin', () => {
    render(
      <ThemeProvider>
        <Sidebar
          activeTab="admin"
          onSelectTab={vi.fn()}
          user={{ ...mockUser, role: 'super_admin', company: 'MarketPulse AI' }}
          profile={mockProfile}
          onOpenProfile={vi.fn()}
          onLogout={vi.fn()}
          collapsed={false}
          onToggleCollapse={vi.fn()}
          mobileOpen={false}
          onCloseMobile={vi.fn()}
        />
      </ThemeProvider>
    );

    expect(screen.getByRole('button', { name: /Platform Admin/i })).toBeDefined();
    expect(screen.queryByRole('button', { name: /Campaigns/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Analytics & Charts/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Prediction History/i })).toBeNull();
  });

  it('toggles between dark and light theme via ThemeProvider', () => {
    function ThemeProbe() {
      const { theme, toggleTheme } = useTheme();
      return (
        <button type="button" onClick={toggleTheme}>
          Theme:{theme}
        </button>
      );
    }

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    const btn = screen.getByRole('button', { name: /Theme:/i });
    expect(btn.textContent).toBe('Theme:dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(btn);
    expect(btn.textContent).toBe('Theme:light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('renders ProfileModal with user details and edit/logout actions', () => {
    const onEditProfile = vi.fn();
    const onClose = vi.fn();

    render(
      <ProfileModal
        isOpen={true}
        onClose={onClose}
        user={mockUser}
        profile={mockProfile}
        onEditProfile={onEditProfile}
        onLogout={vi.fn()}
      />
    );

    expect(screen.getByText('Alex Morgan')).toBeDefined();
    expect(screen.getByText('alex.morgan@marketpulse.ai')).toBeDefined();
    expect(screen.getByText('Administrator')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /edit profile/i }));
    expect(onClose).toHaveBeenCalled();
    expect(onEditProfile).toHaveBeenCalled();
  });

  it('allows updating profile details and changing theme in SettingsView', () => {
    const onSaveProfile = vi.fn();

    render(
      <ThemeProvider>
        <SettingsView
          user={mockUser}
          profile={mockProfile}
          onSaveProfile={onSaveProfile}
          onLogout={vi.fn()}
        />
      </ThemeProvider>
    );

    const nameInput = screen.getByPlaceholderText(/enter your full name/i);
    fireEvent.change(nameInput, { target: { value: 'Jordan Taylor' } });

    fireEvent.click(screen.getByRole('button', { name: /save profile changes/i }));
    expect(onSaveProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: 'Jordan Taylor',
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /light mode/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('allows logged-in user to change password in SettingsView', async () => {
    const onChangePassword = vi.fn().mockResolvedValue(undefined);

    render(
      <ThemeProvider>
        <SettingsView
          user={mockUser}
          profile={mockProfile}
          onSaveProfile={vi.fn()}
          onChangePassword={onChangePassword}
          onLogout={vi.fn()}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    fireEvent.change(screen.getByPlaceholderText(/^current password$/i), {
      target: { value: 'OldPass123' },
    });
    fireEvent.change(screen.getByPlaceholderText(/new password \(8\+ chars/i), {
      target: { value: 'NewPass123' },
    });
    fireEvent.change(screen.getByPlaceholderText(/confirm new password/i), {
      target: { value: 'NewPass123' },
    });

    fireEvent.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(onChangePassword).toHaveBeenCalledWith('OldPass123', 'NewPass123');
      expect(screen.getByText(/password updated successfully/i)).toBeDefined();
    });
  });

  it('uses backend user.name, jobTitle, company and leaves bio blank by default', () => {
    const profile = loadUserProfile({
      id: '99',
      name: 'Priya Sharma',
      jobTitle: 'Performance Marketer',
      company: 'Pixel Growth',
      email: 'psharma1999@example.com',
      role: 'user',
    });

    expect(profile.displayName).toBe('Priya Sharma');
    expect(profile.jobTitle).toBe('Performance Marketer');
    expect(profile.company).toBe('Pixel Growth');
    expect(profile.bio).toBe('');
  });

  it('renders distinct provenance labels via DataSourceBadge', () => {
    const { rerender } = render(<DataSourceBadge source="historical_demo" />);
    expect(screen.getByText('Historical Demo')).toBeDefined();

    rerender(<DataSourceBadge source="kaggle_import" version="v1-kaggle" />);
    expect(screen.getByText('Kaggle Import')).toBeDefined();

    rerender(<DataSourceBadge source="preview_tracking" />);
    expect(screen.getByText('Live Preview')).toBeDefined();
  });

  it('renders KaggleStatusBanner for cached and source-unavailable states', () => {
    const { rerender } = render(
      <KaggleStatusBanner
        loading={false}
        refreshing={false}
        onRefresh={vi.fn()}
        onSwitchToAppSource={vi.fn()}
        status={{
          datasetId: 'global_ads_performance',
          datasetName: 'Global Ads Performance (Google, Meta, TikTok)',
          kagglePageUrl: 'https://www.kaggle.com/datasets/nudratabbas/global-ads-performance-google-meta-tiktok',
          datasetVersion: 'global_ads_performance-v7',
          sourceFile: 'ads.csv',
          minDate: '2024-01-01',
          maxDate: '2024-12-30',
          available: true,
          freshness: 'cached',
          cacheHit: true,
          cacheLayer: 'redis',
          fetchedAt: '2026-12-03T10:00:00.000Z',
          expiresAt: '2026-12-03T10:30:00.000Z',
          totalRows: 500,
          validRows: 498,
          duplicateRows: 2,
          invalidRows: 0,
          missingFields: ['budget'],
          derivableFields: [],
          warnings: [],
          mlCompatibility: {
            status: 'partially_compatible',
            availableFeatures: ['platform', 'budget'],
            missingFeatures: ['seasonality'],
            hasRoiTarget: true,
            hasClicksTarget: true,
            hasConversionsTarget: true,
            activeModelPreserved: true,
            summary: 'Partially compatible (2/8 ML features present). Active synthetic ML model preserved.',
          },
          errorMessage: null,
        }}
      />
    );

    expect(screen.getByText('Redis Cached')).toBeDefined();
    expect(screen.getByText(/498 valid rows/i)).toBeDefined();
    expect(screen.getByText(/Covers 2024-01-01 to 2024-12-30/i)).toBeDefined();

    rerender(
      <KaggleStatusBanner
        loading={false}
        refreshing={false}
        onRefresh={vi.fn()}
        onSwitchToAppSource={vi.fn()}
        status={{
          datasetId: 'marketing_spending',
          datasetName: 'Analyze the Marketing Spending',
          kagglePageUrl: 'https://www.kaggle.com/datasets/sinderpreet/analyze-the-marketing-spending',
          datasetVersion: 'v1',
          available: false,
          freshness: 'unavailable',
          cacheHit: false,
          cacheLayer: 'none',
          totalRows: 0,
          validRows: 0,
          duplicateRows: 0,
          invalidRows: 0,
          missingFields: [],
          derivableFields: [],
          warnings: [],
          errorMessage: 'Kaggle API credentials are not configured on the backend.',
        }}
      />
    );

    expect(screen.getByText(/Kaggle Source Unavailable/i)).toBeDefined();
    expect(screen.getByText(/credentials are not configured/i)).toBeDefined();
  });
});
