const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

const ensureCompatibleSchema = async (clientOrPool = pool) => {
    await clientOrPool.query(`
        DO $$
        BEGIN
            IF to_regclass('public.users') IS NOT NULL THEN
                ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS name VARCHAR(255),
                    ADD COLUMN IF NOT EXISTS job_title VARCHAR(255),
                    ADD COLUMN IF NOT EXISTS company VARCHAR(255),
                    ADD COLUMN IF NOT EXISTS bio TEXT,
                    ADD COLUMN IF NOT EXISTS avatar_accent VARCHAR(50) DEFAULT 'blue';
            END IF;

            IF to_regclass('public.campaigns') IS NOT NULL THEN
                ALTER TABLE campaigns
                    ADD COLUMN IF NOT EXISTS data_source VARCHAR(50) NOT NULL DEFAULT 'historical_demo',
                    ADD COLUMN IF NOT EXISTS dataset_version VARCHAR(100) DEFAULT 'v1-demo',
                    ADD COLUMN IF NOT EXISTS external_campaign_id VARCHAR(255),
                    ADD COLUMN IF NOT EXISTS organization VARCHAR(255),
                    ADD COLUMN IF NOT EXISTS imported_at TIMESTAMP;
            END IF;

            IF to_regclass('public.daily_metrics') IS NOT NULL THEN
                ALTER TABLE daily_metrics
                    ADD COLUMN IF NOT EXISTS data_source VARCHAR(50) NOT NULL DEFAULT 'historical_demo',
                    ADD COLUMN IF NOT EXISTS dataset_version VARCHAR(100) DEFAULT 'v1-demo',
                    ADD COLUMN IF NOT EXISTS revenue DECIMAL(12,2),
                    ADD COLUMN IF NOT EXISTS reported_roi DECIMAL(8,4),
                    ADD COLUMN IF NOT EXISTS imported_at TIMESTAMP;
            END IF;

            IF to_regclass('public.prediction_history') IS NOT NULL THEN
                ALTER TABLE prediction_history
                    ADD COLUMN IF NOT EXISTS data_source VARCHAR(50) NOT NULL DEFAULT 'preview_tracking',
                    ADD COLUMN IF NOT EXISTS dataset_version VARCHAR(100) DEFAULT 'v2.0-synthetic',
                    ADD COLUMN IF NOT EXISTS model_version VARCHAR(100) DEFAULT 'v2.0-synthetic';
            END IF;
        END $$;
    `);

    await clientOrPool.query(`
        CREATE TABLE IF NOT EXISTS dataset_imports (
            id SERIAL PRIMARY KEY,
            data_source VARCHAR(50) NOT NULL,
            dataset_version VARCHAR(100) NOT NULL,
            source_file VARCHAR(255),
            kaggle_url TEXT,
            total_rows INTEGER DEFAULT 0,
            valid_rows INTEGER DEFAULT 0,
            duplicate_rows INTEGER DEFAULT 0,
            invalid_rows INTEGER DEFAULT 0,
            missing_fields_json TEXT,
            warnings_json TEXT,
            imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_campaigns_data_source ON campaigns(data_source);
        CREATE INDEX IF NOT EXISTS idx_daily_metrics_data_source ON daily_metrics(data_source);
        CREATE INDEX IF NOT EXISTS idx_prediction_history_data_source ON prediction_history(data_source);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_campaigns_external_unique
            ON campaigns(data_source, dataset_version, external_campaign_id)
            WHERE external_campaign_id IS NOT NULL;
    `);
};

const connectDB = async () => {
    try {
        await pool.query('SELECT 1');
        console.log('PostgreSQL connected successfully');
        await ensureCompatibleSchema(pool);
    } catch (err) {
        console.error('Database connection error:', err);
    }
};

module.exports = { pool, connectDB, ensureCompatibleSchema };
