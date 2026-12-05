'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';

export interface CampaignData {
  id?: string;
  name: string;
  platform: string;
  budget: number | string;
  status: string;
}

interface CampaignModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CampaignData) => void;
  initialData?: CampaignData | null;
  title?: string;
  loading?: boolean;
  apiError?: string | null;
}

export default function CampaignModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  title = 'Create Campaign',
  loading = false,
  apiError = null,
}: CampaignModalProps) {
  const [name, setName] = useState(initialData?.name || '');
  const [platform, setPlatform] = useState(initialData?.platform || 'Google');
  const [budget, setBudget] = useState(initialData?.budget?.toString() || '1000');
  const [status, setStatus] = useState(initialData?.status || 'active');
  const [errors, setErrors] = useState<{ name?: string; budget?: string }>({});

  const [prevInitialData, setPrevInitialData] = useState(initialData);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen || initialData !== prevInitialData) {
    setPrevIsOpen(isOpen);
    setPrevInitialData(initialData);
    if (initialData) {
      setName(initialData.name || '');
      setPlatform(initialData.platform || 'Google');
      setBudget(initialData.budget?.toString() || '1000');
      setStatus(initialData.status || 'active');
    } else {
      setName('');
      setPlatform('Google');
      setBudget('1000');
      setStatus('active');
    }
    setErrors({});
  }

  if (!isOpen) return null;

  const validate = () => {
    const errs: { name?: string; budget?: string } = {};
    if (!name.trim()) errs.name = 'Campaign name is required.';
    if (!budget || isNaN(Number(budget)) || Number(budget) <= 0 || Number(budget) > 10000000) {
      errs.budget = 'Please enter a valid positive budget up to $10,000,000.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    onSubmit({
      id: initialData?.id,
      name: name.trim(),
      platform,
      budget: parseFloat(budget),
      status,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6 relative transform transition-all scale-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block animate-pulse" />
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close campaign modal"
            className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {apiError && (
          <div className="p-3 bg-rose-50 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-200 text-xs">
            {apiError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
              Campaign Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Q4 Black Friday Awareness"
              className={`w-full px-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                errors.name ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
              } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
            />
            {errors.name && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                Platform
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition"
              >
                <option value="Google">Google Ads</option>
                <option value="Meta">Meta / Facebook</option>
                <option value="Instagram">Instagram Ads</option>
                <option value="LinkedIn">LinkedIn Ads</option>
                <option value="TikTok">TikTok Ads</option>
                <option value="YouTube">YouTube Ads</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                Budget ($ USD)
              </label>
              <input
                type="number"
                min="1"
                step="any"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className={`w-full px-4 py-3 bg-slate-50 dark:bg-slate-950 border ${
                  errors.budget ? 'border-red-500' : 'border-slate-200 dark:border-slate-800'
                } rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition`}
              />
              {errors.budget && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.budget}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
              Campaign Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="draft">Draft</option>
            </select>
          </div>

          <div className="flex justify-end items-center gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 active:scale-95 disabled:bg-blue-800 rounded-xl shadow-lg transition duration-150"
            >
              {loading ? 'Saving...' : initialData?.id ? 'Update Campaign' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
