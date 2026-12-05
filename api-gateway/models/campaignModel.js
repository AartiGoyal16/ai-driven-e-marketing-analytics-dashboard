const { pool } = require('../config/db');

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const isValidIsoDate = (str) => {
    if (!str || !ISO_DATE_REGEX.test(str)) return false;
    const dt = new Date(`${str}T00:00:00.000Z`);
    return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === str;
};

const addUtcDays = (isoDate, deltaDays) => {
    const dt = new Date(`${isoDate}T00:00:00.000Z`);
    dt.setUTCDate(dt.getUTCDate() + deltaDays);
    return dt.toISOString().slice(0, 10);
};

/**
 * Resolves consistent UTC calendar-day bounds for 'all', 'today', '7d', '30d', '90d', or custom [startDate, endDate].
 */
const resolveDateFilterBounds = ({ range, startDate, endDate } = {}, refDate = new Date()) => {
    const hasStart = startDate !== undefined && startDate !== null && String(startDate).trim() !== '';
    const hasEnd = endDate !== undefined && endDate !== null && String(endDate).trim() !== '';

    if (hasStart || hasEnd) {
        const s = hasStart ? String(startDate).trim() : null;
        const e = hasEnd ? String(endDate).trim() : null;
        if (s && !isValidIsoDate(s)) {
            const err = new Error(`Invalid startDate '${s}'. Expected YYYY-MM-DD.`);
            err.code = 'BAD_USER_INPUT';
            throw err;
        }
        if (e && !isValidIsoDate(e)) {
            const err = new Error(`Invalid endDate '${e}'. Expected YYYY-MM-DD.`);
            err.code = 'BAD_USER_INPUT';
            throw err;
        }
        if (s && e && s > e) {
            const err = new Error('Invalid date range: startDate cannot be after endDate.');
            err.code = 'BAD_USER_INPUT';
            throw err;
        }
        return { startDate: s, endDate: e };
    }

    const normRange = (range || 'all').trim().toLowerCase();
    const utcToday = refDate.toISOString().slice(0, 10);

    if (normRange === 'today') {
        return { startDate: utcToday, endDate: utcToday };
    }
    if (normRange === '7d') {
        // 7-calendar-day inclusive window: [today - 6 days, today]
        return { startDate: addUtcDays(utcToday, -6), endDate: utcToday };
    }
    if (normRange === '30d') {
        // 30-calendar-day inclusive window: [today - 29 days, today]
        return { startDate: addUtcDays(utcToday, -29), endDate: utcToday };
    }
    if (normRange === '90d') {
        // 90-calendar-day inclusive window: [today - 89 days, today]
        return { startDate: addUtcDays(utcToday, -89), endDate: utcToday };
    }
    if (normRange === 'all' || normRange === 'custom') {
        return { startDate: null, endDate: null };
    }

    const err = new Error(`Unsupported date range '${range}'.`);
    err.code = 'BAD_USER_INPUT';
    throw err;
};

const mapCampaignRow = (row) => {
    if (!row) return null;
    return {
        ...row,
        budget: parseFloat(row.budget),
        dataSource: row.data_source || 'historical_demo',
        datasetVersion: row.dataset_version || null,
        externalCampaignId: row.external_campaign_id || null,
        organization: row.organization || null,
        importedAt: row.imported_at || null,
    };
};

const mapMetricRow = (row) => {
    if (!row) return null;
    const dateVal = row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10);
    return {
        ...row,
        date: dateVal,
        spend: parseFloat(row.spend || 0),
        revenue: row.revenue !== null && row.revenue !== undefined ? parseFloat(row.revenue) : null,
        reportedRoi: row.reported_roi !== null && row.reported_roi !== undefined ? parseFloat(row.reported_roi) : null,
        dataSource: row.data_source || 'historical_demo',
        datasetVersion: row.dataset_version || null,
        importedAt: row.imported_at || null,
    };
};

