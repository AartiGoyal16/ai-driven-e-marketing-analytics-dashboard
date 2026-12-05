export interface User {
  id: string;
  name?: string | null;
  email: string;
  role: string;
  jobTitle?: string | null;
  company?: string | null;
  bio?: string | null;
  avatarAccent?: string | null;
  created_at?: string;
}

export interface MeData {
  me: User | null;
}

export interface Campaign {
  id: string;
  name: string;
  platform: string;
  budget?: number | null;
  spend?: number | null;
  status: string;
  recordType?: string | null;
  isAggregate?: boolean | null;
  campaignType?: string | null;
  country?: string | null;
  industry?: string | null;
  dataSource?: string | null;
  datasetVersion?: string | null;
  externalCampaignId?: string | null;
  organization?: string | null;
  importedAt?: string | null;
  created_at?: string;
}

export interface CampaignsData {
  getAllCampaigns: Campaign[];
}

export interface DailyMetric {
  id: string;
  campaign_id: string;
  externalCampaignId?: string | null;
  platform?: string | null;
  campaignType?: string | null;
  country?: string | null;
  industry?: string | null;
  date: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  revenue?: number | null;
  reportedRoi?: number | null;
  roas?: number | null;
  dataSource?: string | null;
  datasetVersion?: string | null;
}

export interface DailyMetricsData {
  getDailyMetrics: DailyMetric[];
}

export interface PlatformComparison {
  platform: string;
  totalBudget?: number | null;
  totalSpend: number;
  totalImpressions: number;
  totalClicks: number;
  totalConversions: number;
  totalRevenue?: number | null;
  metricRowCount?: number | null;
  revenueRowCount?: number | null;
  revenueCoveredSpend?: number | null;
  revenueCoverage?: string | null;
  avgCtr: number | null;
  avgCpc: number | null;
  conversionRate?: number | null;
  cpa?: number | null;
  roas?: number | null;
  roi?: number | null;
  avgRoi?: number | null;
  roiSource?: string | null;
}

export interface PlatformComparisonData {
  getPlatformComparison: PlatformComparison[];
}

export interface ConfidenceInterval {
  lower: number;
  upper: number;
}

export interface Prediction {
  status: string;
  message: string;
  modelUsed: string;
  isFallback?: boolean | null;
  modelVersion?: string | null;
  datasetVersion?: string | null;
  predicted_roi: number;
  predictedRoi: number;
  predictedClicks: number;
  predictedConversions: number;
  confidenceScore: number;
  confidenceInterval: ConfidenceInterval;
}

export interface CampaignPredictionData {
  getCampaignPrediction: Prediction;
}

export interface PredictionStats {
  totalPredictions: number;
  avgPredictedRoi: number;
  avgActualRoi: number;
  completedComparisons: number;
}

export interface PredictionStatsData {
  getPredictionStats: PredictionStats;
}

export interface PredictionHistoryItem {
  id: string;
  userId?: string | null;
  campaignId?: string | null;
  platform: string;
  budget: number;
  status: string;
  targetAudience?: string;
  campaignObjective?: string;
  predictedRoi: number;
  predictedClicks: number;
  predictedConversions: number;
  confidenceScore: number;
  actualRoi?: number | null;
  dataSource?: string | null;
  datasetVersion?: string | null;
  modelVersion?: string | null;
  createdAt: string;
}

export interface PredictionHistoryConnection {
  items: PredictionHistoryItem[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
}

export interface PredictionHistoryData {
  getPredictionHistory: PredictionHistoryConnection;
}

export interface WhatIfScenario {
  budget: number;
  predicted_roi: number;
  predicted_clicks: number;
  predicted_conversions: number;
  marginal_efficiency: number;
}

export interface WhatIfAnalysis {
  status?: string | null;
  isFallback?: boolean | null;
  platform: string;
  optimal_budget: number;
  optimal_roi: number;
  scenarios: WhatIfScenario[];
}

export interface WhatIfAnalysisData {
  getWhatIfAnalysis: WhatIfAnalysis;
}

export interface PlatformRanking {
  platform: string;
  predicted_roi: number;
  predicted_clicks: number;
  predicted_conversions: number;
}

export interface Recommendation {
  status?: string | null;
  isFallback?: boolean | null;
  recommendedPlatform: string;
  recommendedBudgetRange: string;
  bestPredictedRoi: number;
  comparativeAdvantage: string;
  platformRankings: PlatformRanking[];
}

export interface RecommendationData {
  getRecommendation: Recommendation;
}

export interface CacheStats {
  isConnected: boolean;
  totalKeys: number;
  hits: number;
  misses: number;
  writes: number;
  hitRate: string;
}

export interface OrganizationSummary {
  organization: string;
  totalUsers: number;
  adminCount: number;
  marketingHeadCount: number;
  analystCount: number;
  viewerCount: number;
  latestMemberAt?: string | null;
}

export interface SystemStats {
  totalUsers: number;
  totalOrganizations?: number;
  totalCampaigns: number;
  totalPredictions: number;
  cache: CacheStats;
  mlEngineStatus: string;
  bestModel: string;
  organizations?: OrganizationSummary[];
}

export interface SystemStatsData {
  getSystemStats: SystemStats;
}

export interface AllUsersData {
  getAllUsers: User[];
}

export interface KaggleDatasetDescriptor {
  id: string;
  name: string;
  description: string;
  ownerSlug: string;
  kagglePageUrl: string;
  defaultVersion: string;
}

export interface KaggleMlCompatibility {
  status: string;
  availableFeatures: string[];
  missingFeatures: string[];
  hasRoiTarget: boolean;
  hasClicksTarget: boolean;
  hasConversionsTarget: boolean;
  activeModelPreserved: boolean;
  summary: string;
}

export interface KaggleDatasetStatus {
  datasetId: string;
  datasetName: string;
  kagglePageUrl: string;
  datasetVersion: string;
  sourceFile?: string | null;
  minDate?: string | null;
  maxDate?: string | null;
  available: boolean;
  freshness: string;
  cacheHit: boolean;
  cacheLayer: string;
  fetchedAt?: string | null;
  expiresAt?: string | null;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  missingFields: string[];
  derivableFields: string[];
  warnings: string[];
  mlCompatibility?: KaggleMlCompatibility | null;
  errorMessage?: string | null;
}

export interface KaggleCatalogData {
  getKaggleDatasetCatalog: KaggleDatasetDescriptor[];
}

export interface KaggleStatusData {
  getKaggleDatasetStatus: KaggleDatasetStatus;
}
