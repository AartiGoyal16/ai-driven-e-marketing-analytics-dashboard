'use client';

import React, { useState, useEffect } from 'react';
import { useQuery, useLazyQuery, useMutation } from '@apollo/client/react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  CheckCircle2,
  DollarSign,
  Download,
  Eye,
  Globe,
  History,
  Lightbulb,
  Megaphone,
  Menu,
  Pencil,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import CampaignModal, { CampaignData } from '@/components/CampaignModal';
import AnalyticsCharts from '@/components/AnalyticsCharts';
import WhatIfSimulator from '@/components/WhatIfSimulator';
import RecommendationCard from '@/components/RecommendationCard';
import PredictionHistoryTracker from '@/components/PredictionHistoryTracker';
import AdminPanel from '@/components/AdminPanel';
import CampaignDrillDown from '@/components/CampaignDrillDown';
import ExportModal from '@/components/ExportModal';
import Sidebar, { DashboardTab } from '@/components/Sidebar';
import ProfileModal from '@/components/ProfileModal';
import SettingsView from '@/components/SettingsView';
import DataSourceBadge from '@/components/DataSourceBadge';
import {
  loadUserProfile,
  saveUserProfile,
  UserProfileDetails,
} from '@/lib/userProfile';

import {
  GET_ALL_CAMPAIGNS,
  GET_DAILY_METRICS,
  GET_PLATFORM_COMPARISON,
  GET_PREDICTION_STATS,
  GET_CAMPAIGN_PREDICTION,
  CREATE_CAMPAIGN_MUTATION,
  UPDATE_CAMPAIGN_MUTATION,
  DELETE_CAMPAIGN_MUTATION,
  SAVE_PREDICTION_MUTATION,
  ME_QUERY,
  LOGOUT_MUTATION,
} from '@/graphql/campaignMutations';
import { CHANGE_PASSWORD_MUTATION, UPDATE_PROFILE_MUTATION } from '@/graphql/authMutations';
import {
  Campaign,
  CampaignsData,
  DailyMetricsData,
  PlatformComparisonData,
  PlatformComparison,
  PredictionStatsData,
  CampaignPredictionData,
  MeData,
} from '@/types/graphql';

const TAB_META: Record<DashboardTab, { title: string; subtitle: string }> = {
  campaigns: {
    title: 'Campaign Management',
    subtitle: 'Manage, filter, and inspect multi-platform marketing campaigns',
  },
  analytics: {
    title: 'Analytics & Performance Charts',
    subtitle: 'Interactive telemetry curves and cross-platform attribution matrix',
  },
  predictor: {
    title: 'AI ROI Predictor',
    subtitle: 'Forecast campaign ROI, clicks, and conversions with ensemble ML',
  },
  whatif: {
    title: 'What-If Budget Simulator',
    subtitle: 'Analyze diminishing returns and optimal budget inflection points',
  },
  history: {
    title: 'Prediction History & Actual ROI',
    subtitle: 'Audit past AI forecasts against realized post-campaign performance',
  },
  admin: {
    title: 'Admin Console',
    subtitle: 'System telemetry, Redis cache health, and user role governance',
  },
  settings: {
    title: 'Profile & Workspace Settings',
    subtitle: 'Edit your personal details, avatar theme, and dark/light appearance',
  },
};

