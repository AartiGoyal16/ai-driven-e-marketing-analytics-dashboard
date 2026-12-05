import { gql } from '@apollo/client';

export const GET_ALL_CAMPAIGNS = gql`
  query GetAllCampaigns($dataSource: String, $kaggleDatasetId: String) {
    getAllCampaigns(dataSource: $dataSource, kaggleDatasetId: $kaggleDatasetId) {
      id
      name
      platform
      budget
      spend
      status
      recordType
      isAggregate
      campaignType
      country
      industry
      dataSource
      datasetVersion
      externalCampaignId
      organization
      importedAt
      created_at
    }
  }
`;

export const GET_CAMPAIGNS_PAGED = gql`
  query GetCampaignsPaged($page: Int, $limit: Int, $search: String, $platform: String, $status: String, $dataSource: String) {
    getCampaignsPaged(page: $page, limit: $limit, search: $search, platform: $platform, status: $status, dataSource: $dataSource) {
      items {
        id
        name
        platform
        budget
        status
        dataSource
        datasetVersion
        created_at
      }
      totalCount
      currentPage
      totalPages
    }
  }
`;

export const GET_DAILY_METRICS = gql`
  query GetDailyMetrics($campaignId: ID, $startDate: String, $endDate: String, $range: String, $dataSource: String, $kaggleDatasetId: String) {
    getDailyMetrics(campaignId: $campaignId, startDate: $startDate, endDate: $endDate, range: $range, dataSource: $dataSource, kaggleDatasetId: $kaggleDatasetId) {
      id
      campaign_id
      externalCampaignId
      platform
      campaignType
      country
      industry
      date
      impressions
      clicks
      spend
      conversions
      revenue
      reportedRoi
      roas
      dataSource
      datasetVersion
    }
  }
`;

export const GET_PLATFORM_COMPARISON = gql`
  query GetPlatformComparison($range: String, $startDate: String, $endDate: String, $dataSource: String, $kaggleDatasetId: String) {
    getPlatformComparison(range: $range, startDate: $startDate, endDate: $endDate, dataSource: $dataSource, kaggleDatasetId: $kaggleDatasetId) {
      platform
      totalBudget
      totalSpend
      totalImpressions
      totalClicks
      totalConversions
      totalRevenue
      metricRowCount
      revenueRowCount
      revenueCoveredSpend
      revenueCoverage
      avgCtr
      avgCpc
      conversionRate
      cpa
      roas
      roi
      avgRoi
      roiSource
    }
  }
`;

export const GET_PREDICTION_STATS = gql`
  query GetPredictionStats($dataSource: String) {
    getPredictionStats(dataSource: $dataSource) {
      totalPredictions
      avgPredictedRoi
      avgActualRoi
      completedComparisons
    }
  }
`;

export const GET_PREDICTION_HISTORY = gql`
  query GetPredictionHistory($page: Int, $limit: Int, $dataSource: String) {
    getPredictionHistory(page: $page, limit: $limit, dataSource: $dataSource) {
      items {
        id
        userId
        campaignId
        platform
        budget
        status
        targetAudience
        campaignObjective
        predictedRoi
        predictedClicks
        predictedConversions
        confidenceScore
        actualRoi
        dataSource
        datasetVersion
        modelVersion
        createdAt
      }
      totalCount
      currentPage
      totalPages
    }
  }
`;

export const GET_CAMPAIGN_PREDICTION = gql`
  query GetCampaignPrediction(
    $platform: String!
    $budget: Float!
    $status: String
    $campaign_duration: Int
    $target_audience: String
    $campaign_objective: String
    $geography: String
    $seasonality: String
  ) {
    getCampaignPrediction(
      platform: $platform
      budget: $budget
      status: $status
      campaign_duration: $campaign_duration
      target_audience: $target_audience
      campaign_objective: $campaign_objective
      geography: $geography
      seasonality: $seasonality
    ) {
      status
      message
      modelUsed
      isFallback
      modelVersion
      datasetVersion
      predicted_roi
      predictedRoi
      predictedClicks
      predictedConversions
      confidenceScore
      confidenceInterval {
        lower
        upper
      }
    }
  }
`;

