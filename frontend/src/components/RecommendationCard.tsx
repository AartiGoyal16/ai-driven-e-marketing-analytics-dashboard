'use client';

import React, { useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { AlertTriangle, BrainCircuit, CheckCircle2, Crown } from 'lucide-react';
import { GET_RECOMMENDATION } from '@/graphql/campaignMutations';
import { RecommendationData, PlatformRanking, Recommendation } from '@/types/graphql';

interface RecommendationCardProps {
  budget: number;
  objective?: string;
  audience?: string;
  onApplyPlatform?: (platform: string, budget: number, recommendation?: Recommendation) => void;
}

export default function RecommendationCard({
  budget,
  objective = 'conversions',
  audience = 'general_consumers',
  onApplyPlatform,
}: RecommendationCardProps) {
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const { data, loading, error } = useQuery<RecommendationData>(GET_RECOMMENDATION, {
    variables: {
      budget: Number(budget) || 1000,
      campaignObjective: objective,
      targetAudience: audience,
    },
    fetchPolicy: 'network-only',
  });

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-slate-500 text-xs animate-pulse">
        Running prescriptive AI recommendation analysis across all 6 ad platforms...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 rounded-2xl p-4 text-xs text-rose-700 dark:text-rose-200">
        Recommendation engine error: {error.message}
      </div>
    );
  }

  if (!data?.getRecommendation) return null;

  const rec = data.getRecommendation;
  const isFallback = Boolean(rec.isFallback || rec.status === 'fallback');

  const handleApply = (platform: string) => {
    if (!platform || !onApplyPlatform) return;
    const validBudget = Number(budget) > 0 ? Number(budget) : 1000;
    onApplyPlatform(platform, validBudget, rec);
    setAppliedNotice(`Applied ${platform} ($${validBudget.toLocaleString()}) to Predictor for review.`);
    setTimeout(() => setAppliedNotice(null), 5000);
  };

  return (
    <div className="bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-950 border border-blue-500/30 rounded-2xl p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Prescriptive AI Campaign Recommendation
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Evaluated for {objective.replace(/_/g, ' ')} targeting {audience.replace(/_/g, ' ')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isFallback && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 uppercase">
              <AlertTriangle className="w-3 h-3" />
              Fallback Heuristic
            </span>
          )}
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 uppercase">
            Best Pick: {rec.recommendedPlatform}
          </span>
        </div>
      </div>

      {appliedNotice && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 rounded-xl text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{appliedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-950/80 p-4 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-1">
          <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
            Recommended Budget Allocation
          </p>
          <p className="text-xl font-extrabold text-blue-600 dark:text-blue-400">
            {rec.recommendedBudgetRange}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Calibrated to avoid diminishing returns
          </p>
        </div>

        <div className="bg-white dark:bg-slate-950/80 p-4 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-1">
          <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
            Competitive Advantage
          </p>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mt-1">
            {rec.comparativeAdvantage}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Peak expected ROI: {rec.bestPredictedRoi.toFixed(2)}x
          </p>
        </div>
      </div>

      {/* Platform Comparative Ranking */}
      <div className="space-y-2 pt-2">
        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          Projected Platform Rankings
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {rec.platformRankings.map((p: PlatformRanking, idx: number) => (
            <div
              key={p.platform}
              className={`p-3 rounded-xl border text-xs transition ${
                idx === 0
                  ? 'bg-blue-50 dark:bg-blue-600/10 border-blue-400/60 dark:border-blue-500/50 shadow-sm'
                  : 'bg-white dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                  {idx === 0 && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                  {p.platform}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                  {p.predicted_roi.toFixed(2)}x
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Clicks: {p.predicted_clicks.toLocaleString()}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Conv: {p.predicted_conversions.toLocaleString()}
              </p>

              {onApplyPlatform && idx === 0 && (
                <button
                  type="button"
                  onClick={() => handleApply(p.platform)}
                  className="mt-2 w-full py-1.5 bg-blue-600 hover:bg-blue-500 text-[10px] font-semibold rounded-lg text-white transition"
                >
                  Apply Recommendation
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
