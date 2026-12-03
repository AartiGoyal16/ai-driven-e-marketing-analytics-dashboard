'use client';

import React, { useState, Suspense } from 'react';
import { useMutation } from '@apollo/client/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Lock, Mail, Moon, Sparkles, Sun } from 'lucide-react';
import { LOGIN_MUTATION } from '@/graphql/authMutations';
import { useTheme } from '@/components/ThemeProvider';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isExpired = searchParams.get('reason') === 'expired';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const sessionNotice = isExpired
    ? 'Session expired or access denied. Please sign in to continue.'
    : null;

  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  const [login, { loading, error: apiError }] = useMutation(LOGIN_MUTATION, {
    onCompleted: () => {
      router.push('/');
      router.refresh();
    },
  });

  const validate = () => {
    const newErrors: { email?: string; password?: string } = {};

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      newErrors.email = 'Email is required.';
    } else if (!emailRegex.test(email)) {
      newErrors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      newErrors.password = 'Password is required.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    login({
      variables: { email, password },
    });
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-xl">
      <div className="mb-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 flex items-center justify-center text-white mx-auto mb-3 shadow-lg shadow-blue-600/25">
          <Sparkles className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Welcome Back</h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
          Sign in to access your AI Marketing Analytics
        </p>
      </div>

      {sessionNotice && (
        <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-500/50 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
          <span>{sessionNotice}</span>
        </div>
      )}

      {apiError && (
        <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-900/50 border border-rose-200 dark:border-rose-500/50 rounded-xl text-rose-700 dark:text-rose-200 text-xs">
          {apiError.message}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
            Email Address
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

        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                errors.password ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
              } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
            />
          </div>
          {errors.password && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.password}</p>}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/20 transition duration-150"
        >
          {loading ? 'Authenticating...' : 'Sign In'}
        </button>
      </form>

      <p className="text-xs text-center text-slate-500 dark:text-slate-400 mt-6">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
          Register here
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  const { theme, toggleTheme } = useTheme();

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

      <Suspense fallback={<div className="text-slate-500 text-sm">Loading...</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