export const GET_MODEL_EVALUATION = gql`
  query GetModelEvaluation {
    getModelEvaluation {
      selectedBestModel
      models {
        name
        mae
        mse
        rmse
        r2_score
      }
      roiMetrics {
        mae
        mse
        rmse
        r2_score
      }
      clicksMetrics {
        mae
        mse
        rmse
        r2_score
      }
      conversionsMetrics {
        mae
        mse
        rmse
        r2_score
      }
    }
  }
`;

export const GET_WHAT_IF_ANALYSIS = gql`
  query GetWhatIfAnalysis($platform: String!, $baseBudget: Float, $maxBudget: Float, $status: String, $campaignObjective: String) {
    getWhatIfAnalysis(platform: $platform, baseBudget: $baseBudget, maxBudget: $maxBudget, status: $status, campaignObjective: $campaignObjective) {
      status
      isFallback
      platform
      optimal_budget
      optimal_roi
      scenarios {
        budget
        predicted_roi
        predicted_clicks
        predicted_conversions
        marginal_efficiency
      }
    }
  }
`;

export const GET_RECOMMENDATION = gql`
  query GetRecommendation($budget: Float!, $campaignObjective: String, $targetAudience: String) {
    getRecommendation(budget: $budget, campaignObjective: $campaignObjective, targetAudience: $targetAudience) {
      status
      isFallback
      recommendedPlatform
      recommendedBudgetRange
      bestPredictedRoi
      comparativeAdvantage
      platformRankings {
        platform
        predicted_roi
        predicted_clicks
        predicted_conversions
      }
    }
  }
`;

export const GET_ALL_USERS = gql`
  query GetAllUsers {
    getAllUsers {
      id
      name
      email
      role
      jobTitle
      company
      created_at
    }
  }
`;

export const GET_SYSTEM_STATS = gql`
  query GetSystemStats {
    getSystemStats {
      totalUsers
      totalOrganizations
      totalCampaigns
      totalPredictions
      mlEngineStatus
      bestModel
      cache {
        isConnected
        totalKeys
        hits
        misses
        writes
        hitRate
      }
      organizations {
        organization
        totalUsers
        adminCount
        marketingHeadCount
        analystCount
        viewerCount
        latestMemberAt
      }
    }
  }
`;

export const CREATE_CAMPAIGN_MUTATION = gql`
  mutation CreateCampaign($name: String!, $platform: String!, $budget: Float!, $status: String) {
    createCampaign(name: $name, platform: $platform, budget: $budget, status: $status) {
      id
      name
      platform
      budget
      status
      created_at
    }
  }
`;

export const UPDATE_CAMPAIGN_MUTATION = gql`
  mutation UpdateCampaign($id: ID!, $name: String, $platform: String, $budget: Float, $status: String) {
    updateCampaign(id: $id, name: $name, platform: $platform, budget: $budget, status: $status) {
      id
      name
      platform
      budget
      status
      created_at
    }
  }
`;

export const DELETE_CAMPAIGN_MUTATION = gql`
  mutation DeleteCampaign($id: ID!) {
    deleteCampaign(id: $id)
  }
`;

export const SAVE_PREDICTION_MUTATION = gql`
  mutation SavePrediction(
    $platform: String!
    $budget: Float!
    $status: String
    $targetAudience: String
    $campaignObjective: String
    $predictedRoi: Float!
    $predictedClicks: Int!
    $predictedConversions: Int!
    $confidenceScore: Float!
    $actualRoi: Float
  ) {
    savePrediction(
      platform: $platform
      budget: $budget
      status: $status
      targetAudience: $targetAudience
      campaignObjective: $campaignObjective
      predictedRoi: $predictedRoi
      predictedClicks: $predictedClicks
      predictedConversions: $predictedConversions
      confidenceScore: $confidenceScore
      actualRoi: $actualRoi
    ) {
      id
      platform
      budget
      status
      predictedRoi
      predictedClicks
      predictedConversions
      confidenceScore
      actualRoi
      createdAt
    }
  }
`;

