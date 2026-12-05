const crypto = require('crypto');
const { safeGet, safeSet, invalidatePattern } = require('../config/redis');
const {
    getRegisteredDataset,
    listRegisteredDatasets,
    buildKaggleApiDownloadUrl,
    buildKaggleApiMetadataUrl,
} = require('../config/kaggleRegistry');
const { extractCsvTextFromZipBuffer } = require('./zipExtractor');
const {
    validateAndNormalizeCsv,
    buildPlatformComparisonsFromNormalized,
} = require('./csvIngestion');
const { resolveDateFilterBounds } = require('../models/campaignModel');

const DEFAULT_MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
const DEFAULT_MAX_DECOMPRESSED_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
const DEFAULT_MAX_TOTAL_ARCHIVE_BYTES = 150 * 1024 * 1024; // 150 MB

const getByteLimit = (envName, fallback) => {
    const raw = parseInt(process.env[envName] || '', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : fallback;
};

class KaggleSourceUnavailableError extends Error {
    constructor(message, code = 'KAGGLE_SOURCE_UNAVAILABLE', details = {}) {
        super(message);
        this.name = 'KaggleSourceUnavailableError';
        this.code = code;
        this.details = details;
    }
}

// Short-lived in-memory TTL stores (only used within active TTL when Redis is offline; never serve expired data)
const memoryDatasetCache = new Map();
const memoryActiveVersions = new Map();
const memoryQueryCache = new Map();

const getDatasetTtlSeconds = () => {
    const raw = parseInt(process.env.KAGGLE_CACHE_TTL_SECONDS || '1800', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 1800;
};

const getQueryTtlSeconds = () => {
    const raw = parseInt(process.env.KAGGLE_QUERY_CACHE_TTL_SECONDS || '900', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 900;
};

const getFetchTimeoutMs = () => {
    const raw = parseInt(process.env.KAGGLE_FETCH_TIMEOUT_MS || '15000', 10);
    return Number.isFinite(raw) && raw >= 1000 ? raw : 15000;
};

function getKaggleAuthHeader() {
    const apiToken = (process.env.KAGGLE_API_TOKEN || '').trim();
    if (apiToken) {
        return `Bearer ${apiToken}`;
    }
    const username = (process.env.KAGGLE_USERNAME || '').trim();
    const key = (process.env.KAGGLE_KEY || '').trim();
    if (username && key) {
        const encoded = Buffer.from(`${username}:${key}`, 'utf8').toString('base64');
        return `Basic ${encoded}`;
    }
    return null;
}

function isZipPayload(buffer) {
    return (
        Buffer.isBuffer(buffer) &&
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04
    );
}

function makeFilterHash(params) {
    return crypto
        .createHash('sha1')
        .update(JSON.stringify(params || {}))
        .digest('hex')
        .slice(0, 12);
}

async function resolveRemoteVersion(dataset, authHeader, fetchFn) {
    try {
        const metaUrl = buildKaggleApiMetadataUrl(dataset.ownerSlug);
        const res = await fetchFn(metaUrl, {
            method: 'GET',
            headers: {
                Authorization: authHeader,
                Accept: 'application/json',
            },
            signal: AbortSignal.timeout(Math.min(5000, getFetchTimeoutMs())),
        });
        if (!res.ok) return dataset.defaultVersion;
        const meta = await res.json();
        const ver = meta.currentVersionNumber ?? meta.versionNumber;
        if (ver !== undefined && ver !== null) {
            return `v${ver}`;
        }
        if (meta.lastUpdated) {
            return `v-${String(meta.lastUpdated).slice(0, 10)}`;
        }
    } catch {
        // Metadata check is best-effort; fallback to registry defaultVersion
    }
    return dataset.defaultVersion;
}

async function readCachedBundle(datasetId, version) {
    const activeVersionKey = `kaggle:active_version:${datasetId}`;
    let resolvedVersion = version || (await safeGet(activeVersionKey)) || null;
    if (!resolvedVersion) {
        const memVer = memoryActiveVersions.get(datasetId);
        if (memVer) {
            if (Date.now() < memVer.expiresAtMs) {
                resolvedVersion = memVer.version;
            } else {
                memoryActiveVersions.delete(datasetId);
            }
        }
    }

    if (resolvedVersion) {
        const cacheKey = `kaggle:dataset:${datasetId}:${resolvedVersion}`;
        const raw = await safeGet(cacheKey);
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                if (!parsed.expiresAt || Date.now() < new Date(parsed.expiresAt).getTime()) {
                    return {
                        ...parsed,
                        cacheStatus: {
                            ...parsed.cacheStatus,
                            freshness: 'cached',
                            cacheHit: true,
                            cacheLayer: 'redis',
                        },
                    };
                }
            } catch {
                // Ignore corrupt cache payload
            }
        }

        const memEntry = memoryDatasetCache.get(cacheKey);
        if (memEntry) {
            if (Date.now() < memEntry.expiresAtMs) {
                return {
                    ...memEntry.bundle,
                    cacheStatus: {
                        ...memEntry.bundle.cacheStatus,
                        freshness: 'cached',
                        cacheHit: true,
                        cacheLayer: 'memory',
                    },
                };
            }
            memoryDatasetCache.delete(cacheKey);
        }
    }

    return null;
}

async function writeCachedBundle(datasetId, version, bundle, ttlSeconds) {
    const cacheKey = `kaggle:dataset:${datasetId}:${version}`;
    const activeVersionKey = `kaggle:active_version:${datasetId}`;
    const expiresAtMs = Date.now() + ttlSeconds * 1000;

    memoryDatasetCache.set(cacheKey, { bundle, expiresAtMs });
    memoryActiveVersions.set(datasetId, { version, expiresAtMs });
    await safeSet(activeVersionKey, ttlSeconds, version);
    await safeSet(cacheKey, ttlSeconds, JSON.stringify(bundle));
}

async function readQueryCache(queryKey) {
    const redisVal = await safeGet(queryKey);
    if (redisVal) {
        try {
            return JSON.parse(redisVal);
        } catch {
            return null;
        }
    }
    const mem = memoryQueryCache.get(queryKey);
    if (mem) {
        if (Date.now() < mem.expiresAtMs) {
            return mem.data;
        }
        memoryQueryCache.delete(queryKey);
    }
    return null;
}

async function writeQueryCache(queryKey, data) {
    const ttlSeconds = getQueryTtlSeconds();
    memoryQueryCache.set(queryKey, { data, expiresAtMs: Date.now() + ttlSeconds * 1000 });
    await safeSet(queryKey, ttlSeconds, JSON.stringify(data));
}

async function invalidateKaggleDatasetCache(datasetId) {
    const dataset = getRegisteredDataset(datasetId);
    if (!dataset) {
        throw new KaggleSourceUnavailableError(
            `Unknown Kaggle dataset identifier '${datasetId}'.`,
            'INVALID_DATASET_ID'
        );
    }

    memoryActiveVersions.delete(datasetId);
    for (const key of Array.from(memoryDatasetCache.keys())) {
        if (key.startsWith(`kaggle:dataset:${datasetId}:`)) {
            memoryDatasetCache.delete(key);
        }
    }
    for (const key of Array.from(memoryQueryCache.keys())) {
        if (key.startsWith(`kaggle:query:${datasetId}:`)) {
            memoryQueryCache.delete(key);
        }
    }

    await invalidatePattern(`kaggle:dataset:${datasetId}:*`);
    await invalidatePattern(`kaggle:query:${datasetId}:*`);
    await invalidatePattern(`kaggle:active_version:${datasetId}`);

    return { invalidated: true, datasetId };
}

/**
 * Fetches, extracts, validates, normalizes, and caches a backend-registered Kaggle dataset on demand.
 * Never persists raw CSVs to disk or copies full Kaggle tables into PostgreSQL.
 */
async function getOrFetchKaggleDataset(datasetId, options = {}) {
    const {
        forceRefresh = false,
        fetchFn = global.fetch,
    } = options;

    const dataset = getRegisteredDataset(datasetId);
    if (!dataset) {
        throw new KaggleSourceUnavailableError(
            `Dataset '${datasetId}' is not in the backend Kaggle registry.`,
            'INVALID_DATASET_ID',
            { datasetId }
        );
    }

    if (!forceRefresh) {
        const cached = await readCachedBundle(dataset.id, null);
        if (cached) {
            return cached;
        }
    } else {
        await invalidateKaggleDatasetCache(dataset.id);
    }

    const authHeader = getKaggleAuthHeader();
    if (!authHeader) {
        throw new KaggleSourceUnavailableError(
            `Kaggle credentials are not configured on the backend for '${dataset.name}'. Set KAGGLE_USERNAME and KAGGLE_KEY (or KAGGLE_API_TOKEN) in api-gateway/.env.`,
            'KAGGLE_CREDENTIALS_MISSING',
            { datasetId: dataset.id, datasetName: dataset.name }
        );
    }

    if (typeof fetchFn !== 'function') {
        throw new KaggleSourceUnavailableError(
            'HTTP fetch runtime is unavailable in this environment.',
            'KAGGLE_FETCH_UNAVAILABLE',
            { datasetId: dataset.id }
        );
    }

    const datasetVersion = await resolveRemoteVersion(dataset, authHeader, fetchFn);
    const downloadUrl = buildKaggleApiDownloadUrl(dataset.ownerSlug);

    let response;
    try {
        response = await fetchFn(downloadUrl, {
            method: 'GET',
            headers: {
                Authorization: authHeader,
                Accept: 'application/zip, text/csv, application/octet-stream',
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(getFetchTimeoutMs()),
        });
    } catch (networkErr) {
        throw new KaggleSourceUnavailableError(
            `Unable to reach Kaggle API for '${dataset.name}': ${networkErr.message}`,
            'KAGGLE_NETWORK_ERROR',
            { datasetId: dataset.id }
        );
    }

    if (!response.ok) {
        const statusCode = response.status;
        let reason = `Kaggle API returned HTTP ${statusCode}`;
        if (statusCode === 401 || statusCode === 403) {
            reason = `Kaggle API authentication failed (HTTP ${statusCode}). Check backend KAGGLE_USERNAME / KAGGLE_KEY.`;
        } else if (statusCode === 404) {
            reason = `Kaggle dataset '${dataset.ownerSlug}' was not found (HTTP 404).`;
        } else if (statusCode === 429) {
            reason = 'Kaggle API rate limit exceeded (HTTP 429). Try again shortly.';
        }
        throw new KaggleSourceUnavailableError(reason, 'KAGGLE_HTTP_ERROR', {
            datasetId: dataset.id,
            httpStatus: statusCode,
        });
    }

    const maxDownloadBytes = getByteLimit('KAGGLE_MAX_DOWNLOAD_BYTES', DEFAULT_MAX_DOWNLOAD_BYTES);
    const maxDecompressedFileBytes = getByteLimit(
        'KAGGLE_MAX_DECOMPRESSED_FILE_BYTES',
        DEFAULT_MAX_DECOMPRESSED_FILE_BYTES
    );
    const maxTotalArchiveBytes = getByteLimit(
        'KAGGLE_MAX_TOTAL_ARCHIVE_BYTES',
        DEFAULT_MAX_TOTAL_ARCHIVE_BYTES
    );

    const contentLengthHeader = response.headers?.get?.('content-length');
    if (contentLengthHeader) {
        const declaredBytes = parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declaredBytes) && declaredBytes > maxDownloadBytes) {
            throw new KaggleSourceUnavailableError(
                `Kaggle download size (${declaredBytes} bytes) exceeds configured limit (${maxDownloadBytes} bytes).`,
                'KAGGLE_DOWNLOAD_TOO_LARGE',
                { datasetId: dataset.id, declaredBytes, maxDownloadBytes }
            );
        }
    }

    let rawBuffer;
    try {
        if (response.body && typeof response.body.getReader === 'function') {
            const reader = response.body.getReader();
            const chunks = [];
            let receivedBytes = 0;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunkBuf = Buffer.from(value);
                receivedBytes += chunkBuf.length;
                if (receivedBytes > maxDownloadBytes) {
                    await reader.cancel?.().catch(() => {});
                    throw new KaggleSourceUnavailableError(
                        `Kaggle download stream exceeded configured limit (${maxDownloadBytes} bytes).`,
                        'KAGGLE_DOWNLOAD_TOO_LARGE',
                        { datasetId: dataset.id, receivedBytes, maxDownloadBytes }
                    );
                }
                chunks.push(chunkBuf);
            }
            rawBuffer = Buffer.concat(chunks, receivedBytes);
        } else {
            const arrBuf = await response.arrayBuffer();
            if (arrBuf.byteLength > maxDownloadBytes) {
                throw new KaggleSourceUnavailableError(
                    `Kaggle download payload (${arrBuf.byteLength} bytes) exceeds configured limit (${maxDownloadBytes} bytes).`,
                    'KAGGLE_DOWNLOAD_TOO_LARGE',
                    { datasetId: dataset.id, receivedBytes: arrBuf.byteLength, maxDownloadBytes }
                );
            }
            rawBuffer = Buffer.from(arrBuf);
        }
    } catch (downloadErr) {
        if (downloadErr instanceof KaggleSourceUnavailableError) throw downloadErr;
        throw new KaggleSourceUnavailableError(
            `Failed while streaming Kaggle dataset '${dataset.name}': ${downloadErr.message}`,
            'KAGGLE_NETWORK_ERROR',
            { datasetId: dataset.id }
        );
    }

    let csvText;
    let sourceFileName = dataset.preferredFile || `${dataset.id}.csv`;
    let availableFiles = [];

    try {
        if (isZipPayload(rawBuffer)) {
            const extracted = extractCsvTextFromZipBuffer(rawBuffer, dataset.preferredFile, {
                maxFileBytes: maxDecompressedFileBytes,
                maxTotalArchiveBytes,
            });
            csvText = extracted.csvText;
            sourceFileName = extracted.fileName;
            availableFiles = extracted.availableFiles;
        } else {
            if (rawBuffer.length > maxDecompressedFileBytes) {
                throw new Error(
                    `CSV payload (${rawBuffer.length} bytes) exceeds maximum decompressed file limit (${maxDecompressedFileBytes} bytes).`
                );
            }
            csvText = rawBuffer.toString('utf8');
            availableFiles = [sourceFileName];
        }
    } catch (extractErr) {
        rawBuffer = null;
        throw new KaggleSourceUnavailableError(
            `Failed to extract CSV from Kaggle response for '${dataset.name}': ${extractErr.message}`,
            'KAGGLE_PARSE_ERROR',
            { datasetId: dataset.id }
        );
    } finally {
        // Release raw download buffer immediately after extraction
        rawBuffer = null;
    }

    const mappingWithDefaults = {
        ...dataset.columnMapping,
        defaults: {
            allowSpendAsBudgetProxy: false,
            allowSyntheticCampaignGrouping: false,
            ...(dataset.columnMapping?.defaults || {}),
        },
    };

    const normalized = validateAndNormalizeCsv(csvText, {
        mapping: mappingWithDefaults,
        dataSource: 'kaggle_import',
        datasetVersion: `${dataset.id}-${datasetVersion}`,
        sourceFile: sourceFileName,
        kaggleUrl: dataset.kagglePageUrl,
    });

    // Clear large CSV string reference once parsed
    csvText = null;

    if (!normalized.valid) {
        throw new KaggleSourceUnavailableError(
            `Kaggle dataset '${dataset.name}' failed schema validation: ${normalized.error}`,
            'KAGGLE_SCHEMA_INVALID',
            {
                datasetId: dataset.id,
                missingFields: normalized.missingFields,
                warnings: normalized.warnings,
            }
        );
    }

    const ttlSeconds = getDatasetTtlSeconds();
    const fetchedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const platformComparisons = buildPlatformComparisonsFromNormalized(
        normalized.campaigns,
        normalized.metrics
    );

    const sortedDates = normalized.metrics.map((m) => m.date).filter(Boolean).sort();
    const minDate = sortedDates.length > 0 ? sortedDates[0] : null;
    const maxDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

    const bundle = {
        datasetId: dataset.id,
        datasetName: dataset.name,
        ownerSlug: dataset.ownerSlug,
        kagglePageUrl: dataset.kagglePageUrl,
        datasetVersion: `${dataset.id}-${datasetVersion}`,
        sourceFile: sourceFileName,
        availableFiles,
        minDate,
        maxDate,
        campaigns: normalized.campaigns,
        metrics: normalized.metrics,
        platformComparisons,
        missingFields: normalized.missingFields,
        derivableFields: normalized.derivableFields,
        warnings: normalized.warnings,
        mlCompatibility: normalized.mlCompatibility,
        validationSummary: normalized.summary,
        cacheStatus: {
            freshness: 'live',
            cacheHit: false,
            cacheLayer: 'live_fetch',
            fetchedAt,
            expiresAt,
            ttlSeconds,
        },
    };

    await writeCachedBundle(dataset.id, bundle.datasetVersion, bundle, ttlSeconds);
    return bundle;
}

