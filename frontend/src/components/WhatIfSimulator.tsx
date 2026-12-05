'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import { GET_WHAT_IF_ANALYSIS } from '@/graphql/campaignMutations';
import { WhatIfAnalysisData, WhatIfScenario } from '@/types/graphql';

const MIN_SLIDER_BUDGET = 100;
const MIN_EXACT_BUDGET = 100;
const MAX_ALLOWED_BUDGET = 100000;

export default function WhatIfSimulator() {
  const [platform, setPlatform] = useState('Google');
  const [sliderMax, setSliderMax] = useState(50000);
  const [sliderMaxInput, setSliderMaxInput] = useState('50000');
  const [selectedBudget, setSelectedBudget] = useState(5000);
  const [exactBudgetInput, setExactBudgetInput] = useState('5000');
  const [status, setStatus] = useState('active');
  const [campaignObjective, setCampaignObjective] = useState('conversions');

  const applyExactBudget = React.useCallback((rawVal: number) => {
    if (!Number.isFinite(rawVal) || rawVal < MIN_EXACT_BUDGET) return;
    const clean = Math.round(Math.min(MAX_ALLOWED_BUDGET, Math.max(MIN_EXACT_BUDGET, rawVal)) * 100) / 100;
    setSelectedBudget(clean);
    setExactBudgetInput(String(clean));
    if (clean > sliderMax) {
      const nextMax = Math.min(MAX_ALLOWED_BUDGET, Math.ceil(clean));
      setSliderMax(nextMax);
      setSliderMaxInput(String(nextMax));
    }
  }, [sliderMax]);

  const applySliderMax = React.useCallback((rawMax: number) => {
    if (!Number.isFinite(rawMax)) return;
    const cleanMax = Math.round(Math.min(MAX_ALLOWED_BUDGET, Math.max(1000, rawMax)));
    setSliderMax(cleanMax);
    setSliderMaxInput(String(cleanMax));
    if (selectedBudget > cleanMax) {
      setSelectedBudget(cleanMax);
      setExactBudgetInput(String(cleanMax));
    }
  }, [selectedBudget]);

  useEffect(() => {
    const parsed = Number(exactBudgetInput);
    if (!exactBudgetInput.trim() || !Number.isFinite(parsed) || parsed < MIN_EXACT_BUDGET) return;
    const clamped = Math.round(Math.min(MAX_ALLOWED_BUDGET, parsed) * 100) / 100;
    if (Math.abs(clamped - selectedBudget) < 0.001) return;
    const timer = setTimeout(() => {
      applyExactBudget(clamped);
    }, 350);
    return () => clearTimeout(timer);
  }, [exactBudgetInput, selectedBudget, applyExactBudget]);

  const { data, loading, error } = useQuery<WhatIfAnalysisData>(GET_WHAT_IF_ANALYSIS, {
    variables: {
      platform,
      baseBudget: selectedBudget,
      maxBudget: sliderMax,
      status,
      campaignObjective,
    },
    fetchPolicy: 'network-only',
  });

  const analysis = data?.getWhatIfAnalysis;
  const scenarios = (analysis?.scenarios || []).filter((s: WhatIfScenario) => s.budget <= sliderMax + 0.01);
  const optimalScenarioInScope =
    scenarios.length > 0
      ? scenarios.reduce((best, cur) => (cur.predicted_roi > best.predicted_roi ? cur : best), scenarios[0])
      : null;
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
        <div className="flex flex-wrap justify-between items-center gap-3 text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-semibold uppercase">Proposed Budget Slider</span>
          <div className="flex flex-wrap items-center gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                applySliderMax(Number(sliderMaxInput));
              }}
              className="flex items-center gap-1.5"
            >
              <label htmlFor="whatif-max-input" className="text-[11px] text-slate-500 dark:text-slate-400">
                Slider Max ($):
              </label>
              <input
                id="whatif-max-input"
                aria-label="Slider Max Budget"
                type="number"
                min={1000}
                max={MAX_ALLOWED_BUDGET}
                step={500}
                value={sliderMaxInput}
                onChange={(e) => setSliderMaxInput(e.target.value)}
                onBlur={() => {
                  const parsed = Number(sliderMaxInput);
                  if (!Number.isFinite(parsed) || parsed < 1000) {
                    setSliderMaxInput(String(sliderMax));
                  }
                }}
                className="w-24 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200 text-right outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold rounded-lg transition"
              >
                Set
              </button>
            </form>

            <div className="flex items-center gap-1.5">
              <label htmlFor="whatif-budget-input" className="text-[11px] text-slate-500 dark:text-slate-400">
                Exact ($):
              </label>
              <input
                id="whatif-budget-input"
                aria-label="Exact Proposed Budget"
                type="number"
                min={MIN_EXACT_BUDGET}
                max={MAX_ALLOWED_BUDGET}
                step="any"
                value={exactBudgetInput}
                onChange={(e) => setExactBudgetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyExactBudget(Number(exactBudgetInput));
                  }
                }}
                onBlur={() => {
                  const parsed = Number(exactBudgetInput);
                  if (Number.isFinite(parsed) && parsed >= MIN_EXACT_BUDGET) {
                    applyExactBudget(parsed);
                  } else {
                    setExactBudgetInput(String(selectedBudget));
                  }
                }}
                className="w-24 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-blue-600 dark:text-blue-400 text-right outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <span className="text-blue-600 dark:text-blue-400 font-bold text-sm">
              ${selectedBudget.toLocaleString('en-US')} USD
            </span>
          </div>
        </div>
        <input
          aria-label="Proposed Budget Slider"
          type="range"
          min={MIN_SLIDER_BUDGET}
          max={sliderMax}
          step="any"
          value={Math.min(sliderMax, Math.max(MIN_SLIDER_BUDGET, selectedBudget))}
          onChange={(e) => {
            const raw = Number(e.target.value);
            const snapStep = sliderMax > 50000 ? 1000 : 500;
            const snapped = Math.min(sliderMax, Math.max(MIN_SLIDER_BUDGET, Math.round(raw / snapStep) * snapStep));
            setSelectedBudget(snapped);
            setExactBudgetInput(String(snapped));
          }}
          className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-600"
        />
        {/* Linear scale ticks aligned accurately to thumb center position */}
        <div className="relative h-5 text-[10px] text-slate-500 font-mono select-none">
          {(sliderMax === 50000
            ? [100, 10000, 25000, 37500, 50000]
            : Array.from(
                new Set([
                  MIN_SLIDER_BUDGET,
                  Math.round((sliderMax * 0.25) / 500) * 500,
                  Math.round((sliderMax * 0.5) / 500) * 500,
                  Math.round((sliderMax * 0.75) / 500) * 500,
                  sliderMax,
                ])
              )
                .filter((t) => t >= MIN_SLIDER_BUDGET && t <= sliderMax)
                .sort((a, b) => a - b)
          ).map((tick) => {
            const fraction = (tick - MIN_SLIDER_BUDGET) / Math.max(1, sliderMax - MIN_SLIDER_BUDGET);
            const alignClass =
              tick === MIN_SLIDER_BUDGET
                ? 'left-0 translate-x-0 text-left'
                : tick === sliderMax
                ? 'right-0 translate-x-0 text-right'
                : '-translate-x-1/2 text-center';
            const leftStyle =
              tick === MIN_SLIDER_BUDGET || tick === sliderMax
                ? undefined
                : { left: `calc(8px + (100% - 16px) * ${fraction.toFixed(6)})` };
            return (
              <button
                key={tick}
                type="button"
                onClick={() => {
                  setSelectedBudget(tick);
                  setExactBudgetInput(String(tick));
                }}
                style={leftStyle}
                className={`absolute top-0 ${alignClass} hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer ${
                  Math.abs(selectedBudget - tick) < 0.01 ? 'font-bold text-blue-600 dark:text-blue-400' : ''
                }`}
              >
                ${tick.toLocaleString('en-US')}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          ML ensemble trained budget range: $100 – $100,000. Setting Slider Max caps both the slider and comparison table rows.
        </p>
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
                ${(optimalScenarioInScope?.budget ?? analysis.optimal_budget).toLocaleString('en-US')}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">Peak predicted ROI tier</span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-emerald-500/30">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Peak Predicted ROI</p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {(optimalScenarioInScope?.predicted_roi ?? analysis.optimal_roi).toFixed(2)}x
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
                  const isOptimal = optimalScenarioInScope
                    ? Math.abs(s.budget - optimalScenarioInScope.budget) < 0.01
                    : Math.abs(s.budget - analysis.optimal_budget) < 0.01;
                  const isSelected = Math.abs(s.budget - selectedBudget) < 0.01;
                  return (
                    <tr
                      key={s.budget}
                      onClick={() => applyExactBudget(s.budget)}
                      className={`cursor-pointer ${
                        isOptimal
                          ? 'bg-blue-50 dark:bg-blue-500/10 font-semibold'
                          : isSelected
                          ? 'bg-purple-50/70 dark:bg-purple-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3 px-4 text-slate-900 dark:text-white font-mono flex items-center gap-2">
                        ${s.budget.toLocaleString('en-US')}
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
                        {s.predicted_clicks.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4 text-purple-600 dark:text-purple-300 font-mono">
                        {s.predicted_conversions.toLocaleString('en-US')}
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
