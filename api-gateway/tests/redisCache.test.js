const EventEmitter = require('events');

// In-memory mock Redis client supporting TTL expiration, dbSize, and non-blocking scanIterator (no KEYS)
const createMockRedisState = () => {
    const store = new Map();
    let nowMs = 1_000_000;
    const emitter = new EventEmitter();

    const pruneExpired = (key) => {
        const entry = store.get(key);
        if (!entry) return null;
        if (entry.expiresAtMs <= nowMs) {
            store.delete(key);
            return null;
        }
        return entry;
    };

    const client = {
        isOpen: false,
        shouldFailConnect: false,
        on: (event, listener) => emitter.on(event, listener),
        emit: (event, ...args) => emitter.emit(event, ...args),
        connect: async () => {
            if (client.shouldFailConnect) {
                client.isOpen = false;
                throw new Error('ECONNREFUSED 127.0.0.1:6379');
            }
            client.isOpen = true;
            emitter.emit('connect');
        },
        disconnect: () => {
            client.isOpen = false;
            emitter.emit('end');
        },
        get: async (key) => {
            const entry = pruneExpired(key);
            return entry ? entry.value : null;
        },
        setEx: async (key, ttlSeconds, value) => {
            store.set(key, {
                value,
                expiresAtMs: nowMs + ttlSeconds * 1000,
                ttlSeconds,
            });
            return 'OK';
        },
        del: async (keys) => {
            const list = Array.isArray(keys) ? keys : [keys];
            let deleted = 0;
            for (const k of list) {
                if (store.delete(k)) deleted++;
            }
            return deleted;
        },
        dbSize: async () => {
            for (const key of Array.from(store.keys())) {
                pruneExpired(key);
            }
            return store.size;
        },
        async *scanIterator({ MATCH = '*' } = {}) {
            const regex = new RegExp('^' + MATCH.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
            const matched = [];
            for (const key of Array.from(store.keys())) {
                if (pruneExpired(key) && regex.test(key)) {
                    matched.push(key);
                }
            }
            yield matched;
        },
        // Intentionally omit `keys()` so any blocking KEYS call fails loudly
        __advanceMs: (ms) => {
            nowMs += ms;
        },
        __clear: () => {
            store.clear();
        },
        __store: store,
    };

    return client;
};

const mockRedisClient = createMockRedisState();

jest.mock('redis', () => ({
    createClient: jest.fn(() => mockRedisClient),
}));

const { ApolloServer } = require('@apollo/server');
const { typeDefs } = require('../graphql/typeDefs');
const { resolvers } = require('../graphql/resolvers');
const {
    connectRedis,
    invalidatePattern,
    getCacheStats,
    resetCacheStatsForTests,
} = require('../config/redis');

describe('Redis Prediction Caching & Cache Bypass Suite', () => {
    let testServer;
    const originalFetch = global.fetch;
    const originalModelVersion = process.env.MODEL_VERSION;

    const PREDICTION_QUERY = `
        query Predict(
            $platform: String!
            $budget: Float!
            $status: String
            $campaign_duration: Int
            $target_audience: String
            $campaign_objective: String
            $geography: String
            $seasonality: String
        ) {
            getCampaignPrediction(
                platform: $platform
                budget: $budget
                status: $status
                campaign_duration: $campaign_duration
                target_audience: $target_audience
                campaign_objective: $campaign_objective
                geography: $geography
                seasonality: $seasonality
            ) {
                status
                modelVersion
                datasetVersion
                predictedRoi
                predictedClicks
                predictedConversions
                isFallback
            }
        }
    `;

    const authContext = { user: { userId: 10, role: 'user', email: 'cache@test.com' } };

    const mockMlFetch = () => {
        let calls = 0;
        global.fetch = jest.fn(async (url, opts) => {
            calls += 1;
            const body = JSON.parse(opts.body);
            const geoMultiplier = body.geography === 'europe' ? 1.15 : 1.0;
            const seasonMultiplier = body.seasonality === 'q4_holiday_peak' ? 1.25 : 1.0;
            return {
                ok: true,
                json: async () => ({
                    status: 'success',
                    predicted_roi: Number((2.2 * geoMultiplier * seasonMultiplier).toFixed(2)),
                    predictedRoi: Number((2.2 * geoMultiplier * seasonMultiplier).toFixed(2)),
                    predictedClicks: 1400 + calls,
                    predictedConversions: 110 + calls,
                    confidenceScore: 0.91,
                    confidenceInterval: { lower: 1.8, upper: 2.9 },
                    model_used: 'Gradient Boosting',
                }),
            };
        });
    };

    beforeAll(async () => {
        testServer = new ApolloServer({ typeDefs, resolvers });
        await testServer.start();
    });

    afterAll(async () => {
        global.fetch = originalFetch;
        if (originalModelVersion === undefined) {
            delete process.env.MODEL_VERSION;
        } else {
            process.env.MODEL_VERSION = originalModelVersion;
        }
        if (testServer) await testServer.stop();
    });

    beforeEach(async () => {
        mockRedisClient.shouldFailConnect = false;
        mockRedisClient.__clear();
        resetCacheStatsForTests();
        process.env.MODEL_VERSION = 'v2.0-synthetic';
        await connectRedis();
        mockMlFetch();
    });

    test('1 & 2. First prediction is cache miss, repeated identical prediction is cache hit', async () => {
        const variables = {
            platform: 'Google',
            budget: 5000,
            status: 'active',
            campaign_duration: 30,
            target_audience: 'general_consumers',
            campaign_objective: 'conversions',
            geography: 'north_america',
            seasonality: 'q1_regular',
        };

        const first = await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(first.body.singleResult.errors).toBeUndefined();
        expect(first.body.singleResult.data.getCampaignPrediction.isFallback).toBe(false);
        expect(global.fetch).toHaveBeenCalledTimes(1);

        let stats = await getCacheStats();
        expect(stats.isConnected).toBe(true);
        expect(stats.misses).toBe(1);
        expect(stats.writes).toBe(1);
        expect(stats.hits).toBe(0);

        const second = await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(second.body.singleResult.errors).toBeUndefined();
        expect(second.body.singleResult.data.getCampaignPrediction.predictedRoi).toBe(
            first.body.singleResult.data.getCampaignPrediction.predictedRoi
        );
        expect(global.fetch).toHaveBeenCalledTimes(1);

        stats = await getCacheStats();
        expect(stats.hits).toBe(1);
        expect(stats.misses).toBe(1);
    });

    test('3. Different geography creates a separate cache entry', async () => {
        const base = {
            platform: 'Meta',
            budget: 4000,
            status: 'active',
            campaign_duration: 30,
            target_audience: 'ecommerce_shoppers',
            campaign_objective: 'conversions',
            geography: 'north_america',
            seasonality: 'q1_regular',
        };

        const naRes = await testServer.executeOperation({ query: PREDICTION_QUERY, variables: base }, { contextValue: authContext });
        const euRes = await testServer.executeOperation(
            { query: PREDICTION_QUERY, variables: { ...base, geography: 'europe' } },
            { contextValue: authContext }
        );

        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(euRes.body.singleResult.data.getCampaignPrediction.predictedRoi).not.toBe(
            naRes.body.singleResult.data.getCampaignPrediction.predictedRoi
        );
        const stats = await getCacheStats();
        expect(stats.totalKeys).toBe(2);
    });

    test('4. Different seasonality creates a separate cache entry', async () => {
        const base = {
            platform: 'Instagram',
            budget: 4000,
            status: 'active',
            campaign_duration: 30,
            target_audience: 'young_adults',
            campaign_objective: 'brand_awareness',
            geography: 'north_america',
            seasonality: 'q1_regular',
        };

        const normalRes = await testServer.executeOperation({ query: PREDICTION_QUERY, variables: base }, { contextValue: authContext });
        const q4Res = await testServer.executeOperation(
            { query: PREDICTION_QUERY, variables: { ...base, seasonality: 'q4_holiday_peak' } },
            { contextValue: authContext }
        );

        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(q4Res.body.singleResult.data.getCampaignPrediction.predictedRoi).not.toBe(
            normalRes.body.singleResult.data.getCampaignPrediction.predictedRoi
        );
    });

    test('5. Changing MODEL_VERSION invalidates reuse via cache key versioning', async () => {
        const variables = {
            platform: 'LinkedIn',
            budget: 8000,
            status: 'active',
            campaign_duration: 45,
            target_audience: 'b2b_professionals',
            campaign_objective: 'lead_generation',
            geography: 'north_america',
            seasonality: 'q1_regular',
        };

        await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(global.fetch).toHaveBeenCalledTimes(1);

        process.env.MODEL_VERSION = 'v2.1-recalibrated';
        const second = await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(second.body.singleResult.data.getCampaignPrediction.modelVersion).toBe('v2.1-recalibrated');
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('6. Expired TTL forces a fresh ML fetch', async () => {
        const variables = {
            platform: 'TikTok',
            budget: 3000,
            status: 'active',
            campaign_duration: 14,
            target_audience: 'gen_z_tech',
            campaign_objective: 'traffic',
            geography: 'asia_pacific',
            seasonality: 'q3_summer',
        };

        await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(global.fetch).toHaveBeenCalledTimes(1);

        // Prediction TTL is 3600s; advance simulated clock beyond 3600s
        mockRedisClient.__advanceMs(3601 * 1000);

        await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('7. Redis unavailability triggers graceful cache bypass without breaking predictions', async () => {
        mockRedisClient.shouldFailConnect = true;
        mockRedisClient.disconnect();
        await connectRedis();

        const variables = {
            platform: 'YouTube',
            budget: 6000,
            status: 'active',
            campaign_duration: 30,
            target_audience: 'general_consumers',
            campaign_objective: 'brand_awareness',
            geography: 'north_america',
            seasonality: 'q1_regular',
        };

        const res = await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect(res.body.singleResult.errors).toBeUndefined();
        expect(res.body.singleResult.data.getCampaignPrediction.predictedRoi).toBeGreaterThan(0);
        expect(global.fetch).toHaveBeenCalledTimes(1);

        const stats = await getCacheStats();
        expect(stats.isConnected).toBe(false);
    });

    test('invalidatePattern uses non-blocking SCAN iterator rather than blocking KEYS', async () => {
        const variables = {
            platform: 'Google',
            budget: 5500,
            geography: 'north_america',
            seasonality: 'q1_regular',
        };
        await testServer.executeOperation({ query: PREDICTION_QUERY, variables }, { contextValue: authContext });
        expect((await getCacheStats()).totalKeys).toBe(1);

        const deleted = await invalidatePattern('prediction:*');
        expect(deleted).toBe(1);
        expect((await getCacheStats()).totalKeys).toBe(0);
    });
});
