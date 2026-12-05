'use client';

import React, { useState, useEffect } from 'react';
import { useQuery, useLazyQuery, useMutation } from '@apollo/client/react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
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
import KaggleStatusBanner from '@/components/KaggleStatusBanner';
import {
  loadUserProfile,
  saveUserProfile,
  UserProfileDetails,
} from '@/lib/userProfile';
import { formatUsd, scopeMetricsToCampaigns } from '@/lib/formatters';
import {
  canDeleteCampaigns,
  canEditCampaigns,
  canMutatePredictions,
  getRoleMeta,
  isAdminRole,
  isSuperAdminRole,
} from '@/lib/roles';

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
  GET_KAGGLE_DATASET_CATALOG,
  GET_KAGGLE_DATASET_STATUS,
  REFRESH_KAGGLE_DATASET_CACHE,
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
  KaggleCatalogData,
  KaggleDatasetStatus,
  KaggleStatusData,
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
  const [freshKaggleStatus, setFreshKaggleStatus] = useState<KaggleDatasetStatus | null>(null);

  // Date Filtering State
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d' | '90d' | 'custom'>('7d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Modals & Action Feedback State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignData | null>(null);
  const [campaignModalError, setCampaignModalError] = useState<string | null>(null);
  const [campaignActionError, setCampaignActionError] = useState<string | null>(null);
  const [campaignActionNotice, setCampaignActionNotice] = useState<string | null>(null);
  const [selectedDrillDown, setSelectedDrillDown] = useState<Campaign | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);

  // Predictor Form State
  const [predPlatform, setPredPlatform] = useState('Google');
  const [predBudget, setPredBudget] = useState('5000');
  const [predStatus, setPredStatus] = useState('active');
  const [predDuration, setPredDuration] = useState('30');
  const [predAudience, setPredAudience] = useState('general_consumers');
  const [predObjective, setPredObjective] = useState('conversions');
  const [predGeography, setPredGeography] = useState('north_america');
  const [predSeasonality, setPredSeasonality] = useState('q4_holiday_peak');
  const [predSavedNotice, setPredSavedNotice] = useState<string | null>(null);
  const [predSaveError, setPredSaveError] = useState<string | null>(null);
  const [appliedRecommendation, setAppliedRecommendation] = useState<{
    platform: string;
    budget: number;
    reason?: string;
  } | null>(null);

  const isInvalidCustomRange =
    dateRange === 'custom' && Boolean(customStart && customEnd && customStart > customEnd);

  // Authentication Guard
  const { data: meData, loading: meLoading, error: meError, refetch: refetchMe } = useQuery<MeData>(ME_QUERY, {
    fetchPolicy: 'network-only',
  });

  useEffect(() => {
    if (!meLoading && (!meData?.me || meError)) {
      router.push('/login?reason=expired');
    }
  }, [meLoading, meData, meError, router]);

  const isKaggleSource = dataSourceFilter.startsWith('kaggle:');
  const activeKaggleDatasetId = isKaggleSource ? dataSourceFilter.slice('kaggle:'.length) : undefined;

  const isSuperAdminSession = meData?.me?.role === 'super_admin';
  const skipMarketingQueries = !meData?.me || isSuperAdminSession;

  // Kaggle Dataset Registry Catalog (backend-managed identifiers, no user URLs)
  const { data: kaggleCatalogData } = useQuery<KaggleCatalogData>(GET_KAGGLE_DATASET_CATALOG, {
    skip: skipMarketingQueries,
    fetchPolicy: 'cache-first',
  });

  const {
    data: kaggleStatusData,
    loading: kaggleStatusLoading,
  } = useQuery<KaggleStatusData>(GET_KAGGLE_DATASET_STATUS, {
    variables: { datasetId: activeKaggleDatasetId || '' },
    skip: skipMarketingQueries || !activeKaggleDatasetId,
    fetchPolicy: 'network-only',
  });

  // Primary Queries
  const { data: campaignsData, loading: campaignsLoading, error: campaignsError, refetch: refetchCampaigns } = useQuery<CampaignsData>(
    GET_ALL_CAMPAIGNS,
    {
      variables: {
        dataSource: !isKaggleSource && dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
        kaggleDatasetId: activeKaggleDatasetId,
      },
      skip: skipMarketingQueries,
      fetchPolicy: 'cache-and-network',
    }
  );

  const {
    data: metricsData,
    error: metricsError,
    refetch: refetchMetrics,
  } = useQuery<DailyMetricsData>(GET_DAILY_METRICS, {
    variables: {
      range: dateRange !== 'custom' ? dateRange : undefined,
      startDate: dateRange === 'custom' && customStart ? customStart : undefined,
      endDate: dateRange === 'custom' && customEnd ? customEnd : undefined,
      dataSource: !isKaggleSource && dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
      kaggleDatasetId: activeKaggleDatasetId,
    },
    skip: skipMarketingQueries || isInvalidCustomRange,
    fetchPolicy: 'cache-and-network',
  });

  // Export uses Analytics date filter when on Analytics or Custom Range; otherwise fetches all telemetry for active source
  const useAnalyticsRangeForExport = activeTab === 'analytics' || dateRange === 'custom';
  const exportRangeArg = useAnalyticsRangeForExport
    ? dateRange !== 'custom'
      ? dateRange
      : undefined
    : 'all';

  const { data: exportMetricsData, loading: exportMetricsLoading } = useQuery<DailyMetricsData>(
    GET_DAILY_METRICS,
    {
      variables: {
        range: exportRangeArg,
        startDate: useAnalyticsRangeForExport && dateRange === 'custom' && customStart ? customStart : undefined,
        endDate: useAnalyticsRangeForExport && dateRange === 'custom' && customEnd ? customEnd : undefined,
        dataSource: !isKaggleSource && dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
        kaggleDatasetId: activeKaggleDatasetId,
      },
      skip: skipMarketingQueries || !isExportOpen || (useAnalyticsRangeForExport && isInvalidCustomRange),
      fetchPolicy: 'cache-and-network',
    }
  );

  const {
    data: platformCompData,
    error: platformCompError,
    refetch: refetchPlatformComp,
  } = useQuery<PlatformComparisonData>(GET_PLATFORM_COMPARISON, {
    variables: {
      range: dateRange !== 'custom' ? dateRange : undefined,
      startDate: dateRange === 'custom' && customStart ? customStart : undefined,
      endDate: dateRange === 'custom' && customEnd ? customEnd : undefined,
      dataSource: !isKaggleSource && dataSourceFilter !== 'All' ? dataSourceFilter : undefined,
      kaggleDatasetId: activeKaggleDatasetId,
    },
    skip: skipMarketingQueries || isInvalidCustomRange,
    fetchPolicy: 'cache-and-network',
  });

  const predStatsSource = isKaggleSource
    ? dataSourceFilter
    : dataSourceFilter !== 'All'
    ? dataSourceFilter
    : undefined;

  const { data: predictionStatsData, refetch: refetchPredStats } = useQuery<PredictionStatsData>(GET_PREDICTION_STATS, {
    variables: { dataSource: predStatsSource },
    skip: skipMarketingQueries,
    fetchPolicy: 'cache-and-network',
  });

  const [fetchPrediction, { loading: predLoading, data: predData, error: predError }] = useLazyQuery<CampaignPredictionData>(
    GET_CAMPAIGN_PREDICTION,
    { fetchPolicy: 'network-only' }
  );

  // Mutations
  const [createCampaign, { loading: createLoading }] = useMutation(CREATE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      setCampaignModalError(null);
      setCampaignActionError(null);
      setCampaignActionNotice('Campaign created successfully.');
      setTimeout(() => setCampaignActionNotice(null), 4000);
      refetchCampaigns();
      refetchMetrics();
      refetchPlatformComp();
      setIsModalOpen(false);
      setEditingCampaign(null);
      setAppliedRecommendation(null);
    },
    onError: (err) => {
      setCampaignModalError(err.message);
    },
  });

  const [updateCampaign, { loading: updateLoading }] = useMutation(UPDATE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      setCampaignModalError(null);
      setCampaignActionError(null);
      setCampaignActionNotice('Campaign updated successfully.');
      setTimeout(() => setCampaignActionNotice(null), 4000);
      refetchCampaigns();
      refetchMetrics();
      refetchPlatformComp();
      setIsModalOpen(false);
      setEditingCampaign(null);
    },
    onError: (err) => {
      setCampaignModalError(err.message);
    },
  });

  const [deleteCampaign] = useMutation(DELETE_CAMPAIGN_MUTATION, {
    onCompleted: () => {
      setCampaignActionError(null);
      setCampaignActionNotice('Campaign deleted successfully.');
      setTimeout(() => setCampaignActionNotice(null), 4000);
      refetchCampaigns();
      refetchMetrics();
      refetchPlatformComp();
    },
    onError: (err) => {
      setCampaignActionError(err.message);
    },
  });

  const [savePredictionMutation, { loading: savingPred }] = useMutation(SAVE_PREDICTION_MUTATION, {
    onCompleted: () => {
      setPredSaveError(null);
      setPredSavedNotice('Prediction successfully logged to historical database!');
      refetchPredStats();
      setTimeout(() => setPredSavedNotice(null), 4000);
    },
    onError: (err) => {
      setPredSaveError(err.message);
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
  const [refreshKaggleCache, { loading: refreshingKaggle }] = useMutation<
    { refreshKaggleDatasetCache: KaggleDatasetStatus },
    { datasetId: string }
  >(REFRESH_KAGGLE_DATASET_CACHE, {
    update: (cache, { data }, { variables }) => {
      const refreshed = data?.refreshKaggleDatasetCache;
      if (refreshed && variables?.datasetId) {
        cache.writeQuery({
          query: GET_KAGGLE_DATASET_STATUS,
          variables: { datasetId: variables.datasetId },
          data: { getKaggleDatasetStatus: refreshed },
        });
      }
    },
    onCompleted: async (data) => {
      if (data?.refreshKaggleDatasetCache) {
        setFreshKaggleStatus(data.refreshKaggleDatasetCache);
      }
      await Promise.all([refetchCampaigns(), refetchMetrics(), refetchPlatformComp()]);
    },
  });

  const handlePredictSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericBudget = parseFloat(predBudget);
    const numericDuration = parseInt(predDuration, 10);
    if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
      setPredSaveError('Proposed budget must be a positive dollar amount.');
      return;
    }
    setPredSaveError(null);
    fetchPrediction({
      variables: {
        platform: predPlatform,
        budget: numericBudget,
        status: predStatus,
        campaign_duration: Number.isFinite(numericDuration) ? numericDuration : 30,
        target_audience: predAudience,
        campaign_objective: predObjective,
        geography: predGeography,
        seasonality: predSeasonality,
      },
    });
  };

  const handleSaveCampaign = (data: CampaignData) => {
    setCampaignModalError(null);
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
    if (!canDeleteCampaigns(meData?.me?.role)) {
      setCampaignActionError('Action restricted: only Admin or Marketing Head roles can delete ad campaigns.');
      return;
    }
    if (confirm('Are you sure you want to permanently delete this campaign?')) {
      deleteCampaign({ variables: { id } });
    }
  };

  const handleLogPrediction = () => {
    if (!prediction) return;
    const numericBudget = parseFloat(predBudget);
    if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
      setPredSaveError('Proposed budget must be a positive dollar amount.');
      return;
    }
    setPredSaveError(null);
    savePredictionMutation({
      variables: {
        platform: predPlatform,
        budget: numericBudget,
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

  const campaigns = React.useMemo(
    () => (isKaggleSource && campaignsError ? [] : campaignsData?.getAllCampaigns || []),
    [isKaggleSource, campaignsError, campaignsData]
  );
  const metrics = React.useMemo(
    () => (isKaggleSource && campaignsError ? [] : metricsData?.getDailyMetrics || []),
    [isKaggleSource, campaignsError, metricsData]
  );
  const rawExportMetrics = React.useMemo(
    () =>
      isKaggleSource && campaignsError
        ? []
        : useAnalyticsRangeForExport
        ? metrics
        : exportMetricsData?.getDailyMetrics || [],
    [isKaggleSource, campaignsError, useAnalyticsRangeForExport, metrics, exportMetricsData]
  );
  const platformComparisons = isKaggleSource && campaignsError ? [] : platformCompData?.getPlatformComparison || [];
  const kaggleCatalog = kaggleCatalogData?.getKaggleDatasetCatalog || [];
  const kaggleStatus =
    freshKaggleStatus && freshKaggleStatus.datasetId === activeKaggleDatasetId
      ? freshKaggleStatus
      : kaggleStatusData?.getKaggleDatasetStatus;
  const prediction = predData?.getCampaignPrediction;
  const predStats = predictionStatsData?.getPredictionStats;

  const platformFilterOptions = React.useMemo(() => {
    const ordered: string[] = [];
    const seenLower = new Set<string>();
    const pushUnique = (plat: string) => {
      const clean = plat.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seenLower.has(key)) {
        seenLower.add(key);
        ordered.push(clean);
      }
    };

    if (!isKaggleSource) {
      ['Google', 'Meta', 'Instagram', 'LinkedIn', 'TikTok', 'YouTube'].forEach(pushUnique);
    }
    let hasUnavailable = false;
    for (const c of campaigns) {
      const raw = (c.platform || '').trim();
      if (!raw || raw.toLowerCase() === 'unavailable') {
        hasUnavailable = true;
      } else {
        pushUnique(raw);
      }
    }
    if (hasUnavailable) {
      pushUnique('Unavailable');
    }
    return ordered;
  }, [campaigns, isKaggleSource]);

  // Filtered campaigns
  const filteredCampaigns = campaigns.filter((c: Campaign) => {
    const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
    const platNorm = (c.platform || '').trim().toLowerCase();
    const matchesPlatform =
      platformFilter === 'All' ||
      (platformFilter === 'Unavailable'
        ? !platNorm || platNorm === 'unavailable'
        : platNorm === platformFilter.toLowerCase());
  const matchesStatus = statusFilter === 'All' || c.status?.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesPlatform && matchesStatus;
  });

  const scopedExportMetrics = React.useMemo(
    () => scopeMetricsToCampaigns(filteredCampaigns, rawExportMetrics),
    [filteredCampaigns, rawExportMetrics]
  );

  // Aggregated totals — keep budget and spend strictly separate
  const campaignsWithBudget = campaigns.filter(
    (c: Campaign) => c.budget !== null && c.budget !== undefined
  );
  const hasAllocatedBudget = !isKaggleSource || campaignsWithBudget.length > 0;
  const totalBudget = campaignsWithBudget.reduce((acc: number, c: Campaign) => acc + Number(c.budget || 0), 0);
  const totalTrackedSpend = metrics.reduce((acc: number, m) => acc + Number(m.spend || 0), 0);
  const activeCount = campaigns.filter((c: Campaign) => c.status?.toLowerCase() === 'active').length;

  const handleDataSourceChange = (nextSource: string) => {
    setDataSourceFilter(nextSource);
    setFreshKaggleStatus(null);
    setPlatformFilter('All');
    if (nextSource.startsWith('kaggle:') && dateRange !== 'all') {
      // Historical Kaggle datasets predate the rolling 7d window; start in All Time while keeping all filters available
      setDateRange('all');
      setCustomStart('');
      setCustomEnd('');
    }
  };

  const dynamicAverageRoi =
    predStats &&
    predStats.totalPredictions > 0 &&
    predStats.avgPredictedRoi !== null &&
    predStats.avgPredictedRoi !== undefined
      ? `${predStats.avgPredictedRoi.toFixed(2)}x`
      : '—';

  const realizedRoiDisplay =
    predStats &&
    predStats.completedComparisons > 0 &&
    predStats.avgActualRoi !== null &&
    predStats.avgActualRoi !== undefined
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
  const isAdmin = isAdminRole(currentUser.role);
  const isSuperAdmin = isSuperAdminRole(currentUser.role);
  const effectiveTab: DashboardTab = isSuperAdmin && activeTab !== 'settings' ? 'admin' : activeTab;
  const canEdit = canEditCampaigns(currentUser.role);
  const canDelete = canDeleteCampaigns(currentUser.role);
  const canMutatePred = canMutatePredictions(currentUser.role);
  const roleMeta = getRoleMeta(currentUser.role);
  const userProfile = profileOverride || loadUserProfile(currentUser);
  const currentMeta =
    effectiveTab === 'admin'
      ? isSuperAdmin
        ? {
            title: 'Platform Super Admin Console',
            subtitle: 'Registered client organizations, Org Admin accounts, and infrastructure telemetry',
          }
        : {
            title: `${currentUser.company?.trim() || 'Organization'} Admin Console`,
            subtitle: 'Company employee governance, role assignments, and organization marketing summary',
          }
      : TAB_META[effectiveTab];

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
        activeTab={effectiveTab}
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
                  <span
                    className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${roleMeta.badgeClass}`}
                  >
                    {roleMeta.shortLabel}
                  </span>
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

              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setIsExportOpen(true)}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 transition flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export Reports</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-8 pb-16">
          {/* KPI Summary Strip (hidden on Settings and for Platform Super Admin) */}
          {effectiveTab !== 'settings' && !isSuperAdmin && (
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
                    {hasAllocatedBudget ? 'Total Allocated Budget' : 'Total Ad Spend'}
                  </p>
                  <div className="p-2 rounded-xl bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                    <DollarSign className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-3xl font-extrabold text-blue-600 dark:text-blue-400 mt-2">
                  {formatUsd(hasAllocatedBudget ? totalBudget : totalTrackedSpend)}
                </p>
                <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 inline-block">
                  {hasAllocatedBudget
                    ? 'Across all ad platforms'
                    : 'Spend only (allocated budget unavailable in source)'}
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
          {effectiveTab === 'campaigns' && !isSuperAdmin && (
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
                    aria-label="Filter by platform"
                    className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none shadow-xs"
                  >
                    <option value="All">All Platforms</option>
                    {platformFilterOptions.map((plat) => (
                      <option key={plat} value={plat}>
                        {plat === 'Meta'
                          ? 'Meta / Facebook'
                          : plat === 'Unavailable'
                          ? 'Unavailable (Unmapped)'
                          : `${plat} Ads`}
                      </option>
                    ))}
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
                    onChange={(e) => handleDataSourceChange(e.target.value)}
                    aria-label="Filter by data source"
                    className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none shadow-xs"
                  >
                    <option value="All">All App Sources (PostgreSQL)</option>
                    <option value="historical_demo">Historical Demo</option>
                    <option value="preview_tracking">Live Preview</option>
                    {kaggleCatalog.map((ds) => (
                      <option key={ds.id} value={`kaggle:${ds.id}`}>
                        Kaggle Live: {ds.name}
                      </option>
                    ))}
                  </select>
                </div>

                {!isKaggleSource && canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setCampaignModalError(null);
                      setEditingCampaign(null);
                      setIsModalOpen(true);
                    }}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-xl shadow-lg shadow-blue-600/20 transition duration-150 flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    New Campaign
                  </button>
                )}
              </div>

              {campaignActionNotice && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 rounded-xl text-emerald-700 dark:text-emerald-200 text-xs flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {campaignActionNotice}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCampaignActionNotice(null)}
                    className="text-emerald-600 dark:text-emerald-300 font-semibold hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {(campaignActionError || (campaignsError && !isKaggleSource)) && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {campaignActionError || campaignsError?.message}
                  </span>
                  {campaignActionError && (
                    <button
                      type="button"
                      onClick={() => setCampaignActionError(null)}
                      className="text-rose-600 dark:text-rose-300 font-semibold hover:underline"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              )}

              {isKaggleSource && activeKaggleDatasetId && (
                <KaggleStatusBanner
                  status={kaggleStatus}
                  loading={kaggleStatusLoading}
                  refreshing={refreshingKaggle}
                  onRefresh={() => refreshKaggleCache({ variables: { datasetId: activeKaggleDatasetId } })}
                  onSwitchToAppSource={() => handleDataSourceChange('All')}
                />
              )}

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
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-3 px-3.5">Campaign / Aggregate</th>
                          <th className="py-3 px-3">Platform</th>
                          <th className="py-3 px-3 whitespace-nowrap">{hasAllocatedBudget ? 'Budget ($ USD)' : 'Spend ($ USD)'}</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3">Source</th>
                          <th className="py-3 px-3 whitespace-nowrap">Created</th>
                          <th className="py-3 px-3.5 text-right whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                        {filteredCampaigns.map((c: Campaign) => (
                          <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                            <td className="py-3 px-3.5 min-w-[170px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedDrillDown(c)}
                                  className="font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 text-left transition"
                                >
                                  {c.name}
                                </button>
                                {c.isAggregate && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                                    Aggregate
                                  </span>
                                )}
                              </div>
                              {(c.country || c.industry || c.externalCampaignId) && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {c.externalCampaignId ? `ID: ${c.externalCampaignId}` : ''}
                                  {c.country ? `${c.externalCampaignId ? ' • ' : ''}${c.country}` : ''}
                                  {c.industry ? ` • ${c.industry}` : ''}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 border text-xs rounded-lg font-medium ${
                                  c.platform === 'Unavailable'
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {c.platform}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap">
                              {c.budget !== null && c.budget !== undefined ? (
                                formatUsd(c.budget)
                              ) : (
                                <div className="space-y-0.5">
                                  <span>{formatUsd(c.spend || 0)}</span>
                                  <span className="block font-sans text-[10px] text-slate-400">
                                    Spend (Budget unavailable)
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider ${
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
                            <td className="py-3 px-3 whitespace-nowrap">
                              <DataSourceBadge source={c.dataSource} version={c.datasetVersion} />
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {c.created_at ? new Date(Number(c.created_at) || c.created_at).toLocaleDateString() : 'N/A'}
                            </td>
                            <td className="py-3 px-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedDrillDown(c)}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 text-xs font-medium rounded-lg text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50 transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Drill-Down
                                </button>
                                {!isKaggleSource && (
                                  <>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCampaignModalError(null);
                                          setEditingCampaign({
                                            id: c.id,
                                            name: c.name,
                                            platform: c.platform,
                                            budget: c.budget ?? '',
                                            status: c.status,
                                          });
                                          setIsModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium rounded-lg text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                        Edit
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(c.id)}
                                        className="inline-flex items-center gap-1 px-2 py-1 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        Delete
                                      </button>
                                    )}
                                  </>
                                )}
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
          {effectiveTab === 'analytics' && !isSuperAdmin && (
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
                        ['90d', 'Last 90 Days'],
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
                    onChange={(e) => handleDataSourceChange(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none"
                  >
                    <option value="All">All App Sources</option>
                    <option value="historical_demo">Historical Demo</option>
                    <option value="preview_tracking">Live Preview</option>
                    {kaggleCatalog.map((ds) => (
                      <option key={ds.id} value={`kaggle:${ds.id}`}>
                        Kaggle Live: {ds.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isInvalidCustomRange && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Invalid custom date range: Start date ({customStart}) cannot be later than End date ({customEnd}).
                  </span>
                </div>
              )}

              {isKaggleSource &&
                kaggleStatus?.available &&
                kaggleStatus.minDate &&
                kaggleStatus.maxDate &&
                ['today', '7d', '30d', '90d'].includes(dateRange) &&
                metrics.length === 0 && (
                  <div className="p-3.5 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-500/40 rounded-xl text-blue-800 dark:text-blue-200 text-xs flex flex-wrap items-center justify-between gap-3">
                    <span>
                      Relative filter <strong>{dateRange}</strong> queries today&apos;s UTC calendar window, while this
                      historical Kaggle dataset covers{' '}
                      <strong>
                        {kaggleStatus.minDate} to {kaggleStatus.maxDate}
                      </strong>
                      .
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDateRange('all')}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition"
                      >
                        Show All Time
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomStart(kaggleStatus.minDate || '');
                          setCustomEnd(kaggleStatus.maxDate || '');
                          setDateRange('custom');
                        }}
                        className="px-3 py-1 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/40 font-semibold rounded-lg hover:bg-blue-100/50 transition"
                      >
                        Filter Dataset Range
                      </button>
                    </div>
                  </div>
                )}

              {(metricsError || platformCompError) && !isKaggleSource && !isInvalidCustomRange && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{metricsError?.message || platformCompError?.message}</span>
                </div>
              )}

              {isKaggleSource && activeKaggleDatasetId && (
                <KaggleStatusBanner
                  status={kaggleStatus}
                  loading={kaggleStatusLoading}
                  refreshing={refreshingKaggle}
                  onRefresh={() => refreshKaggleCache({ variables: { datasetId: activeKaggleDatasetId } })}
                  onSwitchToAppSource={() => handleDataSourceChange('All')}
                />
              )}

              <AnalyticsCharts
                metrics={metrics}
                platformData={platformComparisons}
                onResetFilters={() => {
                  setDateRange('all');
                  setCustomStart('');
                  setCustomEnd('');
                  handleDataSourceChange('All');
                }}
              />

              {/* Platform Comparison Matrix */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-500" />
                      Comprehensive Platform Comparison
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Head-to-head performance across Google, Meta, Instagram, LinkedIn, TikTok & YouTube (no fabricated ROI)
                    </p>
                  </div>
                </div>

                {platformComparisons.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No platform metrics recorded for the selected date range and source.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-[11px] sm:text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Platform</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Budget</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Spend</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Revenue</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Impr.</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Clicks</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">CTR</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">CPC</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Conv. Rate</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">CPA</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">ROAS</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">ROI (%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                        {platformComparisons.map((p: PlatformComparison) => (
                          <tr key={p.platform} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                            <td className="py-2.5 px-2.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">{p.platform}</td>
                            <td className="py-2.5 px-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {p.totalBudget !== null && p.totalBudget !== undefined ? (
                                formatUsd(p.totalBudget)
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap">
                              {formatUsd(p.totalSpend)}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {p.totalRevenue !== null && p.totalRevenue !== undefined ? (
                                <div className="space-y-0.5">
                                  <span>{formatUsd(p.totalRevenue)}</span>
                                  {p.revenueCoverage === 'partial' && (
                                    <span className="block font-sans text-[10px] text-amber-600 dark:text-amber-400">
                                      Partial ({p.revenueRowCount}/{p.metricRowCount} rows)
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {p.totalImpressions.toLocaleString('en-US')}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-blue-500 dark:text-blue-300 whitespace-nowrap">
                              {p.totalClicks.toLocaleString('en-US')}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {p.avgCtr !== null && p.avgCtr !== undefined ? (
                                `${p.avgCtr.toFixed(2)}%`
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-amber-600 dark:text-amber-400 whitespace-nowrap">
                              {p.avgCpc !== null && p.avgCpc !== undefined ? (
                                formatUsd(p.avgCpc)
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-purple-600 dark:text-purple-400 whitespace-nowrap">
                              {p.conversionRate !== null && p.conversionRate !== undefined ? (
                                `${p.conversionRate.toFixed(2)}%`
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono text-amber-600 dark:text-amber-400 whitespace-nowrap">
                              {p.cpa !== null && p.cpa !== undefined ? (
                                formatUsd(p.cpa)
                              ) : (
                                <span className="font-sans text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {p.roas !== null && p.roas !== undefined ? (
                                `${p.roas.toFixed(2)}x`
                              ) : p.revenueCoverage === 'partial' ? (
                                <span className="font-sans font-normal text-amber-600 dark:text-amber-400">
                                  Incomplete Rev
                                </span>
                              ) : p.roiSource === 'zero_spend' ? (
                                <span className="font-sans font-normal text-slate-400">Unavailable (Zero Spend)</span>
                              ) : (
                                <span className="font-sans font-normal text-slate-400">Unavailable</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 font-mono font-bold whitespace-nowrap">
                              {p.roi !== null && p.roi !== undefined ? (
                                <span
                                  className={
                                    p.roi < 0
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }
                                >
                                  {p.roi.toFixed(2)}%
                                </span>
                              ) : p.revenueCoverage === 'partial' ? (
                                <span className="font-sans font-normal text-amber-600 dark:text-amber-400">
                                  Incomplete Rev
                                </span>
                              ) : p.roiSource === 'reported_roi_unaggregated' ? (
                                <span className="font-sans font-normal text-slate-400">Source ROI Only</span>
                              ) : (
                                <span className="font-sans font-normal text-slate-400">Unavailable</span>
                              )}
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

          {/* TAB 3: AI ROI PREDICTOR & RECOMMENDATIONS */}
          {effectiveTab === 'predictor' && !isSuperAdmin && (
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
                        Campaign Status
                      </label>
                      <select
                        aria-label="Campaign Status"
                        value={predStatus}
                        onChange={(e) => setPredStatus(e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                        Campaign Objective
                      </label>
                      <select
                        aria-label="Campaign Objective"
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                          Target Geography
                        </label>
                        <select
                          aria-label="Target Geography"
                          value={predGeography}
                          onChange={(e) => setPredGeography(e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="north_america">North America</option>
                          <option value="europe">Europe</option>
                          <option value="asia_pacific">Asia Pacific</option>
                          <option value="latin_america">Latin America</option>
                          <option value="global">Global (Multi-Region)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                          Seasonality
                        </label>
                        <select
                          aria-label="Seasonality"
                          value={predSeasonality}
                          onChange={(e) => setPredSeasonality(e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="q1_regular">Q1 Regular Season</option>
                          <option value="q2_spring">Q2 Spring Campaign</option>
                          <option value="q3_summer">Q3 Summer Season</option>
                          <option value="q4_holiday_peak">Q4 Holiday Peak</option>
                        </select>
                      </div>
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
                  {(predError || predSaveError) && (
                    <div className="p-4 bg-rose-50 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-500/40 rounded-2xl text-rose-700 dark:text-rose-200 text-sm">
                      {predError?.message || predSaveError}
                    </div>
                  )}

                  {predSavedNotice && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-500/50 rounded-xl text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      {predSavedNotice}
                    </div>
                  )}

                  {appliedRecommendation && (
                    <div className="p-3.5 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-500/40 rounded-xl text-blue-800 dark:text-blue-200 text-xs flex flex-wrap items-center justify-between gap-3">
                      <span>
                        Recommendation applied: <strong>{appliedRecommendation.platform}</strong> with{' '}
                        <strong>${appliedRecommendation.budget.toLocaleString()}</strong> budget. Review parameters
                        or save explicitly as a campaign.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCampaignModalError(null);
                            setEditingCampaign({
                              name: `Recommended ${appliedRecommendation.platform} Campaign`,
                              platform: appliedRecommendation.platform,
                              budget: appliedRecommendation.budget,
                              status: predStatus,
                            });
                            setIsModalOpen(true);
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition"
                        >
                          Save as Campaign
                        </button>
                        <button
                          type="button"
                          onClick={() => setAppliedRecommendation(null)}
                          className="text-blue-600 dark:text-blue-300 font-semibold hover:underline"
                        >
                          Dismiss
                        </button>
                      </div>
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
                      {(prediction.isFallback || prediction.status === 'fallback') && (
                        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/40 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            <strong>Fallback Estimate:</strong>{' '}
                            {prediction.message ||
                              'Python ML engine unavailable; showing deterministic fallback estimates instead of trained ML predictions.'}
                          </span>
                        </div>
                      )}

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

                      {(canMutatePred || canEdit) && (
                        <div className="flex flex-wrap gap-3">
                          {canMutatePred && (
                            <button
                              type="button"
                              onClick={handleLogPrediction}
                              disabled={savingPred}
                              className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs rounded-xl shadow-md transition"
                            >
                              <History className="w-4 h-4" />
                              {savingPred ? 'Saving to Database...' : 'Save to Prediction History'}
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setCampaignModalError(null);
                                setEditingCampaign({
                                  name: `AI Optimized ${predPlatform} Campaign`,
                                  platform: predPlatform,
                                  budget: parseFloat(predBudget) || 1000,
                                  status: predStatus,
                                });
                                setIsModalOpen(true);
                              }}
                              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-md transition"
                            >
                              <Rocket className="w-4 h-4" />
                              Review & Create Campaign
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Prescriptive Recommendation Engine */}
              <RecommendationCard
                budget={parseFloat(predBudget) || 5000}
                objective={predObjective}
                audience={predAudience}
                onApplyPlatform={(plat, appliedBudget, rec) => {
                  setPredPlatform(plat);
                  setPredBudget(String(appliedBudget));
                  setAppliedRecommendation({
                    platform: plat,
                    budget: appliedBudget,
                    reason: rec?.comparativeAdvantage,
                  });
                }}
              />
            </div>
          )}

          {/* TAB 4: WHAT-IF SCENARIO SIMULATOR */}
          {effectiveTab === 'whatif' && !isSuperAdmin && <WhatIfSimulator />}

          {/* TAB 5: PREDICTION HISTORY & ACTUAL ROI TRACKER */}
          {effectiveTab === 'history' && !isSuperAdmin && (
            <PredictionHistoryTracker
              activeDataSource={dataSourceFilter}
              userRole={currentUser.role}
            />
          )}

          {/* TAB 6: ADMIN CONSOLE */}
          {effectiveTab === 'admin' && isAdmin && (
            <AdminPanel
              currentUserId={currentUser.id}
              currentUserRole={currentUser.role}
              currentUserCompany={currentUser.company}
              campaigns={campaigns}
              predictionStats={predStats}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {/* TAB 7: SETTINGS & PROFILE EDITOR */}
          {effectiveTab === 'settings' && (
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
        onClose={() => {
          setIsModalOpen(false);
          setCampaignModalError(null);
        }}
        onSubmit={handleSaveCampaign}
        initialData={editingCampaign}
        title={editingCampaign?.id ? 'Edit Campaign Details' : 'Create New Ad Campaign'}
        loading={createLoading || updateLoading}
        apiError={campaignModalError}
      />

      {/* Drill-down Modal */}
      {selectedDrillDown && (
        <CampaignDrillDown
          campaign={selectedDrillDown}
          kaggleDatasetId={activeKaggleDatasetId}
          range={dateRange}
          startDate={dateRange === 'custom' ? customStart : undefined}
          endDate={dateRange === 'custom' ? customEnd : undefined}
          onClose={() => setSelectedDrillDown(null)}
        />
      )}

      {/* Export Modal */}
      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        campaigns={filteredCampaigns}
        metrics={scopedExportMetrics}
        metricsLoading={exportMetricsLoading}
        filterSummary={`Date Range: ${
          useAnalyticsRangeForExport
            ? dateRange === 'custom'
              ? `${customStart || 'start'} to ${customEnd || 'end'}`
              : dateRange
            : 'All Available (Campaigns View)'
        } | Campaigns: ${filteredCampaigns.length}/${campaigns.length} | Platform: ${platformFilter} | Status: ${statusFilter} | Source: ${dataSourceFilter}${
          searchQuery ? ` | Search: "${searchQuery}"` : ''
        }`}
      />
    </div>
  );
}
