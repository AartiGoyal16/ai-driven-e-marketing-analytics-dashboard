const fs = require('fs');
const path = require('path');

const PLATFORM_MAP = [
    { match: ['google', 'adwords'], canonical: 'Google' },
    { match: ['meta', 'facebook', 'fb'], canonical: 'Meta' },
    { match: ['instagram', 'insta', 'ig'], canonical: 'Instagram' },
    { match: ['linkedin'], canonical: 'LinkedIn' },
    { match: ['tiktok'], canonical: 'TikTok' },
    { match: ['youtube', 'yt'], canonical: 'YouTube' },
    { match: ['twitter', 'x_ads', 'x ads'], canonical: 'Twitter' },
];

const VALID_STATUSES = new Set(['active', 'paused', 'completed', 'draft']);

/**
 * Lightweight RFC-4180 CSV parser supporting quoted commas, escaped quotes, and CRLF/LF.
 */
function parseCsvText(csvText) {
    if (!csvText || typeof csvText !== 'string') {
        return { headers: [], rows: [] };
    }

    const clean = csvText.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM
    const records = [];
    let currentField = '';
    let currentRow = [];
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        const next = clean[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                currentField += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                currentField += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                currentRow.push(currentField);
                currentField = '';
            } else if (ch === '\r' && next === '\n') {
                currentRow.push(currentField);
                records.push(currentRow);
                currentRow = [];
                currentField = '';
                i++;
            } else if (ch === '\n' || ch === '\r') {
                currentRow.push(currentField);
                records.push(currentRow);
                currentRow = [];
                currentField = '';
            } else {
                currentField += ch;
            }
        }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField);
        records.push(currentRow);
    }

    const nonEmpty = records.filter((r) => r.some((cell) => String(cell).trim() !== ''));
    if (nonEmpty.length === 0) {
        return { headers: [], rows: [] };
    }

    const headers = nonEmpty[0].map((h) => String(h).trim());
    const rows = nonEmpty.slice(1).map((cells, idx) => {
        const obj = {};
        headers.forEach((h, colIdx) => {
            obj[h] = cells[colIdx] !== undefined ? String(cells[colIdx]).trim() : '';
        });
        return { rowNumber: idx + 2, raw: obj };
    });

    return { headers, rows };
}

function normalizePlatform(rawValue) {
    if (!rawValue || typeof rawValue !== 'string') return null;
    const norm = rawValue.trim().toLowerCase();
    if (!norm) return null;
    for (const entry of PLATFORM_MAP) {
        if (entry.match.some((token) => norm === token || norm.includes(token))) {
            return entry.canonical;
        }
    }
    return null;
}

function normalizeStatus(rawValue, fallback = 'active') {
    if (!rawValue || String(rawValue).trim() === '') return fallback;
    const norm = String(rawValue).trim().toLowerCase();
    if (norm.includes('act') || norm === 'running' || norm === 'enabled') return 'active';
    if (norm.includes('pause') || norm === 'hold') return 'paused';
    if (norm.includes('comp') || norm === 'ended' || norm === 'finished') return 'completed';
    if (norm.includes('draft')) return 'draft';
    return VALID_STATUSES.has(norm) ? norm : null;
}

function parseOptionalNumber(rawValue, { integer = false, min = 0 } = {}) {
    if (rawValue === undefined || rawValue === null) return { present: false, value: null };
    const cleaned = String(rawValue).trim();
    if (cleaned === '' || cleaned.toLowerCase() === 'null' || cleaned.toLowerCase() === 'na' || cleaned.toLowerCase() === 'n/a') {
        return { present: false, value: null };
    }
    // Strip currency symbols and thousand commas (e.g. "$1,250.50")
    const normalized = cleaned.replace(/[$,\s]/g, '');
    const num = Number(normalized);
    if (!Number.isFinite(num)) {
        return { present: true, error: `Non-numeric value "${rawValue}"` };
    }
    if (num < min) {
        return { present: true, error: `Value ${num} is below minimum ${min}` };
    }
    if (integer && !Number.isInteger(num)) {
        return { present: true, error: `Expected integer but got ${num}` };
    }
    return { present: true, value: integer ? Math.trunc(num) : num };
}

