const { ApolloServer } = require('@apollo/server');
const { typeDefs } = require('../graphql/typeDefs');
const { resolvers } = require('../graphql/resolvers');
const { issueResetCode, verifyResetCode, deleteRecord } = require('../config/resetTokens');
const { pool } = require('../config/db');
const { resolveDateFilterBounds } = require('../models/campaignModel');
const { buildPlatformComparisonsFromNormalized } = require('../services/csvIngestion');

describe('API Gateway GraphQL & Security Suite', () => {
    let testServer;

    beforeAll(async () => {
        testServer = new ApolloServer({
            typeDefs,
            resolvers,
        });
        await testServer.start();
    });

    afterAll(async () => {
        if (testServer) {
            await testServer.stop();
        }
    });

    describe('Schema & Type Definitions', () => {
        test('GraphQL schema initializes successfully without scalar or field errors', () => {
            expect(testServer).toBeDefined();
            expect(typeof testServer.executeOperation).toBe('function');
        });
    });

    describe('Authentication & Authorization Guards', () => {
        test('Requires authentication for protected query getAllCampaigns', async () => {
            const response = await testServer.executeOperation(
                {
                    query: 'query { getAllCampaigns { id name platform } }',
                },
                {
                    contextValue: { user: null },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('UNAUTHENTICATED');
        });

        test('Rejects non-admin users attempting admin action deleteCampaign', async () => {
            const response = await testServer.executeOperation(
                {
                    query: 'mutation { deleteCampaign(id: "1") }',
                },
                {
                    contextValue: { user: { userId: 2, role: 'user', email: 'test@user.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');
        });

        test('Rejects non-admin users attempting to query all users', async () => {
            const response = await testServer.executeOperation(
                {
                    query: 'query { getAllUsers { id email role } }',
                },
                {
                    contextValue: { user: { userId: 2, role: 'user', email: 'test@user.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');
        });
    });

    describe('Input Validation & Constraints', () => {
        test('Validates budget must be greater than zero', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            createCampaign(name: "Bad Budget", platform: "Google", budget: -500.0) {
                                id
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'admin', email: 'admin@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });

        test('Validates advertising platform must belong to allowed list', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            createCampaign(name: "Invalid Plat", platform: "MyFakeAds", budget: 1000.0) {
                                id
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'admin', email: 'admin@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });

        test('Validates campaign name cannot be whitespace or empty', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            createCampaign(name: "   ", platform: "Google", budget: 1000.0) {
                                id
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'admin', email: 'admin@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });
    });

    describe('Machine Learning Inference Fallback & Heuristics', () => {
        test('Provides resilient fallback response when ML Engine is offline', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getCampaignPrediction(platform: "Google", budget: 5000.0) {
                                status
                                predictedRoi
                                predictedClicks
                                predictedConversions
                                confidenceScore
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            const data = response.body.singleResult.data;
            expect(data).toBeDefined();
            expect(data.getCampaignPrediction).toBeDefined();
            expect(data.getCampaignPrediction.predictedRoi).toBeGreaterThan(0);
            expect(data.getCampaignPrediction.predictedClicks).toBeGreaterThan(0);
        });

        test('What-If simulation provides multi-tier scenario elasticity curve', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getWhatIfAnalysis(platform: "Google", baseBudget: 5000.0) {
                                platform
                                optimal_budget
                                optimal_roi
                                scenarios {
                                    budget
                                    predicted_roi
                                }
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            const data = response.body.singleResult.data;
            expect(data).toBeDefined();
            expect(data.getWhatIfAnalysis).toBeDefined();
            expect(data.getWhatIfAnalysis.scenarios.length).toBeGreaterThan(0);
            expect(data.getWhatIfAnalysis.optimal_roi).toBeGreaterThan(0);
        });
    });

    describe('Password Reset Verification & Authenticated Password Change', () => {
        test('Rejects unauthenticated changePassword call', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            changePassword(currentPassword: "OldPass123", newPassword: "NewPass123")
                        }
                    `,
                },
                {
                    contextValue: { user: null },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('UNAUTHENTICATED');
        });

        test('Rejects resetPassword with invalid verification code', async () => {
            const testEmail = 'security.check@example.com';
            await issueResetCode(testEmail);

            const response = await testServer.executeOperation({
                query: `
                    mutation {
                        resetPassword(email: "${testEmail}", code: "000000", newPassword: "NewPassword123")
                    }
                `,
            });

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            await deleteRecord(testEmail);
        });

        test('Verifies issued 6-digit OTP and enforces single-use consumption', async () => {
            const testEmail = 'otp.flow@example.com';
            const { code } = await issueResetCode(testEmail);

            const checkRes = await testServer.executeOperation({
                query: `
                    mutation {
                        verifyResetCode(email: "${testEmail}", code: "${code}")
                    }
                `,
            });
            expect(checkRes.body.singleResult.errors).toBeUndefined();
            expect(checkRes.body.singleResult.data.verifyResetCode).toBe(true);

            // Consume token and ensure it cannot be reused
            const firstConsume = await verifyResetCode(testEmail, code, { consume: true });
            expect(firstConsume.valid).toBe(true);

            const secondConsume = await verifyResetCode(testEmail, code, { consume: true });
            expect(secondConsume.valid).toBe(false);
        });
        test('Rejects unauthenticated updateProfile call', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            updateProfile(name: "Aarti Goyal") {
                                id
                                name
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: null },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('UNAUTHENTICATED');
        });

        test('Validates updateProfile rejects empty display name', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        mutation {
                            updateProfile(name: "   ") {
                                id
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeDefined();
            expect(response.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });
    });

    describe('Kaggle Dataset Config & Cache Versioning', () => {
        test('Exposes dataset placeholder config status for authenticated users', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getDatasetConfigStatus {
                                kaggleDatasetUrlConfigured
                                dataSource
                                datasetVersion
                                modelVersion
                                expectedDirectory
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            expect(response.body.singleResult.errors).toBeUndefined();
            const cfg = response.body.singleResult.data.getDatasetConfigStatus;
            expect(cfg.expectedDirectory).toBe('data/external/kaggle/');
            expect(cfg.modelVersion).toBeTruthy();
        });

        test('Returns modelVersion and datasetVersion on prediction responses', async () => {
            const response = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getCampaignPrediction(platform: "Meta", budget: 2500.0) {
                                modelVersion
                                datasetVersion
                                predictedRoi
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(response.body.kind).toBe('single');
            const pred = response.body.singleResult.data.getCampaignPrediction;
            expect(pred.modelVersion).toBeTruthy();
            expect(pred.datasetVersion).toBeTruthy();
            expect(pred.predictedRoi).toBeGreaterThan(0);
        });
        test('Exposes registered Kaggle datasets without leaking credentials and rejects unregistered dataset IDs', async () => {
            const catalogRes = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getKaggleDatasetCatalog {
                                id
                                name
                                ownerSlug
                                kagglePageUrl
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(catalogRes.body.singleResult.errors).toBeUndefined();
            const catalog = catalogRes.body.singleResult.data.getKaggleDatasetCatalog;
            expect(catalog).toHaveLength(2);
            expect(catalog.map((c) => c.id)).toEqual(['global_ads_performance', 'marketing_spending']);

            const blockedRes = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getAllCampaigns(kaggleDatasetId: "https://evil.internal/arbitrary.csv") {
                                id
                            }
                        }
                    `,
                },
                {
                    contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } },
                }
            );

            expect(blockedRes.body.singleResult.errors).toBeDefined();
            expect(blockedRes.body.singleResult.errors[0].extensions.code).toBe('INVALID_DATASET_ID');
        });
    });

    describe('Milestone 2: Date Filtering, Analytics Math, ML Validation & Ownership', () => {
        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('resolveDateFilterBounds enforces consistent UTC inclusive calendar windows', () => {
            const ref = new Date('2026-04-10T18:30:00Z');

            expect(resolveDateFilterBounds({ range: 'all' }, ref)).toEqual({
                startDate: null,
                endDate: null,
            });

            expect(resolveDateFilterBounds({ range: 'today' }, ref)).toEqual({
                startDate: '2026-04-10',
                endDate: '2026-04-10',
            });

            // Last 7 days = today minus 6 calendar days through today inclusive (Apr 4 .. Apr 10 = 7 days)
            expect(resolveDateFilterBounds({ range: '7d' }, ref)).toEqual({
                startDate: '2026-04-04',
                endDate: '2026-04-10',
            });

            // Last 30 days = today minus 29 calendar days through today inclusive (Mar 12 .. Apr 10 = 30 days)
            expect(resolveDateFilterBounds({ range: '30d' }, ref)).toEqual({
                startDate: '2026-03-12',
                endDate: '2026-04-10',
            });

            // Last 90 days = today minus 89 calendar days through today inclusive (Jan 11 .. Apr 10 = 90 days)
            expect(resolveDateFilterBounds({ range: '90d' }, ref)).toEqual({
                startDate: '2026-01-11',
                endDate: '2026-04-10',
            });
            expect(resolveDateFilterBounds({ range: '90d' }, new Date('2026-12-04T23:59:59.000Z'))).toEqual({
                startDate: '2026-09-06',
                endDate: '2026-12-04',
            });

            expect(() =>
                resolveDateFilterBounds({ startDate: '2026-04-12', endDate: '2026-04-05' }, ref)
            ).toThrow();
        });

        test('Rejects inverted custom date ranges across both getDailyMetrics and getPlatformComparison', async () => {
            const ctx = { user: { userId: 1, role: 'user', email: 'user@test.com' } };

            const dailyRes = await testServer.executeOperation(
                {
                    query: `query { getDailyMetrics(startDate: "2026-04-15", endDate: "2026-04-01") { id } }`,
                },
                { contextValue: ctx }
            );
            expect(dailyRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            const platformRes = await testServer.executeOperation(
                {
                    query: `query { getPlatformComparison(startDate: "2026-04-15", endDate: "2026-04-01") { platform } }`,
                },
                { contextValue: ctx }
            );
            expect(platformRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });

        test('buildPlatformComparisonsFromNormalized computes exact metrics and keeps missing ROI unavailable', () => {
            const comparisons = buildPlatformComparisonsFromNormalized(
                [
                    {
                        campaignName: 'With Revenue',
                        platform: 'Google',
                        budget: 2000,
                    },
                    {
                        campaignName: 'No Revenue Recorded',
                        platform: 'Meta',
                        budget: 1000,
                    },
                ],
                [
                    {
                        platform: 'Google',
                        date: '2026-04-01',
                        spend: 500,
                        revenue: 1250,
                        impressions: 10000,
                        clicks: 250,
                        conversions: 25,
                    },
                    {
                        platform: 'Meta',
                        date: '2026-04-02',
                        spend: 400,
                        revenue: null,
                        impressions: 8000,
                        clicks: 160,
                        conversions: 10,
                    },
                ]
            );

            const google = comparisons.find((c) => c.platform === 'Google');
            expect(google.avgCtr).toBe(2.5);
            expect(google.avgCpc).toBe(2);
            expect(google.conversionRate).toBe(10);
            expect(google.cpa).toBe(20);
            expect(google.roas).toBe(2.5);
            expect(google.roi).toBe(150);
            expect(google.avgRoi).toBeNull();
            expect(google.revenueCoverage).toBe('complete');

            const meta = comparisons.find((c) => c.platform === 'Meta');
            expect(meta.avgCtr).toBe(2);
            expect(meta.avgCpc).toBe(2.5);
            expect(meta.conversionRate).toBe(6.25);
            expect(meta.cpa).toBe(40);
            expect(meta.totalRevenue).toBeNull();
            expect(meta.roas).toBeNull();
            expect(meta.roi).toBeNull();
            expect(meta.avgRoi).toBeNull();
            expect(meta.roiSource).toBe('unavailable');
        });

        test('getPlatformComparison SQL propagates custom startDate & endDate and computes real ROI without $45 fallback', async () => {
            const querySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        platform: 'LinkedIn',
                        total_budget: '10000',
                        total_spend: '2000',
                        total_revenue: null,
                        total_impressions: '20000',
                        total_clicks: '400',
                        total_conversions: '20',
                        avg_ctr: '2.00',
                        avg_cpc: '5.00',
                        conversion_rate: '5.00',
                        cpa: '100.00',
                        roas: null,
                        roi_pct: null,
                        avg_roi: null,
                        roi_source: 'unavailable',
                    },
                ],
            });

            const res = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getPlatformComparison(startDate: "2026-04-01", endDate: "2026-04-10") {
                                platform
                                totalSpend
                                totalRevenue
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
                    `,
                },
                { contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } } }
            );

            expect(res.body.singleResult.errors).toBeUndefined();
            const [sql, params] = querySpy.mock.calls[0];
            expect(sql).toContain('m.date >=');
            expect(sql).toContain('m.date <=');
            expect(params).toEqual(['2026-04-01', '2026-04-10']);

            const row = res.body.singleResult.data.getPlatformComparison[0];
            expect(row.platform).toBe('LinkedIn');
            expect(row.avgCtr).toBe(2);
            expect(row.avgCpc).toBe(5);
            expect(row.conversionRate).toBe(5);
            expect(row.cpa).toBe(100);
            expect(row.roas).toBeNull();
            expect(row.roi).toBeNull();
            expect(row.avgRoi).toBeNull();
            expect(row.roiSource).toBe('unavailable');
        });

        test('getPlatformComparison SQL flags partial revenue coverage without calculating diluted ROAS/ROI', async () => {
            jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        platform: 'Google',
                        total_budget: '1000',
                        total_spend: '200',
                        total_revenue: '300',
                        metric_row_count: '2',
                        revenue_row_count: '1',
                        revenue_covered_spend: '100',
                        revenue_coverage: 'partial',
                        total_impressions: '2000',
                        total_clicks: '100',
                        total_conversions: '10',
                        avg_ctr: '5.00',
                        avg_cpc: '2.00',
                        conversion_rate: '10.00',
                        cpa: '20.00',
                        roas: null,
                        roi_pct: null,
                        avg_roi: null,
                        roi_source: 'partial_revenue',
                    },
                ],
            });

            const res = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getPlatformComparison(range: "all") {
                                platform
                                totalSpend
                                totalRevenue
                                metricRowCount
                                revenueRowCount
                                revenueCoveredSpend
                                revenueCoverage
                                roas
                                roi
                                avgRoi
                                roiSource
                            }
                        }
                    `,
                },
                { contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } } }
            );

            expect(res.body.singleResult.errors).toBeUndefined();
            const row = res.body.singleResult.data.getPlatformComparison[0];
            expect(row.totalRevenue).toBe(300);
            expect(row.revenueCoverage).toBe('partial');
            expect(row.revenueRowCount).toBe(1);
            expect(row.metricRowCount).toBe(2);
            expect(row.revenueCoveredSpend).toBe(100);
            expect(row.roas).toBeNull();
            expect(row.roi).toBeNull();
            expect(row.avgRoi).toBeNull();
            expect(row.roiSource).toBe('partial_revenue');
        });

        test('Validates ML prediction parameters and marks offline heuristic explicitly as fallback', async () => {
            const ctx = { user: { userId: 1, role: 'user', email: 'user@test.com' } };

            const badDur = await testServer.executeOperation(
                {
                    query: `query { getCampaignPrediction(platform: "Google", budget: 5000, campaign_duration: 0) { predictedRoi } }`,
                },
                { contextValue: ctx }
            );
            expect(badDur.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            const badGeo = await testServer.executeOperation(
                {
                    query: `query { getCampaignPrediction(platform: "Google", budget: 5000, geography: "mars") { predictedRoi } }`,
                },
                { contextValue: ctx }
            );
            expect(badGeo.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            const fallbackRes = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getCampaignPrediction(
                                platform: "Google"
                                budget: 5000
                                status: "active"
                                geography: "europe"
                                seasonality: "q4_holiday_peak"
                            ) {
                                status
                                isFallback
                                modelUsed
                                predictedRoi
                            }
                        }
                    `,
                },
                { contextValue: ctx }
            );
            expect(fallbackRes.body.singleResult.errors).toBeUndefined();
            const pred = fallbackRes.body.singleResult.data.getCampaignPrediction;
            expect(pred.status).toBe('fallback');
            expect(pred.isFallback).toBe(true);
            expect(pred.modelUsed).toMatch(/Fallback/i);
        });

        test('Recommendation fallback dynamically adapts top platform by objective and audience', async () => {
            const ctx = { user: { userId: 1, role: 'user', email: 'user@test.com' } };

            const b2bRes = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getRecommendation(budget: 5000, campaignObjective: "lead_generation", targetAudience: "b2b_professionals") {
                                recommendedPlatform
                                isFallback
                                platformRankings { platform predicted_roi }
                            }
                        }
                    `,
                },
                { contextValue: ctx }
            );
            expect(b2bRes.body.singleResult.errors).toBeUndefined();
            const b2b = b2bRes.body.singleResult.data.getRecommendation;
            expect(b2b.recommendedPlatform).toBe('LinkedIn');
            expect(b2b.isFallback).toBe(true);
            expect(b2b.platformRankings.length).toBeGreaterThanOrEqual(5);

            const genzRes = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getRecommendation(budget: 5000, campaignObjective: "brand_awareness", targetAudience: "gen_z_tech") {
                                recommendedPlatform
                            }
                        }
                    `,
                },
                { contextValue: ctx }
            );
            expect(genzRes.body.singleResult.errors).toBeUndefined();
            expect(genzRes.body.singleResult.data.getRecommendation.recommendedPlatform).toBe('TikTok');
        });

        test('What-If fallback computes optimal_budget dynamically and includes baseBudget tier', async () => {
            const res = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getWhatIfAnalysis(platform: "Meta", baseBudget: 1750, campaignObjective: "conversions", status: "active") {
                                platform
                                optimal_budget
                                isFallback
                                scenarios { budget predicted_roi }
                            }
                        }
                    `,
                },
                { contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } } }
            );

            expect(res.body.singleResult.errors).toBeUndefined();
            const whatIf = res.body.singleResult.data.getWhatIfAnalysis;
            expect(whatIf.isFallback).toBe(true);
            expect(whatIf.scenarios.some((s) => s.budget === 1750)).toBe(true);
            expect(whatIf.scenarios.some((s) => s.budget === whatIf.optimal_budget)).toBe(true);
        });

        test('updateActualRoi enforces record ownership (FORBIDDEN for non-owner non-admin)', async () => {
            jest.spyOn(pool, 'query').mockImplementation(async (sql) => {
                if (sql.includes('WHERE id = $1') && sql.includes('SELECT')) {
                    return {
                        rows: [
                            {
                                id: 42,
                                user_id: 1,
                                campaign_id: null,
                                platform: 'Google',
                                budget: '5000',
                                status: 'active',
                                target_audience: 'general_consumers',
                                campaign_objective: 'conversions',
                                predicted_roi: '2.4',
                                predicted_clicks: 1200,
                                predicted_conversions: 80,
                                confidence_score: '0.9',
                                actual_roi: null,
                                created_at: new Date(),
                            },
                        ],
                    };
                }
                return {
                    rows: [
                        {
                            id: 42,
                            user_id: 1,
                            campaign_id: null,
                            platform: 'Google',
                            budget: '5000',
                            status: 'active',
                            target_audience: 'general_consumers',
                            campaign_objective: 'conversions',
                            predicted_roi: '2.4',
                            predicted_clicks: 1200,
                            predicted_conversions: 80,
                            confidence_score: '0.9',
                            actual_roi: '2.65',
                            created_at: new Date(),
                        },
                    ],
                };
            });

            const forbiddenRes = await testServer.executeOperation(
                {
                    query: `mutation { updateActualRoi(id: "42", actualRoi: 2.65) { id actualRoi } }`,
                },
                { contextValue: { user: { userId: 99, role: 'user', email: 'other@test.com' } } }
            );
            expect(forbiddenRes.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const ownerRes = await testServer.executeOperation(
                {
                    query: `mutation { updateActualRoi(id: "42", actualRoi: 2.65) { id actualRoi } }`,
                },
                { contextValue: { user: { userId: 1, role: 'user', email: 'owner@test.com' } } }
            );
            expect(ownerRes.body.singleResult.errors).toBeUndefined();
            expect(ownerRes.body.singleResult.data.updateActualRoi.actualRoi).toBe(2.65);
        });

        test('register rejects weak passwords missing length or digit', async () => {
            const weakRes = await testServer.executeOperation({
                query: `mutation { register(email: "newuser@example.com", password: "onlyletters", name: "New User") { id email } }`,
            });
            expect(weakRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
        });

        test('getPredictionStats scopes SQL query by dataSource identically to getPredictionHistory', async () => {
            const querySpy = jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        total_predictions: '0',
                        avg_predicted_roi: '0.00',
                        avg_actual_roi: '0.00',
                        completed_comparisons: '0',
                    },
                ],
            });

            const res = await testServer.executeOperation(
                {
                    query: `query { getPredictionStats(dataSource: "historical_demo") { totalPredictions avgPredictedRoi avgActualRoi completedComparisons } }`,
                },
                { contextValue: { user: { userId: 7, role: 'user', email: 'user7@test.com' } } }
            );

            expect(res.body.singleResult.errors).toBeUndefined();
            expect(res.body.singleResult.data.getPredictionStats).toEqual({
                totalPredictions: 0,
                avgPredictedRoi: 0,
                avgActualRoi: 0,
                completedComparisons: 0,
            });
            const [sql, params] = querySpy.mock.calls[0];
            expect(sql).toContain('LOWER(data_source)');
            expect(params).toEqual([7, 'historical_demo']);
        });

        test('buildPlatformComparisonsFromNormalized enforces ROI/ROAS separation, partial revenue safety, zero spend, explicit $0 rev, and weighted returns', () => {
            const { validateAndNormalizeCsv } = require('../services/csvIngestion');

            // 1. Unequal spend campaigns (complete revenue, incl. negative ROI on Meta & $0 explicit revenue on TikTok)
            const mixedPlatforms = buildPlatformComparisonsFromNormalized(
                [
                    { id: 'A', name: 'A', platform: 'Google', budget: 100 },
                    { id: 'B', name: 'B', platform: 'Google', budget: 900 },
                    { id: 'C', name: 'C', platform: 'Meta', budget: 500 },
                    { id: 'D', name: 'D', platform: 'TikTok', budget: 250 },
                    { id: 'E', name: 'E', platform: 'LinkedIn', budget: 200 },
                ],
                [
                    { platform: 'Google', spend: 100, revenue: 150, impressions: 1000, clicks: 100, conversions: 10 },
                    { platform: 'Google', spend: 900, revenue: 2850, impressions: 9000, clicks: 100, conversions: 40 },
                    { platform: 'Meta', spend: 500, revenue: 250, impressions: 5000, clicks: 100, conversions: 5 },
                    { platform: 'TikTok', spend: 250, revenue: 0, impressions: 2000, clicks: 40, conversions: 0 },
                    { platform: 'LinkedIn', spend: 0, revenue: 0, impressions: 0, clicks: 0, conversions: 0 },
                ]
            );

            const g = mixedPlatforms.find((p) => p.platform === 'Google');
            // Weighted ROAS = 3000 / 1000 = 3.00x; weighted ROI = 200% (unweighted average would differ!)
            expect(g.roas).toBe(3);
            expect(g.roi).toBe(200);
            expect(g.avgRoi).toBeNull();
            expect(g.revenueCoverage).toBe('complete');

            // Negative ROI (< spend)
            const m = mixedPlatforms.find((p) => p.platform === 'Meta');
            expect(m.roas).toBe(0.5);
            expect(m.roi).toBe(-50);

            // Explicit $0 revenue with spend > 0 -> 0.00x ROAS & -100% ROI (distinct from Unavailable/null)
            const t = mixedPlatforms.find((p) => p.platform === 'TikTok');
            expect(t.revenueCoverage).toBe('complete');
            expect(t.totalRevenue).toBe(0);
            expect(t.roas).toBe(0);
            expect(t.roi).toBe(-100);

            // Zero spend -> ROAS & ROI undefined/Unavailable
            const l = mixedPlatforms.find((p) => p.platform === 'LinkedIn');
            expect(l.roas).toBeNull();
            expect(l.roi).toBeNull();
            expect(l.roiSource).toBe('zero_spend');

            // 2. Partial missing revenue -> must NOT treat missing row revenue as $0
            const [partial] = buildPlatformComparisonsFromNormalized(
                [{ id: 'P1', name: 'P1', platform: 'Google', budget: null }],
                [
                    { platform: 'Google', spend: 100, revenue: 300, impressions: 1000, clicks: 50, conversions: 5 },
                    { platform: 'Google', spend: 100, revenue: null, impressions: 1000, clicks: 50, conversions: 5 },
                ]
            );
            expect(partial.revenueCoverage).toBe('partial');
            expect(partial.revenueRowCount).toBe(1);
            expect(partial.metricRowCount).toBe(2);
            expect(partial.revenueCoveredSpend).toBe(100);
            expect(partial.totalRevenue).toBe(300);
            expect(partial.roas).toBeNull();
            expect(partial.roi).toBeNull();
            expect(partial.roiSource).toBe('partial_revenue');

            // 3. Reported ROI without revenue -> preserves negative reported_roi & rejects unweighted averaging
            const repCsv = [
                'campaign_id,campaign_name,platform,budget,date,spend,impressions,clicks,conversions,reported_roi',
                'R1,Rep Neg,Google,1000,2026-01-01,100,1000,50,5,-25.5',
                'R2,Rep Pos,Google,1000,2026-01-02,900,9000,150,15,120.0',
            ].join('\n');
            const repNorm = validateAndNormalizeCsv(repCsv);
            expect(repNorm.valid).toBe(true);
            expect(repNorm.metrics[0].reportedRoi).toBe(-25.5);
            const [repPlat] = buildPlatformComparisonsFromNormalized(repNorm.campaigns, repNorm.metrics);
            expect(repPlat.roas).toBeNull();
            expect(repPlat.roi).toBeNull();
            expect(repPlat.avgRoi).toBeNull();
            expect(repPlat.roiSource).toBe('reported_roi_unaggregated');
        });

        test('Sprint 2 zero-denominator & valid-zero ratio rules across JS builders and SQL getPlatformComparison', async () => {
            const out = buildPlatformComparisonsFromNormalized(
                [
                    { id: 'Z1', name: 'Zero Impr', platform: 'Google', budget: 100 },
                    { id: 'Z2', name: 'Missing Metrics', platform: 'Meta', budget: 100 },
                    { id: 'V1', name: 'Valid Zeroes', platform: 'TikTok', budget: 100 },
                    { id: 'V2', name: 'Valid Zero Spend & CR', platform: 'YouTube', budget: 100 },
                ],
                [
                    // 0 impressions & 0 clicks -> all rate/cost ratios unavailable (null)
                    { platform: 'Google', impressions: 0, clicks: 0, spend: 100, conversions: 0, revenue: 0 },
                    // Missing (null) impressions & clicks -> unavailable (null)
                    { platform: 'Meta', impressions: null, clicks: null, spend: 50, conversions: null, revenue: null },
                    // Valid denominator: 1000 impressions with 0 clicks -> legitimate 0% CTR, while CPC & CR unavailable
                    { platform: 'TikTok', impressions: 1000, clicks: 0, spend: 50, conversions: 0, revenue: null },
                    // Valid denominator: 50 clicks with $0 spend & 0 conversions -> legitimate $0 CPC and 0% CR, while CPA & ROAS unavailable
                    { platform: 'YouTube', impressions: 500, clicks: 50, spend: 0, conversions: 0, revenue: 0 },
                ]
            );

            const g = out.find((p) => p.platform === 'Google');
            expect(g.avgCtr).toBeNull();
            expect(g.avgCpc).toBeNull();
            expect(g.conversionRate).toBeNull();
            expect(g.cpa).toBeNull();
            expect(g.roas).toBe(0);
            expect(g.roi).toBe(-100);

            const m = out.find((p) => p.platform === 'Meta');
            expect(m.avgCtr).toBeNull();
            expect(m.avgCpc).toBeNull();
            expect(m.conversionRate).toBeNull();

            const t = out.find((p) => p.platform === 'TikTok');
            expect(t.avgCtr).toBe(0);
            expect(t.avgCpc).toBeNull();
            expect(t.conversionRate).toBeNull();

            const y = out.find((p) => p.platform === 'YouTube');
            expect(y.avgCtr).toBe(10);
            expect(y.avgCpc).toBe(0);
            expect(y.conversionRate).toBe(0);
            expect(y.cpa).toBeNull();
            expect(y.roas).toBeNull();
            expect(y.roiSource).toBe('zero_spend');

            // Verify SQL NULL mapping via GraphQL when campaign has 0 daily_metrics rows (e.g. PG Instagram)
            jest.spyOn(pool, 'query').mockResolvedValue({
                rows: [
                    {
                        platform: 'Instagram',
                        total_budget: '50000',
                        total_spend: '0',
                        total_revenue: null,
                        metric_row_count: '0',
                        revenue_row_count: '0',
                        revenue_covered_spend: '0',
                        revenue_coverage: 'none',
                        total_impressions: '0',
                        total_clicks: '0',
                        total_conversions: '0',
                        avg_ctr: null,
                        avg_cpc: null,
                        conversion_rate: null,
                        cpa: null,
                        roas: null,
                        roi_pct: null,
                        avg_roi: null,
                        roi_source: 'unavailable',
                    },
                ],
            });

            const res = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getPlatformComparison(range: "90d") {
                                platform
                                avgCtr
                                avgCpc
                                conversionRate
                                cpa
                                roas
                                roi
                            }
                        }
                    `,
                },
                { contextValue: { user: { userId: 1, role: 'user', email: 'user@test.com' } } }
            );
            expect(res.body.singleResult.errors).toBeUndefined();
            const ig = res.body.singleResult.data.getPlatformComparison[0];
            expect(ig).toEqual({
                platform: 'Instagram',
                avgCtr: null,
                avgCpc: null,
                conversionRate: null,
                cpa: null,
                roas: null,
                roi: null,
            });
        });
    });

    describe('Organization Governance & Multi-Role RBAC', () => {
        afterEach(() => {
            jest.restoreAllMocks();
        });

        test('viewer role is blocked from campaign mutations and savePrediction, while marketing_head can delete campaigns', async () => {
            const viewerCreate = await testServer.executeOperation(
                {
                    query: 'mutation { createCampaign(name: "Viewer Test", platform: "Google", budget: 1000) { id } }',
                },
                { contextValue: { user: { userId: 10, role: 'viewer', email: 'viewer@org.com' } } }
            );
            expect(viewerCreate.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const viewerSavePred = await testServer.executeOperation(
                {
                    query: `mutation { savePrediction(platform: "Google", budget: 1000, predictedRoi: 1.8, predictedClicks: 300, predictedConversions: 20, confidenceScore: 0.9) { id } }`,
                },
                { contextValue: { user: { userId: 10, role: 'viewer', email: 'viewer@org.com' } } }
            );
            expect(viewerSavePred.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const querySpy = jest.spyOn(pool, 'query')
                .mockResolvedValueOnce({ rows: [{ id: 1, name: 'C1', platform: 'Google', budget: '1000', status: 'active', organization: 'Pixelvyne.AI' }] })
                .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] });
            const headDelete = await testServer.executeOperation(
                {
                    query: 'mutation { deleteCampaign(id: "1") }',
                },
                { contextValue: { user: { userId: 2, role: 'marketing_head', email: 'head@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(headDelete.body.singleResult.errors).toBeUndefined();
            expect(headDelete.body.singleResult.data.deleteCampaign).toBe(true);
            expect(querySpy).toHaveBeenCalled();

            const headAdminCheck = await testServer.executeOperation(
                { query: 'query { getRegisteredOrganizations { organization totalUsers } }' },
                { contextValue: { user: { userId: 2, role: 'marketing_head', email: 'head@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(headAdminCheck.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');
        });

        test('marketing_head scopes getPredictionStats by organization (company) in SQL', async () => {
            const querySpy = jest.spyOn(pool, 'query').mockResolvedValueOnce({
                rows: [
                    {
                        total_predictions: '4',
                        avg_predicted_roi: '1.95',
                        avg_actual_roi: '1.88',
                        completed_comparisons: '2',
                    },
                ],
            });

            const res = await testServer.executeOperation(
                {
                    query: 'query { getPredictionStats(dataSource: "All") { totalPredictions avgPredictedRoi } }',
                },
                { contextValue: { user: { userId: 2, role: 'marketing_head', email: 'head@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(res.body.singleResult.errors).toBeUndefined();
            expect(res.body.singleResult.data.getPredictionStats.totalPredictions).toBe(4);
            const [sql, params] = querySpy.mock.calls[0];
            expect(sql).toContain('LOWER(TRIM(company))');
            expect(params).toEqual(['Pixelvyne.AI']);
        });

        test('register requires a non-pre-registered organization and rejects employees of existing companies', async () => {
            const noCompanyRes = await testServer.executeOperation({
                query: `mutation { register(email: "orgmember@example.com", password: "Password123", name: "Org Member", jobTitle: "Analyst") { id email } }`,
            });
            expect(noCompanyRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
            expect(noCompanyRes.body.singleResult.errors[0].message).toMatch(/Organization/i);

            // Mock organization already existing in DB -> public register must reject
            jest.spyOn(pool, 'query').mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
            const dupOrgRes = await testServer.executeOperation({
                query: `mutation { register(email: "emp2@pixelvyne.ai", password: "Password123", name: "Emp Two", jobTitle: "Analyst", company: "Pixelvyne.AI") { id email } }`,
            });
            expect(dupOrgRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
            expect(dupOrgRes.body.singleResult.errors[0].message).toMatch(/already registered/i);

            // Reserved platform name 'MarketPulse AI' -> rejected so platform name remains unique
            const reservedPlatformRes = await testServer.executeOperation({
                query: `mutation { register(email: "fake@mp.ai", password: "Password123", name: "Fake", jobTitle: "Lead", company: "MarketPulse AI") { id email } }`,
            });
            expect(reservedPlatformRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');
            expect(reservedPlatformRes.body.singleResult.errors[0].message).toMatch(/reserved/i);
        });

        test('only org_admin can createOrganizationUser for their own company; super_admin and marketing_head are forbidden', async () => {
            const superCreate = await testServer.executeOperation(
                {
                    query: `mutation { createOrganizationUser(name: "A", email: "a@pixelvyne.ai", password: "Password123", role: "analyst") { id } }`,
                },
                { contextValue: { user: { userId: 5, role: 'super_admin', email: 'super@marketpulse.ai', company: 'MarketPulse AI' } } }
            );
            expect(superCreate.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const headCreate = await testServer.executeOperation(
                {
                    query: `mutation { createOrganizationUser(name: "A", email: "a@pixelvyne.ai", password: "Password123", role: "analyst") { id } }`,
                },
                { contextValue: { user: { userId: 3, role: 'marketing_head', email: 'head@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(headCreate.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            jest.spyOn(pool, 'query')
                .mockResolvedValueOnce({ rows: [] }) // getUserByEmail check
                .mockResolvedValueOnce({ rows: [{ count: '3' }] }) // COUNT(*) FROM users
                .mockResolvedValueOnce({
                    rows: [{
                        id: 15, name: 'Priya Sharma', email: 'priya@pixelvyne.ai', role: 'marketing_head',
                        job_title: 'Head of Ads', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                    }],
                });

            const orgAdminCreate = await testServer.executeOperation(
                {
                    query: `mutation { createOrganizationUser(name: "Priya Sharma", jobTitle: "Head of Ads", email: "priya@pixelvyne.ai", password: "Password123", role: "marketing_head") { id email role company jobTitle } }`,
                },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'aartigoyal1122006@gmail.com', company: 'Pixelvyne.AI' } } }
            );
            expect(orgAdminCreate.body.singleResult.errors).toBeUndefined();
            expect(orgAdminCreate.body.singleResult.data.createOrganizationUser).toEqual({
                id: '15',
                email: 'priya@pixelvyne.ai',
                role: 'marketing_head',
                company: 'Pixelvyne.AI',
                jobTitle: 'Head of Ads',
            });
        });

        test('super_admin cannot change employee roles or delete non-admin employees, but can edit/delete org_admin accounts', async () => {
            const superRoleRes = await testServer.executeOperation(
                { query: 'mutation { updateUserRole(id: "2", role: "marketing_head") { id role } }' },
                { contextValue: { user: { userId: 5, role: 'super_admin', email: 'super@marketpulse.ai', company: 'MarketPulse AI' } } }
            );
            expect(superRoleRes.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            // Mock target user #8 as regular analyst inside Pixelvyne.AI -> super_admin cannot edit or delete
            jest.spyOn(pool, 'query').mockResolvedValueOnce({
                rows: [{
                    id: 8, name: 'Regular Analyst', email: 'analyst@pixelvyne.ai', role: 'analyst',
                    job_title: 'Analyst', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                }],
            });
            const superEditAnalyst = await testServer.executeOperation(
                { query: 'mutation { updateUserBasicInfo(id: "8", name: "Hacked Name") { id } }' },
                { contextValue: { user: { userId: 5, role: 'super_admin', email: 'super@marketpulse.ai', company: 'MarketPulse AI' } } }
            );
            expect(superEditAnalyst.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            // Mock target user #2 as org_admin inside Pixelvyne.AI -> super_admin CAN edit basic info
            jest.spyOn(pool, 'query')
                .mockResolvedValueOnce({
                    rows: [{
                        id: 2, name: 'Aarti Goyal', email: 'aartigoyal1122006@gmail.com', role: 'org_admin',
                        job_title: 'Marketing Head', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                    }],
                })
                .mockResolvedValueOnce({
                    rows: [{
                        id: 2, name: 'Aarti Updated', email: 'aartigoyal1122006@gmail.com', role: 'org_admin',
                        job_title: 'VP Growth', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                    }],
                });
            const superEditOrgAdmin = await testServer.executeOperation(
                { query: 'mutation { updateUserBasicInfo(id: "2", name: "Aarti Updated", jobTitle: "VP Growth") { id name jobTitle company } }' },
                { contextValue: { user: { userId: 5, role: 'super_admin', email: 'super@marketpulse.ai', company: 'MarketPulse AI' } } }
            );
            expect(superEditOrgAdmin.body.singleResult.errors).toBeUndefined();
            expect(superEditOrgAdmin.body.singleResult.data.updateUserBasicInfo).toEqual({
                id: '2', name: 'Aarti Updated', jobTitle: 'VP Growth', company: 'Pixelvyne.AI',
            });
        });

        test('org_admin enforces organization isolation across updateUserRole and deleteUser', async () => {
            const badRoleRes = await testServer.executeOperation(
                { query: 'mutation { updateUserRole(id: "9", role: "super_admin") { id role } }' },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'admin@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(badRoleRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            const selfDemoteRes = await testServer.executeOperation(
                { query: 'mutation { updateUserRole(id: "2", role: "analyst") { id role } }' },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'admin@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(selfDemoteRes.body.singleResult.errors[0].extensions.code).toBe('BAD_USER_INPUT');

            // Cross-org employee (#12 belongs to Acme Corp) -> FORBIDDEN
            jest.spyOn(pool, 'query').mockResolvedValueOnce({
                rows: [{
                    id: 12, name: 'Other Org User', email: 'u@acme.com', role: 'analyst',
                    job_title: 'Analyst', company: 'Acme Corp', bio: null, avatar_accent: 'blue', created_at: new Date(),
                }],
            });
            const crossOrgRole = await testServer.executeOperation(
                { query: 'mutation { updateUserRole(id: "12", role: "marketing_head") { id role } }' },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'admin@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(crossOrgRole.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            // Same-org employee (#9 belongs to Pixelvyne.AI) -> succeeds
            jest.spyOn(pool, 'query')
                .mockResolvedValueOnce({
                    rows: [{
                        id: 9, name: 'Pixel Employee', email: 'emp@pixelvyne.ai', role: 'analyst',
                        job_title: 'Analyst', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                    }],
                })
                .mockResolvedValueOnce({
                    rows: [{
                        id: 9, name: 'Pixel Employee', email: 'emp@pixelvyne.ai', role: 'marketing_head',
                        job_title: 'Marketing Head', company: 'Pixelvyne.AI', bio: null, avatar_accent: 'blue', created_at: new Date(),
                    }],
                });
            const sameOrgOk = await testServer.executeOperation(
                { query: 'mutation { updateUserRole(id: "9", role: "marketing_head") { id email role company } }' },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'admin@pixelvyne.ai', company: 'Pixelvyne.AI' } } }
            );
            expect(sameOrgOk.body.singleResult.errors).toBeUndefined();
            expect(sameOrgOk.body.singleResult.data.updateUserRole).toEqual({
                id: '9', email: 'emp@pixelvyne.ai', role: 'marketing_head', company: 'Pixelvyne.AI',
            });
        });

        test('getSystemStats returns registered organizations summary for super_admin', async () => {
            jest.spyOn(pool, 'query').mockImplementation(async (sql) => {
                if (sql.includes('FROM users') && sql.includes('GROUP BY')) {
                    return {
                        rows: [
                            {
                                organization: 'Pixelvyne.AI',
                                total_users: 2,
                                admin_count: 1,
                                marketing_head_count: 1,
                                analyst_count: 0,
                                viewer_count: 0,
                                latest_member_at: new Date('2026-11-01T00:00:00Z'),
                            },
                        ],
                    };
                }
                if (sql.includes('FROM users')) {
                    return {
                        rows: [
                            {
                                id: 2,
                                name: 'Org Admin User',
                                email: 'admin@pixelvyne.ai',
                                role: 'org_admin',
                                job_title: 'Marketing Head',
                                company: 'Pixelvyne.AI',
                                bio: null,
                                avatar_accent: 'blue',
                                created_at: new Date('2026-11-01T00:00:00Z'),
                            },
                        ],
                    };
                }
                if (sql.includes('FROM campaigns')) {
                    return { rows: [] };
                }
                if (sql.includes('FROM prediction_history')) {
                    return {
                        rows: [
                            {
                                total_predictions: '3',
                                avg_predicted_roi: '2.10',
                                avg_actual_roi: '1.95',
                                completed_comparisons: '1',
                            },
                        ],
                    };
                }
                return { rows: [] };
            });

            const res = await testServer.executeOperation(
                {
                    query: `
                        query {
                            getSystemStats {
                                totalUsers
                                totalOrganizations
                                organizations {
                                    organization
                                    totalUsers
                                    adminCount
                                    marketingHeadCount
                                }
                            }
                        }
                    `,
                },
                { contextValue: { user: { userId: 5, role: 'super_admin', email: 'admin@mp.ai', company: 'MarketPulse AI' } } }
            );

            expect(res.body.singleResult.errors).toBeUndefined();
            const stats = res.body.singleResult.data.getSystemStats;
            expect(stats.totalUsers).toBe(1);
            expect(stats.totalOrganizations).toBe(1);
            expect(stats.organizations).toEqual([
                expect.objectContaining({ organization: 'Pixelvyne.AI', totalUsers: 2, adminCount: 1, marketingHeadCount: 1 }),
            ]);
        });

        test('super_admin is blocked from viewing/editing org campaigns, metrics, and predictions, while org queries strictly isolate by organization', async () => {
            const superCtx = { user: { userId: 5, role: 'super_admin', email: 'aarti1122006@gmail.com', company: 'MarketPulse AI' } };

            const superCamps = await testServer.executeOperation(
                { query: 'query { getAllCampaigns { id name } }' },
                { contextValue: superCtx }
            );
            expect(superCamps.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const superMetrics = await testServer.executeOperation(
                { query: 'query { getDailyMetrics(range: "all") { id } }' },
                { contextValue: superCtx }
            );
            expect(superMetrics.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const superPreds = await testServer.executeOperation(
                { query: 'query { getPredictionHistory { totalCount } }' },
                { contextValue: superCtx }
            );
            expect(superPreds.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            const superCreateCamp = await testServer.executeOperation(
                { query: 'mutation { createCampaign(name: "Platform Test", platform: "Google", budget: 1000) { id } }' },
                { contextValue: superCtx }
            );
            expect(superCreateCamp.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');

            // Organization user strictly filters SQL by COALESCE(organization, '') = company (no organization IS NULL leakage)
            const campSpy = jest.spyOn(pool, 'query').mockResolvedValueOnce({ rows: [] });
            const orgCamps = await testServer.executeOperation(
                { query: 'query { getAllCampaigns { id name } }' },
                { contextValue: { user: { userId: 2, role: 'org_admin', email: 'aartigoyal1122006@gmail.com', company: 'RoasForge' } } }
            );
            expect(orgCamps.body.singleResult.errors).toBeUndefined();
            const [sql, params] = campSpy.mock.calls[0];
            expect(sql).not.toContain('organization IS NULL OR');
            expect(sql).toContain("LOWER(TRIM(COALESCE(organization, ''))) = LOWER(TRIM($1))");
            expect(params).toEqual(['RoasForge']);

            // Cross-org campaign edit blocked even when campaign belongs to another org
            jest.spyOn(pool, 'query').mockResolvedValueOnce({
                rows: [{ id: 2, name: 'Shoes', platform: 'Meta', budget: '10000', status: 'active', organization: 'RoasForge' }],
            });
            const crossOrgUpdate = await testServer.executeOperation(
                { query: 'mutation { updateCampaign(id: "2", name: "Stolen") { id } }' },
                { contextValue: { user: { userId: 20, role: 'org_admin', email: 'admin@other.com', company: 'OtherOrg' } } }
            );
            expect(crossOrgUpdate.body.singleResult.errors[0].extensions.code).toBe('FORBIDDEN');
        });
    });
});
