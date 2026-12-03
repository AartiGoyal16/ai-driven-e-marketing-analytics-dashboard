const crypto = require('crypto');
const { safeGet, safeSet, redisClient } = require('./redis');

const RESET_TTL_SECONDS = 10 * 60; // 10 minutes
const MAX_VERIFY_ATTEMPTS = 5;

// In-memory fallback store used when Redis is offline or during unit tests
const memoryStore = new Map();

const normalizeEmail = (email) => (email || '').trim().toLowerCase();
const getRedisKey = (email) => `pwd_reset:${normalizeEmail(email)}`;

const hashCode = (email, code) => {
    const secret = process.env.JWT_SECRET || 'fallback_reset_secret';
    return crypto
        .createHmac('sha256', secret)
        .update(`${normalizeEmail(email)}:${String(code).trim()}`)
        .digest('hex');
};

const safeHashEqual = (aHex, bHex) => {
    const aBuf = Buffer.from(aHex, 'hex');
    const bBuf = Buffer.from(bHex, 'hex');
    if (aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
};

const readRecord = async (email) => {
    const norm = normalizeEmail(email);
    const key = getRedisKey(norm);

    const redisRaw = await safeGet(key);
    if (redisRaw) {
        try {
            return JSON.parse(redisRaw);
        } catch {
            return null;
        }
    }

    const mem = memoryStore.get(norm);
    if (!mem) return null;
    if (Date.now() > mem.expiresAt) {
        memoryStore.delete(norm);
        return null;
    }
    return mem;
};

const writeRecord = async (email, record) => {
    const norm = normalizeEmail(email);
    const key = getRedisKey(norm);
    const ttlSeconds = Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));

    memoryStore.set(norm, record);
    await safeSet(key, ttlSeconds, JSON.stringify(record));
};

const deleteRecord = async (email) => {
    const norm = normalizeEmail(email);
    const key = getRedisKey(norm);
    memoryStore.delete(norm);
    try {
        if (redisClient && redisClient.isOpen) {
            await redisClient.del(key);
        }
    } catch {
        // Ignore Redis cleanup errors
    }
};

const issueResetCode = async (email) => {
    const code = String(crypto.randomInt(100000, 1000000));
    const record = {
        codeHash: hashCode(email, code),
        expiresAt: Date.now() + RESET_TTL_SECONDS * 1000,
        attempts: 0,
    };
    await writeRecord(email, record);
    return { code, expiresMinutes: RESET_TTL_SECONDS / 60 };
};

const verifyResetCode = async (email, code, { consume = false } = {}) => {
    const cleanCode = String(code || '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
        return { valid: false, reason: 'Verification code must be a 6-digit number.' };
    }

    const record = await readRecord(email);
    if (!record || Date.now() > record.expiresAt) {
        await deleteRecord(email);
        return { valid: false, reason: 'Verification code is invalid or has expired. Please request a new code.' };
    }

    if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
        await deleteRecord(email);
        return { valid: false, reason: 'Too many failed verification attempts. Please request a new code.' };
    }

    const candidateHash = hashCode(email, cleanCode);
    if (!safeHashEqual(record.codeHash, candidateHash)) {
        const nextAttempts = record.attempts + 1;
        if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
            await deleteRecord(email);
            return { valid: false, reason: 'Too many failed verification attempts. Please request a new code.' };
        }
        await writeRecord(email, { ...record, attempts: nextAttempts });
        return { valid: false, reason: 'Invalid verification code. Please check your email and try again.' };
    }

    if (consume) {
        await deleteRecord(email);
    }

    return { valid: true };
};

module.exports = {
    issueResetCode,
    verifyResetCode,
    deleteRecord,
};