function parseIsoDate(rawValue) {
    if (!rawValue || String(rawValue).trim() === '') return { present: false, value: null };
    const raw = String(rawValue).trim();
    // Accept YYYY-MM-DD directly or parseable date strings
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const dt = new Date(`${raw}T00:00:00Z`);
        if (!Number.isNaN(dt.getTime())) {
            return { present: true, value: raw };
        }
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
        return { present: true, error: `Invalid date "${raw}"` };
    }
    return { present: true, value: parsed.toISOString().slice(0, 10) };
}

function inferColumnTypes(headers, rows) {
    const types = {};
    for (const header of headers) {
        let nonEmpty = 0;
        let intCount = 0;
        let floatCount = 0;
        let dateCount = 0;

        for (const { raw } of rows) {
            const val = raw[header];
            if (val === undefined || val === null || val === '') continue;
            nonEmpty++;
            const numericClean = String(val).replace(/[$,\s]/g, '');
            if (/^-?\d+$/.test(numericClean)) {
                intCount++;
            } else if (/^-?\d+(\.\d+)?$/.test(numericClean)) {
                floatCount++;
            } else if (/^\d{4}-\d{2}-\d{2}/.test(val) || !Number.isNaN(Date.parse(val))) {
                dateCount++;
            }
        }

        if (nonEmpty === 0) {
            types[header] = 'empty';
        } else if (intCount === nonEmpty) {
            types[header] = 'integer';
        } else if (intCount + floatCount === nonEmpty) {
            types[header] = 'float';
        } else if (dateCount === nonEmpty) {
            types[header] = 'date';
        } else {
            types[header] = 'string';
        }
    }
    return types;
}

function resolveMapping(headers, customMapping = {}) {
    const headerSet = new Set(headers);
    const configured = customMapping.columns || {};
    const defaults = customMapping.defaults || {};

    const defaultAliases = {
        external_campaign_id: ['external_campaign_id', 'campaign_id', 'id'],
        campaign_name: ['campaign_name', 'name', 'campaign'],
        platform: ['platform', 'channel', 'ad_platform', 'source'],
        budget: ['budget', 'allocated_budget', 'campaign_budget'],
        status: ['status', 'campaign_status', 'state'],
        date: ['date', 'metric_date', 'day'],
        impressions: ['impressions', 'imps'],
        clicks: ['clicks'],
        spend: ['spend', 'cost', 'ad_spend'],
        conversions: ['conversions', 'conv'],
        revenue: ['revenue', 'conversion_value', 'sales'],
        reported_roi: ['reported_roi', 'roi', 'roas'],
    };

    const resolved = {};
    const missingMappedColumns = [];

    for (const [internalField, aliases] of Object.entries(defaultAliases)) {
        const explicitCol = configured[internalField];
        if (explicitCol === null) {
            resolved[internalField] = null;
            continue;
        }
        if (typeof explicitCol === 'string' && explicitCol.trim() !== '') {
            if (headerSet.has(explicitCol.trim())) {
                resolved[internalField] = explicitCol.trim();
            } else {
                resolved[internalField] = null;
                missingMappedColumns.push(`${internalField} -> "${explicitCol}"`);
            }
            continue;
        }
        const matched = aliases.find((a) => headerSet.has(a));
        resolved[internalField] = matched || null;
    }

    return { resolvedColumns: resolved, missingMappedColumns, defaults };
}

/**
 * Validates and normalizes a CSV dataset without fabricating missing performance metrics.
 */
