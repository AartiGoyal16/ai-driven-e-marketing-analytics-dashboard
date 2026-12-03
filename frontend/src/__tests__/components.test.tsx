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
import { ThemeProvider, useTheme } from '@/components/ThemeProvider';
import { loadUserProfile, UserProfileDetails } from '@/lib/userProfile';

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
        ]}
        metrics={[
          { id: '10', campaign_id: '1', date: '2026-12-01', impressions: 12000, clicks: 480, spend: 640, conversions: 32 },
        ]}
      />
    );

    fireEvent.click(screen.getByText(/Print \/ Save as PDF/i));
    expect(capturedHtml).toContain('MarketPulse AI — Analytics Report');
    expect(capturedHtml).toContain('Q4 Search Growth');
    expect(capturedHtml).toContain('Daily Performance Telemetry (1)');
    expect(capturedHtml).toContain('$5,000.00');

    vi.restoreAllMocks();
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
});
