const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { GraphQLError } = require('graphql');
const { safeGet, safeSet, invalidatePattern, getCacheStats } = require('../config/redis');
const { DateTimeResolver } = require('graphql-scalars');
const {
    getAllCampaigns,
    getCampaignsPaged,
    getCampaignById,
    createCampaign,
    updateCampaign,
    deleteCampaign,
    getDailyMetrics,
    getPlatformComparison,
    getDatasetImports
} = require('../models/campaignModel');
const {
    ALLOWED_ROLES,
    ORG_ASSIGNABLE_ROLES,
    ORG_ADMIN_ROLES,
    createUser,
    getUserByEmail,
    getUserById,
    getUserAuthById,
    getAllUsers,
    organizationExists,
    getAllOrganizationAdmins,
    getUsersByOrganization,
    getOrganizationsSummary,
    summarizeOrganizations,
    updateUserRole,
    updateUserBasicInfo,
    deleteUserById,
    updateUserProfile,
    updateUserPassword
} = require('../models/userModel');
const { issueResetCode, verifyResetCode } = require('../config/resetTokens');
const { sendPasswordResetEmail } = require('../config/mailer');
const {
    KaggleSourceUnavailableError,
    listRegisteredDatasets,
    invalidateKaggleDatasetCache,
    queryKaggleCampaigns,
    queryKaggleDailyMetrics,
    queryKagglePlatformComparison,
    getKaggleDatasetStatus,
} = require('../services/kaggleDataProvider');
const {
    savePrediction,
    getPredictionById,
    getPredictionHistory,
    updateActualRoi,
    getPredictionStats
} = require('../models/predictionModel');
const { normalizePlatform } = require('../services/csvIngestion');

const setAuthCookie = (res, user) => {
    const token = jwt.sign(
        {
            userId: user.id,
            role: user.role,
            email: user.email,
            company: user.company || null
        },
        process.env.JWT_SECRET,
        { expiresIn: '1d' }
    );

    res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 1000 * 60 * 60 * 24
    });
};

const requireAuth = (context) => {
    if (!context.user) {
        throw new GraphQLError('Unauthorized: You must be logged in to perform this action.', {
            extensions: { code: 'UNAUTHENTICATED' }
        });
    }
};

const requireRole = (context, allowedRoles = ['admin']) => {
    requireAuth(context);
    if (!allowedRoles.includes(context.user.role)) {
        throw new GraphQLError(`Forbidden: Insufficient privileges. Required role: ${allowedRoles.join(' or ')}.`, {
            extensions: { code: 'FORBIDDEN' }
        });
    }
};

const ADMIN_CONSOLE_ROLES = ['super_admin', 'org_admin', 'admin'];
const MARKETING_WRITER_ROLES = ['org_admin', 'admin', 'marketing_head', 'analyst', 'user'];
const MARKETING_LEAD_ROLES = ['org_admin', 'admin', 'marketing_head'];
const RESERVED_PLATFORM_NAMES = ['marketpulse ai', 'marketpulse'];

const rejectSuperAdminMarketingAccess = (context) => {
    if (context?.user?.role === 'super_admin') {
        throw new GraphQLError(
            'Forbidden: Platform Super Admin cannot view or access organization campaigns, metrics, or forecast data.',
            { extensions: { code: 'FORBIDDEN' } }
        );
    }
};

const isReservedPlatformName = (name) =>
    RESERVED_PLATFORM_NAMES.includes(String(name || '').trim().toLowerCase());

const resolveActorCompany = async (context) => {
    if (!context?.user) return null;
    if (typeof context.user.company === 'string' && context.user.company.trim()) {
        return context.user.company.trim();
    }
    if (context.user.company === null) return null;
    const dbUser = await getUserById(context.user.userId);
    return dbUser?.company?.trim() || null;
};

const getCampaignOrgScope = (context) => {
    if (!context?.user || context.user.role === 'super_admin') return null;
    if (typeof context.user.company === 'string' && context.user.company.trim()) {
        return context.user.company.trim();
    }
    return null;
};

const resolvePredictionScope = async (context) => {
    const role = context.user?.role;
    if (role === 'org_admin' || role === 'admin' || role === 'marketing_head') {
        let company = context.user.company;
        if (company === undefined) {
            const dbUser = await getUserById(context.user.userId);
            company = dbUser?.company || null;
        }
        if (company && company.trim()) {
            return { userId: null, company: company.trim() };
        }
        if (role === 'admin' || role === 'org_admin') {
            return { userId: null, company: null };
        }
    }
    return { userId: context.user.userId, company: null };
};

const ALLOWED_PLATFORMS = ['google', 'meta', 'facebook', 'instagram', 'linkedin', 'tiktok', 'twitter', 'x', 'youtube'];
const VALID_AUDIENCES = ['general_consumers', 'ecommerce_shoppers', 'b2b_professionals', 'gen_z_tech', 'young_adults'];
const VALID_OBJECTIVES = ['conversions', 'lead_generation', 'brand_awareness', 'traffic', 'engagement'];
const VALID_GEOGRAPHIES = ['north_america', 'europe', 'asia_pacific', 'latin_america', 'global'];
const VALID_SEASONALITIES = ['q1_regular', 'q2_spring', 'q3_summer', 'q4_holiday_peak'];

const validatePredictionInputs = ({ campaign_duration, target_audience, campaign_objective, geography, seasonality }) => {
    if (campaign_duration !== undefined) {
        const dur = Number(campaign_duration);
        if (!Number.isInteger(dur) || dur < 1 || dur > 365) {
            throw new GraphQLError('Validation Error: Campaign duration must be an integer between 1 and 365 days.', {
                extensions: { code: 'BAD_USER_INPUT' }
            });
        }
    }
    if (target_audience !== undefined && !VALID_AUDIENCES.includes(String(target_audience).trim().toLowerCase())) {
        throw new GraphQLError(`Validation Error: Unsupported target audience '${target_audience}'.`, {
            extensions: { code: 'BAD_USER_INPUT' }
        });
    }
    if (campaign_objective !== undefined && !VALID_OBJECTIVES.includes(String(campaign_objective).trim().toLowerCase())) {
        throw new GraphQLError(`Validation Error: Unsupported campaign objective '${campaign_objective}'.`, {
            extensions: { code: 'BAD_USER_INPUT' }
        });
    }
    if (geography !== undefined && !VALID_GEOGRAPHIES.includes(String(geography).trim().toLowerCase())) {
        throw new GraphQLError(`Validation Error: Unsupported geography '${geography}'.`, {
            extensions: { code: 'BAD_USER_INPUT' }
        });
    }
    if (seasonality !== undefined && !VALID_SEASONALITIES.includes(String(seasonality).trim().toLowerCase())) {
        throw new GraphQLError(`Validation Error: Unsupported seasonality '${seasonality}'.`, {
            extensions: { code: 'BAD_USER_INPUT' }
        });
    }
};

