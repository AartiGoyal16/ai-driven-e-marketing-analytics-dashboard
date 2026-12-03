const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

const connectDB = async () => {
    try {
        await pool.query('SELECT 1');
        console.log('PostgreSQL connected successfully');

        // Ensure user profile columns exist on existing databases
        await pool.query(`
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
            END $$;
        `);
    } catch (err) {
        console.error('Database connection error:', err);
    }
};

module.exports = { pool, connectDB };
