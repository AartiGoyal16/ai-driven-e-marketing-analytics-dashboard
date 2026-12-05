const zlib = require('zlib');
const {
    getRegisteredDataset,
    listRegisteredDatasets,
    buildKaggleApiDownloadUrl,
} = require('../config/kaggleRegistry');
const { extractCsvTextFromZipBuffer, extractZipEntriesInMemory } = require('../services/zipExtractor');
const {
    KaggleSourceUnavailableError,
    getOrFetchKaggleDataset,
    invalidateKaggleDatasetCache,
    queryKaggleCampaigns,
    queryKaggleDailyMetrics,
    queryKagglePlatformComparison,
    getKaggleDatasetStatus,
    _clearMemoryCacheForTests,
} = require('../services/kaggleDataProvider');

/**
 * Helper to construct a valid in-memory PKZIP buffer (method 8 deflate) for unit tests.
 */
function buildTestZipBuffer(fileName, contentUtf8) {
    const fileNameBuf = Buffer.from(fileName, 'utf8');
    const rawBuf = Buffer.from(contentUtf8, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf);

    // Local File Header (30 bytes + fileName)
    const localHeader = Buffer.alloc(30 + fileNameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6);  // flags
    localHeader.writeUInt16LE(8, 8);  // deflate
    localHeader.writeUInt32LE(0, 14); // crc32 placeholder
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(fileNameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    fileNameBuf.copy(localHeader, 30);

    const centralDirOffset = localHeader.length + compressedBuf.length;

    // Central Directory Header (46 bytes + fileName)
    const centralHeader = Buffer.alloc(46 + fileNameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(fileNameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt32LE(0, 42); // localHeaderOffset
    fileNameBuf.copy(centralHeader, 46);

    // End of Central Directory (22 bytes)
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(centralHeader.length, 12);
    eocd.writeUInt32LE(centralDirOffset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([localHeader, compressedBuf, centralHeader, eocd]);
}

describe('Direct On-Demand Kaggle Dataset Provider (Mocked Retrieval)', () => {
    const origEnv = { ...process.env };

    beforeEach(() => {
        _clearMemoryCacheForTests();
        process.env.KAGGLE_USERNAME = 'mock_kaggle_user';
        process.env.KAGGLE_KEY = 'mock_kaggle_secret_key';
        delete process.env.KAGGLE_API_TOKEN;
    });

    afterAll(() => {
        process.env = origEnv;
    });

    test('registry exposes both developer-configured datasets and blocks arbitrary/SSRF identifiers', () => {
        const list = listRegisteredDatasets();
        expect(list).toHaveLength(2);
        expect(list.map((d) => d.id)).toEqual(['global_ads_performance', 'marketing_spending']);
        expect(getRegisteredDataset('https://evil.internal/steal')).toBeNull();
        expect(() => buildKaggleApiDownloadUrl('https://evil.com/abc')).toThrow(/Blocked unsafe Kaggle/i);
    });

    test('extracts CSV from an in-memory ZIP archive buffer without disk writes', () => {
        const csvSample = 'platform,date,spend,impressions,clicks,conversions,revenue\nGoogle,2026-11-01,500,10000,400,25,1000\n';
        const zipBuf = buildTestZipBuffer('global_ads.csv', csvSample);
        const extracted = extractCsvTextFromZipBuffer(zipBuf);

        expect(extracted.fileName).toBe('global_ads.csv');
        expect(extracted.csvText).toContain('Google,2026-11-01,500');
    });

    test('fetches Kaggle ZIP on demand, normalizes in memory, caches result, and computes CTR/CPC/ROI/ROAS', async () => {
        const csvSample = [
            'Campaign_Name,Platform,Date,Budget,Spend,Impressions,Clicks,Conversions,Revenue',
            'Global Search A,google,2026-11-01,2000,500,10000,400,25,1000',
            'Social TikTok B,tiktok,2026-11-02,1500,300,12000,600,18,450',
        ].join('\n');
        const zipBuf = buildTestZipBuffer('ads_performance.csv', csvSample);

        const mockFetch = jest.fn(async (url, init) => {
            expect(init.headers.Authorization).toMatch(/^Basic /);
            if (url.includes('/datasets/view/')) {
                return {
                    ok: true,
                    json: async () => ({ currentVersionNumber: 7 }),
                };
            }
            if (url.includes('/datasets/download/nudratabbas/global-ads-performance-google-meta-tiktok')) {
                return {
                    ok: true,
                    arrayBuffer: async () => zipBuf,
                };
            }
            throw new Error(`Unexpected URL: ${url}`);
        });

        // First call -> live fetch
        const firstBundle = await getOrFetchKaggleDataset('global_ads_performance', { fetchFn: mockFetch });
        expect(firstBundle.datasetVersion).toBe('global_ads_performance-v7');
        expect(firstBundle.cacheStatus.freshness).toBe('live');
        expect(firstBundle.campaigns).toHaveLength(2);
        expect(firstBundle.metrics).toHaveLength(2);
        expect(firstBundle.metrics[0].roas).toBe(2);
        expect(firstBundle.mlCompatibility.activeModelPreserved).toBe(true);
        expect(mockFetch).toHaveBeenCalledTimes(2); // metadata + download

        // Second call -> served from cache without hitting Kaggle API again
        const campaigns = await queryKaggleCampaigns('global_ads_performance', {}, { fetchFn: mockFetch });
        const metrics = await queryKaggleDailyMetrics('global_ads_performance', { startDate: '2026-11-02', endDate: '2026-11-02' }, { fetchFn: mockFetch });
        const comparisons = await queryKagglePlatformComparison('global_ads_performance', { range: 'all' }, { fetchFn: mockFetch });

        expect(mockFetch).toHaveBeenCalledTimes(2); // Still 2!
        expect(campaigns).toHaveLength(2);
        expect(metrics).toHaveLength(1);
        expect(metrics[0].platform).toBe('TikTok');
        expect(comparisons[0]).toMatchObject({
            platform: 'Google',
            totalSpend: 500,
            avgCtr: 4,
            avgCpc: 1.25,
            roas: 2,
            roi: 100,
            avgRoi: null,
            revenueCoverage: 'complete',
            roiSource: 'reported_revenue',
        });

        // Invalidate cache -> next status call fetches again
        await invalidateKaggleDatasetCache('global_ads_performance');
        const refreshedStatus = await getKaggleDatasetStatus('global_ads_performance', { fetchFn: mockFetch });
        expect(refreshedStatus.available).toBe(true);
        expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    test('reports clear unavailable status when Kaggle API fails or credentials are missing', async () => {
        delete process.env.KAGGLE_USERNAME;
        delete process.env.KAGGLE_KEY;

        const missingCredsStatus = await getKaggleDatasetStatus('marketing_spending');
        expect(missingCredsStatus.available).toBe(false);
        expect(missingCredsStatus.freshness).toBe('unavailable');
        expect(missingCredsStatus.errorMessage).toMatch(/credentials are not configured/i);

        process.env.KAGGLE_USERNAME = 'mock_user';
        process.env.KAGGLE_KEY = 'mock_key';

        const failingFetch = jest.fn(async (url) => {
            if (url.includes('/datasets/view/')) {
                return { ok: false, status: 403 };
            }
            return { ok: false, status: 403 };
        });

        await expect(
            getOrFetchKaggleDataset('marketing_spending', { fetchFn: failingFetch })
        ).rejects.toThrow(KaggleSourceUnavailableError);

        const unavailableStatus = await getKaggleDatasetStatus('marketing_spending', { fetchFn: failingFetch });
        expect(unavailableStatus.available).toBe(false);
        expect(unavailableStatus.freshness).toBe('unavailable');
        expect(unavailableStatus.errorMessage).toMatch(/403/);
    });
});

/**
 * Helper to construct a ZIP64 archive matching Kaggle API download format:
 * 32-bit sizes set to 0xFFFFFFFF + Extra Field 0x0001 carrying 64-bit uncompressed & compressed sizes.
 */
function buildTestZip64Buffer(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;

    for (const { name, content, method = 8, forceZip64Eocd = false } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const rawBuf = Buffer.from(content, 'utf8');
        const compBuf = method === 0 ? rawBuf : zlib.deflateRawSync(rawBuf);

        // ZIP64 Extra Field (0x0001): headerId(2) + size(2=16) + uncomp64(8) + comp64(8)
        const extraBuf = Buffer.alloc(20);
        extraBuf.writeUInt16LE(0x0001, 0);
        extraBuf.writeUInt16LE(16, 2);
        extraBuf.writeBigUInt64LE(BigInt(rawBuf.length), 4);
        extraBuf.writeBigUInt64LE(BigInt(compBuf.length), 12);

        const local = Buffer.alloc(30 + nameBuf.length + extraBuf.length);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(45, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(0xffffffff, 18);
        local.writeUInt32LE(0xffffffff, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(extraBuf.length, 28);
        nameBuf.copy(local, 30);
        extraBuf.copy(local, 30 + nameBuf.length);

        const central = Buffer.alloc(46 + nameBuf.length + extraBuf.length);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(45, 4);
        central.writeUInt16LE(45, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(0xffffffff, 20);
        central.writeUInt32LE(0xffffffff, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(extraBuf.length, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt32LE(offset, 42);
        nameBuf.copy(central, 46);
        extraBuf.copy(central, 46 + nameBuf.length);

        locals.push(local, compBuf);
        centrals.push(central);
        offset += local.length + compBuf.length;

        if (forceZip64Eocd) {
            const cdBuf = Buffer.concat(centrals);
            const zip64EocdOffset = offset + cdBuf.length;
            const z64Eocd = Buffer.alloc(56);
            z64Eocd.writeUInt32LE(0x06064b50, 0);
            z64Eocd.writeBigUInt64LE(44n, 4);
            z64Eocd.writeUInt16LE(45, 12);
            z64Eocd.writeUInt16LE(45, 14);
            z64Eocd.writeBigUInt64LE(BigInt(entries.length), 24);
            z64Eocd.writeBigUInt64LE(BigInt(entries.length), 32);
            z64Eocd.writeBigUInt64LE(BigInt(cdBuf.length), 40);
            z64Eocd.writeBigUInt64LE(BigInt(offset), 48);

            const locator = Buffer.alloc(20);
            locator.writeUInt32LE(0x07064b50, 0);
            locator.writeBigUInt64LE(BigInt(zip64EocdOffset), 8);
            locator.writeUInt32LE(1, 16);

            const eocd = Buffer.alloc(22);
            eocd.writeUInt32LE(0x06054b50, 0);
            eocd.writeUInt16LE(0xffff, 8);
            eocd.writeUInt16LE(0xffff, 10);
            eocd.writeUInt32LE(0xffffffff, 12);
            eocd.writeUInt32LE(0xffffffff, 16);

            return Buffer.concat([...locals, cdBuf, z64Eocd, locator, eocd]);
        }
    }

    const cdBuf = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cdBuf, eocd]);
}

describe('Kaggle ZIP64, Safety Limits, Normalization & Date Filtering Corrections', () => {
    const origEnv = { ...process.env };

    beforeEach(() => {
        _clearMemoryCacheForTests();
        process.env.KAGGLE_USERNAME = 'mock_kaggle_user';
        process.env.KAGGLE_KEY = 'mock_kaggle_secret_key';
        delete process.env.KAGGLE_MAX_DOWNLOAD_BYTES;
        delete process.env.KAGGLE_MAX_DECOMPRESSED_FILE_BYTES;
        delete process.env.KAGGLE_MAX_TOTAL_ARCHIVE_BYTES;
    });

    afterAll(() => {
        process.env = origEnv;
    });

    test('parses ZIP64 Extra Field 0x0001 and ZIP64 EOCD for Store (0) and Deflate (8), and rejects unsupported methods', () => {
        const csvPayload = 'date,platform,ad_spend,impressions,clicks,conversions,revenue\n2024-01-01,Google Ads,100,1000,50,5,200\n';

        const z64Deflate = buildTestZip64Buffer([
            { name: 'global_ads_performance_dataset.csv', content: csvPayload, method: 8 },
        ]);
        expect(extractCsvTextFromZipBuffer(z64Deflate).csvText).toContain('Google Ads');

        const z64StoreWithEocd = buildTestZip64Buffer([
            { name: 'Marketing.csv', content: csvPayload, method: 0, forceZip64Eocd: true },
        ]);
        expect(extractCsvTextFromZipBuffer(z64StoreWithEocd).csvText).toContain('2024-01-01');

        const unsupported = buildTestZip64Buffer([
            { name: 'bad.csv', content: csvPayload, method: 14 },
        ]);
        expect(() => extractZipEntriesInMemory(unsupported)).toThrow(/Unsupported ZIP compression method \(14\)/i);
    });

    test('selects intended CSV before decompressing other entries and enforces max file/archive/download size caps', async () => {
        const corruptEntryFollowedByGoodCsv = buildTestZip64Buffer([
            { name: 'notes.txt', content: 'unused binary/text payload', method: 14 }, // Would fail if needlessly extracted!
            { name: 'Marketing.csv', content: 'id,c_date,campaign_name,category,campaign_id,impressions,mark_spent,clicks,leads,orders,revenue\n1,2021-02-01,google_hot,search,101,1000,50,25,2,1,150\n', method: 8 },
        ]);

        // Extracts ONLY Marketing.csv cleanly without failing on notes.txt
        const selected = extractCsvTextFromZipBuffer(corruptEntryFollowedByGoodCsv, 'Marketing.csv');
        expect(selected.fileName).toBe('Marketing.csv');

        // Enforce decompressed file limit
        expect(() =>
            extractCsvTextFromZipBuffer(corruptEntryFollowedByGoodCsv, 'Marketing.csv', { maxFileBytes: 40 })
        ).toThrow(/exceeds maximum allowed uncompressed size/i);

        // Enforce download size limit on fetch stream/buffer
        process.env.KAGGLE_MAX_DOWNLOAD_BYTES = '50';
        const oversizedFetch = jest.fn(async (url) => {
            if (url.includes('/datasets/view/')) return { ok: true, json: async () => ({ currentVersionNumber: 1 }) };
            return {
                ok: true,
                headers: { get: (k) => (k.toLowerCase() === 'content-length' ? '5000' : null) },
                arrayBuffer: async () => Buffer.alloc(5000),
            };
        });
        await expect(getOrFetchKaggleDataset('global_ads_performance', { fetchFn: oversizedFetch })).rejects.toMatchObject({
            code: 'KAGGLE_DOWNLOAD_TOO_LARGE',
        });
    });

    test('Dataset A preserves distinct observations across country/industry, labels aggregates, and keeps spend separate from budget', async () => {
        const datasetACsv = [
            'date,platform,campaign_type,industry,country,impressions,clicks,CTR,CPC,ad_spend,conversions,CPA,revenue,ROAS',
            '2024-08-20,Google Ads,Search,Fintech,USA,50000,2000,0.04,1.25,2500.00,120,20.83,7500.00,3.0',
            '2024-08-20,Google Ads,Search,SaaS,UAE,30000,1200,0.04,1.00,1200.00,60,20.00,3600.00,3.0',
            '2024-08-20,Google Ads,Search,SaaS,UAE,40000,1800,0.045,1.10,1980.00,90,22.00,5940.00,3.0',
            '2024-08-20,TikTok Ads,Video,EdTech,UK,80000,4000,0.05,0.80,3200.00,200,16.00,9600.00,3.0',
        ].join('\n');
        const zip64 = buildTestZip64Buffer([{ name: 'global_ads_performance_dataset.csv', content: datasetACsv, method: 8 }]);

        const mockFetch = jest.fn(async (url) => {
            if (url.includes('/datasets/view/')) return { ok: true, json: async () => ({ currentVersionNumber: 1 }) };
            return { ok: true, arrayBuffer: async () => zip64 };
        });

        const bundle = await getOrFetchKaggleDataset('global_ads_performance', { fetchFn: mockFetch });
        expect(bundle.validationSummary.totalRows).toBe(4);
        expect(bundle.validationSummary.validRows).toBe(4);
        expect(bundle.validationSummary.duplicateRows).toBe(0);
        expect(bundle.metrics).toHaveLength(4);
        expect(bundle.metrics[1]).toMatchObject({ country: 'UAE', industry: 'SaaS', campaignType: 'Search' });

        // Aggregate records labeled honestly without fake external IDs or spend-as-budget
        expect(bundle.campaigns.every((c) => c.isAggregate === true && c.externalCampaignId === null)).toBe(true);
        expect(bundle.campaigns.every((c) => c.budget === null && c.spend > 0)).toBe(true);
        expect(bundle.mlCompatibility.missingFeatures).toContain('budget');
        expect(bundle.mlCompatibility.availableFeatures).not.toContain('budget');

        // Custom date filtering works identically on Platform Comparison too
        const filteredPc = await queryKagglePlatformComparison(
            'global_ads_performance',
            { range: 'custom', startDate: '2024-08-20', endDate: '2024-08-20' },
            { fetchFn: mockFetch }
        );
        const googlePc = filteredPc.find((p) => p.platform === 'Google');
        expect(googlePc.totalBudget).toBeNull();
        expect(googlePc.totalSpend).toBe(5680);

        await expect(
            queryKagglePlatformComparison(
                'global_ads_performance',
                { startDate: '2024-09-01', endDate: '2024-08-01' },
                { fetchFn: mockFetch }
            )
        ).rejects.toMatchObject({ code: 'BAD_USER_INPUT' });
    });

    test('Dataset B maps c_date and mark_spent, extracts supported platforms, and marks banner_partner Unavailable', async () => {
        const datasetBCsv = [
            'id,c_date,campaign_name,category,campaign_id,impressions,mark_spent,clicks,leads,orders,revenue',
            '1,2021-02-01,facebook_tier1,social,349043,148263,7307.37,1210,13,1,4981.0',
            '2,2021-02-01,google_hot,search,89459845,22850,5221.6,457,9,1,7981.0',
            '3,2021-02-01,youtube_blogger,influencer,991122,40000,3000.0,900,15,2,6000.0',
            '4,2021-02-01,banner_partner,media,777888,50000,1500.0,300,5,1,2000.0',
        ].join('\n');
        const zip64 = buildTestZip64Buffer([{ name: 'Marketing.csv', content: datasetBCsv, method: 8 }]);

        const mockFetch = jest.fn(async (url) => {
            if (url.includes('/datasets/view/')) return { ok: true, json: async () => ({ currentVersionNumber: 1 }) };
            return { ok: true, arrayBuffer: async () => zip64 };
        });

        const bundle = await getOrFetchKaggleDataset('marketing_spending', { fetchFn: mockFetch });
        expect(bundle.validationSummary.validRows).toBe(4);
        expect(bundle.minDate).toBe('2021-02-01');
        expect(bundle.maxDate).toBe('2021-02-01');

        const fb = bundle.campaigns.find((c) => c.externalCampaignId === '349043');
        const banner = bundle.campaigns.find((c) => c.externalCampaignId === '777888');
        expect(fb).toMatchObject({ platform: 'Meta', name: 'facebook_tier1', budget: null, spend: 7307.37, isAggregate: false });
        expect(banner).toMatchObject({ platform: 'Unavailable', name: 'banner_partner', budget: null, spend: 1500 });
        expect(bundle.platformComparisons.every((p) => p.totalBudget === null)).toBe(true);
    });
});
