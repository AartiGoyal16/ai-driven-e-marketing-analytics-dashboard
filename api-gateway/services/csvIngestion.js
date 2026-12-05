const fs = require('fs');
const path = require('path');

const PLATFORM_MAP = [
    { match: ['google', 'adwords', 'google_ads', 'google ads'], canonical: 'Google' },
    { match: ['meta', 'facebook', 'fb', 'facebook_ads', 'meta_ads'], canonical: 'Meta' },
    { match: ['instagram', 'insta', 'ig'], canonical: 'Instagram' },
    { match: ['linkedin'], canonical: 'LinkedIn' },
    { match: ['tiktok', 'tik_tok', 'tik tok'], canonical: 'TikTok' },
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
    if (
        cleaned === '' ||
        cleaned.toLowerCase() === 'null' ||
        cleaned.toLowerCase() === 'na' ||
        cleaned.toLowerCase() === 'n/a' ||
        cleaned.toLowerCase() === 'nan'
    ) {
        return { present: false, value: null };
    }
    // Strip currency symbols, thousand commas, and trailing %
    const normalized = cleaned.replace(/[$,%\s]/g, '');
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
            const numericClean = String(val).replace(/[$,%\s]/g, '');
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
    const lowerToOriginal = new Map(headers.map((h) => [h.toLowerCase(), h]));
    const configured = customMapping.columns || {};
    const defaults = customMapping.defaults || {};

    const defaultAliases = {
        external_campaign_id: ['external_campaign_id', 'campaign_id', 'campaign id', 'id', 'ad_id'],
        campaign_name: ['campaign_name', 'campaign name', 'name', 'campaign', 'ad_group'],
        campaign_type: ['campaign_type', 'campaign type', 'ad_type', 'format'],
        country: ['country', 'geography', 'region', 'location', 'market'],
        industry: ['industry', 'vertical', 'sector'],
        category: ['category', 'channel_category'],
        platform: ['platform', 'channel', 'channel_used', 'ad_platform', 'media_channel', 'source', 'network'],
        budget: ['budget', 'allocated_budget', 'campaign_budget', 'total_budget'],
        status: ['status', 'campaign_status', 'state'],
        date: ['date', 'c_date', 'metric_date', 'day', 'report_date', 'timestamp'],
        impressions: ['impressions', 'imps', 'impr'],
        clicks: ['clicks', 'link_clicks', 'total_clicks'],
        spend: ['spend', 'cost', 'ad_spend', 'amount_spent', 'marketing_spend', 'total_spend', 'mark_spent'],
        conversions: ['conversions', 'conv', 'purchases', 'leads', 'orders'],
        revenue: ['revenue', 'conversion_value', 'sales', 'total_revenue', 'purchase_value'],
        reported_roi: ['reported_roi', 'roi', 'roi_percentage', 'return_on_investment'],
        roas: ['roas', 'return_on_ad_spend'],
    };

    const resolved = {};
    const missingMappedColumns = [];

    for (const [internalField, aliases] of Object.entries(defaultAliases)) {
        const explicitCol = configured[internalField];
        if (typeof explicitCol === 'string' && explicitCol.trim() !== '') {
            const trimmed = explicitCol.trim();
            if (headerSet.has(trimmed)) {
                resolved[internalField] = trimmed;
            } else if (lowerToOriginal.has(trimmed.toLowerCase())) {
                resolved[internalField] = lowerToOriginal.get(trimmed.toLowerCase());
            } else {
                resolved[internalField] = null;
                missingMappedColumns.push(`${internalField} -> "${trimmed}"`);
            }
            continue;
        }
        // When explicitCol is null or omitted, match via case-insensitive aliases
        let matched = null;
        for (const alias of aliases) {
            if (headerSet.has(alias)) {
                matched = alias;
                break;
            }
            if (lowerToOriginal.has(alias.toLowerCase())) {
                matched = lowerToOriginal.get(alias.toLowerCase());
                break;
            }
        }
        resolved[internalField] = matched || null;
    }

    return { resolvedColumns: resolved, missingMappedColumns, defaults };
}