function validateAndNormalizeCsv(csvText, options = {}) {
    const {
        mapping = {},
        dataSource = process.env.DATA_SOURCE || 'kaggle_import',
        datasetVersion = process.env.DATASET_VERSION || 'v1-kaggle-pending',
        sourceFile = null,
        kaggleUrl = process.env.KAGGLE_DATASET_URL || null,
    } = options;

    const { headers, rows } = parseCsvText(csvText);
    if (headers.length === 0) {
        return {
            valid: false,
            error: 'CSV file is empty or contains no header row.',
            headers: [],
            columnTypes: {},
            missingFields: ['headers'],
            derivableFields: [],
            warnings: ['No data rows found.'],
            invalidRecords: [],
            duplicateRecords: [],
            campaigns: [],
            metrics: [],
            summary: {
                dataSource,
                datasetVersion,
                sourceFile,
                kaggleUrl,
                totalRows: 0,
                validRows: 0,
                duplicateRows: 0,
                invalidRows: 0,
            },
        };
    }

    const columnTypes = inferColumnTypes(headers, rows);
    const { resolvedColumns, missingMappedColumns, defaults } = resolveMapping(headers, mapping);

    const trackedFields = [
        'campaign_name',
        'platform',
        'budget',
        'date',
        'impressions',
        'clicks',
        'spend',
        'conversions',
        'revenue',
        'reported_roi',
    ];
    const missingFields = trackedFields.filter((f) => !resolvedColumns[f]);

    const derivableFields = [];
    if (!resolvedColumns.reported_roi && resolvedColumns.revenue && resolvedColumns.spend && defaults.deriveRoiFromRevenueAndSpend !== false) {
        derivableFields.push('reported_roi (derivable as revenue / spend when spend > 0)');
    }
    if (!resolvedColumns.budget && resolvedColumns.spend && defaults.deriveBudgetFromSpendIfMissing === true) {
        derivableFields.push('budget (configured to mirror spend when budget column is absent)');
    }

    const warnings = [];
    if (missingMappedColumns.length > 0) {
        warnings.push(`Configured column mappings not found in CSV headers: ${missingMappedColumns.join(', ')}`);
    }
    if (missingFields.length > 0) {
        warnings.push(`Optional or target columns absent in CSV (will NOT be fabricated): ${missingFields.join(', ')}`);
    }

    // Structural check: platform & campaign identity + at least budget or spend must exist
    const structuralGaps = [];
    if (!resolvedColumns.platform) structuralGaps.push('platform');
    if (!resolvedColumns.campaign_name && !resolvedColumns.external_campaign_id) {
        structuralGaps.push('campaign_name (or external_campaign_id)');
    }
    if (!resolvedColumns.budget && !(resolvedColumns.spend && defaults.deriveBudgetFromSpendIfMissing === true)) {
        structuralGaps.push('budget');
    }

    if (structuralGaps.length > 0) {
        return {
            valid: false,
            error: `Missing required structural fields: ${structuralGaps.join(', ')}`,
            headers,
            columnTypes,
            resolvedColumns,
            missingFields,
            derivableFields,
            warnings,
            invalidRecords: [],
            duplicateRecords: [],
            campaigns: [],
            metrics: [],
            summary: {
                dataSource,
                datasetVersion,
                sourceFile,
                kaggleUrl,
                totalRows: rows.length,
                validRows: 0,
                duplicateRows: 0,
                invalidRows: rows.length,
            },
        };
    }

    const invalidRecords = [];
    const duplicateRecords = [];
    const seenMetricKeys = new Set();
    const campaignMap = new Map();
    const metrics = [];
    let validRows = 0;

    for (const { rowNumber, raw } of rows) {
        const rowErrors = [];

        const rawCampaignName = resolvedColumns.campaign_name ? raw[resolvedColumns.campaign_name] : '';
        const rawExternalId = resolvedColumns.external_campaign_id ? raw[resolvedColumns.external_campaign_id] : '';
        const campaignName = rawCampaignName || (rawExternalId ? `Campaign ${rawExternalId}` : '');
        if (!campaignName) {
            rowErrors.push('Missing campaign name/ID');
        }

        const rawPlatform = raw[resolvedColumns.platform];
        const platform = normalizePlatform(rawPlatform);
        if (!platform) {
            rowErrors.push(`Unsupported or missing platform "${rawPlatform || ''}"`);
        }

        const budgetRes = resolvedColumns.budget
            ? parseOptionalNumber(raw[resolvedColumns.budget], { min: 0.01 })
            : parseOptionalNumber(raw[resolvedColumns.spend], { min: 0.01 });

        if (!budgetRes.present) {
            rowErrors.push('Missing budget');
        } else if (budgetRes.error) {
            rowErrors.push(`Invalid budget: ${budgetRes.error}`);
        }

        const rawStatus = resolvedColumns.status ? raw[resolvedColumns.status] : '';
        const status = normalizeStatus(rawStatus, defaults.status || 'active');
        if (!status) {
            rowErrors.push(`Invalid status "${rawStatus}"`);
        }

        const dateRes = resolvedColumns.date ? parseIsoDate(raw[resolvedColumns.date]) : { present: false, value: null };
        if (dateRes.error) {
            rowErrors.push(dateRes.error);
        }

        const impRes = resolvedColumns.impressions ? parseOptionalNumber(raw[resolvedColumns.impressions], { integer: true, min: 0 }) : { present: false, value: null };
        if (impRes.error) rowErrors.push(`Invalid impressions: ${impRes.error}`);

        const clicksRes = resolvedColumns.clicks ? parseOptionalNumber(raw[resolvedColumns.clicks], { integer: true, min: 0 }) : { present: false, value: null };
        if (clicksRes.error) rowErrors.push(`Invalid clicks: ${clicksRes.error}`);

        const spendRes = resolvedColumns.spend ? parseOptionalNumber(raw[resolvedColumns.spend], { min: 0 }) : { present: false, value: null };
        if (spendRes.error) rowErrors.push(`Invalid spend: ${spendRes.error}`);

        const convRes = resolvedColumns.conversions ? parseOptionalNumber(raw[resolvedColumns.conversions], { integer: true, min: 0 }) : { present: false, value: null };
        if (convRes.error) rowErrors.push(`Invalid conversions: ${convRes.error}`);

        const revRes = resolvedColumns.revenue ? parseOptionalNumber(raw[resolvedColumns.revenue], { min: 0 }) : { present: false, value: null };
        if (revRes.error) rowErrors.push(`Invalid revenue: ${revRes.error}`);

        const roiRes = resolvedColumns.reported_roi ? parseOptionalNumber(raw[resolvedColumns.reported_roi], { min: 0 }) : { present: false, value: null };
        if (roiRes.error) rowErrors.push(`Invalid ROI: ${roiRes.error}`);

        if (rowErrors.length > 0) {
            invalidRecords.push({ rowNumber, reasons: rowErrors, raw });
            continue;
        }

        const externalCampaignId = rawExternalId || `${campaignName.toLowerCase()}::${platform.toLowerCase()}`;
        const dedupeKey = `${externalCampaignId}::${dateRes.value || 'no-date'}`;

        if (seenMetricKeys.has(dedupeKey)) {
            duplicateRecords.push({ rowNumber, key: dedupeKey, raw });
            continue;
        }
        seenMetricKeys.add(dedupeKey);

        if (!campaignMap.has(externalCampaignId)) {
            campaignMap.set(externalCampaignId, {
                externalCampaignId,
                name: campaignName,
                platform,
                budget: budgetRes.value,
                status,
                dataSource,
                datasetVersion,
            });
        }

        // Only create a daily_metrics record if a date AND at least one metric column exists
        const hasAnyMetric =
            impRes.present || clicksRes.present || spendRes.present || convRes.present || revRes.present || roiRes.present;

        if (dateRes.present && hasAnyMetric) {
            let reportedRoi = roiRes.present ? roiRes.value : null;
            if (
                reportedRoi === null &&
                revRes.present &&
                spendRes.present &&
                spendRes.value > 0 &&
                defaults.deriveRoiFromRevenueAndSpend !== false
            ) {
                reportedRoi = Math.round((revRes.value / spendRes.value) * 10000) / 10000;
            }

            metrics.push({
                externalCampaignId,
                date: dateRes.value,
                impressions: impRes.present ? impRes.value : 0,
                clicks: clicksRes.present ? clicksRes.value : 0,
                spend: spendRes.present ? spendRes.value : 0,
                conversions: convRes.present ? convRes.value : 0,
                revenue: revRes.present ? revRes.value : null,
                reportedRoi,
                dataSource,
                datasetVersion,
            });
        }

        validRows++;
    }

    return {
        valid: true,
        error: null,
        headers,
        columnTypes,
        resolvedColumns,
        missingFields,
        derivableFields,
        warnings,
        invalidRecords,
        duplicateRecords,
        campaigns: Array.from(campaignMap.values()),
        metrics,
        summary: {
            dataSource,
            datasetVersion,
            sourceFile,
            kaggleUrl,
            totalRows: rows.length,
            validRows,
            duplicateRows: duplicateRecords.length,
            invalidRows: invalidRecords.length,
        },
    };
}

