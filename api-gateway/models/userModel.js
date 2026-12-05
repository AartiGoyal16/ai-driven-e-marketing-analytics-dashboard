const { pool } = require('../config/db');
const bcrypt = require('bcryptjs');

const ALLOWED_ROLES = ['super_admin', 'org_admin', 'admin', 'marketing_head', 'analyst', 'viewer', 'user'];
const ORG_ASSIGNABLE_ROLES = ['org_admin', 'marketing_head', 'analyst', 'viewer'];
const ORG_ADMIN_ROLES = ['org_admin', 'admin'];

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

const createUser = async (email, plainTextPassword, role = null, profile = null) => {
    try {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(plainTextPassword, salt);

        const profileObj = typeof profile === 'string' ? { name: profile } : (profile || {});
        const cleanName = profileObj.name && profileObj.name.trim() ? profileObj.name.trim() : null;
        const cleanJobTitle = profileObj.jobTitle && profileObj.jobTitle.trim() ? profileObj.jobTitle.trim() : null;
        const cleanCompany = profileObj.company && profileObj.company.trim() ? profileObj.company.trim() : null;

        // First user ever in PostgreSQL becomes platform super_admin.
        // Otherwise, the first registered member of a new organization becomes that org's org_admin;
        // subsequent members of that same organization start as analyst.
        const countRes = await pool.query('SELECT COUNT(*) FROM users');
        let assignedRole;
        if (parseInt(countRes.rows[0].count, 10) === 0) {
            assignedRole = 'super_admin';
        } else if (role) {
            assignedRole = role;
        } else if (cleanCompany) {
            const orgCountRes = await pool.query(
                'SELECT COUNT(*) FROM users WHERE LOWER(TRIM(company)) = LOWER(TRIM($1))',
                [cleanCompany]
            );
            assignedRole = parseInt(orgCountRes.rows[0].count, 10) === 0 ? 'org_admin' : 'analyst';
        } else {
            assignedRole = 'analyst';
        }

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

const organizationExists = async (company) => {
    if (!company || !company.trim()) return false;
    try {
        const query = `
            SELECT 1 FROM users
            WHERE TRIM(COALESCE(company, '')) <> ''
              AND LOWER(TRIM(company)) = LOWER(TRIM($1))
            LIMIT 1;
        `;
        const result = await pool.query(query, [company.trim()]);
        return result.rows.length > 0;
    } catch (error) {
        console.error('Error checking organization existence:', error);
        throw new Error('Failed to verify organization status.');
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
            FROM users
            WHERE TRIM(COALESCE(company, '')) <> ''
            ORDER BY created_at DESC;
        `;
        const result = await pool.query(query);
        return result.rows.map(mapUserRow);
    } catch (error) {
        console.error('Error fetching all users:', error);
        throw new Error('Failed to fetch user accounts.');
    }
};

const getAllOrganizationAdmins = async () => {
    try {
        const query = `
            SELECT id, name, email, role, job_title, company, bio, avatar_accent, created_at
            FROM users
            WHERE TRIM(COALESCE(company, '')) <> ''
              AND LOWER(role) IN ('org_admin', 'admin')
            ORDER BY LOWER(TRIM(company)) ASC, created_at DESC;
        `;
        const result = await pool.query(query);
        return result.rows.map(mapUserRow);
    } catch (error) {
        console.error('Error fetching organization admins:', error);
        throw new Error('Failed to fetch organization admin accounts.');
    }
};

const getUsersByOrganization = async (company) => {
    if (!company || !company.trim()) return [];
    try {
        const query = `
            SELECT id, name, email, role, job_title, company, bio, avatar_accent, created_at
            FROM users
            WHERE TRIM(COALESCE(company, '')) <> ''
              AND LOWER(TRIM(company)) = LOWER(TRIM($1))
            ORDER BY created_at DESC;
        `;
        const result = await pool.query(query, [company.trim()]);
        return result.rows.map(mapUserRow);
    } catch (error) {
        console.error('Error fetching organization members:', error);
        throw new Error('Failed to fetch organization employees.');
    }
};

const updateUserRole = async (id, newRole) => {
    const normalizedRole = String(newRole || '').trim().toLowerCase();
    if (!ALLOWED_ROLES.includes(normalizedRole)) {
        throw new Error(`Invalid role specified. Must be one of: ${ALLOWED_ROLES.join(', ')}.`);
    }
    try {
        const query = `
            UPDATE users SET role = $1
            WHERE id = $2
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;
        const result = await pool.query(query, [normalizedRole, id]);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating user role:', error);
        throw new Error('Failed to update user role.');
    }
};

const updateUserBasicInfo = async (id, { name, jobTitle, company, email }) => {
    try {
        const query = `
            UPDATE users
            SET name = COALESCE($1, name),
                job_title = COALESCE($2, job_title),
                company = COALESCE($3, company),
                email = COALESCE($4, email)
            WHERE id = $5
            RETURNING id, name, email, role, job_title, company, bio, avatar_accent, created_at;
        `;
        const values = [
            name !== undefined ? (name ? name.trim() : null) : null,
            jobTitle !== undefined ? (jobTitle ? jobTitle.trim() : null) : null,
            company !== undefined && company.trim() ? company.trim() : null,
            email !== undefined && email.trim() ? email.toLowerCase().trim() : null,
            id,
        ];
        const result = await pool.query(query, values);
        return mapUserRow(result.rows[0]);
    } catch (error) {
        console.error('Error updating user basic info:', error);
        if (error.code === '23505') {
            throw new Error('Another account already uses that email address.');
        }
        throw new Error('Failed to update user details.');
    }
};

const deleteUserById = async (id) => {
    try {
        const result = await pool.query('DELETE FROM users WHERE id = $1 RETURNING id;', [id]);
        return result.rowCount > 0;
    } catch (error) {
        console.error('Error deleting user:', error);
        throw new Error('Failed to delete user account.');
    }
};

const summarizeOrganizations = (users = []) => {
    const groups = new Map();
    for (const u of users) {
        const orgName = typeof u.company === 'string' ? u.company.trim() : '';
        if (!orgName) continue;
        const r = String(u.role || 'analyst').toLowerCase();
        if (r === 'super_admin') continue;
        const key = orgName.toLowerCase();
        if (!groups.has(key)) {
            groups.set(key, {
                organization: orgName,
                totalUsers: 0,
                adminCount: 0,
                marketingHeadCount: 0,
                analystCount: 0,
                viewerCount: 0,
                latestMemberAt: u.created_at || null,
            });
        }
        const entry = groups.get(key);
        entry.totalUsers += 1;
        if (r === 'org_admin' || r === 'admin') entry.adminCount += 1;
        else if (r === 'marketing_head') entry.marketingHeadCount += 1;
        else if (r === 'viewer') entry.viewerCount += 1;
        else entry.analystCount += 1;

        if (u.created_at) {
            const curTs = entry.latestMemberAt ? new Date(entry.latestMemberAt).getTime() : 0;
            const nextTs = new Date(u.created_at).getTime();
            if (Number.isFinite(nextTs) && nextTs > curTs) {
                entry.latestMemberAt = u.created_at;
            }
        }
    }
    return Array.from(groups.values()).sort((a, b) => {
        if (b.totalUsers !== a.totalUsers) return b.totalUsers - a.totalUsers;
        return a.organization.localeCompare(b.organization);
    });
};

const getOrganizationsSummary = async (scopeCompany = null) => {
    try {
        const values = [];
        let companyFilter = '';
        if (scopeCompany && scopeCompany.trim()) {
            values.push(scopeCompany.trim());
            companyFilter = `AND LOWER(TRIM(company)) = LOWER(TRIM($${values.length}))`;
        }
        const query = `
            SELECT
                MIN(TRIM(company)) AS organization,
                COUNT(*)::int AS total_users,
                COUNT(*) FILTER (WHERE LOWER(role) IN ('org_admin', 'admin'))::int AS admin_count,
                COUNT(*) FILTER (WHERE LOWER(role) = 'marketing_head')::int AS marketing_head_count,
                COUNT(*) FILTER (WHERE LOWER(role) IN ('analyst', 'user'))::int AS analyst_count,
                COUNT(*) FILTER (WHERE LOWER(role) = 'viewer')::int AS viewer_count,
                MAX(created_at) AS latest_member_at
            FROM users
            WHERE TRIM(COALESCE(company, '')) <> ''
              AND LOWER(role) <> 'super_admin'
              ${companyFilter}
            GROUP BY LOWER(TRIM(company))
            ORDER BY COUNT(*) DESC, organization ASC;
        `;
        const result = await pool.query(query, values);
        return result.rows.map((r) => ({
            organization: r.organization,
            totalUsers: r.total_users,
            adminCount: r.admin_count,
            marketingHeadCount: r.marketing_head_count,
            analystCount: r.analyst_count,
            viewerCount: r.viewer_count,
            latestMemberAt: r.latest_member_at || null,
        }));
    } catch (error) {
        console.error('Error summarizing organizations:', error);
        throw new Error('Failed to fetch registered organizations.');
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
    ALLOWED_ROLES,
    ORG_ASSIGNABLE_ROLES,
    ORG_ADMIN_ROLES,
    createUser,
    getUserByEmail,
    getUserById,
    getUserAuthById,
    getAllUsers,
    organizationExists,
    getAllOrganizationAdmins,
    getUsersByOrganization,
    getOrganizationsSummary,
    summarizeOrganizations,
    updateUserRole,
    updateUserBasicInfo,
    deleteUserById,
    updateUserProfile,
    updateUserPassword,
};
