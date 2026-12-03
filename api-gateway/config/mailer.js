const nodemailer = require('nodemailer');

const isPlaceholder = (val) => {
    if (!val) return true;
    const lower = String(val).trim().toLowerCase();
    return (
        lower === 'smtp.example.com' ||
        lower === 'your-email@example.com' ||
        lower === 'your-smtp-app-password' ||
        lower === 'your-gmail@gmail.com'
    );
};

const hasSmtpConfig = () =>
    !isPlaceholder(process.env.SMTP_HOST) &&
    !isPlaceholder(process.env.SMTP_USER) &&
    !isPlaceholder(process.env.SMTP_PASS);

const createTransporter = () => {
    const host = process.env.SMTP_HOST.trim();
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const user = process.env.SMTP_USER.trim();
    // Google App Passwords are often copied with spaces ("xxxx xxxx xxxx xxxx")
    const pass = host.toLowerCase().includes('gmail')
        ? process.env.SMTP_PASS.replace(/\s+/g, '')
        : process.env.SMTP_PASS.trim();

    return nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
    });
};

const sendPasswordResetEmail = async ({ to, code, expiresMinutes = 10 }) => {
    const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@marketpulse.ai';
    const subject = 'MarketPulse AI — Password Reset Verification Code';
    const text = [
        'Password Reset Request',
        '',
        `Your verification code is: ${code}`,
        '',
        `This code expires in ${expiresMinutes} minutes.`,
        'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n');

    const html = `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #0f172a; color: #f1f5f9; border-radius: 14px;">
            <h2 style="margin: 0 0 8px; color: #60a5fa;">MarketPulse AI Security</h2>
            <p style="margin: 0 0 16px; color: #cbd5e1; font-size: 14px;">
                Use the verification code below to confirm your identity and reset your password.
            </p>
            <div style="background: #020617; border: 1px solid #1e293b; border-radius: 10px; padding: 18px; text-align: center; margin: 20px 0;">
                <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #ffffff;">${code}</span>
            </div>
            <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px;">
                This code expires in <strong>${expiresMinutes} minutes</strong> and can only be used once.
            </p>
            <p style="margin: 0; color: #64748b; font-size: 12px;">
                If you did not request a password reset, please ignore this email.
            </p>
        </div>
    `;

    if (hasSmtpConfig()) {
        const transporter = createTransporter();
        const info = await transporter.sendMail({ from, to, subject, text, html });
        console.info(`[MAILER] Verification email sent to ${to} (messageId=${info.messageId})`);
        return { deliveredVia: 'smtp' };
    }

    if (process.env.NODE_ENV === 'production') {
        throw new Error('Email delivery service is not configured.');
    }

    // Development / Test fallback: output to server logs only (never returned in API responses)
    console.info(`\n[MAILER DEV FALLBACK] Password Reset Verification for ${to}: CODE=${code} (expires in ${expiresMinutes}m)\n`);
    return { deliveredVia: 'console' };
};

module.exports = {
    hasSmtpConfig,
    sendPasswordResetEmail,
};
