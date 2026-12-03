const { pool } = require('../config/db');
const bcrypt = require('bcryptjs');

const mapUserRow = (row) => {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name || null,
        email: row.email,
        role: row.role,
        jobTitle: row.job_title || null,
        company: row.company || null,
        bio: row.bio || null,
        avatarAccent: row.avatar_accent || null,
        created_at: row.created_at,
    };
};

const createUser = async (email, plainTextPassword, role = 'user', profile = null) => {
    try {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(plainTextPassword, salt);

        // Check if this is the very first user in the database, if so make them admin
        const countRes = await pool.query('SELECT COUNT(*) FROM users');
        const assignedRole = parseInt(countRes.rows[0].count, 10) === 0 ? 'admin' : (role || 'user');

        const profileObj = typeof profile === 'string' ? { name: profile } : (profile || {});
        const cleanName = profileObj.name && profileObj.name.trim() ? profileObj.name.trim() : null;
        const cleanJobTitle = profileObj.jobTitle && profileObj.jobTitle.trim() ? profileObj.jobTitle.trim() : null;
        const cleanCompany = profileObj.company && profileObj.company.trim() ? profileObj.company.trim() : null;

        const query = `
            INSERT INTO users (name, email, password_hash, role, job_title, company, bio)
            VALUES ($1, $2, $3, $4, $5, $6, NULL)
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;

        const result = await pool.query(query, [
            cleanName,
            email.toLowerCase().trim(),
            passwordHash,
            assignedRole,
            cleanJobTitle,
            cleanCompany,
        ]);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error creating user:', error);
        throw new Error('Failed to create user. Email might already exist.');
    }
};

const getUserByEmail = async (email) => {
    try {
        const query = `SELECT * FROM users WHERE LOWER(email) = LOWER($1);`;
        const result = await pool.query(query, [email.trim()]);
        const row = result.rows[0];
        if (!row) return null;
        return {
            ...mapUserRow(row),
            password_hash: row.password_hash,
        };
    } catch (error) {
        console.error('Error fetching user:', error);
        throw new Error('Failed to fetch user');
    }
};

const getUserById = async (id) => {
    try {
        const query = `
            SELECT id, name, email, role, job_title, company, bio, avatar_accent, created_at
            FROM users WHERE id = $1;
        `;
        const result = await pool.query(query, [id]);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error fetching user by ID:', error);
        throw new Error('Failed to fetch user');
    }
};

const getUserAuthById = async (id) => {
    try {
        const query = `SELECT id, name, email, password_hash, role, created_at FROM users WHERE id = $1;`;
        const result = await pool.query(query, [id]);
        return result.rows[0];
    } catch (error) {
        console.error('Error fetching user auth record by ID:', error);
        throw new Error('Failed to fetch user credentials');
    }
};

const getAllUsers = async () => {
    try {
        const query = `
            SELECT id, name, email, role, job_title, company, bio, avatar_accent, created_at
            FROM users ORDER BY created_at DESC;
        `;
        const result = await pool.query(query);
        return result.rows.map(mapUserRow);
    } catch (error) {
        console.error('Error fetching all users:', error);
        throw new Error('Failed to fetch user accounts.');
    }
};

const updateUserRole = async (id, newRole) => {
    try {
        if (!['admin', 'user'].includes(newRole)) {
            throw new Error("Invalid role specified. Must be 'admin' or 'user'.");
        }
        const query = `
            UPDATE users SET role = $1
            WHERE id = $2
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;
        const result = await pool.query(query, [newRole, id]);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating user role:', error);
        throw new Error('Failed to update user role.');
    }
};

const updateUserProfile = async (id, { name, jobTitle, company, bio, avatarAccent }) => {
    try {
        const query = `
            UPDATE users
            SET name = COALESCE($1, name),
                job_title = COALESCE($2, job_title),
                company = COALESCE($3, company),
                bio = COALESCE($4, bio),
                avatar_accent = COALESCE($5, avatar_accent)
            WHERE id = $6
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;
        const values = [
            name !== undefined ? name.trim() : null,
            jobTitle !== undefined ? jobTitle.trim() : null,
            company !== undefined ? company.trim() : null,
            bio !== undefined ? bio.trim() : null,
            avatarAccent !== undefined ? avatarAccent.trim() : null,
            id,
        ];
        const result = await pool.query(query, values);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating user profile:', error);
        throw new Error('Failed to update user profile.');
    }
};

const updateUserPassword = async (email, plainTextPassword) => {
    try {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(plainTextPassword, salt);

        const query = `
            UPDATE users SET password_hash = $1
            WHERE LOWER(email) = LOWER($2)
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;

        const result = await pool.query(query, [passwordHash, email.trim()]);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating user password:', error);
        throw new Error('Failed to update password');
    }
};

module.exports = {
    createUser,
    getUserByEmail,
    getUserById,
    getUserAuthById,
    getAllUsers,
    updateUserRole,
    updateUserProfile,
    updateUserPassword,
};