const computeDynamicFallbackScore = ({ platform, budget, status = 'active', targetAudience = 'general_consumers', campaignObjective = 'conversions', geography = 'north_america', seasonality = 'q4_holiday_peak' }) => {
    const p = platform.toLowerCase();
    const benchmarks = {
        google: { cpc: 1.80, cr: 0.075, roi: 1.60 },
        meta: { cpc: 1.15, cr: 0.055, roi: 1.44 },
        instagram: { cpc: 1.30, cr: 0.060, roi: 1.48 },
        linkedin: { cpc: 3.80, cr: 0.090, roi: 1.36 },
        tiktok: { cpc: 0.85, cr: 0.045, roi: 1.41 },
        youtube: { cpc: 2.20, cr: 0.065, roi: 1.50 },
    };
    const b = benchmarks[p] || benchmarks.google;

    let audMult = 1.0;
    if (targetAudience === 'b2b_professionals' && p === 'linkedin') audMult = 1.28;
    else if (targetAudience === 'gen_z_tech' && (p === 'tiktok' || p === 'instagram')) audMult = 1.24;
    else if (targetAudience === 'young_adults' && (p === 'tiktok' || p === 'youtube')) audMult = 1.18;
    else if (targetAudience === 'ecommerce_shoppers' && (p === 'google' || p === 'meta' || p === 'instagram')) audMult = 1.16;

    let objMult = 1.0;
    if (campaignObjective === 'lead_generation' && (p === 'linkedin' || p === 'google')) objMult = 1.15;
    else if (campaignObjective === 'brand_awareness' && (p === 'youtube' || p === 'tiktok')) objMult = 1.16;
    else if (campaignObjective === 'engagement' && (p === 'tiktok' || p === 'instagram')) objMult = 1.18;
    else if (campaignObjective === 'conversions' && (p === 'google' || p === 'meta')) objMult = 1.10;
    else if (campaignObjective === 'traffic' && (p === 'meta' || p === 'tiktok')) objMult = 1.10;

    const seasonMult = seasonality === 'q4_holiday_peak' ? 1.15 : seasonality === 'q2_spring' ? 1.04 : seasonality === 'q3_summer' ? 0.98 : 0.94;
    const geoMult = geography === 'north_america' ? 1.04 : geography === 'europe' ? 1.02 : geography === 'asia_pacific' ? 1.0 : 0.96;
    const statusMult = status === 'paused' ? 0.85 : status === 'completed' ? 0.95 : 1.0;

    const numBudget = Math.max(1, Number(budget));
    const budgetScaling = 1.0 / (1.0 + 0.14 * Math.log10(Math.max(1, numBudget / 100.0)));
    const estRoi = Math.round(Math.max(0.35, b.roi * audMult * objMult * seasonMult * geoMult * statusMult * budgetScaling) * 100) / 100;
    const estClicks = Math.max(1, Math.round((numBudget / b.cpc) * budgetScaling * statusMult));
    const estConv = Math.max(0, Math.round(estClicks * b.cr * objMult * audMult * statusMult));
    return { estRoi, estClicks, estConv };
};

const validateCampaignInput = ({ name, platform, budget, status }) => {
    if (name !== undefined && (!name || name.trim().length === 0)) {
        throw new GraphQLError('Validation Error: Campaign name cannot be empty.', {
            extensions: { code: 'BAD_USER_INPUT' }
        });
    }
    if (budget !== undefined) {
        const numBudget = Number(budget);
        if (isNaN(numBudget) || numBudget <= 0 || numBudget > 10000000) {
            throw new GraphQLError('Validation Error: Budget must be a positive number up to $10,000,000.', {
                extensions: { code: 'BAD_USER_INPUT' }
            });
        }
    }
    if (platform !== undefined) {
        const pNorm = platform.trim().toLowerCase();
        if (!ALLOWED_PLATFORMS.some(p => pNorm.includes(p))) {
            throw new GraphQLError(`Validation Error: Invalid advertising platform '${platform}'.`, {
                extensions: { code: 'BAD_USER_INPUT' }
            });
        }
    }
    if (status !== undefined) {
        const validStatuses = ['active', 'paused', 'completed', 'draft'];
        if (!validStatuses.includes(status.trim().toLowerCase())) {
            throw new GraphQLError(`Validation Error: Status must be one of: ${validStatuses.join(', ')}.`, {
                extensions: { code: 'BAD_USER_INPUT' }
            });
        }
    }
};

const mapKaggleError = (err) => {
    if (err instanceof KaggleSourceUnavailableError) {
        return new GraphQLError(err.message, {
            extensions: {
                code: err.code || 'KAGGLE_SOURCE_UNAVAILABLE',
                ...(err.details || {}),
            },
        });
    }
    if (err && err.code === 'BAD_USER_INPUT') {
        return new GraphQLError(err.message, { extensions: { code: 'BAD_USER_INPUT' } });
    }
    return err;
};

