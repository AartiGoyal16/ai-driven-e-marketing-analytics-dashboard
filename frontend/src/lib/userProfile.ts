import { User } from '@/types/graphql';

export type AvatarAccent = 'blue' | 'indigo' | 'emerald' | 'purple' | 'rose' | 'amber';

export interface UserProfileDetails {
  displayName: string;
  jobTitle: string;
  company: string;
  bio: string;
  avatarAccent: AvatarAccent;
}

export const AVATAR_ACCENTS: Record<AvatarAccent, { label: string; gradient: string; ring: string }> = {
  blue: {
    label: 'Ocean Blue',
    gradient: 'from-blue-600 to-cyan-500',
    ring: 'ring-blue-500/30',
  },
  indigo: {
    label: 'Indigo Pulse',
    gradient: 'from-indigo-600 to-violet-500',
    ring: 'ring-indigo-500/30',
  },
  emerald: {
    label: 'Emerald Growth',
    gradient: 'from-emerald-600 to-teal-500',
    ring: 'ring-emerald-500/30',
  },
  purple: {
    label: 'Royal Violet',
    gradient: 'from-purple-600 to-fuchsia-500',
    ring: 'ring-purple-500/30',
  },
  rose: {
    label: 'Coral Rose',
    gradient: 'from-rose-600 to-pink-500',
    ring: 'ring-rose-500/30',
  },
  amber: {
    label: 'Amber Gold',
    gradient: 'from-amber-500 to-orange-500',
    ring: 'ring-amber-500/30',
  },
};

export function formatDefaultName(email?: string): string {
  if (!email) return 'Marketing Analyst';
  const local = email.split('@')[0] || 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getDefaultProfile(user: User): UserProfileDetails {
  return {
    displayName: formatDefaultName(user.email),
    jobTitle: user.role === 'admin' ? 'Platform Administrator' : 'Marketing Strategist',
    company: 'MarketPulse Analytics',
    bio: 'Driving data-informed campaign ROI optimization and multi-channel growth forecasting.',
    avatarAccent: user.role === 'admin' ? 'purple' : 'blue',
  };
}

function getProfileStorageKey(user: User): string {
  return `marketpulse_profile_${user.id || user.email}`;
}

export function loadUserProfile(user: User): UserProfileDetails {
  const fallback = getDefaultProfile(user);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(getProfileStorageKey(user));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserProfileDetails>;
    return {
      displayName: parsed.displayName?.trim() || fallback.displayName,
      jobTitle: parsed.jobTitle?.trim() || fallback.jobTitle,
      company: parsed.company?.trim() || fallback.company,
      bio: parsed.bio !== undefined ? parsed.bio : fallback.bio,
      avatarAccent: parsed.avatarAccent && parsed.avatarAccent in AVATAR_ACCENTS ? parsed.avatarAccent : fallback.avatarAccent,
    };
  } catch {
    return fallback;
  }
}

export function saveUserProfile(user: User, profile: UserProfileDetails): UserProfileDetails {
  const sanitized: UserProfileDetails = {
    displayName: profile.displayName.trim() || formatDefaultName(user.email),
    jobTitle: profile.jobTitle.trim() || (user.role === 'admin' ? 'Platform Administrator' : 'Marketing Strategist'),
    company: profile.company.trim() || 'MarketPulse Analytics',
    bio: profile.bio.trim(),
    avatarAccent: profile.avatarAccent in AVATAR_ACCENTS ? profile.avatarAccent : 'blue',
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getProfileStorageKey(user), JSON.stringify(sanitized));
    } catch {
      // Ignore storage errors
    }
  }
  return sanitized;
}

export function getInitials(displayName?: string, email?: string): string {
  const source = (displayName || '').trim() || formatDefaultName(email);
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