function filterMetricsByDateRange(metrics, { campaignId, startDate, endDate, range } = {}) {
    const bounds = resolveDateFilterBounds({ range, startDate, endDate });
    let filtered = metrics;

    if (campaignId) {
        filtered = filtered.filter((m) => String(m.campaign_id) === String(campaignId));
    }

    if (bounds.startDate) {
        filtered = filtered.filter((m) => m.date >= bounds.startDate);
    }
    if (bounds.endDate) {
        filtered = filtered.filter((m) => m.date <= bounds.endDate);
    }

    return [...filtered].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

async function queryKaggleCampaigns(datasetId, filters = {}, options = {}) {
    const bundle = await getOrFetchKaggleDataset(datasetId, options);
    const { search = '', platform = 'All', status = 'All' } = filters;
    const queryKey = `kaggle:query:${bundle.datasetId}:${bundle.datasetVersion}:campaigns:${makeFilterHash({ search, platform, status })}`;

    const cached = await readQueryCache(queryKey);
    if (cached) return cached;

    const result = bundle.campaigns.filter((c) => {
        const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase());
        const matchPlat = !platform || platform === 'All' || c.platform.toLowerCase() === platform.toLowerCase();
        const matchStatus = !status || status === 'All' || c.status.toLowerCase() === status.toLowerCase();
        return matchSearch && matchPlat && matchStatus;
    });

    await writeQueryCache(queryKey, result);
    return result;
}

