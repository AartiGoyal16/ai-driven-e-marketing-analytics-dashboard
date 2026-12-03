const { ApolloServer } = require('@apollo/server');
const { typeDefs } = require('../graphql/typeDefs');
const { resolvers } = require('../graphql/resolvers');
const { issueResetCode, verifyResetCode, deleteRecord } = require('../config/resetTokens');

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
    });
});