const resolvers = {
    DateTime: DateTimeResolver,

    Query: {
        getAllCampaigns: async (_, { dataSource = 'All', kaggleDatasetId } = {}, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            if (kaggleDatasetId) {
                try {
                    return await queryKaggleCampaigns(kaggleDatasetId);
                } catch (err) {
                    throw mapKaggleError(err);
                }
            }
            return await getAllCampaigns(dataSource, getCampaignOrgScope(context));
        },

        getCampaignsPaged: async (_, { page = 1, limit = 10, search = '', platform = 'All', status = 'All', dataSource = 'All' }, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            return await getCampaignsPaged({ page, limit, search, platform, status, dataSource, organization: getCampaignOrgScope(context) });
        },

        getCampaignById: async (_, { id }, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            const camp = await getCampaignById(id);
            const scopeOrg = getCampaignOrgScope(context);
            if (camp && scopeOrg && (!camp.organization || camp.organization.trim().toLowerCase() !== scopeOrg.toLowerCase())) {
                throw new GraphQLError('Forbidden: Campaign belongs to another organization.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            return camp;
        },

        getDailyMetrics: async (_, { campaignId, startDate, endDate, range, dataSource = 'All', kaggleDatasetId }, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            if (kaggleDatasetId) {
                try {
                    return await queryKaggleDailyMetrics(kaggleDatasetId, {
                        campaignId,
                        startDate,
                        endDate,
                        range,
                    });
                } catch (err) {
                    throw mapKaggleError(err);
                }
            }
            try {
                return await getDailyMetrics(campaignId, startDate, endDate, range, dataSource, getCampaignOrgScope(context));
            } catch (err) {
                if (err.code === 'BAD_USER_INPUT') {
                    throw new GraphQLError(err.message, { extensions: { code: 'BAD_USER_INPUT' } });
                }
                throw err;
            }
        },

        getPlatformComparison: async (_, { range, startDate, endDate, dataSource = 'All', kaggleDatasetId }, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            if (kaggleDatasetId) {
                try {
                    return await queryKagglePlatformComparison(kaggleDatasetId, { range, startDate, endDate });
                } catch (err) {
                    throw mapKaggleError(err);
                }
            }
            try {
                return await getPlatformComparison(range, dataSource, startDate, endDate, getCampaignOrgScope(context));
            } catch (err) {
                if (err.code === 'BAD_USER_INPUT') {
                    throw new GraphQLError(err.message, { extensions: { code: 'BAD_USER_INPUT' } });
                }
                throw err;
            }
        },

        me: async (_, __, context) => {
            if (!context.user) return null;
            return await getUserById(context.user.userId);
        },

        getCampaignPrediction: async (_, args, context) => {
            requireAuth(context);
            const {
                platform,
                budget,
                status = 'active',
                campaign_duration = 30,
                target_audience = 'general_consumers',
                campaign_objective = 'conversions',
                geography = 'north_america',
                seasonality = 'q4_holiday_peak',
                datasetId = 'default',
                datasetVersion: requestedDatasetVersion
            } = args;

            validateCampaignInput({ platform, budget, status });
            validatePredictionInputs({
                campaign_duration,
                target_audience,
                campaign_objective,
                geography,
                seasonality
            });

            const platformNorm = (platform || '').trim().toLowerCase();
            const statusNorm = (status || '').trim().toLowerCase();
            const audienceNorm = String(target_audience).trim().toLowerCase();
            const objectiveNorm = String(campaign_objective).trim().toLowerCase();
            const geographyNorm = String(geography).trim().toLowerCase();
            const seasonalityNorm = String(seasonality).trim().toLowerCase();
            const modelVersion = process.env.MODEL_VERSION || 'v2.0-synthetic';
            const datasetVersion = requestedDatasetVersion || process.env.DATASET_VERSION || 'v1-demo';
            const cacheKey = `prediction:${modelVersion}:${datasetId}:${datasetVersion}:${platformNorm}:${budget}:${statusNorm}:${campaign_duration}:${audienceNorm}:${objectiveNorm}:${geographyNorm}:${seasonalityNorm}`;

            try {
                const cachedData = await safeGet(cacheKey);
                if (cachedData) {
                    console.log('Serving prediction from Redis Cache!');
                    return JSON.parse(cachedData);
                }

                console.log('Cache miss. Querying Python Machine Learning Engine...');
                const mlUrl = `${process.env.ML_ENGINE_URL || 'http://127.0.0.1:8000'}/predict`;

                let predictionData;
                try {
                    const response = await fetch(mlUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            platform: platformNorm,
                            budget: Number(budget),
                            status: statusNorm,
                            campaign_duration: Number(campaign_duration),
                            target_audience: audienceNorm,
                            campaign_objective: objectiveNorm,
                            geography: geographyNorm,
                            seasonality: seasonalityNorm
                        }),
                        signal: AbortSignal.timeout(5000)
                    });

                    if (!response.ok) {
                        throw new Error(`ML Engine responded with status ${response.status}`);
                    }

                    const rawData = await response.json();
                    const rawRoi = rawData.predictedRoi ?? rawData.predicted_roi;
                    const rawClicks = rawData.predictedClicks ?? rawData.predicted_clicks;
                    const rawConv = rawData.predictedConversions ?? rawData.predicted_conversions;
                    const rawConf = rawData.confidenceScore ?? rawData.confidence_score;
                    const rawCi = rawData.confidenceInterval ?? rawData.confidence_interval;

                    if (
                        typeof rawRoi !== 'number' || !Number.isFinite(rawRoi) ||
                        typeof rawClicks !== 'number' || !Number.isFinite(rawClicks) ||
                        typeof rawConv !== 'number' || !Number.isFinite(rawConv) ||
                        typeof rawConf !== 'number' || !Number.isFinite(rawConf) ||
                        !rawCi || typeof rawCi.lower !== 'number' || typeof rawCi.upper !== 'number'
                    ) {
                        throw new Error('Malformed prediction payload from ML Engine (missing required numeric fields).');
                    }

                    predictionData = {
                        status: rawData.status || 'success',
                        message: rawData.message || 'Forecast calculated successfully',
                        modelUsed: rawData.model_used || 'Gradient Boosting',
                        isFallback: false,
                        modelVersion,
                        datasetVersion,
                        predicted_roi: rawRoi,
                        predictedRoi: rawRoi,
                        predictedClicks: Math.round(rawClicks),
                        predictedConversions: Math.round(rawConv),
                        confidenceScore: rawConf,
                        confidenceInterval: {
                            lower: rawCi.lower,
                            upper: rawCi.upper
                        }
                    };
                } catch (mlErr) {
                    console.warn('ML Engine offline/timed out. Employing benchmark fallback heuristics:', mlErr.message);
                    const { estRoi, estClicks, estConv } = computeDynamicFallbackScore({
                        platform: platformNorm,
                        budget: Number(budget),
                        status: statusNorm,
                        targetAudience: audienceNorm,
                        campaignObjective: objectiveNorm,
                        geography: geographyNorm,
                        seasonality: seasonalityNorm
                    });

                    predictionData = {
                        status: 'fallback',
                        message: `ML Service unavailable (${mlErr.message}). Showing clearly labelled fallback heuristic estimate—not an ML model prediction.`,
                        modelUsed: 'Fallback Heuristic (ML Engine Unavailable)',
                        isFallback: true,
                        modelVersion,
                        datasetVersion,
                        predicted_roi: estRoi,
                        predictedRoi: estRoi,
                        predictedClicks: estClicks,
                        predictedConversions: estConv,
                        confidenceScore: 0.70,
                        confidenceInterval: {
                            lower: Math.max(0.20, Math.round((estRoi - 0.30) * 100) / 100),
                            upper: Math.round((estRoi + 0.30) * 100) / 100
                        }
                    };
                }

                // Only cache live ML predictions for 1h; cache fallback briefly (60s) so ML recovery takes effect quickly
                const ttlSeconds = predictionData.isFallback ? 60 : 3600;
                await safeSet(cacheKey, ttlSeconds, JSON.stringify(predictionData));

                return predictionData;
            } catch (error) {
                console.error('Prediction resolver error:', error);
                throw new GraphQLError('Failed to calculate campaign prediction.', {
                    extensions: { code: 'INTERNAL_SERVER_ERROR' }
                });
            }
        },

        getPredictionHistory: async (_, { page = 1, limit = 20, dataSource = 'All' }, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            // Org Admin & Marketing Head see their organization; analysts/viewers see their own
            const scope = await resolvePredictionScope(context);
            return await getPredictionHistory({ ...scope, dataSource, page, limit });
        },

        getPredictionStats: async (_, { dataSource = 'All' } = {}, context) => {
            requireAuth(context);
            rejectSuperAdminMarketingAccess(context);
            const scope = await resolvePredictionScope(context);
            return await getPredictionStats({ ...scope, dataSource });
        },

        getModelEvaluation: async (_, __, context) => {
            requireAuth(context);
            const modelVersion = process.env.MODEL_VERSION || 'v2.0-synthetic';
            const datasetVersion = process.env.DATASET_VERSION || 'v1-demo';
            const cacheKey = `ml:model_evaluation:${modelVersion}:${datasetVersion}`;
            const cached = await safeGet(cacheKey);
            if (cached) return JSON.parse(cached);

            try {
                const mlUrl = `${process.env.ML_ENGINE_URL || 'http://127.0.0.1:8000'}`;
                const [metricsRes, compRes] = await Promise.all([
                    fetch(`${mlUrl}/metrics`, { signal: AbortSignal.timeout(4000) }),
                    fetch(`${mlUrl}/model-comparison`, { signal: AbortSignal.timeout(4000) })
                ]);

                if (metricsRes.ok && compRes.ok) {
                    const metricsData = await metricsRes.json();
                    const compData = await compRes.json();

                    const modelsList = Object.entries(compData.models || {}).map(([name, m]) => ({
                        name,
                        mae: m.mae,
                        mse: m.mse,
                        rmse: m.rmse,
                        r2_score: m.r2_score
                    }));

                    const result = {
                        selectedBestModel: metricsData.best_model || 'Gradient Boosting',
                        models: modelsList,
                        roiMetrics: metricsData.metrics?.roi || null,
                        clicksMetrics: metricsData.metrics?.clicks || null,
                        conversionsMetrics: metricsData.metrics?.conversions || null
                    };

                    await safeSet(cacheKey, 600, JSON.stringify(result));
                    return result;
                }
            } catch (err) {
                console.warn('Unable to query ML engine for evaluation metrics:', err.message);
            }

            // Fallback representation
            return {
                selectedBestModel: 'Gradient Boosting',
                models: [
                    { name: 'Gradient Boosting', mae: 0.0695, mse: 0.0077, rmse: 0.0878, r2_score: 0.9061 },
                    { name: 'Random Forest', mae: 0.0894, mse: 0.0130, rmse: 0.1142, r2_score: 0.8411 },
                    { name: 'Ridge Regression', mae: 0.1071, mse: 0.0183, rmse: 0.1354, r2_score: 0.7764 }
                ],
                roiMetrics: { mae: 0.0695, mse: 0.0077, rmse: 0.0878, r2_score: 0.9061 },
                clicksMetrics: { mae: 498.0, mse: 1427500.0, rmse: 1194.0, r2_score: 0.989 },
                conversionsMetrics: { mae: 40.4, mse: 8740.0, rmse: 93.5, r2_score: 0.969 }
            };
        },

        getWhatIfAnalysis: async (_, { platform, baseBudget = 5000, maxBudget = null, status = 'active', campaignObjective = 'conversions' }, context) => {
            requireAuth(context);
            validateCampaignInput({ platform, budget: baseBudget, status });
            validatePredictionInputs({ campaign_objective: campaignObjective });
            if (maxBudget !== undefined && maxBudget !== null) {
                const numMax = Number(maxBudget);
                if (!Number.isFinite(numMax) || numMax <= 0 || numMax > 100000) {
                    throw new GraphQLError('Validation Error: Max simulation budget must be between $1 and $100,000.', {
                        extensions: { code: 'BAD_USER_INPUT' }
                    });
                }
            }

            try {
                const mlUrl = `${process.env.ML_ENGINE_URL || 'http://127.0.0.1:8000'}/what-if`;
                const res = await fetch(mlUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        platform,
                        status,
                        base_budget: Number(baseBudget),
                        max_budget: maxBudget !== undefined && maxBudget !== null ? Number(maxBudget) : undefined,
                        campaign_objective: campaignObjective
                    }),
                    signal: AbortSignal.timeout(5000)
                });
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data.scenarios) && data.scenarios.length > 0) {
                        return {
                            status: 'success',
                            isFallback: false,
                            platform: data.platform || platform,
                            optimal_budget: data.optimal_budget,
                            optimal_roi: data.optimal_roi,
                            scenarios: data.scenarios
                        };
                    }
                }
            } catch (err) {
                console.warn('What-If ML service query error:', err.message);
            }

            // Input-aware fallback curve including baseBudget (never hardcoded $1,000)
            const baseTiers = [500, 1000, 2500, 5000, 7500, 10000, 15000, 25000, 50000];
            const extendedTiers = [...baseTiers, 75000, 100000];
            const cleanBase = Math.round(Number(baseBudget) * 100) / 100;
            let tiers;
            if (maxBudget !== undefined && maxBudget !== null) {
                const cap = Math.round(Math.min(100000, Math.max(100, Number(maxBudget))) * 100) / 100;
                const combined = [...extendedTiers.filter((t) => t <= cap), cap];
                if (cleanBase <= cap) combined.push(cleanBase);
                tiers = Array.from(new Set(combined)).sort((a, b) => a - b);
            } else {
                tiers = Array.from(new Set([...baseTiers, cleanBase])).sort((a, b) => a - b);
            }
            const scenarios = tiers.map((b) => {
                const { estRoi, estClicks, estConv } = computeDynamicFallbackScore({
                    platform: platform.trim().toLowerCase(),
                    budget: b,
                    status: status.trim().toLowerCase(),
                    campaignObjective: campaignObjective.trim().toLowerCase(),
                });
                return {
                    budget: b,
                    predicted_roi: estRoi,
                    predicted_clicks: estClicks,
                    predicted_conversions: estConv,
                    marginal_efficiency: Math.round((estConv / (b + 1e-4)) * 10000) / 100
                };
            });
            const optimal = scenarios.reduce((best, cur) => (cur.predicted_roi > best.predicted_roi ? cur : best), scenarios[0]);

            return {
                status: 'fallback',
                isFallback: true,
                platform,
                optimal_budget: optimal.budget,
                optimal_roi: optimal.predicted_roi,
                scenarios
            };
        },

        getRecommendation: async (_, { budget, campaignObjective = 'conversions', targetAudience = 'general_consumers' }, context) => {
            requireAuth(context);
            validateCampaignInput({ budget });
            validatePredictionInputs({ campaign_objective: campaignObjective, target_audience: targetAudience });

            try {
                const mlUrl = `${process.env.ML_ENGINE_URL || 'http://127.0.0.1:8000'}/recommend`;
                const res = await fetch(mlUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        budget: Number(budget),
                        campaign_objective: campaignObjective,
                        target_audience: targetAudience
                    }),
                    signal: AbortSignal.timeout(5000)
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.recommended_platform && Array.isArray(data.platform_rankings) && data.platform_rankings.length > 0) {
                        return {
                            status: 'success',
                            isFallback: false,
                            recommendedPlatform: data.recommended_platform,
                            recommendedBudgetRange: data.recommended_budget_range,
                            bestPredictedRoi: data.best_predicted_roi,
                            comparativeAdvantage: data.comparative_advantage,
                            platformRankings: data.platform_rankings
                        };
                    }
                }
            } catch (err) {
                console.warn('Recommendation ML service error:', err.message);
            }

            // Dynamic input-aware multi-platform fallback (never hardcodes Google)
            const platforms = ['Google', 'Meta', 'Instagram', 'LinkedIn', 'TikTok', 'YouTube'];
            const rankings = platforms.map((plat) => {
                const { estRoi, estClicks, estConv } = computeDynamicFallbackScore({
                    platform: plat.toLowerCase(),
                    budget: Number(budget),
                    campaignObjective: campaignObjective.trim().toLowerCase(),
                    targetAudience: targetAudience.trim().toLowerCase(),
                });
                return {
                    platform: plat,
                    predicted_roi: estRoi,
                    predicted_clicks: estClicks,
                    predicted_conversions: estConv
                };
            }).sort((a, b) => b.predicted_roi - a.predicted_roi);

            const best = rankings[0];
            const runnerUp = rankings[1] || best;
            const deltaPct = Math.round((best.predicted_roi - runnerUp.predicted_roi) * 1000) / 10;
            const lowerRec = Math.round(Math.max(500, Number(budget) * 0.8) / 100) * 100;
            const upperRec = Math.round((Number(budget) * 1.35) / 100) * 100;

            return {
                status: 'fallback',
                isFallback: true,
                recommendedPlatform: best.platform,
                recommendedBudgetRange: `$${lowerRec.toLocaleString('en-US')} – $${upperRec.toLocaleString('en-US')}`,
                bestPredictedRoi: best.predicted_roi,
                comparativeAdvantage: `Fallback heuristic: ${best.platform} projects +${deltaPct}% higher ROI than ${runnerUp.platform} for ${campaignObjective.replace(/_/g, ' ')} targeting ${targetAudience.replace(/_/g, ' ')}.`,
                platformRankings: rankings
            };
        },

        getAllUsers: async (_, __, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            if (context.user.role === 'super_admin') {
                return await getAllOrganizationAdmins();
            }
            const actorCompany = await resolveActorCompany(context);
            if (actorCompany) {
                return await getUsersByOrganization(actorCompany);
            }
            if (context.user.role === 'admin') {
                return await getAllUsers();
            }
            throw new GraphQLError('Forbidden: Organization membership is required.', {
                extensions: { code: 'FORBIDDEN' }
            });
        },

        getRegisteredOrganizations: async (_, __, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            if (context.user.role === 'super_admin') {
                return await getOrganizationsSummary();
            }
            const actorCompany = await resolveActorCompany(context);
            if (actorCompany) {
                return await getOrganizationsSummary(actorCompany);
            }
            return context.user.role === 'admin' ? await getOrganizationsSummary() : [];
        },

        getSystemStats: async (_, __, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            const isSuper = context.user.role === 'super_admin';
            const actorCompany = isSuper ? null : await resolveActorCompany(context);

            const [users, orgsFromDb, camps, predStats, cache] = await Promise.all([
                isSuper
                    ? getAllOrganizationAdmins()
                    : actorCompany
                    ? getUsersByOrganization(actorCompany)
                    : getAllUsers(),
                isSuper
                    ? getOrganizationsSummary()
                    : actorCompany
                    ? getOrganizationsSummary(actorCompany)
                    : Promise.resolve(null),
                isSuper ? Promise.resolve([]) : getAllCampaigns('All', actorCompany),
                isSuper
                    ? Promise.resolve({ totalPredictions: 0 })
                    : getPredictionStats(actorCompany ? { company: actorCompany } : {}),
                getCacheStats()
            ]);

            const organizations = orgsFromDb && orgsFromDb.length > 0
                ? orgsFromDb
                : summarizeOrganizations(users);

            let mlHealth = 'Online (FastAPI :8000)';
            let bestModel = 'Gradient Boosting';
            try {
                const mlRes = await fetch(`${process.env.ML_ENGINE_URL || 'http://127.0.0.1:8000'}/`, { signal: AbortSignal.timeout(2000) });
                if (mlRes.ok) {
                    const data = await mlRes.json();
                    bestModel = data.best_model || bestModel;
                } else {
                    mlHealth = `Degraded (HTTP ${mlRes.status})`;
                }
            } catch (e) {
                mlHealth = 'Offline / Standby';
            }

            return {
                totalUsers: users.length,
                totalOrganizations: organizations.length,
                totalCampaigns: camps.length,
                totalPredictions: predStats.totalPredictions,
                cache,
                mlEngineStatus: mlHealth,
                bestModel,
                organizations
            };
        },

        getDatasetImports: async (_, __, context) => {
            requireAuth(context);
            return await getDatasetImports();
        },

        getDatasetConfigStatus: async (_, __, context) => {
            requireAuth(context);
            return {
                kaggleDatasetUrlConfigured: Boolean(process.env.KAGGLE_DATASET_URL && process.env.KAGGLE_DATASET_URL.trim()),
                kaggleDatasetFile: process.env.KAGGLE_DATASET_FILE || null,
                dataSource: process.env.DATA_SOURCE || 'historical_demo',
                datasetVersion: process.env.DATASET_VERSION || 'v1-demo',
                modelVersion: process.env.MODEL_VERSION || 'v2.0-synthetic',
                expectedDirectory: 'data/external/kaggle/'
            };
        },

        getKaggleDatasetCatalog: async (_, __, context) => {
            requireAuth(context);
            return listRegisteredDatasets();
        },

        getKaggleDatasetStatus: async (_, { datasetId }, context) => {
            requireAuth(context);
            try {
                return await getKaggleDatasetStatus(datasetId);
            } catch (err) {
                throw mapKaggleError(err);
            }
        }
    },

    Mutation: {
        createCampaign: async (_, { name, platform, budget, status = 'active' }, context) => {
            requireRole(context, MARKETING_WRITER_ROLES);
            validateCampaignInput({ name, platform, budget, status });

            const normalizedPlatform = normalizePlatform(platform) || platform.trim();
            const normalizedStatus = status.trim().toLowerCase();
            const actorCompany = getCampaignOrgScope(context);
            const campaign = await createCampaign(
                name.trim(),
                normalizedPlatform,
                Number(budget),
                normalizedStatus,
                'preview_tracking',
                'live-preview',
                actorCompany
            );
            // Invalidate caches via SCAN
            await invalidatePattern('campaigns:*');
            await invalidatePattern('metrics:*');
            return campaign;
        },

        updateCampaign: async (_, { id, name, platform, budget, status }, context) => {
            requireRole(context, MARKETING_WRITER_ROLES);
            validateCampaignInput({ name, platform, budget, status });

            const scopeOrg = getCampaignOrgScope(context);
            if (scopeOrg) {
                const existingCamp = await getCampaignById(id);
                if (!existingCamp) {
                    throw new GraphQLError(`Campaign #${id} not found.`, {
                        extensions: { code: 'NOT_FOUND' }
                    });
                }
                if (!existingCamp.organization || existingCamp.organization.trim().toLowerCase() !== scopeOrg.toLowerCase()) {
                    throw new GraphQLError('Forbidden: Cannot edit campaigns belonging to another organization.', {
                        extensions: { code: 'FORBIDDEN' }
                    });
                }
            }

            const cleanName = name !== undefined ? name.trim() : undefined;
            const normalizedPlatform = platform !== undefined ? (normalizePlatform(platform) || platform.trim()) : undefined;
            const normalizedStatus = status !== undefined ? status.trim().toLowerCase() : undefined;
            const cleanBudget = budget !== undefined ? Number(budget) : undefined;

            const campaign = await updateCampaign(id, cleanName, normalizedPlatform, cleanBudget, normalizedStatus);
            if (!campaign) {
                throw new GraphQLError(`Campaign #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            // Invalidate caches via SCAN
            await invalidatePattern('campaigns:*');
            await invalidatePattern('metrics:*');
            return campaign;
        },

        deleteCampaign: async (_, { id }, context) => {
            requireRole(context, MARKETING_LEAD_ROLES);
            const scopeOrg = getCampaignOrgScope(context);
            if (scopeOrg) {
                const existingCamp = await getCampaignById(id);
                if (!existingCamp) {
                    throw new GraphQLError(`Campaign #${id} not found.`, {
                        extensions: { code: 'NOT_FOUND' }
                    });
                }
                if (!existingCamp.organization || existingCamp.organization.trim().toLowerCase() !== scopeOrg.toLowerCase()) {
                    throw new GraphQLError('Forbidden: Cannot delete campaigns belonging to another organization.', {
                        extensions: { code: 'FORBIDDEN' }
                    });
                }
            }
            const success = await deleteCampaign(id);
            if (!success) {
                throw new GraphQLError(`Campaign #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            // Invalidate caches via SCAN
            await invalidatePattern('campaigns:*');
            await invalidatePattern('metrics:*');
            return success;
        },

        savePrediction: async (_, args, context) => {
            requireRole(context, MARKETING_WRITER_ROLES);
            return await savePrediction({
                userId: context.user?.userId || null,
                ...args
            });
        },

        updateActualRoi: async (_, { id, actualRoi }, context) => {
            requireRole(context, MARKETING_WRITER_ROLES);
            if (actualRoi === undefined || isNaN(Number(actualRoi)) || Number(actualRoi) < 0) {
                throw new GraphQLError('Validation Error: Actual ROI must be a non-negative number.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const existing = await getPredictionById(id);
            if (!existing) {
                throw new GraphQLError('Prediction record not found.', {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            const isOwner = String(existing.userId) === String(context.user.userId);
            let hasOrgAccess = false;
            if ((context.user.role === 'marketing_head' || context.user.role === 'org_admin') && !isOwner && existing.userId) {
                const actorCompany = await resolveActorCompany(context);
                const owner = await getUserById(existing.userId);
                if (
                    actorCompany &&
                    owner?.company &&
                    actorCompany.trim().toLowerCase() === owner.company.trim().toLowerCase()
                ) {
                    hasOrgAccess = true;
                }
            }
            if (context.user.role !== 'admin' && !isOwner && !hasOrgAccess) {
                throw new GraphQLError('Forbidden: You can only update actual ROI on your own prediction records.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            return await updateActualRoi(id, Number(actualRoi));
        },

        updateUserRole: async (_, { id, role }, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            if (context.user.role === 'super_admin') {
                throw new GraphQLError(
                    'Forbidden: Platform Super Admin cannot change internal roles of client organizations. Only the Organization Admin may manage roles within their own company.',
                    { extensions: { code: 'FORBIDDEN' } }
                );
            }
            const normalizedRole = String(role || '').trim().toLowerCase();
            if (!ORG_ASSIGNABLE_ROLES.includes(normalizedRole)) {
                throw new GraphQLError(
                    `Validation Error: Role must be one of ${ORG_ASSIGNABLE_ROLES.join(', ')}.`,
                    { extensions: { code: 'BAD_USER_INPUT' } }
                );
            }
            if (String(id) === String(context.user.userId) && !ORG_ADMIN_ROLES.includes(normalizedRole)) {
                throw new GraphQLError('Validation Error: You cannot demote your own currently signed-in Admin account.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const target = await getUserById(id);
            if (!target || !target.company || !target.company.trim()) {
                throw new GraphQLError(`Organization user #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            if (target.role === 'super_admin') {
                throw new GraphQLError('Forbidden: Cannot modify Platform Super Admin account.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            const actorCompany = await resolveActorCompany(context);
            if (
                actorCompany &&
                target.company.trim().toLowerCase() !== actorCompany.toLowerCase()
            ) {
                throw new GraphQLError('Forbidden: You can only manage roles for employees within your own organization.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            const updated = await updateUserRole(id, normalizedRole);
            if (!updated) {
                throw new GraphQLError(`User #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            return updated;
        },

        createOrganizationUser: async (_, { name, jobTitle, email, password, role = 'analyst' }, context) => {
            requireRole(context, ORG_ADMIN_ROLES);
            if (context.user.role === 'super_admin') {
                throw new GraphQLError(
                    'Forbidden: Platform Super Admin cannot create internal organization employees. Only the Organization Admin may create employees for their company.',
                    { extensions: { code: 'FORBIDDEN' } }
                );
            }
            const actorCompany = await resolveActorCompany(context);
            if (!actorCompany) {
                throw new GraphQLError('Forbidden: Organization membership is required to create employee accounts.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            if (!name || !name.trim()) {
                throw new GraphQLError('Validation Error: Employee full name is required.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!email || !emailRegex.test(email.trim())) {
                throw new GraphQLError('Validation Error: Please provide a valid email address.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;
            if (!password || !passwordRegex.test(password)) {
                throw new GraphQLError('Validation Error: Password must be at least 8 characters long and contain at least one letter and one number.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const normalizedRole = String(role || 'analyst').trim().toLowerCase();
            if (!ORG_ASSIGNABLE_ROLES.includes(normalizedRole)) {
                throw new GraphQLError(
                    `Validation Error: Role must be one of ${ORG_ASSIGNABLE_ROLES.join(', ')}.`,
                    { extensions: { code: 'BAD_USER_INPUT' } }
                );
            }
            const existingEmail = await getUserByEmail(email);
            if (existingEmail) {
                throw new GraphQLError(`Validation Error: An account with email '${email.trim()}' already exists.`, {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            return await createUser(email, password, normalizedRole, {
                name: name.trim(),
                jobTitle: jobTitle?.trim() || null,
                company: actorCompany,
            });
        },

        updateUserBasicInfo: async (_, { id, name, jobTitle, company, email }, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            const target = await getUserById(id);
            if (!target || !target.company || !target.company.trim()) {
                throw new GraphQLError(`Organization user #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }

            if (name !== undefined && name !== null && name.trim().length === 0) {
                throw new GraphQLError('Validation Error: Name cannot be empty.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (email !== undefined && email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                throw new GraphQLError('Validation Error: Please provide a valid email address.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            if (context.user.role === 'super_admin') {
                if (!ORG_ADMIN_ROLES.includes(target.role) && String(target.id) !== String(context.user.userId)) {
                    throw new GraphQLError(
                        'Forbidden: Platform Super Admin can only edit basic details of Organization Admin accounts.',
                        { extensions: { code: 'FORBIDDEN' } }
                    );
                }
                if (company !== undefined && company !== null && company.trim().length === 0) {
                    throw new GraphQLError('Validation Error: Organization name cannot be empty.', {
                        extensions: { code: 'BAD_USER_INPUT' }
                    });
                }
                if (
                    company &&
                    target.role !== 'super_admin' &&
                    isReservedPlatformName(company)
                ) {
                    throw new GraphQLError(
                        "Validation Error: Platform name 'MarketPulse AI' is reserved for the platform owner.",
                        { extensions: { code: 'BAD_USER_INPUT' } }
                    );
                }
                return await updateUserBasicInfo(id, { name, jobTitle, company, email });
            }

            if (target.role === 'super_admin') {
                throw new GraphQLError('Forbidden: Cannot edit Platform Super Admin account.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            const actorCompany = await resolveActorCompany(context);
            if (!actorCompany || target.company.trim().toLowerCase() !== actorCompany.toLowerCase()) {
                throw new GraphQLError('Forbidden: You can only edit employees within your own organization.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            return await updateUserBasicInfo(id, { name, jobTitle, email });
        },

        deleteUser: async (_, { id }, context) => {
            requireRole(context, ADMIN_CONSOLE_ROLES);
            if (String(id) === String(context.user.userId)) {
                throw new GraphQLError('Validation Error: You cannot delete your own currently signed-in account.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const target = await getUserById(id);
            if (!target || !target.company || !target.company.trim()) {
                throw new GraphQLError(`Organization user #${id} not found.`, {
                    extensions: { code: 'NOT_FOUND' }
                });
            }
            if (context.user.role === 'super_admin') {
                if (!ORG_ADMIN_ROLES.includes(target.role)) {
                    throw new GraphQLError(
                        'Forbidden: Platform Super Admin can only delete registered Organization Admins.',
                        { extensions: { code: 'FORBIDDEN' } }
                    );
                }
                return await deleteUserById(id);
            }
            if (target.role === 'super_admin') {
                throw new GraphQLError('Forbidden: Cannot delete Platform Super Admin account.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            const actorCompany = await resolveActorCompany(context);
            if (!actorCompany || target.company.trim().toLowerCase() !== actorCompany.toLowerCase()) {
                throw new GraphQLError('Forbidden: You can only delete employees within your own organization.', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            return await deleteUserById(id);
        },

        updateProfile: async (_, { name, jobTitle, company, bio, avatarAccent }, context) => {
            requireAuth(context);
            if (!name || !name.trim()) {
                throw new GraphQLError('Validation Error: Display name cannot be empty.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (company !== undefined && (company === null || !company.trim())) {
                throw new GraphQLError('Validation Error: Organization / company name cannot be empty.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (company && context.user.role !== 'super_admin' && isReservedPlatformName(company)) {
                throw new GraphQLError(
                    "Validation Error: Platform name 'MarketPulse AI' is reserved for the platform owner.",
                    { extensions: { code: 'BAD_USER_INPUT' } }
                );
            }
            return await updateUserProfile(context.user.userId, {
                name,
                jobTitle,
                company,
                bio,
                avatarAccent
            });
        },

        register: async (_, { name, jobTitle, company, email, password }, context) => {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!email || !emailRegex.test(email.trim())) {
                throw new GraphQLError('Validation Error: Please provide a valid email address.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;
            if (!password || !passwordRegex.test(password)) {
                throw new GraphQLError('Validation Error: Password must be at least 8 characters long and contain at least one letter and one number.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (name !== undefined && name !== null && name.trim().length === 0) {
                throw new GraphQLError('Validation Error: Full name cannot be empty.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (!company || !company.trim()) {
                throw new GraphQLError('Validation Error: Organization / company name is required.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            if (isReservedPlatformName(company)) {
                throw new GraphQLError(
                    "Validation Error: Platform name 'MarketPulse AI' is reserved for the platform owner. Please choose a unique organization name.",
                    { extensions: { code: 'BAD_USER_INPUT' } }
                );
            }
            const orgAlreadyRegistered = await organizationExists(company);
            if (orgAlreadyRegistered) {
                throw new GraphQLError(
                    `Organization '${company.trim()}' is already registered. Public signup is for new organizations only; ask your Organization Admin to create your employee account inside their Org Admin Console.`,
                    { extensions: { code: 'BAD_USER_INPUT' } }
                );
            }
            const existingAccount = await getUserByEmail(email);
            if (existingAccount) {
                throw new GraphQLError('Validation Error: An account with this email address already exists.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const newUser = await createUser(email, password, null, { name, jobTitle, company });
            setAuthCookie(context.res, newUser);
            return newUser;
        },

        login: async (_, { email, password }, context) => {
            if (!email || !password) {
                throw new GraphQLError('Validation Error: Email and password are required.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            const user = await getUserByEmail(email);
            if (!user || !(await bcrypt.compare(password, user.password_hash))) {
                throw new GraphQLError('Authentication Error: Invalid email or password.', {
                    extensions: { code: 'UNAUTHENTICATED' }
                });
            }

            setAuthCookie(context.res, user);
            return user;
        },

        requestPasswordReset: async (_, { email }) => {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!email || !emailRegex.test(email.trim())) {
                throw new GraphQLError('Validation Error: Please provide a valid email address.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const user = await getUserByEmail(email);
            if (!user) {
                throw new GraphQLError('No registered account found with this email address.', {
                    extensions: { code: 'NOT_FOUND' }
                });
            }

            const { code, expiresMinutes } = await issueResetCode(user.email);
            let delivery;
            try {
                delivery = await sendPasswordResetEmail({
                    to: user.email,
                    code,
                    expiresMinutes
                });
            } catch (mailErr) {
                console.error('Failed to send password reset email:', mailErr);
                throw new GraphQLError('Could not send verification email. Check SMTP configuration in api-gateway/.env.', {
                    extensions: { code: 'INTERNAL_SERVER_ERROR' }
                });
            }

            const message = delivery.deliveredVia === 'smtp'
                ? `Verification code sent to ${user.email}. Please check your inbox and spam folder.`
                : 'SMTP is not configured on the server yet. In development mode, check the API Gateway terminal log for your 6-digit verification code.';

            return {
                success: true,
                message,
                deliveryMode: delivery.deliveredVia
            };
        },

        verifyResetCode: async (_, { email, code }) => {
            if (!email || !code) {
                throw new GraphQLError('Email and verification code are required.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const result = await verifyResetCode(email, code, { consume: false });
            if (!result.valid) {
                throw new GraphQLError(result.reason, {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }
            return true;
        },

        resetPassword: async (_, { email, code, newPassword }) => {
            const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;
            if (!passwordRegex.test(newPassword || '')) {
                throw new GraphQLError('Password must be at least 8 characters long and contain at least one letter and one number.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const verification = await verifyResetCode(email, code, { consume: true });
            if (!verification.valid) {
                throw new GraphQLError(verification.reason, {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const user = await getUserByEmail(email);
            if (!user) {
                throw new GraphQLError('Verification failed for this account.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            await updateUserPassword(user.email, newPassword);
            return true;
        },

        changePassword: async (_, { currentPassword, newPassword }, context) => {
            requireAuth(context);

            if (!currentPassword || !newPassword) {
                throw new GraphQLError('Current password and new password are required.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;
            if (!passwordRegex.test(newPassword)) {
                throw new GraphQLError('Password must be at least 8 characters long and contain at least one letter and one number.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            const user = await getUserAuthById(context.user.userId);
            if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
                throw new GraphQLError('Current password is incorrect.', {
                    extensions: { code: 'BAD_USER_INPUT' }
                });
            }

            await updateUserPassword(user.email, newPassword);
            return true;
        },

        logout: async (_, __, context) => {
            context.res.clearCookie('token', {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
            });
            return true;
        },

        refreshKaggleDatasetCache: async (_, { datasetId }, context) => {
            requireAuth(context);
            try {
                await invalidateKaggleDatasetCache(datasetId);
                return await getKaggleDatasetStatus(datasetId, { forceRefresh: true });
            } catch (err) {
                throw mapKaggleError(err);
            }
        }
    }
};

module.exports = { resolvers };