export default function DashboardPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DashboardTab>('campaigns');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [profileOverride, setProfileOverride] = useState<UserProfileDetails | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dataSourceFilter, setDataSourceFilter] = useState<string>('All');

  // Date Filtering State
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('7d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Modals State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignData | null>(null);
  const [selectedDrillDown, setSelectedDrillDown] = useState<Campaign | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);

  // Predictor Form State
  const [predPlatform, setPredPlatform] = useState('Google');
  const [predBudget, setPredBudget] = useState('5000');
  const predStatus = 'active';
  const [predDuration, setPredDuration] = useState('30');
  const [predAudience, setPredAudience] = useState('general_consumers');
  const [predObjective, setPredObjective] = useState('conversions');
  const predGeography = 'north_america';
  const [predSavedNotice, setPredSavedNotice] = useState<string | null>(null);

  // Authentication Guard
  const { data: meData, loading: meLoading, error: meError, refetch: refetchMe } = useQuery<MeData>(ME_QUERY, {
    fetchPolicy: 'network-only',
  });

  useEffect(() => {
    if (!meLoading && (!meData?.me || meError)) {
      router.push('/login?reason=expired');
    }
  }, [meLoading, meData, meError, router]);

  // Primary Queries
  const { data: campaignsData, loading: campaignsLoading, refetch: refetchCampaigns } = useQuery<CampaignsData>(
    GET_ALL_CAMPAIGNS,
    {
      variables: {
        dataSource: dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
      },
      fetchPolicy: 'cache-and-network',
    }
  );

  const { data: metricsData, refetch: refetchMetrics } = useQuery<DailyMetricsData>(GET_DAILY_METRICS, {
    variables: {
      range: dateRange !== 'custom' ? dateRange : undefined,
      startDate: dateRange === 'custom' && customStart ? customStart : undefined,
      endDate: dateRange === 'custom' && customEnd ? customEnd : undefined,
      dataSource: dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
    },
    fetchPolicy: 'cache-and-network',
  });

  const { data: platformCompData } = useQuery<PlatformComparisonData>(GET_PLATFORM_COMPARISON, {
    variables: {
      range: dateRange !== 'custom' ? dateRange : undefined,
      dataSource: dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
    },
    fetchPolicy: 'cache-and-network',
  });

  const { data: predictionStatsData, refetch: refetchPredStats } = useQuery<PredictionStatsData>(GET_PREDICTION_STATS, {
    fetchPolicy: 'cache-and-network',
  });

  const [fetchPrediction, { loading: predLoading, data: predData, error: predError }] = useLazyQuery<CampaignPredictionData>(
    GET_CAMPAIGN_PREDICTION,
    { fetchPolicy: 'network-only' }
  );

  // Mutations
  const [createCampaign, { loading: createLoading }] = useMutation(CREATE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      refetchCampaigns();
      refetchMetrics();
      setIsModalOpen(false);
    },
  });

  const [updateCampaign, { loading: updateLoading }] = useMutation(UPDATE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      refetchCampaigns();
      refetchMetrics();
      setIsModalOpen(false);
      setEditingCampaign(null);
    },
  });

  const [deleteCampaign] = useMutation(DELETE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      refetchCampaigns();
      refetchMetrics();
    },
  });

  const [savePredictionMutation, { loading: savingPred }] = useMutation(SAVE_PREDICTION_MUTATION, {
    onCompleted: () => {
      setPredSavedNotice('Prediction successfully logged to historical database!');
      refetchPredStats();
      setTimeout(() => setPredSavedNotice(null), 4000);
    },
  });

  const [logout] = useMutation(LOGOUT_MUTATION, {
    onCompleted: () => {
      router.push('/login');
      router.refresh();
    },
  });

  const [changePasswordMutation] = useMutation(CHANGE_PASSWORD_MUTATION);
  const [updateProfileMutation] = useMutation(UPDATE_PROFILE_MUTATION);

  const handlePredictSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchPrediction({
      variables: {
        platform: predPlatform,
        budget: parseFloat(predBudget) || 1000,
        status: predStatus,
        campaign_duration: parseInt(predDuration, 10) || 30,
        target_audience: predAudience,
        campaign_objective: predObjective,
        geography: predGeography,
        seasonality: 'q4_holiday_peak',
      },
    });
  };

  const handleSaveCampaign = (data: CampaignData) => {
    if (data.id) {
      updateCampaign({
        variables: {
          id: data.id,
          name: data.name,
          platform: data.platform,
          budget: Number(data.budget),
          status: data.status,
        },
      });
    } else {
      createCampaign({
        variables: {
          name: data.name,
          platform: data.platform,
          budget: Number(data.budget),
          status: data.status,
        },
      });
    }
  };

  const handleDelete = (id: string) => {
    if (meData?.me?.role !== 'admin') {
      alert('Action Restricted: Only system Administrators can delete ad campaigns.');
      return;
    }
    if (confirm('Are you sure you want to permanently delete this campaign?')) {
      deleteCampaign({ variables: { id } });
    }
  };

  const handleLogPrediction = () => {
    if (!prediction) return;
    savePredictionMutation({
      variables: {
        platform: predPlatform,
        budget: parseFloat(predBudget) || 1000,
        status: predStatus,
        targetAudience: predAudience,
        campaignObjective: predObjective,
        predictedRoi: prediction.predictedRoi,
        predictedClicks: prediction.predictedClicks,
        predictedConversions: prediction.predictedConversions,
        confidenceScore: prediction.confidenceScore,
        actualRoi: null,
      },
    });
  };

  const campaigns = campaignsData?.getAllCampaigns || [];
  const metrics = metricsData?.getDailyMetrics || [];
  const platformComparisons = platformCompData?.getPlatformComparison || [];
  const prediction = predData?.getCampaignPrediction;
  const predStats = predictionStatsData?.getPredictionStats;

  // Filtered campaigns
  const filteredCampaigns = campaigns.filter((c: Campaign) => {
    const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesPlatform = platformFilter === 'All' || c.platform.toLowerCase() === platformFilter.toLowerCase();
    const matchesStatus = statusFilter === 'All' || c.status?.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesPlatform && matchesStatus;
  });

  // Aggregated totals
  const totalBudget = campaigns.reduce((acc: number, c: Campaign) => acc + Number(c.budget || 0), 0);
  const activeCount = campaigns.filter((c: Campaign) => c.status?.toLowerCase() === 'active').length;

  const dynamicAverageRoi = predStats?.avgPredictedRoi
    ? `${predStats.avgPredictedRoi.toFixed(2)}x`
    : '0.00x';

  const realizedRoiDisplay = predStats?.completedComparisons && predStats?.avgActualRoi
    ? `${predStats.avgActualRoi.toFixed(2)}x`
    : '—';

  if (meLoading || !meData?.me) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center text-slate-900 dark:text-white space-y-4">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Verifying session security credentials...
        </p>
      </div>
    );
  }

  const currentUser = meData.me;
  const isAdmin = currentUser.role === 'admin';
  const userProfile = profileOverride || loadUserProfile(currentUser);
  const currentMeta = TAB_META[activeTab];

  const handleSaveProfile = async (updated: UserProfileDetails) => {
    const saved = saveUserProfile(currentUser, updated);
    setProfileOverride(saved);
    try {
      await updateProfileMutation({
        variables: {
          name: saved.displayName,
          jobTitle: saved.jobTitle,
          company: saved.company,
          bio: saved.bio,
          avatarAccent: saved.avatarAccent,
        },
      });
      await refetchMe();
    } catch (err) {
      console.warn('Profile saved locally; backend sync failed:', err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex font-sans transition-colors duration-200">
      {/* Left Navigation Panel */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={currentUser}
        profile={userProfile}
        onOpenProfile={() => setIsProfileOpen(true)}
        onLogout={() => logout()}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Right Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-20 bg-white/85 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 px-4 sm:px-8 py-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {currentMeta.title}
                  </h1>
                  {isAdmin && (
                    <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                <Activity className="w-3.5 h-3.5" />
                <span>Microservices Online</span>
              </div>

              <button
                type="button"
                onClick={() => setIsExportOpen(true)}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 transition flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export Reports</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-8 pb-16">
          {/* KPI Summary Strip (hidden on Settings so Settings feels focused) */}
          {activeTab !== 'settings' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs hover:shadow-md transition">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Total Campaigns
                  </p>
                  <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <Megaphone className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-3xl font-extrabold text-slate-900 dark:text-white mt-2">
                  {campaigns.length}
                </p>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {activeCount} Currently Active
                </span>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs hover:shadow-md transition">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Total Allocated Budget
                  </p>
                  <div className="p-2 rounded-xl bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-3xl font-extrabold text-blue-600 dark:text-blue-400 mt-2">
                  ${totalBudget.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </p>
                <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 inline-block">
                  Across all ad platforms
                </span>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs hover:shadow-md transition">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Average Predicted ROI
                  </p>
                  <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-3xl font-extrabold text-purple-600 dark:text-purple-400 mt-2">
                  {dynamicAverageRoi}
                </p>
                <span className="text-xs text-purple-600/80 dark:text-purple-400/80 mt-1 inline-block">
                  Dynamic ML Out-of-Sample Mean
                </span>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs hover:shadow-md transition">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Avg Realized ROI
                  </p>
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">
                  {realizedRoiDisplay}
                </p>
                <span className="text-xs text-emerald-600/80 dark:text-emerald-400/80 mt-1 inline-block">
                  {predStats?.completedComparisons || 0} Audited • {predStats?.totalPredictions || 0} Forecasts Logged
                </span>
              </div>
            </div>
          )}

          {/* TAB 1: CAMPAIGN MANAGEMENT */}
          {activeTab === 'campaigns' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search campaigns..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none w-full shadow-xs"
                    />
                  </div>

                  <select
                    value={platformFilter}
                    onChange={(e) => setPlatformFilter(e.target.value)}
                    className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none shadow-xs"
                  >
                    <option value="All">All Platforms</option>
                    <option value="Google">Google Ads</option>
                    <option value="Meta">Meta / Facebook</option>
                    <option value="LinkedIn">LinkedIn Ads</option>
                    <option value="TikTok">TikTok Ads</option>
                    <option value="YouTube">YouTube Ads</option>
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none shadow-xs"
                  >
                    <option value="All">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>

                  <select
                    value={dataSourceFilter}
                    onChange={(e) => setDataSourceFilter(e.target.value)}
                    aria-label="Filter by data source"
                    className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none shadow-xs"
                  >
                    <option value="All">All Data Sources</option>
                    <option value="historical_demo">Historical Demo</option>
                    <option value="kaggle_import">Kaggle Import</option>
                    <option value="preview_tracking">Live Preview</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaign(null);
                    setIsModalOpen(true);
                  }}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-xl shadow-lg shadow-blue-600/20 transition duration-150 flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  New Campaign
                </button>
              </div>

              {/* Campaign Table with Drill-down */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                {campaignsLoading ? (
                  <div className="p-12 text-center text-slate-500 text-sm">
                    Loading campaigns from PostgreSQL...
                  </div>
                ) : filteredCampaigns.length === 0 ? (
                  <div className="p-12 text-center text-slate-500 space-y-2">
                    <p className="text-base font-semibold text-slate-700 dark:text-slate-300">
                      No campaigns match your filters.
                    </p>
                    <p className="text-xs">Adjust search parameters or create a new campaign.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-4 px-6">Campaign Name</th>
                          <th className="py-4 px-6">Platform</th>
                          <th className="py-4 px-6">Budget ($ USD)</th>
                          <th className="py-4 px-6">Status</th>
                          <th className="py-4 px-6">Source</th>
                          <th className="py-4 px-6">Created Date</th>
                          <th className="py-4 px-6 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                        {filteredCampaigns.map((c: Campaign) => (
                          <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                            <td className="py-4 px-6">
                              <button
                                type="button"
                                onClick={() => setSelectedDrillDown(c)}
                                className="font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 text-left transition"
                              >
                                {c.name}
                              </button>
                            </td>
                            <td className="py-4 px-6">
                              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs rounded-lg text-slate-700 dark:text-slate-300 font-medium">
                                {c.platform}
                              </span>
                            </td>
                            <td className="py-4 px-6 font-mono text-blue-600 dark:text-blue-400 font-medium">
                              ${Number(c.budget).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-4 px-6">
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider ${
                                  c.status?.toLowerCase() === 'active'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                    : c.status?.toLowerCase() === 'paused'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                    : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20'
                                }`}
                              >
                                {c.status}
                              </span>
                            </td>
                            <td className="py-4 px-6">
                              <DataSourceBadge source={c.dataSource} version={c.datasetVersion} />
                            </td>
                            <td className="py-4 px-6 text-xs text-slate-500 dark:text-slate-400">
                              {c.created_at ? new Date(Number(c.created_at) || c.created_at).toLocaleDateString() : 'N/A'}
                            </td>
                            <td className="py-4 px-6 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedDrillDown(c)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 text-xs font-medium rounded-lg text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50 transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Drill-Down
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCampaign(c);
                                    setIsModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(c.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ANALYTICS, CHARTS & PLATFORM COMPARISONS */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* Date Filtering Bar */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-4 shadow-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Date Filter:
                  </span>
                  <div className="flex flex-wrap bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                    {(
                      [
                        ['all', 'All Time'],
                        ['today', 'Today'],
                        ['7d', 'Last 7 Days'],
                        ['30d', 'Last 30 Days'],
                        ['custom', 'Custom Range'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDateRange(key)}
                        className={`px-3 py-1 rounded-lg transition ${
                          dateRange === key
                            ? 'bg-blue-600 text-white font-medium shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {dateRange === 'custom' && (
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white outline-none"
                    />
                    <span className="text-slate-400">to</span>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Source:
                  </span>
                  <select
                    value={dataSourceFilter}
                    onChange={(e) => setDataSourceFilter(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none"
                  >
                    <option value="All">All Sources</option>
                    <option value="historical_demo">Historical Demo</option>
                    <option value="kaggle_import">Kaggle Import</option>
                    <option value="preview_tracking">Live Preview</option>
                  </select>
                </div>
              </div>

              <AnalyticsCharts metrics={metrics} platformData={platformComparisons} />

              {/* Platform Comparison Matrix */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-500" />
                      Comprehensive Platform Comparison
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Head-to-head performance across Google, Meta, LinkedIn, TikTok & YouTube
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-3 px-4">Platform</th>
                        <th className="py-3 px-4">Allocated Budget</th>
                        <th className="py-3 px-4">Total Spend</th>
                        <th className="py-3 px-4">Impressions</th>
                        <th className="py-3 px-4">Clicks</th>
                        <th className="py-3 px-4">CTR</th>
                        <th className="py-3 px-4">CPC</th>
                        <th className="py-3 px-4">Conversions</th>
                        <th className="py-3 px-4">Realized ROI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                      {platformComparisons.map((p: PlatformComparison) => (
                        <tr key={p.platform} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{p.platform}</td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">${p.totalBudget.toLocaleString()}</td>
                          <td className="py-3 px-4 font-mono text-blue-600 dark:text-blue-400">${p.totalSpend.toLocaleString()}</td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{p.totalImpressions.toLocaleString()}</td>
                          <td className="py-3 px-4 font-mono text-blue-500 dark:text-blue-300">{p.totalClicks.toLocaleString()}</td>
                          <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400">{p.avgCtr}%</td>
                          <td className="py-3 px-4 font-mono text-amber-600 dark:text-amber-400">${p.avgCpc}</td>
                          <td className="py-3 px-4 font-mono text-purple-600 dark:text-purple-400">{p.totalConversions}</td>
                          <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                            {p.avgRoi.toFixed(2)}x
                            {p.roiSource === 'estimated_benchmark' && (
                              <span className="ml-1 text-[9px] font-sans font-normal text-slate-400">
                                (est.)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AI ROI PREDICTOR & RECOMMENDATIONS */}
          {activeTab === 'predictor' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Form Controls */}
                <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
                  <h2 className="text-lg font-bold text-blue-600 dark:text-blue-400 flex items-center gap-2">
                    <Bot className="w-5 h-5" />
                    AI Inference Parameters
                  </h2>

                  <form onSubmit={handlePredictSubmit} className="space-y-4 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Ad Platform
                      </label>
                      <select
                        value={predPlatform}
                        onChange={(e) => setPredPlatform(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Google">Google Ads</option>
                        <option value="Meta">Meta / Facebook</option>
                        <option value="Instagram">Instagram Ads</option>
                        <option value="LinkedIn">LinkedIn Ads</option>
                        <option value="TikTok">TikTok Ads</option>
                        <option value="YouTube">YouTube Ads</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Proposed Budget ($ USD)
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        value={predBudget}
                        onChange={(e) => setPredBudget(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Campaign Duration (Days)
                      </label>
                      <input
                        type="number"
                        min="7"
                        max="180"
                        value={predDuration}
                        onChange={(e) => setPredDuration(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Target Audience
                      </label>
                      <select
                        value={predAudience}
                        onChange={(e) => setPredAudience(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="general_consumers">General Consumers</option>
                        <option value="ecommerce_shoppers">E-commerce Shoppers</option>
                        <option value="b2b_professionals">B2B Professionals & Leaders</option>
                        <option value="gen_z_tech">Gen-Z Tech & Gaming</option>
                        <option value="young_adults">Young Adults & Students</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Campaign Objective
                      </label>
                      <select
                        value={predObjective}
                        onChange={(e) => setPredObjective(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="conversions">Conversions & Sales</option>
                        <option value="lead_generation">B2B Lead Generation</option>
                        <option value="brand_awareness">Brand Awareness & Reach</option>
                        <option value="traffic">Site Traffic & Engagements</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={predLoading}
                      className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-900 text-white font-semibold text-sm rounded-xl shadow-lg shadow-blue-600/20 transition duration-150 inline-flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      {predLoading ? 'Running ML Regressors...' : 'Calculate AI Forecast'}
                    </button>
                  </form>
                </div>

                {/* Predictions Display Area */}
                <div className="lg:col-span-2 space-y-6">
                  {predError && (
                    <div className="p-4 bg-rose-50 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-500/40 rounded-2xl text-rose-700 dark:text-rose-200 text-sm">
                      {predError.message}
                    </div>
                  )}

                  {predSavedNotice && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-500/50 rounded-xl text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      {predSavedNotice}
                    </div>
                  )}

                  {!prediction && !predLoading && !predError && (
                    <div className="h-full min-h-[300px] flex flex-col items-center justify-center bg-white/70 dark:bg-slate-900/40 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl text-slate-500 p-8 text-center space-y-3">
                      <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/10 text-blue-500">
                        <Lightbulb className="w-6 h-6" />
                      </div>
                      <p className="font-semibold text-slate-700 dark:text-slate-300">Ready to forecast ROI</p>
                      <p className="text-xs max-w-md text-slate-500 dark:text-slate-400">
                        Tune your target parameters and submit to run Gradient Boosting & Random Forest regression forecasting with 95% confidence intervals.
                      </p>
                    </div>
                  )}

                  {prediction && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                          <p className="text-slate-500 dark:text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                            Predicted ROI Multiplier
                          </p>
                          <p className="text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">
                            {prediction.predictedRoi.toFixed(2)}x
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            95% CI: {prediction.confidenceInterval?.lower.toFixed(2)}x – {prediction.confidenceInterval?.upper.toFixed(2)}x
                          </p>
                        </div>

                        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                          <p className="text-slate-500 dark:text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                            Estimated Clicks
                          </p>
                          <p className="text-4xl font-extrabold text-blue-600 dark:text-blue-400 mt-2">
                            {prediction.predictedClicks.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Model: {prediction.modelUsed || 'Gradient Boosting'}
                          </p>
                        </div>

                        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                          <p className="text-slate-500 dark:text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                            Estimated Conversions
                          </p>
                          <p className="text-4xl font-extrabold text-purple-600 dark:text-purple-400 mt-2">
                            {prediction.predictedConversions.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">High Intent Conversion Probability</p>
                        </div>

                        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                          <p className="text-slate-500 dark:text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                            Ensemble Confidence Score
                          </p>
                          <p className="text-4xl font-extrabold text-amber-600 dark:text-amber-400 mt-2">
                            {(prediction.confidenceScore * 100).toFixed(0)}%
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">Calculated via RF Tree Ensemble Variance</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={handleLogPrediction}
                          disabled={savingPred}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs rounded-xl shadow-md transition"
                        >
                          <History className="w-4 h-4" />
                          {savingPred ? 'Saving to Database...' : 'Save to Prediction History'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            handleSaveCampaign({
                              name: `AI Optimized ${predPlatform} Campaign`,
                              platform: predPlatform,
                              budget: parseFloat(predBudget) || 1000,
                              status: predStatus,
                            });
                            setActiveTab('campaigns');
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-md transition"
                        >
                          <Rocket className="w-4 h-4" />
                          Convert into Live Campaign
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Prescriptive Recommendation Engine */}
              <RecommendationCard
                budget={parseFloat(predBudget) || 5000}
                objective={predObjective}
                audience={predAudience}
                onApplyPlatform={(plat) => setPredPlatform(plat)}
              />
            </div>
          )}

          {/* TAB 4: WHAT-IF SCENARIO SIMULATOR */}
          {activeTab === 'whatif' && <WhatIfSimulator />}

          {/* TAB 5: PREDICTION HISTORY & ACTUAL ROI TRACKER */}
          {activeTab === 'history' && <PredictionHistoryTracker />}

          {/* TAB 6: ADMIN CONSOLE */}
          {activeTab === 'admin' && isAdmin && <AdminPanel />}

          {/* TAB 7: SETTINGS & PROFILE EDITOR */}
          {activeTab === 'settings' && (
            <SettingsView
              key={`${currentUser.id}-${userProfile.displayName}-${userProfile.avatarAccent}`}
              user={currentUser}
              profile={userProfile}
              onSaveProfile={handleSaveProfile}
              onChangePassword={async (currentPassword, newPassword) => {
                await changePasswordMutation({
                  variables: { currentPassword, newPassword },
                });
              }}
              onLogout={() => logout()}
            />
          )}
        </main>
      </div>

      {/* Profile Details Modal (Triggered from Bottom-Left Profile Icon/Card) */}
      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={currentUser}
        profile={userProfile}
        onEditProfile={() => setActiveTab('settings')}
        onLogout={() => logout()}
      />

      {/* Campaign Create/Edit Modal */}
      <CampaignModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSaveCampaign}
        initialData={editingCampaign}
        title={editingCampaign ? 'Edit Campaign Details' : 'Create New Ad Campaign'}
        loading={createLoading || updateLoading}
      />

      {/* Drill-down Modal */}
      {selectedDrillDown && (
        <CampaignDrillDown campaign={selectedDrillDown} onClose={() => setSelectedDrillDown(null)} />
      )}

      {/* Export Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        campaigns={campaigns}
        metrics={metrics}
      />
    </div>
  );
}