export const UPDATE_ACTUAL_ROI_MUTATION = gql`
  mutation UpdateActualRoi($id: ID!, $actualRoi: Float!) {
    updateActualRoi(id: $id, actualRoi: $actualRoi) {
      id
      actualRoi
      predictedRoi
    }
  }
`;

export const UPDATE_USER_ROLE_MUTATION = gql`
  mutation UpdateUserRole($id: ID!, $role: String!) {
    updateUserRole(id: $id, role: $role) {
      id
      name
      email
      role
      jobTitle
      company
    }
  }
`;

export const CREATE_ORGANIZATION_USER_MUTATION = gql`
  mutation CreateOrganizationUser($name: String!, $jobTitle: String, $email: String!, $password: String!, $role: String) {
    createOrganizationUser(name: $name, jobTitle: $jobTitle, email: $email, password: $password, role: $role) {
      id
      name
      email
      role
      jobTitle
      company
      created_at
    }
  }
`;

export const UPDATE_USER_BASIC_INFO_MUTATION = gql`
  mutation UpdateUserBasicInfo($id: ID!, $name: String, $jobTitle: String, $company: String, $email: String) {
    updateUserBasicInfo(id: $id, name: $name, jobTitle: $jobTitle, company: $company, email: $email) {
      id
      name
      email
      role
      jobTitle
      company
    }
  }
`;

export const DELETE_USER_MUTATION = gql`
  mutation DeleteUser($id: ID!) {
    deleteUser(id: $id)
  }
`;

export const ME_QUERY = gql`
  query Me {
    me {
      id
      name
      email
      role
      jobTitle
      company
      bio
      avatarAccent
      created_at
    }
  }
`;

export const LOGOUT_MUTATION = gql`
  mutation Logout {
    logout
  }
`;

export const GET_KAGGLE_DATASET_CATALOG = gql`
  query GetKaggleDatasetCatalog {
    getKaggleDatasetCatalog {
      id
      name
      description
      ownerSlug
      kagglePageUrl
      defaultVersion
    }
  }
`;

export const GET_KAGGLE_DATASET_STATUS = gql`
  query GetKaggleDatasetStatus($datasetId: String!) {
    getKaggleDatasetStatus(datasetId: $datasetId) {
      datasetId
      datasetName
      kagglePageUrl
      datasetVersion
      sourceFile
      minDate
      maxDate
      available
      freshness
      cacheHit
      cacheLayer
      fetchedAt
      expiresAt
      totalRows
      validRows
      duplicateRows
      invalidRows
      missingFields
      derivableFields
      warnings
      errorMessage
      mlCompatibility {
        status
        availableFeatures
        missingFeatures
        hasRoiTarget
        hasClicksTarget
        hasConversionsTarget
        activeModelPreserved
        summary
      }
    }
  }
`;

export const REFRESH_KAGGLE_DATASET_CACHE = gql`
  mutation RefreshKaggleDatasetCache($datasetId: String!) {
    refreshKaggleDatasetCache(datasetId: $datasetId) {
      datasetId
      datasetName
      kagglePageUrl
      datasetVersion
      sourceFile
      minDate
      maxDate
      available
      freshness
      cacheHit
      cacheLayer
      fetchedAt
      expiresAt
      totalRows
      validRows
      duplicateRows
      invalidRows
      missingFields
      derivableFields
      warnings
      errorMessage
      mlCompatibility {
        status
        availableFeatures
        missingFeatures
        hasRoiTarget
        hasClicksTarget
        hasConversionsTarget
        activeModelPreserved
        summary
      }
    }
  }
`;