const getAllCampaigns = async (dataSource = 'All', organization = null) => {
    try {
        const values = [];
        const clauses = [];
        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.trim().toLowerCase());
            clauses.push(`LOWER(data_source) = $${values.length}`);
        }
        if (organization && organization.trim()) {
            values.push(organization.trim());
            clauses.push(`LOWER(TRIM(COALESCE(organization, ''))) = LOWER(TRIM($${values.length}))`);
        }
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const result = await pool.query(`SELECT * FROM campaigns ${whereSql} ORDER BY created_at DESC`, values);
        return result.rows.map(mapCampaignRow);
    } catch (error) {
        console.error('Error fetching campaigns from PostgreSQL:', error);
        throw new Error('Failed to fetch campaigns from database.');
    }
};

const getCampaignsPaged = async ({ page = 1, limit = 10, search = '', platform = 'All', status = 'All', dataSource = 'All', organization = null } = {}) => {
    try {
        const offset = (page - 1) * limit;
        const whereClauses = [];
        const values = [];

        if (search && search.trim() !== '') {
            values.push(`%${search.trim().toLowerCase()}%`);
            whereClauses.push(`LOWER(name) LIKE $${values.length}`);
        }

        if (platform && platform !== 'All') {
            values.push(platform.toLowerCase());
            whereClauses.push(`LOWER(platform) = $${values.length}`);
        }

        if (status && status !== 'All') {
            values.push(status.toLowerCase());
            whereClauses.push(`LOWER(status) = $${values.length}`);
        }

        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.toLowerCase());
            whereClauses.push(`LOWER(data_source) = $${values.length}`);
        }

        if (organization && organization.trim()) {
            values.push(organization.trim());
            whereClauses.push(`LOWER(TRIM(COALESCE(organization, ''))) = LOWER(TRIM($${values.length}))`);
        }

        const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

        const countQuery = `SELECT COUNT(*) FROM campaigns ${whereSql}`;
        const countResult = await pool.query(countQuery, values);
        const totalCount = parseInt(countResult.rows[0].count, 10);

        values.push(limit);
        const limitParam = values.length;
        values.push(offset);
        const offsetParam = values.length;

        const itemsQuery = `
            SELECT * FROM campaigns
            ${whereSql}
            ORDER BY created_at DESC
            LIMIT $${limitParam} OFFSET $${offsetParam};
        `;
        const itemsResult = await pool.query(itemsQuery, values);

        return {
            items: itemsResult.rows.map(mapCampaignRow),
            totalCount,
            currentPage: page,
            totalPages: Math.max(1, Math.ceil(totalCount / limit))
        };
    } catch (error) {
        console.error('Error in getCampaignsPaged:', error);
        throw new Error('Failed to fetch paginated campaigns.');
    }
};

const getCampaignById = async (id) => {
    try {
        const result = await pool.query('SELECT * FROM campaigns WHERE id = $1', [id]);
        return mapCampaignRow(result.rows[0]);
    } catch (error) {
        console.error('Error in getCampaignById:', error);
        throw new Error('Failed to fetch campaign by ID.');
    }
};

const createCampaign = async (
    name,
    platform,
    budget,
    status = 'active',
    dataSource = 'preview_tracking',
    datasetVersion = 'live-preview',
    organization = null
) => {
    try {
        const cleanOrg = organization && organization.trim() ? organization.trim() : null;
        const query = `
            INSERT INTO campaigns (name, platform, budget, status, data_source, dataset_version, organization)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *;
        `;
        const values = [name, platform, budget, status, dataSource, datasetVersion, cleanOrg];

        const result = await pool.query(query, values);
        return mapCampaignRow(result.rows[0]);
    } catch (error) {
        console.error('Error creating campaign:', error);
        throw new Error('Failed to create campaign in database.');
    }
};

