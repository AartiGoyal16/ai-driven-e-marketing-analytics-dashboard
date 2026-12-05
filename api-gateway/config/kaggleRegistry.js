/**
 * Developer-managed Kaggle Dataset Registry (Backend-only).
 *
 * End users cannot supply arbitrary URLs; queries reference only allowlisted dataset IDs.
 * Official Kaggle API endpoints are derived strictly from verified owner/slug identifiers.
 */

const KAGGLE_SLUG_REGEX = /^[a-z0-9-]+\/[a-z0-9-]+$/i;

const KAGGLE_DATASET_REGISTRY = Object.freeze({
    global_ads_performance: {
        id: 'global_ads_performance',
        name: 'Global Ads Performance (Google, Meta, TikTok)',
        description: 'Multi-platform observation telemetry (date, platform, campaign_type, industry, country, ad_spend, impressions, clicks, conversions, revenue, ROAS). Spend only — no allocated budget.',
        ownerSlug: 'nudratabbas/global-ads-performance-google-meta-tiktok',
        kagglePageUrl: 'https://www.kaggle.com/datasets/nudratabbas/global-ads-performance-google-meta-tiktok',
        defaultVersion: 'v1',
        preferredFile: 'global_ads_performance_dataset.csv',
        columnMapping: {
            columns: {
                external_campaign_id: null,
                campaign_name: null,
                campaign_type: null,
                country: null,
                industry: null,
                platform: null,
                budget: null,
                status: null,
                date: null,
                impressions: null,
                clicks: null,
                spend: null,
                conversions: null,
                revenue: null,
                reported_roi: null,
                roas: null,
            },
            defaults: {
                status: 'active',
                allowSpendAsBudgetProxy: false,
                allowSyntheticCampaignGrouping: true,
                derivePlatformFromCampaignName: false,
                deriveRoiFromRevenueAndSpend: true,
            },
        },
    },
    marketing_spending: {
        id: 'marketing_spending',
        name: 'Analyze the Marketing Spending',
        description: 'Campaign-level daily marketing spend, leads, orders, and revenue (Marketing.csv). Preserves campaign_id and c_date; derives supported platforms from campaign_name without inventing budgets.',
        ownerSlug: 'sinderpreet/analyze-the-marketing-spending',
        kagglePageUrl: 'https://www.kaggle.com/datasets/sinderpreet/analyze-the-marketing-spending',
        defaultVersion: 'v1',
        preferredFile: 'Marketing.csv',
        columnMapping: {
            columns: {
                external_campaign_id: null,
                campaign_name: null,
                category: null,
                platform: null,
                budget: null,
                status: null,
                date: null,
                impressions: null,
                clicks: null,
                spend: null,
                conversions: null,
                revenue: null,
                reported_roi: null,
                roas: null,
            },
            defaults: {
                status: 'active',
                allowSpendAsBudgetProxy: false,
                allowSyntheticCampaignGrouping: false,
                derivePlatformFromCampaignName: true,
                deriveRoiFromRevenueAndSpend: true,
            },
        },
    },
});

function getRegisteredDataset(datasetId) {
    if (!datasetId || typeof datasetId !== 'string') return null;
    const key = datasetId.trim();
    const entry = Object.prototype.hasOwnProperty.call(KAGGLE_DATASET_REGISTRY, key)
        ? KAGGLE_DATASET_REGISTRY[key]
        : null;
    if (!entry) return null;
    if (!KAGGLE_SLUG_REGEX.test(entry.ownerSlug)) {
        throw new Error(`Invalid Kaggle owner/slug configuration for dataset '${key}'.`);
    }
    return entry;
}

function listRegisteredDatasets() {
    return Object.values(KAGGLE_DATASET_REGISTRY).map((d) => ({
        id: d.id,
        name: d.name,
        description: d.description,
        ownerSlug: d.ownerSlug,
        kagglePageUrl: d.kagglePageUrl,
        defaultVersion: d.defaultVersion,
    }));
}

function buildKaggleApiDownloadUrl(ownerSlug) {
    if (!KAGGLE_SLUG_REGEX.test(ownerSlug || '')) {
        throw new Error('Blocked unsafe Kaggle dataset identifier.');
    }
    return `https://www.kaggle.com/api/v1/datasets/download/${ownerSlug}`;
}

function buildKaggleApiMetadataUrl(ownerSlug) {
    if (!KAGGLE_SLUG_REGEX.test(ownerSlug || '')) {
        throw new Error('Blocked unsafe Kaggle dataset identifier.');
    }
    return `https://www.kaggle.com/api/v1/datasets/view/${ownerSlug}`;
}

module.exports = {
    KAGGLE_DATASET_REGISTRY,
    getRegisteredDataset,
    listRegisteredDatasets,
    buildKaggleApiDownloadUrl,
    buildKaggleApiMetadataUrl,
};
