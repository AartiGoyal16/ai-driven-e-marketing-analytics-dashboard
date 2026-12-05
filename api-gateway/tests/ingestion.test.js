const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    parseCsvText,
    normalizePlatform,
    validateAndNormalizeCsv,
    importValidatedDataset,
} = require('../services/csvIngestion');

describe('CSV Ingestion & Kaggle Preparation Pipeline (Temporary Test CSV)', () => {
    let tempDir;
    let tempCsvPath;

    beforeAll(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketpulse-ingestion-test-'));
        tempCsvPath = path.join(tempDir, 'sample_test_only.csv');
    });

    afterAll(() => {
        if (tempDir && fs.existsSync(tempDir)) {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });

    test('normalizes supported ad platform names and rejects unsupported platforms', () => {
        expect(normalizePlatform('Google Ads')).toBe('Google');
        expect(normalizePlatform('facebook')).toBe('Meta');
        expect(normalizePlatform('Meta')).toBe('Meta');
        expect(normalizePlatform('tiktok')).toBe('TikTok');
        expect(normalizePlatform('UnknownNetwork')).toBeNull();
    });

    test('validates temporary CSV, flags missing/invalid/duplicate rows, and never fabricates absent metrics', () => {
        const sampleCsv = [
            'campaign_id,campaign_name,channel,allocated_budget,status,date,spend,revenue,clicks',
            'TEST-101,"Test Search, Q4",google,"$5,000.00",active,2026-11-01,1200.00,2400.00,450',
            'TEST-101,"Test Search, Q4",google,"$5,000.00",active,2026-11-01,1200.00,2400.00,450', // duplicate
            'TEST-102,Test Social Launch,facebook,2500,paused,2026-11-02,800.00,,210',
            'TEST-BAD1,Negative Budget Row,google,-100,active,2026-11-02,50,100,10', // invalid budget
            'TEST-BAD2,Unknown Channel Row,MyFakeAds,1000,active,2026-11-02,50,100,10', // invalid platform
            'TEST-BAD3,Bad Number Row,tiktok,1500,active,2026-11-02,abc,100,10', // non-numeric spend
        ].join('\n');

        fs.writeFileSync(tempCsvPath, sampleCsv, 'utf8');
        const readBack = fs.readFileSync(tempCsvPath, 'utf8');

        const report = validateAndNormalizeCsv(readBack, {
            mapping: {
                columns: {
                    external_campaign_id: 'campaign_id',
                    campaign_name: 'campaign_name',
                    platform: 'channel',
                    budget: 'allocated_budget',
                    status: 'status',
                    date: 'date',
                    spend: 'spend',
                    revenue: 'revenue',
                    clicks: 'clicks',
                },
            },
            dataSource: 'kaggle_import',
            datasetVersion: 'test-sample-v1',
            sourceFile: 'sample_test_only.csv',
        });

        expect(report.valid).toBe(true);
        expect(report.summary.totalRows).toBe(6);
        expect(report.summary.validRows).toBe(2);
        expect(report.summary.duplicateRows).toBe(1);
        expect(report.summary.invalidRows).toBe(3);

        // Missing optional columns must be explicitly reported, not fabricated
        expect(report.missingFields).toContain('impressions');
        expect(report.missingFields).toContain('conversions');
        expect(report.missingFields).toContain('reported_roi');

        // ROAS & net ROI are flagged cleanly without conflating ROAS into reported_roi
        expect(report.derivableFields.some((f) => f.includes('roas (derivable as revenue / spend'))).toBe(true);
        expect(report.derivableFields.some((f) => f.includes('roi (derivable as ((revenue - spend) / spend) * 100'))).toBe(true);

        // First metric derives roas = 2400 / 1200 = 2.0 while preserving reportedRoi = null; second has null revenue & roas
        expect(report.metrics[0].roas).toBe(2);
        expect(report.metrics[0].reportedRoi).toBeNull();
        expect(report.metrics[1].revenue).toBeNull();
        expect(report.metrics[1].roas).toBeNull();
        expect(report.metrics[1].reportedRoi).toBeNull();
        expect(report.campaigns[0].dataSource).toBe('kaggle_import');
    });

    test('fails clearly when required structural fields are missing', () => {
        const incompleteCsv = 'date,impressions,clicks\n2026-11-01,1000,50\n';
        const report = validateAndNormalizeCsv(incompleteCsv);

        expect(report.valid).toBe(false);
        expect(report.error).toMatch(/Missing required structural fields/i);
    });

    test('imports validated records inside a transaction with provenance and audit logging', async () => {
        const csv = [
            'campaign_id,campaign_name,platform,budget,status,date,impressions,clicks,spend,conversions',
            'TMP-1,Test Kaggle Campaign,Google,3000,active,2026-11-10,10000,400,600,25',
        ].join('\n');

        const report = validateAndNormalizeCsv(csv, {
            dataSource: 'kaggle_import',
            datasetVersion: 'test-sample-v1',
            sourceFile: 'sample_test_only.csv',
        });

        const executedQueries = [];
        const mockClient = {
            query: jest.fn(async (sql) => {
                executedQueries.push(sql);
                if (sql.includes('SELECT id FROM campaigns')) {
                    return { rows: [] };
                }
                if (sql.includes('INSERT INTO campaigns')) {
                    return { rows: [{ id: 9001 }] };
                }
                return { rows: [] };
            }),
            release: jest.fn(),
        };
        const mockPool = {
            connect: jest.fn(async () => mockClient),
        };

        const importResult = await importValidatedDataset(mockPool, report);

        expect(importResult.importedCampaigns).toBe(1);
        expect(importResult.importedMetrics).toBe(1);
        expect(executedQueries[0]).toBe('BEGIN');
        expect(executedQueries[executedQueries.length - 1]).toBe('COMMIT');
        expect(executedQueries.some((q) => q.includes('INSERT INTO dataset_imports'))).toBe(true);
        expect(mockClient.release).toHaveBeenCalledTimes(1);
    });

    test('parseCsvText handles empty input cleanly', () => {
        const parsed = parseCsvText('');
        expect(parsed.headers).toEqual([]);
        expect(parsed.rows).toEqual([]);
    });
});
