'use client';

import React, { useState } from 'react';
import { useMutation } from '@apollo/client/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Briefcase,
  Building2,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { REGISTER_MUTATION } from '@/graphql/authMutations';
import { useTheme } from '@/components/ThemeProvider';

export default function RegisterPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();

  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [errors, setErrors] = useState<{
    name?: string;
    jobTitle?: string;
    company?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  const [registerUser, { loading, error: apiError }] = useMutation(REGISTER_MUTATION, {
    onCompleted: () => {
      router.push('/');
      router.refresh();
    },
  });

  const validate = () => {
    const newErrors: {
      name?: string;
      jobTitle?: string;
      company?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    } = {};

    if (!name.trim()) {
      newErrors.name = 'Full name is required.';
    } else if (name.trim().length < 2) {
      newErrors.name = 'Name must be at least 2 characters long.';
    }

    if (!jobTitle.trim()) {
      newErrors.jobTitle = 'Job title is required.';
    }

    if (!company.trim()) {
      newErrors.company = 'Company or team name is required.';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      newErrors.email = 'Email address is required.';
    } else if (!emailRegex.test(email)) {
      newErrors.email = 'Please enter a valid email address.';
    }

    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!\%*#?&]{8,}$/;
    if (!password) {
      newErrors.password = 'Password is required.';
    } else if (!passwordRegex.test(password)) {
      newErrors.password =
        'Password must be at least 8 characters long and contain at least one letter and one number.';
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    registerUser({
      variables: {
        name: name.trim(),
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        email: email.trim(),
        password,
      },
    });
  };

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
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 flex items-center justify-center text-white mx-auto mb-3 shadow-lg shadow-blue-600/25">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Register New Organization
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            Onboard your organization and become its Organization Admin
          </p>
        </div>

        {apiError && (
          <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-900/50 border border-rose-200 dark:border-rose-500/50 rounded-xl text-rose-700 dark:text-rose-200 text-xs">
            {apiError.message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
              Full Name
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarti Goyal"
                className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                  errors.name ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
              />
            </div>
            {errors.name && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                Job Title
              </label>
              <div className="relative">
                <Briefcase className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Growth Lead"
                  className={`w-full pl-10 pr-3 py-3 bg-slate-50 dark:bg-slate-950 border ${
                    errors.jobTitle ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                  } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition text-sm`}
                />
              </div>
              {errors.jobTitle && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.jobTitle}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                Organization / Company
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="e.g. Acme Growth"
                  className={`w-full pl-10 pr-3 py-3 bg-slate-50 dark:bg-slate-950 border ${
                    errors.company ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                  } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition text-sm`}
                />
              </div>
              {errors.company && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.company}</p>}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
            Public signup is for <span className="font-semibold text-slate-700 dark:text-slate-300">new organizations only</span> (you become that company&apos;s Organization Admin). Employees of a pre-registered organization are created by their Organization Admin inside Org Admin Console.
          </p>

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
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, 1 letter & 1 number"
                className={`w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                  errors.password ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
              />
            </div>
            {errors.password && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.password}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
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
            disabled={loading}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/20 transition duration-150"
          >
            {loading ? 'Registering Organization...' : 'Register Organization'}
          </button>
        </form>

        <p className="text-xs text-center text-slate-500 dark:text-slate-400 mt-6">
          Already have an account?{' '}
          <Link href="/login" className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
