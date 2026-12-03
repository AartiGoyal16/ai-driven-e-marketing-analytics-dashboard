'use client';

import React from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  Hash,
  LogOut,
  Mail,
  Settings,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { User } from '@/types/graphql';
import { AVATAR_ACCENTS, getInitials, UserProfileDetails } from '@/lib/userProfile';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  profile: UserProfileDetails;
  onEditProfile: () => void;
  onLogout: () => void;
}

export default function ProfileModal({
  isOpen,
  onClose,
  user,
  profile,
  onEditProfile,
  onLogout,
}: ProfileModalProps) {
  if (!isOpen) return null;

  const accent = AVATAR_ACCENTS[profile.avatarAccent] || AVATAR_ACCENTS.blue;
  const initials = getInitials(profile.displayName, user.email);
  const isAdmin = user.role === 'admin';
  const joinedDate = user.created_at
    ? new Date(Number(user.created_at) || user.created_at).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Active Account';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Banner */}
        <div className={`h-24 bg-gradient-to-r ${accent.gradient} relative`}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile details"
            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/20 hover:bg-black/35 text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Header & Avatar */}
        <div className="px-6 pb-6">
          <div className="flex items-end justify-between -mt-10 mb-4">
            <div
              className={`w-20 h-20 rounded-2xl bg-gradient-to-tr ${accent.gradient} flex items-center justify-center text-white text-2xl font-bold shadow-lg ring-4 ring-white dark:ring-slate-900`}
            >
              {initials}
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                isAdmin
                  ? 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30'
                  : 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30'
              }`}
            >
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <UserIcon className="w-3.5 h-3.5" />}
              {isAdmin ? 'Administrator' : 'Standard User'}
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {profile.displayName}
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {[profile.jobTitle, profile.company].filter(Boolean).join(' • ') ||
                (isAdmin ? 'Platform Administrator' : 'Marketing Member')}
            </p>
          </div>

          {profile.bio ? (
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              {profile.bio}
            </p>
          ) : (
            <p className="mt-3 text-xs italic text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950/40 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-3">
              No bio added yet. Click Edit Profile to add one.
            </p>
          )}

          {/* Details List */}
          <div className="mt-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80">
              <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Mail className="w-4 h-4 text-blue-500" />
                Email Address
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                {user.email}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80">
              <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Briefcase className="w-4 h-4 text-indigo-500" />
                Job Title
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {profile.jobTitle || 'Not specified'}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80">
              <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Building2 className="w-4 h-4 text-emerald-500" />
                Company / Team
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {profile.company || 'Not specified'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80">
                <span className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Hash className="w-3.5 h-3.5 text-purple-500" />
                  Account ID
                </span>
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  #{user.id}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80">
                <span className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Calendar className="w-3.5 h-3.5 text-amber-500" />
                  Member Since
                </span>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {joinedDate}
                </p>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditProfile();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl shadow-md shadow-blue-600/20 transition"
            >
              <Settings className="w-4 h-4" />
              Edit Profile
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold rounded-xl transition"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