function loadMappingFile(mappingPath) {
    if (!mappingPath) return {};
    const full = path.resolve(mappingPath);
    if (!fs.existsSync(full)) {
        throw new Error(`Mapping configuration file not found: ${full}`);
    }
    return JSON.parse(fs.readFileSync(full, 'utf8'));
}

/**
 * Imports validated campaigns & daily metrics into PostgreSQL without touching historical_demo or preview_tracking rows.
 */
async function importValidatedDataset(pool, report) {
    if (!report || !report.valid) {
        throw new Error(report?.error || 'Cannot import an invalid dataset report.');
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const campaignIdByExternal = new Map();

        for (const camp of report.campaigns) {
            const existing = await client.query(
                `SELECT id FROM campaigns WHERE data_source = $1 AND dataset_version = $2 AND external_campaign_id = $3 LIMIT 1;`,
                [camp.dataSource, camp.datasetVersion, camp.externalCampaignId]
            );

            if (existing.rows.length > 0) {
                const updated = await client.query(
                    `UPDATE campaigns SET name = $1, platform = $2, budget = $3, status = $4, imported_at = CURRENT_TIMESTAMP WHERE id = $5 RETURNING id;`,
                    [camp.name, camp.platform, camp.budget, camp.status, existing.rows[0].id]
                );
                campaignIdByExternal.set(camp.externalCampaignId, updated.rows[0].id);
            } else {
                const inserted = await client.query(
                    `INSERT INTO campaigns (name, platform, budget, status, data_source, dataset_version, external_campaign_id, imported_at)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
                     RETURNING id;`,
                    [
                        camp.name,
                        camp.platform,
                        camp.budget,
                        camp.status,
                        camp.dataSource,
                        camp.datasetVersion,
                        camp.externalCampaignId,
                    ]
                );
                campaignIdByExternal.set(camp.externalCampaignId, inserted.rows[0].id);
            }
        }

        let importedMetricsCount = 0;
        for (const m of report.metrics) {
            const campaignId = campaignIdByExternal.get(m.externalCampaignId);
            if (!campaignId) continue;

            await client.query(
                `INSERT INTO daily_metrics (campaign_id, date, impressions, clicks, spend, conversions, revenue, reported_roi, data_source, dataset_version, imported_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)
                 ON CONFLICT (campaign_id, date) DO UPDATE
                 SET impressions = EXCLUDED.impressions,
                     clicks = EXCLUDED.clicks,
                     spend = EXCLUDED.spend,
                     conversions = EXCLUDED.conversions,
                     revenue = EXCLUDED.revenue,
                     reported_roi = EXCLUDED.reported_roi,
                     data_source = EXCLUDED.data_source,
                     dataset_version = EXCLUDED.dataset_version,
                     imported_at = CURRENT_TIMESTAMP;`,
                [
                    campaignId,
                    m.date,
                    m.impressions,
                    m.clicks,
                    m.spend,
                    m.conversions,
                    m.revenue,
                    m.reportedRoi,
                    m.dataSource,
                    m.datasetVersion,
                ]
            );
            importedMetricsCount++;
        }

        await client.query(
            `INSERT INTO dataset_imports (data_source, dataset_version, source_file, kaggle_url, total_rows, valid_rows, duplicate_rows, invalid_rows, missing_fields_json, warnings_json)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
            [
                report.summary.dataSource,
                report.summary.datasetVersion,
                report.summary.sourceFile,
                report.summary.kaggleUrl,
                report.summary.totalRows,
                report.summary.validRows,
                report.summary.duplicateRows,
                report.summary.invalidRows,
                JSON.stringify(report.missingFields || []),
                JSON.stringify(report.warnings || []),
            ]
        );

        await client.query('COMMIT');
        return {
            importedCampaigns: campaignIdByExternal.size,
            importedMetrics: importedMetricsCount,
            summary: report.summary,
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    parseCsvText,
    normalizePlatform,
    normalizeStatus,
    validateAndNormalizeCsv,
    loadMappingFile,
    importValidatedDataset,
};
