'use client';

import React, { useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import { GET_WHAT_IF_ANALYSIS } from '@/graphql/campaignMutations';
import { WhatIfAnalysisData, WhatIfScenario } from '@/types/graphql';

export default function WhatIfSimulator() {
  const [platform, setPlatform] = useState('Google');
  const [selectedBudget, setSelectedBudget] = useState(5000);
  const [status, setStatus] = useState('active');
  const [campaignObjective, setCampaignObjective] = useState('conversions');

  const { data, loading, error } = useQuery<WhatIfAnalysisData>(GET_WHAT_IF_ANALYSIS, {
    variables: {
      platform,
      baseBudget: selectedBudget,
      status,
      campaignObjective,
    },
    fetchPolicy: 'network-only',
  });

  const analysis = data?.getWhatIfAnalysis;
  const scenarios = analysis?.scenarios || [];
  const isFallback = Boolean(analysis?.isFallback || analysis?.status === 'fallback');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-blue-500" />
            What-If Elasticity Simulator
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Simulate ad budget elasticity across platforms, objectives, and statuses to find the optimal ROI point.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Simulator Platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="Google">Google Ads</option>
            <option value="Meta">Meta / Facebook</option>
            <option value="Instagram">Instagram Ads</option>
            <option value="LinkedIn">LinkedIn Ads</option>
            <option value="TikTok">TikTok Ads</option>
            <option value="YouTube">YouTube Ads</option>
          </select>

          <select
            aria-label="Simulator Objective"
            value={campaignObjective}
            onChange={(e) => setCampaignObjective(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="conversions">Conversions</option>
            <option value="lead_generation">Lead Generation</option>
            <option value="brand_awareness">Brand Awareness</option>
            <option value="traffic">Site Traffic</option>
            <option value="engagement">Engagement</option>
          </select>

          <select
            aria-label="Simulator Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      {/* Interactive Budget Slider */}
      <div className="bg-slate-50 dark:bg-slate-950 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-semibold uppercase">Proposed Budget Slider</span>
          <span className="text-blue-600 dark:text-blue-400 font-bold text-sm">
            ${selectedBudget.toLocaleString()} USD
          </span>
        </div>
        <input
          type="range"
          min="500"
          max="50000"
          step="500"
          value={selectedBudget}
          onChange={(e) => setSelectedBudget(Number(e.target.value))}
          className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-600"
        />
        <div className="flex justify-between text-[10px] text-slate-500 font-mono">
          <span>$500</span>
          <span>$10,000</span>
          <span>$25,000</span>
          <span>$50,000</span>
        </div>
      </div>

      {isFallback && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/40 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            <strong>Fallback Scenario Curve:</strong> Python ML Engine is currently offline. Showing deterministic benchmark heuristic estimates rather than live ML model inference.
          </span>
        </div>
      )}

      {loading && (
        <div className="p-8 text-center text-slate-500 text-xs animate-pulse">
          Simulating diminishing returns across budget tiers...
        </div>
      )}

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-500/40 rounded-xl text-rose-700 dark:text-rose-300 text-xs">
          Simulator error: {error.message}
        </div>
      )}

      {analysis && scenarios.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-blue-500/30">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Optimal Sweet Spot</p>
              <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1">
                ${analysis.optimal_budget.toLocaleString()}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">Peak predicted ROI tier</span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-emerald-500/30">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Peak Predicted ROI</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {analysis.optimal_roi.toFixed(2)}x
              </p>
              <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                {isFallback ? 'Fallback heuristic multiplier' : 'ML model forecast multiplier'}
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-purple-500/30">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Scaling Insight</p>
              <p className="text-xs text-purple-700 dark:text-purple-300 mt-2">
                Higher budgets encounter diminishing marginal conversion efficiency as audience reach saturates.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Budget Tier</th>
                  <th className="py-3 px-4">Predicted ROI</th>
                  <th className="py-3 px-4">Est. Clicks</th>
                  <th className="py-3 px-4">Est. Conversions</th>
                  <th className="py-3 px-4">Conversions / $100</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                {scenarios.map((s: WhatIfScenario) => {
                  const isOptimal = s.budget === analysis.optimal_budget;
                  const isSelected = s.budget === selectedBudget;
                  return (
                    <tr
                      key={s.budget}
                      className={
                        isOptimal
                          ? 'bg-blue-50 dark:bg-blue-500/10 font-semibold'
                          : isSelected
                          ? 'bg-purple-50/70 dark:bg-purple-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-3 px-4 text-slate-900 dark:text-white font-mono flex items-center gap-2">
                        ${s.budget.toLocaleString()}
                        {isOptimal && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-blue-600 text-white font-sans uppercase">
                            Optimal
                          </span>
                        )}
                        {isSelected && !isOptimal && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-purple-600 text-white font-sans uppercase">
                            Selected
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-emerald-600 dark:text-emerald-400 font-mono">
                        {s.predicted_roi.toFixed(2)}x
                      </td>
                      <td className="py-3 px-4 text-blue-600 dark:text-blue-300 font-mono">
                        {s.predicted_clicks.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-purple-600 dark:text-purple-300 font-mono">
                        {s.predicted_conversions.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 font-mono">
                        {s.marginal_efficiency.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