const updateCampaign = async (id, name, platform, budget, status) => {
    try {
        const query = `
            UPDATE campaigns
            SET
                name = COALESCE($1, name),
                platform = COALESCE($2, platform),
                budget = COALESCE($3, budget),
                status = COALESCE($4, status)
            WHERE id = $5
            RETURNING *;
        `;

        const values = [
            name !== undefined ? name : null,
            platform !== undefined ? platform : null,
            budget !== undefined ? budget : null,
            status !== undefined ? status : null,
            id
        ];
        const result = await pool.query(query, values);
        return mapCampaignRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating campaign:', error);
        throw new Error('Failed to update campaign in database.');
    }
};

const deleteCampaign = async (id) => {
    try {
        const query = `
            DELETE FROM campaigns
            WHERE id = $1
            RETURNING id;
        `;

        const result = await pool.query(query, [id]);
        return result.rowCount > 0;
    } catch (error) {
        console.error('Error deleting campaign:', error);
        throw new Error('Failed to delete campaign from database.');
    }
};

const getDailyMetrics = async (campaignId, startDate, endDate, range, dataSource = 'All', organization = null) => {
    const bounds = resolveDateFilterBounds({ range, startDate, endDate });

    try {
        const conditions = [];
        const values = [];

        if (campaignId) {
            values.push(campaignId);
            conditions.push(`campaign_id = $${values.length}`);
        }

        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.trim().toLowerCase());
            conditions.push(`LOWER(data_source) = $${values.length}`);
        }

        if (bounds.startDate) {
            values.push(bounds.startDate);
            conditions.push(`date >= $${values.length}::date`);
        }

        if (bounds.endDate) {
            values.push(bounds.endDate);
            conditions.push(`date <= $${values.length}::date`);
        }

        if (organization && organization.trim()) {
            values.push(organization.trim());
            conditions.push(
                `campaign_id IN (SELECT id FROM campaigns WHERE LOWER(TRIM(COALESCE(organization, ''))) = LOWER(TRIM($${values.length})))`
            );
        }

        const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const query = `SELECT * FROM daily_metrics ${whereSql} ORDER BY date DESC, id DESC`;

        const result = await pool.query(query, values);
        return result.rows.map(mapMetricRow);
    } catch (error) {
        console.error('Error fetching daily_metrics from PostgreSQL:', error);
        throw new Error('Database Error: Failed to fetch daily metrics from PostgreSQL.');
    }
};

