const nodemailer = require('nodemailer');

const hasSmtpConfig = () =>
    Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const createTransporter = () => {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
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
        await transporter.sendMail({ from, to, subject, text, html });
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