/**
 * Assesses whether the external CSV schema matches the 8 features + targets used by ml-engine.
 * Read-only assessment: never retrains or alters the active ML model.
 */
function assessMlFeatureCompatibility(headers, resolvedColumns, totalRows, defaults = {}) {
    const lowerCols = new Set(headers.map((h) => h.toLowerCase()));
    const hasCol = (aliases) => aliases.some((a) => lowerCols.has(a));

    // Spend must NEVER be counted as allocated campaign_budget for ML feature compatibility
    const expectedFeatures = {
        platform: Boolean(resolvedColumns.platform || defaults.derivePlatformFromCampaignName),
        budget: Boolean(resolvedColumns.budget),
        status: Boolean(resolvedColumns.status),
        campaign_duration: hasCol(['campaign_duration', 'duration', 'duration_days']),
        target_audience: hasCol(['target_audience', 'audience', 'segment']),
        campaign_objective: hasCol(['campaign_objective', 'objective', 'goal']),
        geography: Boolean(resolvedColumns.country) || hasCol(['geography', 'region', 'country', 'location']),
        seasonality: hasCol(['seasonality', 'quarter', 'season']),
    };

    const availableFeatures = Object.entries(expectedFeatures)
        .filter(([, present]) => present)
        .map(([name]) => name);
    const missingFeatures = Object.entries(expectedFeatures)
        .filter(([, present]) => !present)
        .map(([name]) => name);

    const hasRoiTarget = Boolean(
        resolvedColumns.reported_roi ||
        resolvedColumns.roas ||
        (resolvedColumns.revenue && resolvedColumns.spend)
    );
    const hasClicksTarget = Boolean(resolvedColumns.clicks);
    const hasConversionsTarget = Boolean(resolvedColumns.conversions);

    let status = 'not_suitable';
    if (totalRows >= 50 && expectedFeatures.platform && expectedFeatures.budget && hasRoiTarget) {
        status = missingFeatures.length === 0 ? 'compatible' : 'partially_compatible';
    } else if (totalRows >= 50 && expectedFeatures.platform && hasRoiTarget) {
        status = 'partially_compatible';
    }

    return {
        status,
        availableFeatures,
        missingFeatures,
        hasRoiTarget,
        hasClicksTarget,
        hasConversionsTarget,
        activeModelPreserved: true,
        summary:
            status === 'compatible'
                ? 'Compatible with active ML feature schema.'
                : status === 'partially_compatible'
                ? `Partially compatible (${availableFeatures.length}/8 ML features present; missing: ${missingFeatures.join(', ')}). Active synthetic ML model preserved.`
                : 'Insufficient core ML features/targets for ROI retraining. Active synthetic ML model preserved.',
    };
}