async function queryKaggleDailyMetrics(datasetId, filters = {}, options = {}) {
    const { campaignId, startDate, endDate, range } = filters;
    // Validate bounds upfront before hitting cache or upstream fetch
    resolveDateFilterBounds({ range, startDate, endDate });

    const bundle = await getOrFetchKaggleDataset(datasetId, options);
    const queryKey = `kaggle:query:${bundle.datasetId}:${bundle.datasetVersion}:metrics:${makeFilterHash({
        campaignId,
        startDate,
        endDate,
        range,
    })}`;

    const cached = await readQueryCache(queryKey);
    if (cached) return cached;

    const result = filterMetricsByDateRange(bundle.metrics, { campaignId, startDate, endDate, range });
    await writeQueryCache(queryKey, result);
    return result;
}

async function queryKagglePlatformComparison(datasetId, { range = 'all', startDate, endDate } = {}, options = {}) {
    resolveDateFilterBounds({ range, startDate, endDate });

    const bundle = await getOrFetchKaggleDataset(datasetId, options);
    const queryKey = `kaggle:query:${bundle.datasetId}:${bundle.datasetVersion}:platforms:${makeFilterHash({
        range,
        startDate,
        endDate,
    })}`;

    const cached = await readQueryCache(queryKey);
    if (cached) return cached;

    const filteredMetrics = filterMetricsByDateRange(bundle.metrics, { range, startDate, endDate });
    const result = buildPlatformComparisonsFromNormalized(bundle.campaigns, filteredMetrics);
    await writeQueryCache(queryKey, result);
    return result;
}