const getPlatformComparison = async (range, dataSource = 'All', startDate = null, endDate = null, organization = null) => {
    const bounds = resolveDateFilterBounds({ range, startDate, endDate });

    try {
        const values = [];
        const campFilters = [];
        let metricSourceFilter = '';

        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.trim().toLowerCase());
            campFilters.push(`LOWER(data_source) = $${values.length}`);
            metricSourceFilter = `AND LOWER(m.data_source) = $${values.length}`;
        }

        let dateCondition = '';
        if (bounds.startDate) {
            values.push(bounds.startDate);
            dateCondition += ` AND m.date >= $${values.length}::date`;
        }
        if (bounds.endDate) {
            values.push(bounds.endDate);
            dateCondition += ` AND m.date <= $${values.length}::date`;
        }

        let metricOrgFilter = '';
        if (organization && organization.trim()) {
            values.push(organization.trim());
            const orgClause = `LOWER(TRIM(COALESCE(organization, ''))) = LOWER(TRIM($${values.length}))`;
            campFilters.push(orgClause);
            metricOrgFilter = `AND LOWER(TRIM(COALESCE(c.organization, ''))) = LOWER(TRIM($${values.length}))`;
        }

        const campaignSourceFilter = campFilters.length > 0 ? `WHERE ${campFilters.join(' AND ')}` : '';

        const query = `
            WITH camp_budgets AS (
                SELECT platform, SUM(budget) as total_budget
                FROM campaigns
                ${campaignSourceFilter}
                GROUP BY platform
            ),
            metrics_agg AS (
                SELECT 
                    c.platform,
                    COALESCE(SUM(m.spend), 0) as total_spend,
                    COALESCE(SUM(m.impressions), 0) as total_impressions,
                    COALESCE(SUM(m.clicks), 0) as total_clicks,
                    COALESCE(SUM(m.conversions), 0) as total_conversions,
                    SUM(m.revenue) as total_revenue,
                    COUNT(m.id) as metric_row_count,
                    COUNT(m.revenue) as revenue_row_count,
                    COALESCE(SUM(CASE WHEN m.revenue IS NOT NULL THEN m.spend ELSE 0 END), 0) as revenue_covered_spend,
                    COUNT(m.reported_roi) as reported_roi_count
                FROM campaigns c
                JOIN daily_metrics m ON c.id = m.campaign_id
                WHERE 1=1 ${dateCondition} ${metricSourceFilter} ${metricOrgFilter}
                GROUP BY c.platform
            )
            SELECT 
                cb.platform,
                COALESCE(cb.total_budget, 0) as total_budget,
                COALESCE(ma.total_spend, 0) as total_spend,
                COALESCE(ma.total_impressions, 0) as total_impressions,
                COALESCE(ma.total_clicks, 0) as total_clicks,
                COALESCE(ma.total_conversions, 0) as total_conversions,
                ma.total_revenue,
                COALESCE(ma.metric_row_count, 0) as metric_row_count,
                COALESCE(ma.revenue_row_count, 0) as revenue_row_count,
                COALESCE(ma.revenue_covered_spend, 0) as revenue_covered_spend,
                CASE
                    WHEN COALESCE(ma.metric_row_count, 0) = 0 OR COALESCE(ma.revenue_row_count, 0) = 0 THEN 'none'
                    WHEN ma.revenue_row_count = ma.metric_row_count THEN 'complete'
                    ELSE 'partial'
                END as revenue_coverage,
                CASE 
                    WHEN COALESCE(ma.total_impressions, 0) > 0 
                    THEN ROUND((ma.total_clicks::numeric / ma.total_impressions::numeric) * 100, 2)
                    ELSE NULL
                END as avg_ctr,
                CASE 
                    WHEN COALESCE(ma.total_clicks, 0) > 0 
                    THEN ROUND(ma.total_spend::numeric / ma.total_clicks::numeric, 2)
                    ELSE NULL
                END as avg_cpc,
                CASE
                    WHEN COALESCE(ma.total_clicks, 0) > 0
                    THEN ROUND((ma.total_conversions::numeric / ma.total_clicks::numeric) * 100, 2)
                    ELSE NULL
                END as conversion_rate,
                CASE
                    WHEN COALESCE(ma.total_conversions, 0) > 0
                    THEN ROUND(ma.total_spend::numeric / ma.total_conversions::numeric, 2)
                    ELSE NULL
                END as cpa,
                CASE
                    WHEN COALESCE(ma.metric_row_count, 0) > 0
                         AND ma.revenue_row_count = ma.metric_row_count
                         AND COALESCE(ma.total_spend, 0) > 0
                    THEN ROUND((ma.total_revenue::numeric / ma.total_spend::numeric), 2)
                    ELSE NULL
                END as roas,
                CASE
                    WHEN COALESCE(ma.metric_row_count, 0) > 0
                         AND ma.revenue_row_count = ma.metric_row_count
                         AND COALESCE(ma.total_spend, 0) > 0
                    THEN ROUND(((ma.total_revenue::numeric - ma.total_spend::numeric) / ma.total_spend::numeric) * 100, 2)
                    ELSE NULL
                END as roi_pct,
                NULL::numeric as avg_roi,
                CASE
                    WHEN COALESCE(ma.metric_row_count, 0) > 0
                         AND ma.revenue_row_count = ma.metric_row_count
                         AND COALESCE(ma.total_spend, 0) > 0 THEN 'reported_revenue'
                    WHEN COALESCE(ma.metric_row_count, 0) > 0
                         AND ma.revenue_row_count = ma.metric_row_count
                         AND COALESCE(ma.total_spend, 0) = 0 THEN 'zero_spend'
                    WHEN COALESCE(ma.revenue_row_count, 0) > 0
                         AND ma.revenue_row_count < ma.metric_row_count THEN 'partial_revenue'
                    WHEN COALESCE(ma.reported_roi_count, 0) > 0 THEN 'reported_roi_unaggregated'
                    ELSE 'unavailable'
                END as roi_source
            FROM camp_budgets cb
            LEFT JOIN metrics_agg ma ON LOWER(cb.platform) = LOWER(ma.platform)
            ORDER BY total_spend DESC;
        `;
        const result = await pool.query(query, values);
        return result.rows.map(r => ({
            platform: r.platform,
            totalBudget: parseFloat(r.total_budget),
            totalSpend: parseFloat(r.total_spend),
            totalImpressions: parseInt(r.total_impressions, 10),
            totalClicks: parseInt(r.total_clicks, 10),
            totalConversions: parseInt(r.total_conversions, 10),
            totalRevenue: r.total_revenue !== null && r.total_revenue !== undefined ? parseFloat(r.total_revenue) : null,
            metricRowCount: r.metric_row_count !== undefined && r.metric_row_count !== null ? parseInt(r.metric_row_count, 10) : 0,
            revenueRowCount: r.revenue_row_count !== undefined && r.revenue_row_count !== null ? parseInt(r.revenue_row_count, 10) : 0,
            revenueCoveredSpend: r.revenue_covered_spend !== undefined && r.revenue_covered_spend !== null ? parseFloat(r.revenue_covered_spend) : 0,
            revenueCoverage: r.revenue_coverage || 'none',
            avgCtr: r.avg_ctr !== null && r.avg_ctr !== undefined ? parseFloat(r.avg_ctr) : null,
            avgCpc: r.avg_cpc !== null && r.avg_cpc !== undefined ? parseFloat(r.avg_cpc) : null,
            conversionRate: r.conversion_rate !== null && r.conversion_rate !== undefined ? parseFloat(r.conversion_rate) : null,
            cpa: r.cpa !== null && r.cpa !== undefined ? parseFloat(r.cpa) : null,
            roas: r.roas !== null && r.roas !== undefined ? parseFloat(r.roas) : null,
            roi: r.roi_pct !== null && r.roi_pct !== undefined ? parseFloat(r.roi_pct) : null,
            avgRoi: null,
            roiSource: r.roi_source || 'unavailable'
        }));
    } catch (error) {
        console.error('Error calculating platform comparison:', error);
        throw new Error('Failed to compute platform comparison metrics.');
    }
};

const getDatasetImports = async (limit = 20) => {
    try {
        const result = await pool.query(
            `SELECT * FROM dataset_imports ORDER BY imported_at DESC LIMIT $1;`,
            [limit]
        );
        return result.rows.map(r => ({
            id: r.id,
            dataSource: r.data_source,
            datasetVersion: r.dataset_version,
            sourceFile: r.source_file,
            kaggleUrl: r.kaggle_url,
            totalRows: r.total_rows,
            validRows: r.valid_rows,
            duplicateRows: r.duplicate_rows,
            invalidRows: r.invalid_rows,
            missingFields: r.missing_fields_json ? JSON.parse(r.missing_fields_json) : [],
            warnings: r.warnings_json ? JSON.parse(r.warnings_json) : [],
            importedAt: r.imported_at
        }));
    } catch (error) {
        console.warn('Unable to query dataset_imports:', error.message);
        return [];
    }
};

module.exports = {
    isValidIsoDate,
    resolveDateFilterBounds,
    getAllCampaigns,
    getCampaignsPaged,
    getCampaignById,
    createCampaign,
    updateCampaign,
    deleteCampaign,
    getDailyMetrics,
    getPlatformComparison,
    getDatasetImports
};
