'use client';

import React, { useEffect, useState } from 'react';
import { useMutation } from '@apollo/client/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  REQUEST_PASSWORD_RESET_MUTATION,
  RESET_PASSWORD_MUTATION,
  VERIFY_RESET_CODE_MUTATION,
} from '@/graphql/authMutations';
import { useTheme } from '@/components/ThemeProvider';

type ResetStep = 'email' | 'verify' | 'password' | 'success';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [apiErrorMessage, setApiErrorMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResendRequest, setIsResendRequest] = useState(false);

  const [errors, setErrors] = useState<{
    email?: string;
    code?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const [requestReset, { loading: requesting }] = useMutation<{
    requestPasswordReset: { success: boolean; message: string; deliveryMode?: string | null };
  }>(REQUEST_PASSWORD_RESET_MUTATION, {
    onCompleted: (data) => {
      setApiErrorMessage(null);
      const baseMsg =
        data?.requestPasswordReset?.message ||
        'Verification code sent. Please check your email.';
      setInfoNotice(
        isResendRequest ? `New OTP issued: ${baseMsg}` : baseMsg
      );
      setIsResendRequest(false);
      setResendCooldown(30);
      setStep('verify');
    },
    onError: (err) => {
      setIsResendRequest(false);
      setApiErrorMessage(err.message);
    },
  });

  const [verifyCode, { loading: verifying }] = useMutation(
    VERIFY_RESET_CODE_MUTATION,
    {
      onCompleted: () => {
        setApiErrorMessage(null);
        setInfoNotice('Email verified. You can now set a new password.');
        setStep('password');
      },
      onError: (err) => {
        setApiErrorMessage(err.message);
      },
    }
  );

  const [resetPasswordMutation, { loading: resetting }] = useMutation(
    RESET_PASSWORD_MUTATION,
    {
      onCompleted: () => {
        setApiErrorMessage(null);
        setStep('success');
      },
      onError: (err) => {
        setApiErrorMessage(err.message);
      },
    }
  );

  const validateEmail = () => {
    const newErrors: { email?: string } = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      newErrors.email = 'Email address is required.';
    } else if (!emailRegex.test(email)) {
      newErrors.email = 'Please enter a valid email address.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateCode = () => {
    const newErrors: { code?: string } = {};
    if (!/^\d{6}$/.test(code.trim())) {
      newErrors.code = 'Please enter the 6-digit verification code sent to your email.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validatePassword = () => {
    const newErrors: { newPassword?: string; confirmPassword?: string } = {};
    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;
    if (!newPassword) {
      newErrors.newPassword = 'New password is required.';
    } else if (!passwordRegex.test(newPassword)) {
      newErrors.newPassword =
        'Password must be at least 8 characters long and contain at least one letter and one number.';
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your new password.';
    } else if (newPassword !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleRequestCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateEmail()) return;
    setApiErrorMessage(null);
    setInfoNotice(null);
    setIsResendRequest(false);
    requestReset({ variables: { email: email.trim() } });
  };

  const handleResendCode = () => {
    if (requesting || resendCooldown > 0) return;
    setApiErrorMessage(null);
    setErrors({});
    setCode('');
    setIsResendRequest(true);
    requestReset({ variables: { email: email.trim() } });
  };

  const handleVerifyCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCode()) return;
    setApiErrorMessage(null);
    verifyCode({ variables: { email: email.trim(), code: code.trim() } });
  };

  const handleResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validatePassword()) return;
    setApiErrorMessage(null);
    resetPasswordMutation({
      variables: {
        email: email.trim(),
        code: code.trim(),
        newPassword,
      },
    });
  };

  const stepIndex = step === 'email' ? 1 : step === 'verify' ? 2 : 3;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex items-center justify-center p-6 relative transition-colors">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle color theme"
        className="absolute top-5 right-5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 shadow-sm hover:border-blue-400 transition"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
      </button>

      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-xl">
        <div className="mb-6 text-center">
          <div className="w-12 h-12 bg-blue-50 dark:bg-blue-600/20 border border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-blue-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
            {step === 'verify' ? <ShieldCheck className="w-6 h-6" /> : <KeyRound className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Reset Password
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            {step === 'email' && 'Enter your email to receive a 6-digit verification code'}
            {step === 'verify' && 'Enter the verification code sent to your inbox'}
            {step === 'password' && 'Create a strong new password for your account'}
            {step === 'success' && 'Your account credentials have been updated'}
          </p>
        </div>

        {/* Stepper Indicator */}
        {step !== 'success' && (
          <div className="grid grid-cols-3 gap-2 mb-6">
            {[
              { num: 1, label: 'Email' },
              { num: 2, label: 'Verify OTP' },
              { num: 3, label: 'Password' },
            ].map((item) => {
              const active = stepIndex === item.num;
              const done = stepIndex > item.num;
              return (
                <div
                  key={item.num}
                  className={`py-1.5 px-2 rounded-lg text-center text-[11px] font-semibold border transition ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-600/15 border-blue-300 dark:border-blue-500/40 text-blue-700 dark:text-blue-300'
                      : done
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400'
                  }`}
                >
                  {item.num}. {item.label}
                </div>
              );
            })}
          </div>
        )}

        {step === 'success' ? (
          <div className="space-y-6 text-center">
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-500/40 rounded-xl text-emerald-800 dark:text-emerald-200 text-sm space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="font-bold text-slate-900 dark:text-white">Password Updated Successfully!</p>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                Your password for <strong>{email}</strong> has been updated. You can now log in with your new credentials.
              </p>
            </div>

            <button
              type="button"
              onClick={() => router.push('/login')}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl shadow-md transition duration-150"
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <>
            {infoNotice && !apiErrorMessage && (
              <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-500/40 rounded-xl text-blue-700 dark:text-blue-200 text-xs">
                {infoNotice}
              </div>
            )}

            {apiErrorMessage && (
              <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-900/50 border border-rose-200 dark:border-rose-500/50 rounded-xl text-rose-700 dark:text-rose-200 text-xs">
                {apiErrorMessage}
              </div>
            )}

            {/* STEP 1: REQUEST EMAIL VERIFICATION CODE */}
            {step === 'email' && (
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Account Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                        errors.email ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                      } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
                    />
                  </div>
                  {errors.email && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.email}</p>}
                </div>

                <button
                  type="submit"
                  disabled={requesting}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/20 transition duration-150"
                >
                  {requesting ? 'Sending Verification Code...' : 'Send Verification Code'}
                </button>
              </form>
            )}

            {/* STEP 2: ENTER 6-DIGIT VERIFICATION CODE */}
            {step === 'verify' && (
              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className={`w-full px-4 py-3 text-center tracking-[0.5em] font-mono text-lg bg-slate-50 dark:bg-slate-950 border ${
                      errors.code ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                    } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
                  />
                  {errors.code && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.code}</p>}
                </div>

                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/20 transition duration-150"
                >
                  {verifying ? 'Verifying Code...' : 'Verify Code'}
                </button>

                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setCode('');
                      setErrors({});
                      setApiErrorMessage(null);
                      setInfoNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change Email
                  </button>

                  <button
                    type="button"
                    disabled={requesting || resendCooldown > 0}
                    onClick={handleResendCode}
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline disabled:text-slate-400 disabled:no-underline font-medium"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${requesting ? 'animate-spin' : ''}`} />
                    {requesting
                      ? 'Resending...'
                      : resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : 'Resend Code'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: SET NEW PASSWORD AFTER EMAIL VERIFICATION */}
            {step === 'password' && (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 chars, 1 letter & 1 number"
                      className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                        errors.newPassword ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                      } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
                    />
                  </div>
                  {errors.newPassword && (
                    <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.newPassword}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                        errors.confirmPassword ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                      } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
                    />
                  </div>
                  {errors.confirmPassword && (
                    <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.confirmPassword}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={resetting}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/20 transition duration-150"
                >
                  {resetting ? 'Updating Password...' : 'Reset Password'}
                </button>
              </form>
            )}

            <p className="text-xs text-center text-slate-500 dark:text-slate-400 mt-6">
              Remembered your password?{' '}
              <Link href="/login" className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
                Sign in here
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
