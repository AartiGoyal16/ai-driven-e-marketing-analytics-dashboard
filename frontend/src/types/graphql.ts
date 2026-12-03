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
  budget: number;
  status: string;
  dataSource?: string | null;
  datasetVersion?: string | null;
  externalCampaignId?: string | null;
  importedAt?: string | null;
  created_at?: string;
}

export interface CampaignsData {
  getAllCampaigns: Campaign[];
}

export interface DailyMetric {
  id: string;
  campaign_id: string;
  date: string;
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  revenue?: number | null;
  reportedRoi?: number | null;
  dataSource?: string | null;
  datasetVersion?: string | null;
}

export interface DailyMetricsData {
  getDailyMetrics: DailyMetric[];
}

export interface PlatformComparison {
  platform: string;
  totalBudget: number;
  totalSpend: number;
  totalImpressions: number;
  totalClicks: number;
  totalConversions: number;
  avgCtr: number;
  avgCpc: number;
  avgRoi: number;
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

export interface SystemStats {
  totalUsers: number;
  totalCampaigns: number;
  totalPredictions: number;
  cache: CacheStats;
  mlEngineStatus: string;
  bestModel: string;
}

export interface SystemStatsData {
  getSystemStats: SystemStats;
}

export interface AllUsersData {
  getAllUsers: User[];
}
