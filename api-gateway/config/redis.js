const { createClient } = require('redis');

let isRedisConnected = false;
const stats = {
    hits: 0,
    misses: 0,
    writes: 0
};

const redisClient = createClient({
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    socket: {
        reconnectStrategy: (retries) => {
            if (retries > 5) {
                console.warn('Redis reconnection limit reached. Falling back to non-cached execution.');
                return false;
            }
            return Math.min(retries * 500, 3000);
        }
    }
});

redisClient.on('error', (err) => {
    isRedisConnected = false;
    console.error('Redis Client Notice:', err.message);
});

redisClient.on('connect', () => {
    isRedisConnected = true;
});

redisClient.on('end', () => {
    isRedisConnected = false;
});

const connectRedis = async () => {
    try {
        await redisClient.connect();
        isRedisConnected = true;
        console.log('Redis connected successfully to', process.env.REDIS_URL || 'redis://127.0.0.1:6379');
    } catch (err) {
        isRedisConnected = false;
        console.warn('Unable to connect to Redis cache at startup. System will operate in cache-bypass mode.');
    }
};

const safeGet = async (key) => {
    if (!isRedisConnected || !redisClient.isOpen) {
        stats.misses++;
        return null;
    }
    try {
        const val = await redisClient.get(key);
        if (val !== null && val !== undefined) {
            stats.hits++;
        } else {
            stats.misses++;
        }
        return val;
    } catch (err) {
        stats.misses++;
        return null;
    }
};

const safeSet = async (key, seconds, value) => {
    if (!isRedisConnected || !redisClient.isOpen) return false;
    try {
        const ttl = Math.max(1, parseInt(seconds, 10) || 60);
        await redisClient.setEx(key, ttl, value);
        stats.writes++;
        return true;
    } catch (err) {
        console.warn('Redis safeSet failed:', err.message);
        return false;
    }
};

/**
 * Non-blocking key scanning using SCAN (never uses blocking KEYS command).
 */
const scanKeys = async (pattern, count = 100) => {
    if (!isRedisConnected || !redisClient.isOpen) return [];
    const collected = [];
    for await (const batchOrKey of redisClient.scanIterator({ MATCH: pattern, COUNT: count })) {
        if (Array.isArray(batchOrKey)) {
            collected.push(...batchOrKey);
        } else if (batchOrKey) {
            collected.push(batchOrKey);
        }
    }
    return collected;
};

const invalidatePattern = async (pattern) => {
    if (!isRedisConnected || !redisClient.isOpen) return 0;
    try {
        const keys = await scanKeys(pattern);
        if (keys.length > 0) {
            // Delete in batches to avoid oversized command frames
            for (let i = 0; i < keys.length; i += 200) {
                await redisClient.del(keys.slice(i, i + 200));
            }
            console.log(`Invalidated ${keys.length} Redis cache keys matching '${pattern}'`);
        }
        return keys.length;
    } catch (err) {
        console.warn('Redis invalidatePattern error:', err.message);
        return 0;
    }
};

const getCacheStats = async () => {
    let totalKeys = 0;
    if (isRedisConnected && redisClient.isOpen) {
        try {
            totalKeys = await redisClient.dbSize();
        } catch (e) {
            try {
                const scanned = await scanKeys('*');
                totalKeys = scanned.length;
            } catch {
                totalKeys = 0;
            }
        }
    }
    const totalRequests = stats.hits + stats.misses;
    const hitRate = totalRequests > 0 ? ((stats.hits / totalRequests) * 100).toFixed(1) + '%' : '0.0%';
    return {
        isConnected: isRedisConnected && redisClient.isOpen,
        totalKeys,
        hits: stats.hits,
        misses: stats.misses,
        writes: stats.writes,
        hitRate
    };
};

const resetCacheStatsForTests = () => {
    stats.hits = 0;
    stats.misses = 0;
    stats.writes = 0;
};

module.exports = {
    redisClient,
    connectRedis,
    safeGet,
    safeSet,
    scanKeys,
    invalidatePattern,
    getCacheStats,
    resetCacheStatsForTests,
};