async function getKaggleDatasetStatus(datasetId, options = {}) {
    const dataset = getRegisteredDataset(datasetId);
    if (!dataset) {
        throw new KaggleSourceUnavailableError(
            `Dataset '${datasetId}' is not registered.`,
            'INVALID_DATASET_ID'
        );
    }

    try {
        const bundle = await getOrFetchKaggleDataset(datasetId, options);
        return {
            datasetId: bundle.datasetId,
            datasetName: bundle.datasetName,
            kagglePageUrl: bundle.kagglePageUrl,
            datasetVersion: bundle.datasetVersion,
            sourceFile: bundle.sourceFile,
            minDate: bundle.minDate || null,
            maxDate: bundle.maxDate || null,
            available: true,
            freshness: bundle.cacheStatus.freshness,
            cacheHit: bundle.cacheStatus.cacheHit,
            cacheLayer: bundle.cacheStatus.cacheLayer,
            fetchedAt: bundle.cacheStatus.fetchedAt,
            expiresAt: bundle.cacheStatus.expiresAt,
            totalRows: bundle.validationSummary.totalRows,
            validRows: bundle.validationSummary.validRows,
            duplicateRows: bundle.validationSummary.duplicateRows,
            invalidRows: bundle.validationSummary.invalidRows,
            missingFields: bundle.missingFields,
            derivableFields: bundle.derivableFields,
            warnings: bundle.warnings,
            mlCompatibility: bundle.mlCompatibility,
            errorMessage: null,
        };
    } catch (err) {
        return {
            datasetId: dataset.id,
            datasetName: dataset.name,
            kagglePageUrl: dataset.kagglePageUrl,
            datasetVersion: dataset.defaultVersion,
            sourceFile: null,
            minDate: null,
            maxDate: null,
            available: false,
            freshness: 'unavailable',
            cacheHit: false,
            cacheLayer: 'none',
            fetchedAt: null,
            expiresAt: null,
            totalRows: 0,
            validRows: 0,
            duplicateRows: 0,
            invalidRows: 0,
            missingFields: [],
            derivableFields: [],
            warnings: [],
            mlCompatibility: null,
            errorMessage: err.message,
        };
    }
}

module.exports = {
    KaggleSourceUnavailableError,
    listRegisteredDatasets,
    getOrFetchKaggleDataset,
    invalidateKaggleDatasetCache,
    queryKaggleCampaigns,
    queryKaggleDailyMetrics,
    queryKagglePlatformComparison,
    getKaggleDatasetStatus,
    filterMetricsByDateRange,
    _clearMemoryCacheForTests: () => {
        memoryDatasetCache.clear();
        memoryActiveVersions.clear();
        memoryQueryCache.clear();
    },
};
