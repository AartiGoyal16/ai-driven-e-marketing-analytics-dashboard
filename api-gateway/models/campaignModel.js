const { pool } = require('../config/db');

const mapCampaignRow = (row) => {
    if (!row) return null;
    return {
        ...row,
        budget: parseFloat(row.budget),
        dataSource: row.data_source || 'historical_demo',
        datasetVersion: row.dataset_version || null,
        externalCampaignId: row.external_campaign_id || null,
        importedAt: row.imported_at || null,
    };
};

const mapMetricRow = (row) => {
    if (!row) return null;
    return {
        ...row,
        spend: parseFloat(row.spend || 0),
        revenue: row.revenue !== null && row.revenue !== undefined ? parseFloat(row.revenue) : null,
        reportedRoi: row.reported_roi !== null && row.reported_roi !== undefined ? parseFloat(row.reported_roi) : null,
        dataSource: row.data_source || 'historical_demo',
        datasetVersion: row.dataset_version || null,
        importedAt: row.imported_at || null,
    };
};

const getAllCampaigns = async (dataSource = 'All') => {
    try {
        const values = [];
        let whereSql = '';
        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.trim().toLowerCase());
            whereSql = `WHERE LOWER(data_source) = $1`;
        }
        const result = await pool.query(`SELECT * FROM campaigns ${whereSql} ORDER BY created_at DESC`, values);
        return result.rows.map(mapCampaignRow);
    } catch (error) {
        console.error('Error fetching campaigns from PostgreSQL:', error);
        throw new Error('Failed to fetch campaigns from database.');
    }
};

const getCampaignsPaged = async ({ page = 1, limit = 10, search = '', platform = 'All', status = 'All', dataSource = 'All' } = {}) => {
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

const createCampaign = async (name, platform, budget, status = 'active', dataSource = 'preview_tracking', datasetVersion = 'live-preview') => {
    try {
        const query = `
            INSERT INTO campaigns (name, platform, budget, status, data_source, dataset_version)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *;
        `;
        const values = [name, platform, budget, status, dataSource, datasetVersion];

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

const getDailyMetrics = async (campaignId, startDate, endDate, range, dataSource = 'All') => {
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

        if (startDate && endDate) {
            values.push(startDate);
            conditions.push(`date >= $${values.length}`);
            values.push(endDate);
            conditions.push(`date <= $${values.length}`);
        } else if (range) {
            const days = range === 'today' ? 0 : range === '7d' ? 7 : range === '30d' ? 30 : null;
            if (days !== null) {
                conditions.push(`date >= CURRENT_DATE - INTERVAL '${days} day'`);
            }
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

const getPlatformComparison = async (range, dataSource = 'All') => {
    try {
        const values = [];
        let campaignSourceFilter = '';
        let metricSourceFilter = '';

        if (dataSource && dataSource !== 'All') {
            values.push(dataSource.trim().toLowerCase());
            campaignSourceFilter = `WHERE LOWER(data_source) = $1`;
            metricSourceFilter = `AND LOWER(m.data_source) = $1`;
        }

        let dateCondition = '';
        if (range === 'today') {
            dateCondition = `AND m.date = CURRENT_DATE`;
        } else if (range === '7d') {
            dateCondition = `AND m.date >= CURRENT_DATE - INTERVAL '7 day'`;
        } else if (range === '30d') {
            dateCondition = `AND m.date >= CURRENT_DATE - INTERVAL '30 day'`;
        }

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
                    SUM(m.spend) as total_spend,
                    SUM(m.impressions) as total_impressions,
                    SUM(m.clicks) as total_clicks,
                    SUM(m.conversions) as total_conversions,
                    SUM(m.revenue) as total_revenue,
                    AVG(m.reported_roi) as avg_reported_roi
                FROM campaigns c
                JOIN daily_metrics m ON c.id = m.campaign_id
                WHERE 1=1 ${dateCondition} ${metricSourceFilter}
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
                ma.avg_reported_roi,
                CASE 
                    WHEN COALESCE(ma.total_impressions, 0) > 0 
                    THEN ROUND((ma.total_clicks::numeric / ma.total_impressions::numeric) * 100, 2)
                    ELSE 0.00
                END as avg_ctr,
                CASE 
                    WHEN COALESCE(ma.total_clicks, 0) > 0 
                    THEN ROUND(ma.total_spend::numeric / ma.total_clicks::numeric, 2)
                    ELSE 0.00
                END as avg_cpc,
                CASE
                    WHEN ma.total_revenue IS NOT NULL AND COALESCE(ma.total_spend, 0) > 0
                    THEN ROUND((ma.total_revenue::numeric / ma.total_spend::numeric), 2)
                    WHEN ma.avg_reported_roi IS NOT NULL
                    THEN ROUND(ma.avg_reported_roi::numeric, 2)
                    WHEN COALESCE(ma.total_spend, 0) > 0 AND COALESCE(ma.total_conversions, 0) > 0
                    THEN ROUND((ma.total_conversions::numeric * 45.0 / ma.total_spend::numeric), 2)
                    ELSE 0.00
                END as avg_roi,
                CASE
                    WHEN ma.total_revenue IS NOT NULL AND COALESCE(ma.total_spend, 0) > 0 THEN 'reported_revenue'
                    WHEN ma.avg_reported_roi IS NOT NULL THEN 'reported_roi'
                    WHEN COALESCE(ma.total_spend, 0) > 0 AND COALESCE(ma.total_conversions, 0) > 0 THEN 'estimated_benchmark'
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
            avgCtr: parseFloat(r.avg_ctr),
            avgCpc: parseFloat(r.avg_cpc),
            avgRoi: parseFloat(r.avg_roi),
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