/**
 * Validates and normalizes a CSV dataset in memory without fabricating missing performance metrics.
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
            mlCompatibility: assessMlFeatureCompatibility([], {}, 0),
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
        'roas',
    ];
    const missingFields = trackedFields.filter((f) => !resolvedColumns[f]);

    const allowSpendProxy =
        defaults.allowSpendAsBudgetProxy === true || defaults.deriveBudgetFromSpendIfMissing === true;
    const allowSyntheticCampaignGrouping = defaults.allowSyntheticCampaignGrouping === true;
    const derivePlatformFromCampaignName = defaults.derivePlatformFromCampaignName === true;

    const derivableFields = [];
    if (!resolvedColumns.roas && resolvedColumns.revenue && resolvedColumns.spend) {
        derivableFields.push('roas (derivable as revenue / spend when spend > 0)');
    }
    if (
        !resolvedColumns.reported_roi &&
        resolvedColumns.revenue &&
        resolvedColumns.spend &&
        defaults.deriveRoiFromRevenueAndSpend !== false
    ) {
        derivableFields.push('roi (derivable as ((revenue - spend) / spend) * 100 when spend > 0)');
    }
    if (!resolvedColumns.budget && resolvedColumns.spend && allowSpendProxy) {
        derivableFields.push('budget (using spend as allocated cost proxy because budget column is absent)');
    }

    const warnings = [];
    if (missingMappedColumns.length > 0) {
        warnings.push(`Configured column mappings not found in CSV headers: ${missingMappedColumns.join(', ')}`);
    }
    if (missingFields.length > 0) {
        warnings.push(`Optional or target columns absent in CSV (will NOT be fabricated): ${missingFields.join(', ')}`);
    }
    if (!resolvedColumns.budget && resolvedColumns.spend && !allowSpendProxy) {
        warnings.push('Source provides ad spend without an allocated budget column; budget is kept unavailable rather than substituting spend.');
    }

    const structuralGaps = [];
    const canDerivePlatform = derivePlatformFromCampaignName && Boolean(resolvedColumns.campaign_name);
    if (!resolvedColumns.platform && !canDerivePlatform) {
        structuralGaps.push('platform');
    }
    if (!resolvedColumns.campaign_name && !resolvedColumns.external_campaign_id && !allowSyntheticCampaignGrouping) {
        structuralGaps.push('campaign_name (or external_campaign_id)');
    }
    if (!resolvedColumns.budget && !resolvedColumns.spend) {
        structuralGaps.push('budget');
    }

    const mlCompatibility = assessMlFeatureCompatibility(headers, resolvedColumns, rows.length, defaults);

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
            mlCompatibility,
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
    const campaignDimSets = new Map();
    const metrics = [];
    let validRows = 0;

    for (const { rowNumber, raw } of rows) {
        const rowErrors = [];

        const rawCampaignName = resolvedColumns.campaign_name ? raw[resolvedColumns.campaign_name] : '';
        const rawExternalId = resolvedColumns.external_campaign_id ? raw[resolvedColumns.external_campaign_id] : '';
        const campaignTypeVal = resolvedColumns.campaign_type ? String(raw[resolvedColumns.campaign_type] || '').trim() : null;
        const countryVal = resolvedColumns.country ? String(raw[resolvedColumns.country] || '').trim() : null;
        const industryVal = resolvedColumns.industry ? String(raw[resolvedColumns.industry] || '').trim() : null;

        let platform = null;
        if (resolvedColumns.platform) {
            const rawPlatform = raw[resolvedColumns.platform];
            platform = normalizePlatform(rawPlatform);
            if (!platform) {
                rowErrors.push(`Unsupported or missing platform "${rawPlatform || ''}"`);
            }
        } else if (derivePlatformFromCampaignName) {
            // Only extract platform if supported by actual source campaign_name tokens; never invent one
            platform = normalizePlatform(rawCampaignName) || 'Unavailable';
        }

        const isAggregateGroup = !rawExternalId && !rawCampaignName && allowSyntheticCampaignGrouping;
        const campaignName =
            rawCampaignName ||
            (rawExternalId ? `Campaign ${rawExternalId}` : '') ||
            (isAggregateGroup && platform
                ? campaignTypeVal
                    ? `${platform} — ${campaignTypeVal} (Aggregate)`
                    : `${platform} Performance Group (Aggregate)`
                : '');
        if (!campaignName) {
            rowErrors.push('Missing campaign name/ID');
        }

        let budgetRes = { present: false, value: null };
        if (resolvedColumns.budget) {
            budgetRes = parseOptionalNumber(raw[resolvedColumns.budget], { min: 0.01 });
            if (!budgetRes.present) {
                rowErrors.push('Missing budget');
            } else if (budgetRes.error) {
                rowErrors.push(`Invalid budget: ${budgetRes.error}`);
            }
        } else if (allowSpendProxy && resolvedColumns.spend) {
            budgetRes = parseOptionalNumber(raw[resolvedColumns.spend], { min: 0 });
            if (!budgetRes.present) {
                rowErrors.push('Missing spend');
            } else if (budgetRes.error) {
                rowErrors.push(`Invalid spend: ${budgetRes.error}`);
            }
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
        if (spendRes.error) {
            rowErrors.push(`Invalid spend: ${spendRes.error}`);
        } else if (!resolvedColumns.budget && resolvedColumns.spend && !spendRes.present) {
            rowErrors.push('Missing spend');
        }

        const convRes = resolvedColumns.conversions ? parseOptionalNumber(raw[resolvedColumns.conversions], { integer: true, min: 0 }) : { present: false, value: null };
        if (convRes.error) rowErrors.push(`Invalid conversions: ${convRes.error}`);

        const revRes = resolvedColumns.revenue ? parseOptionalNumber(raw[resolvedColumns.revenue], { min: 0 }) : { present: false, value: null };
        if (revRes.error) rowErrors.push(`Invalid revenue: ${revRes.error}`);

        const roiRes = resolvedColumns.reported_roi ? parseOptionalNumber(raw[resolvedColumns.reported_roi], { min: -Infinity }) : { present: false, value: null };
        if (roiRes.error) rowErrors.push(`Invalid ROI: ${roiRes.error}`);

        const roasRes = resolvedColumns.roas ? parseOptionalNumber(raw[resolvedColumns.roas], { min: 0 }) : { present: false, value: null };
        if (roasRes.error) rowErrors.push(`Invalid ROAS: ${roasRes.error}`);

        if (rowErrors.length > 0) {
            invalidRecords.push({ rowNumber, reasons: rowErrors, raw });
            continue;
        }

        const platKey = (platform || 'unknown').toLowerCase();
        const groupKey = rawExternalId
            ? rawExternalId
            : isAggregateGroup
            ? `agg::${platKey}::${(campaignTypeVal || 'all').toLowerCase()}`
            : `${campaignName.toLowerCase()}::${platKey}`;

        // Do not invent fake campaign IDs for un-keyed aggregate rows
        const externalCampaignId = rawExternalId || null;

        // When true campaign_id exists, dedupe by (campaign_id, platform, date).
        // When observation rows lack campaign_id, preserve distinct country/industry/metric tuples and only dedupe exact duplicate observations.
        const strictDedupeKey = rawExternalId
            ? dateRes.present
                ? `${rawExternalId}::${platKey}::${dateRes.value}`
                : `${rawExternalId}::${platKey}`
            : [
                  groupKey,
                  dateRes.value || `row-${rowNumber}`,
                  (countryVal || '').toLowerCase(),
                  (industryVal || '').toLowerCase(),
                  impRes.value ?? '',
                  clicksRes.value ?? '',
                  spendRes.value ?? '',
                  convRes.value ?? '',
                  revRes.value ?? '',
              ].join('::');

        if (seenMetricKeys.has(strictDedupeKey)) {
            duplicateRecords.push({ rowNumber, key: strictDedupeKey, raw });
            continue;
        }
        seenMetricKeys.add(strictDedupeKey);

        if (!campaignMap.has(groupKey)) {
            campaignDimSets.set(groupKey, {
                countries: new Set(countryVal ? [countryVal] : []),
                industries: new Set(industryVal ? [industryVal] : []),
            });
            campaignMap.set(groupKey, {
                id: groupKey,
                externalCampaignId,
                name: campaignName,
                platform,
                budget: budgetRes.present ? budgetRes.value : null,
                spend: spendRes.present ? spendRes.value : 0,
                status,
                recordType: isAggregateGroup ? 'aggregate' : 'campaign',
                isAggregate: isAggregateGroup,
                campaignType: campaignTypeVal || null,
                country: countryVal || null,
                industry: industryVal || null,
                dataSource,
                datasetVersion,
                created_at: dateRes.present ? `${dateRes.value}T00:00:00.000Z` : new Date().toISOString(),
            });
        } else {
            const existingCamp = campaignMap.get(groupKey);
            if (spendRes.present) {
                existingCamp.spend = Math.round(((existingCamp.spend || 0) + spendRes.value) * 100) / 100;
            }
            if (!resolvedColumns.budget && allowSpendProxy && spendRes.present) {
                existingCamp.budget = Math.round(((existingCamp.budget || 0) + spendRes.value) * 100) / 100;
            }
            const dimSets = campaignDimSets.get(groupKey);
            if (countryVal) dimSets.countries.add(countryVal);
            if (industryVal) dimSets.industries.add(industryVal);
            if (dimSets.countries.size > 1) {
                existingCamp.country = `Multi-Country (${dimSets.countries.size})`;
            }
            if (dimSets.industries.size > 1) {
                existingCamp.industry = `Multi-Industry (${dimSets.industries.size})`;
            }
        }

        const hasAnyMetric =
            impRes.present ||
            clicksRes.present ||
            spendRes.present ||
            convRes.present ||
            revRes.present ||
            roiRes.present ||
            roasRes.present;

        if (hasAnyMetric) {
            const effectiveSpend = spendRes.present ? spendRes.value : 0;
            let roas = roasRes.present ? roasRes.value : null;
            if (roas === null && revRes.present && effectiveSpend > 0) {
                roas = Math.round((revRes.value / effectiveSpend) * 10000) / 10000;
            }

            // Preserve source-reported ROI strictly as observed in reported_roi; never overwrite with ROAS
            const reportedRoi = roiRes.present ? roiRes.value : null;

            if (dateRes.present || allowSyntheticCampaignGrouping) {
                metrics.push({
                    id: `${groupKey}::${dateRes.value || rowNumber}::${rowNumber}`,
                    campaign_id: groupKey,
                    externalCampaignId,
                    platform,
                    campaignType: campaignTypeVal || null,
                    country: countryVal || null,
                    industry: industryVal || null,
                    date: dateRes.present ? dateRes.value : new Date().toISOString().slice(0, 10),
                    impressions: impRes.present ? impRes.value : 0,
                    clicks: clicksRes.present ? clicksRes.value : 0,
                    spend: effectiveSpend,
                    conversions: convRes.present ? convRes.value : 0,
                    revenue: revRes.present ? revRes.value : null,
                    reportedRoi,
                    roas,
                    dataSource,
                    datasetVersion,
                });
            }
        }

        validRows++;
    }

    if (derivePlatformFromCampaignName && metrics.some((m) => m.platform === 'Unavailable')) {
        warnings.push('One or more campaigns (e.g. banner_partner) lack an explicit platform token; marked platform as Unavailable instead of inventing.');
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
        mlCompatibility,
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

/**
 * Builds in-memory platform comparisons & filtered analytics directly from a normalized dataset bundle
 * without writing anything to PostgreSQL.
 */
function buildPlatformComparisonsFromNormalized(campaigns = [], metrics = []) {
    const campByPlatform = new Map();
    for (const c of campaigns) {
        const key = c.platform || 'Unavailable';
        if (!campByPlatform.has(key)) {
            campByPlatform.set(key, { platform: key, totalBudget: 0, hasBudget: false });
        }
        if (c.budget !== null && c.budget !== undefined) {
            const agg = campByPlatform.get(key);
            agg.totalBudget += Number(c.budget);
            agg.hasBudget = true;
        }
    }

    const metricsByPlatform = new Map();
    for (const m of metrics) {
        const key = m.platform || 'Unavailable';
        if (!metricsByPlatform.has(key)) {
            metricsByPlatform.set(key, {
                totalSpend: 0,
                totalImpressions: 0,
                totalClicks: 0,
                totalConversions: 0,
                totalRevenue: 0,
                metricRowCount: 0,
                hasImpressions: false,
                hasClicks: false,
                hasSpend: false,
                hasConversions: false,
                revenueRowCount: 0,
                revenueCoveredSpend: 0,
                reportedRoiCount: 0,
            });
        }
        const agg = metricsByPlatform.get(key);
        const rowSpend = Number(m.spend || 0);
        agg.metricRowCount += 1;
        agg.totalSpend += rowSpend;
        if (m.spend !== null && m.spend !== undefined) agg.hasSpend = true;
        if (m.impressions !== null && m.impressions !== undefined) {
            agg.totalImpressions += Number(m.impressions);
            agg.hasImpressions = true;
        }
        if (m.clicks !== null && m.clicks !== undefined) {
            agg.totalClicks += Number(m.clicks);
            agg.hasClicks = true;
        }
        if (m.conversions !== null && m.conversions !== undefined) {
            agg.totalConversions += Number(m.conversions);
            agg.hasConversions = true;
        }
        if (m.revenue !== null && m.revenue !== undefined) {
            agg.totalRevenue += Number(m.revenue);
            agg.revenueRowCount += 1;
            agg.revenueCoveredSpend += rowSpend;
        }
        if (m.reportedRoi !== null && m.reportedRoi !== undefined) {
            agg.reportedRoiCount += 1;
        }
    }

    const allPlatforms = new Set([...campByPlatform.keys(), ...metricsByPlatform.keys()]);
    const comparisons = [];

    for (const plat of allPlatforms) {
        const cb = campByPlatform.get(plat) || { totalBudget: 0, hasBudget: false };
        const ma = metricsByPlatform.get(plat) || {
            totalSpend: 0,
            totalImpressions: 0,
            totalClicks: 0,
            totalConversions: 0,
            totalRevenue: 0,
            metricRowCount: 0,
            hasImpressions: false,
            hasClicks: false,
            hasSpend: false,
            hasConversions: false,
            revenueRowCount: 0,
            revenueCoveredSpend: 0,
            reportedRoiCount: 0,
        };

        const avgCtr =
            ma.hasImpressions && ma.totalImpressions > 0 && ma.hasClicks
                ? Math.round((ma.totalClicks / ma.totalImpressions) * 10000) / 100
                : null;
        const avgCpc =
            ma.hasClicks && ma.totalClicks > 0 && ma.hasSpend
                ? Math.round((ma.totalSpend / ma.totalClicks) * 100) / 100
                : null;
        const conversionRate =
            ma.hasClicks && ma.totalClicks > 0 && ma.hasConversions
                ? Math.round((ma.totalConversions / ma.totalClicks) * 10000) / 100
                : null;
        const cpa =
            ma.hasConversions && ma.totalConversions > 0 && ma.hasSpend
                ? Math.round((ma.totalSpend / ma.totalConversions) * 100) / 100
                : null;

        let revenueCoverage = 'none';
        if (ma.metricRowCount > 0 && ma.revenueRowCount === ma.metricRowCount) {
            revenueCoverage = 'complete';
        } else if (ma.revenueRowCount > 0) {
            revenueCoverage = 'partial';
        }

        let roas = null;
        let roi = null;
        let roiSource = 'unavailable';

        if (revenueCoverage === 'complete') {
            if (ma.totalSpend > 0) {
                roas = Math.round((ma.totalRevenue / ma.totalSpend) * 100) / 100;
                roi = Math.round(((ma.totalRevenue - ma.totalSpend) / ma.totalSpend) * 10000) / 100;
                roiSource = 'reported_revenue';
            } else {
                roiSource = 'zero_spend';
            }
        } else if (revenueCoverage === 'partial') {
            roiSource = 'partial_revenue';
        } else if (ma.reportedRoiCount > 0) {
            // Do not fabricate ROAS or compute an unweighted average from reported_roi
            roiSource = 'reported_roi_unaggregated';
        }

        comparisons.push({
            platform: plat,
            totalBudget: cb.hasBudget ? Math.round(cb.totalBudget * 100) / 100 : null,
            totalSpend: Math.round(ma.totalSpend * 100) / 100,
            totalImpressions: ma.totalImpressions,
            totalClicks: ma.totalClicks,
            totalConversions: ma.totalConversions,
            totalRevenue: ma.revenueRowCount > 0 ? Math.round(ma.totalRevenue * 100) / 100 : null,
            metricRowCount: ma.metricRowCount,
            revenueRowCount: ma.revenueRowCount,
            revenueCoveredSpend: Math.round(ma.revenueCoveredSpend * 100) / 100,
            revenueCoverage,
            avgCtr,
            avgCpc,
            conversionRate,
            cpa,
            roas,
            roi,
            avgRoi: null,
            roiSource,
        });
    }

    return comparisons.sort((a, b) => b.totalSpend - a.totalSpend);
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
 * Optional CLI-only PostgreSQL importer (NOT used by the direct on-demand Kaggle provider).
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
    buildPlatformComparisonsFromNormalized,
    assessMlFeatureCompatibility,
    loadMappingFile,
    importValidatedDataset,
};
