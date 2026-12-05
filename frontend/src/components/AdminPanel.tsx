'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useMutation } from '@apollo/client/react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  History,
  Megaphone,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CREATE_ORGANIZATION_USER_MUTATION,
  DELETE_USER_MUTATION,
  GET_ALL_USERS,
  GET_SYSTEM_STATS,
  UPDATE_USER_BASIC_INFO_MUTATION,
  UPDATE_USER_ROLE_MUTATION,
} from '@/graphql/campaignMutations';
import {
  AllUsersData,
  Campaign,
  OrganizationSummary,
  PredictionStats,
  SystemStatsData,
  User,
} from '@/types/graphql';
import {
  ASSIGNABLE_ROLES,
  getRoleMeta,
  isSuperAdminRole,
  normalizeRoleKey,
} from '@/lib/roles';
import { formatUsd } from '@/lib/formatters';

interface AdminPanelProps {
  currentUserId?: string;
  currentUserRole?: string;
  currentUserCompany?: string | null;
  campaigns?: Campaign[];
  predictionStats?: PredictionStats;
  onNavigateTab?: (tab: 'campaigns' | 'analytics' | 'history') => void;
}

function buildOrgSummariesFromUsers(users: User[]): OrganizationSummary[] {
  const map = new Map<string, OrganizationSummary>();
  for (const u of users) {
    const orgName = u.company?.trim();
    if (!orgName) continue;
    const role = normalizeRoleKey(u.role);
    if (role === 'super_admin') continue;
    const key = orgName.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        organization: orgName,
        totalUsers: 0,
        adminCount: 0,
        marketingHeadCount: 0,
        analystCount: 0,
        viewerCount: 0,
        latestMemberAt: u.created_at || null,
      });
    }
    const entry = map.get(key)!;
    entry.totalUsers += 1;
    if (role === 'org_admin' || role === 'admin') entry.adminCount += 1;
    else if (role === 'marketing_head') entry.marketingHeadCount += 1;
    else if (role === 'viewer') entry.viewerCount += 1;
    else entry.analystCount += 1;
  }
  return Array.from(map.values()).sort((a, b) => {
    if (b.totalUsers !== a.totalUsers) return b.totalUsers - a.totalUsers;
    return a.organization.localeCompare(b.organization);
  });
}

export default function AdminPanel({
  currentUserId,
  currentUserRole,
  currentUserCompany,
  campaigns = [],
  predictionStats,
  onNavigateTab,
}: AdminPanelProps) {
  const isSuperAdmin = isSuperAdminRole(currentUserRole);
  const orgTitle = currentUserCompany?.trim() || 'Organization';

  const [selectedOrg, setSelectedOrg] = useState<string>('All');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Edit basic info modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editEmail, setEditEmail] = useState('');

  // Add employee modal state (Organization Admin only)
  const [isAddEmployeeOpen, setIsAddEmployeeOpen] = useState(false);
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpJobTitle, setNewEmpJobTitle] = useState('');
  const [newEmpEmail, setNewEmpEmail] = useState('');
  const [newEmpPassword, setNewEmpPassword] = useState('');
  const [newEmpRole, setNewEmpRole] = useState('analyst');
  const [addEmployeeError, setAddEmployeeError] = useState<string | null>(null);

  const { data: statsData, loading: statsLoading, refetch: refetchStats } = useQuery<SystemStatsData>(GET_SYSTEM_STATS, {
    fetchPolicy: 'network-only',
  });

  const { data: usersData, loading: usersLoading, refetch: refetchUsers } = useQuery<AllUsersData>(GET_ALL_USERS, {
    fetchPolicy: 'network-only',
  });

  const [updateUserRole] = useMutation<{
    updateUserRole: { id: string; email: string; role: string; company?: string | null };
  }>(UPDATE_USER_ROLE_MUTATION, {
    onCompleted: (res) => {
      setUpdatingUserId(null);
      setActionError(null);
      const updated = res?.updateUserRole;
      if (updated) {
        const meta = getRoleMeta(updated.role);
        setActionNotice(`Updated role for ${updated.email} to ${meta.label}.`);
      }
      refetchUsers();
      refetchStats();
    },
    onError: (err) => {
      setUpdatingUserId(null);
      setActionNotice(null);
      setActionError(err.message);
    },
  });

  const [updateUserBasicInfo, { loading: savingBasicInfo }] = useMutation<{
    updateUserBasicInfo: User;
  }>(UPDATE_USER_BASIC_INFO_MUTATION, {
    onCompleted: (res) => {
      const updated = res?.updateUserBasicInfo;
      setEditingUser(null);
      setActionError(null);
      if (updated) {
        setActionNotice(`Updated account details for ${updated.name || updated.email}.`);
      }
      refetchUsers();
      refetchStats();
    },
    onError: (err) => {
      setActionError(err.message);
    },
  });

  const [deleteUserMutation] = useMutation<{ deleteUser: boolean }>(DELETE_USER_MUTATION, {
    onCompleted: () => {
      setUpdatingUserId(null);
      setActionError(null);
      setActionNotice('Account deleted permanently.');
      refetchUsers();
      refetchStats();
    },
    onError: (err) => {
      setUpdatingUserId(null);
      setActionNotice(null);
      setActionError(err.message);
    },
  });

  const [createOrganizationUser, { loading: creatingEmployee }] = useMutation<{
    createOrganizationUser: User;
  }>(CREATE_ORGANIZATION_USER_MUTATION, {
    onCompleted: (res) => {
      const created = res?.createOrganizationUser;
      setIsAddEmployeeOpen(false);
      setAddEmployeeError(null);
      setActionError(null);
      setNewEmpName('');
      setNewEmpJobTitle('');
      setNewEmpEmail('');
      setNewEmpPassword('');
      setNewEmpRole('analyst');
      if (created) {
        const meta = getRoleMeta(created.role);
        setActionNotice(`Created employee account for ${created.email} (${meta.label}) in ${orgTitle}.`);
      }
      refetchUsers();
      refetchStats();
    },
    onError: (err) => {
      setAddEmployeeError(err.message);
    },
  });

  const stats = statsData?.getSystemStats;
  const users = useMemo(
    () => (usersData?.getAllUsers || []).filter((u) => Boolean(u.company && u.company.trim())),
    [usersData]
  );

  const organizations: OrganizationSummary[] = useMemo(() => {
    const raw =
      stats?.organizations && stats.organizations.length > 0
        ? stats.organizations
        : buildOrgSummariesFromUsers(users);
    return raw.filter((o) => o.organization && o.organization !== 'Unassigned Organization');
  }, [stats, users]);

  const totalOrganizations = stats?.totalOrganizations ?? organizations.length;

  const filteredUsers = useMemo(() => {
    const search = searchQuery.trim().toLowerCase();
    return users.filter((u: User) => {
      const orgName = u.company?.trim() || '';
      if (!orgName) return false;

      const matchesOrg =
        !isSuperAdmin ||
        selectedOrg === 'All' ||
        orgName.toLowerCase() === selectedOrg.toLowerCase();

      const normRole = normalizeRoleKey(u.role);
      const matchesRole =
        isSuperAdmin ||
        roleFilter === 'All' ||
        (roleFilter === 'org_admin'
          ? normRole === 'org_admin' || normRole === 'admin'
          : roleFilter === 'analyst'
          ? normRole === 'analyst' || normRole === 'user'
          : normRole === roleFilter);

      const matchesSearch =
        !search ||
        (u.name || '').toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        (u.jobTitle || '').toLowerCase().includes(search) ||
        orgName.toLowerCase().includes(search);

      return matchesOrg && matchesRole && matchesSearch;
    });
  }, [users, selectedOrg, roleFilter, searchQuery, isSuperAdmin]);

  // Company-specific marketing snapshot for Organization Admin
  const companyCampaigns = useMemo(() => {
    if (isSuperAdmin) return [];
    const normalizedOrg = currentUserCompany?.trim().toLowerCase();
    if (!normalizedOrg) return campaigns;
    const owned = campaigns.filter(
      (c) => c.organization && c.organization.trim().toLowerCase() === normalizedOrg
    );
    return owned.length > 0 ? owned : campaigns;
  }, [campaigns, currentUserCompany, isSuperAdmin]);

  const companyOwnedCount = useMemo(() => {
    if (isSuperAdmin || !currentUserCompany?.trim()) return 0;
    const normalizedOrg = currentUserCompany.trim().toLowerCase();
    return campaigns.filter(
      (c) => c.organization && c.organization.trim().toLowerCase() === normalizedOrg
    ).length;
  }, [campaigns, currentUserCompany, isSuperAdmin]);

  const companyActiveCount = companyCampaigns.filter(
    (c) => c.status?.toLowerCase() === 'active'
  ).length;
  const companyTotalBudget = companyCampaigns.reduce(
    (acc, c) => acc + Number(c.budget || 0),
    0
  );

  const openEditModal = (u: User) => {
    setActionError(null);
    setActionNotice(null);
    setEditingUser(u);
    setEditName(u.name || '');
    setEditJobTitle(u.jobTitle || '');
    setEditCompany(u.company || '');
    setEditEmail(u.email || '');
  };

  const handleSaveBasicInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editName.trim()) {
      setActionError('Validation Error: Full name cannot be empty.');
      return;
    }
    if (isSuperAdmin && !editCompany.trim()) {
      setActionError('Validation Error: Organization / company name cannot be empty.');
      return;
    }
    setActionError(null);
    updateUserBasicInfo({
      variables: {
        id: editingUser.id,
        name: editName.trim(),
        jobTitle: editJobTitle.trim(),
        company: isSuperAdmin ? editCompany.trim() : undefined,
        email: editEmail.trim(),
      },
    });
  };

  const handleDeleteUser = (u: User) => {
    const label = u.name ? `${u.name} (${u.email})` : u.email;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Are you sure you want to delete ${label}? This action cannot be undone.`)
    ) {
      return;
    }
    setActionNotice(null);
    setActionError(null);
    setUpdatingUserId(u.id);
    deleteUserMutation({ variables: { id: u.id } });
  };

  const handleRoleChange = (user: User, nextRole: string) => {
    if (!nextRole || nextRole === user.role) return;
    setActionNotice(null);
    setActionError(null);
    setUpdatingUserId(user.id);
    updateUserRole({ variables: { id: user.id, role: nextRole } });
  };

  const handleCreateEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    setAddEmployeeError(null);
    if (!newEmpName.trim()) {
      setAddEmployeeError('Employee full name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmpEmail.trim())) {
      setAddEmployeeError('Please enter a valid email address.');
      return;
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/.test(newEmpPassword)) {
      setAddEmployeeError('Password must be at least 8 characters with at least 1 letter and 1 number.');
      return;
    }
    setActionNotice(null);
    createOrganizationUser({
      variables: {
        name: newEmpName.trim(),
        jobTitle: newEmpJobTitle.trim() || null,
        email: newEmpEmail.trim(),
        password: newEmpPassword,
        role: newEmpRole,
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* System / Organization Header Telemetry */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-purple-500" />
              {isSuperAdmin
                ? 'Platform Super Admin Console'
                : `${orgTitle} — Organization Admin Console`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSuperAdmin
                ? 'Manage registered organizations and Organization Admin accounts (internal company employee roles are governed by each Organization Admin)'
                : `Manage registered ${orgTitle} employees, assign limited team roles, and monitor company marketing details`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              refetchStats();
              refetchUsers();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-300 rounded-xl transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Telemetry
          </button>
        </div>

        {statsLoading ? (
          <div className="p-8 text-center text-slate-500 text-xs">Loading system diagnostics...</div>
        ) : stats ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {isSuperAdmin ? (
              <>
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                    Registered Organizations
                  </p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                    {totalOrganizations}
                  </p>
                  <span className="text-[10px] text-slate-500">
                    Verified client organizations
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                    Organization Admins
                  </p>
                  <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">
                    {users.length}
                  </p>
                  <span className="text-[10px] text-slate-500">
                    Admin contacts across registered orgs
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                    Registered Employees
                  </p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                    {users.length}
                  </p>
                  <span className="text-[10px] text-slate-500">
                    Active accounts in {orgTitle}
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                    Company Campaigns
                  </p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                    {companyCampaigns.length}
                  </p>
                  <span className="text-[10px] text-slate-500">
                    {companyOwnedCount > 0
                      ? `${companyOwnedCount} org-owned • ${companyActiveCount} active`
                      : `${companyActiveCount} currently active`}
                  </span>
                </div>
              </>
            )}

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                Active ML Algorithm
              </p>
              <p className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-1 truncate">{stats.bestModel}</p>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400">● {stats.mlEngineStatus}</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                Redis Cache Hit Rate
              </p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {stats.cache?.hitRate || '0.0%'}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {stats.cache?.hits || 0} hits / {stats.cache?.misses || 0} misses • {stats.cache?.totalKeys || 0} keys
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* SUPER ADMIN VIEW: Registered Organizations Directory */}
      {isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-500" />
                Registered Organizations
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click an organization to filter its registered Organization Admin below (accounts without an organization are excluded)
              </p>
            </div>
            {selectedOrg !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedOrg('All')}
                className="px-3 py-1 rounded-lg text-xs font-medium bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition"
              >
                Show All Organizations
              </button>
            )}
          </div>

          {organizations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No registered organizations found yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {organizations.map((org) => {
                const isSelected = selectedOrg.toLowerCase() === org.organization.toLowerCase();
                return (
                  <button
                    key={org.organization}
                    type="button"
                    onClick={() =>
                      setSelectedOrg((prev) =>
                        prev.toLowerCase() === org.organization.toLowerCase() ? 'All' : org.organization
                      )
                    }
                    className={`text-left p-4 rounded-xl border transition ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/30'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {org.organization}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {org.totalUsers} registered {org.totalUsers === 1 ? 'member' : 'members'}
                        </p>
                      </div>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-600 text-white shrink-0">
                          Active Filter
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 font-medium">
                        {org.adminCount} Org Admin
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
                        {org.marketingHeadCount} Mktg Head
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-medium">
                        {org.analystCount} Analyst
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-500/10 text-slate-600 dark:text-slate-400 font-medium">
                        {org.viewerCount} Viewer
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ORG ADMIN VIEW: Company Marketing Details & Overview + Role Matrix */}
      {!isSuperAdmin && (
        <>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap justify-between items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-blue-500" />
                  {orgTitle} Marketing Details & Performance Summary
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time overview of your organization&apos;s campaigns, allocated budgets, and AI forecast audits
                </p>
              </div>
              {onNavigateTab && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('campaigns')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20 transition"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    All Campaigns
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('analytics')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    Analytics & Charts
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('history')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    <History className="w-3.5 h-3.5" />
                    Forecast Audits
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                  Total Budget Portfolio
                </p>
                <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                  {formatUsd(companyTotalBudget)}
                </p>
                <span className="text-[10px] text-slate-500">
                  Across {companyCampaigns.length} workspace campaigns
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                  Org AI Forecasts
                </p>
                <p className="text-xl font-bold text-purple-600 dark:text-purple-400 mt-1">
                  {predictionStats?.totalPredictions ?? stats?.totalPredictions ?? 0}
                </p>
                <span className="text-[10px] text-slate-500">
                  Avg Predicted ROI:{' '}
                  {predictionStats && predictionStats.totalPredictions > 0
                    ? `${predictionStats.avgPredictedRoi.toFixed(2)}x`
                    : '—'}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                  Realized Org ROI
                </p>
                <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  {predictionStats && predictionStats.completedComparisons > 0
                    ? `${predictionStats.avgActualRoi.toFixed(2)}x`
                    : '—'}
                </p>
                <span className="text-[10px] text-slate-500">
                  {predictionStats?.completedComparisons ?? 0} completed audits
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                  Organization Scope
                </p>
                <p className="text-lg font-bold text-slate-900 dark:text-white mt-1 truncate">
                  {orgTitle}
                </p>
                <span className="text-[10px] text-slate-500">
                  Isolated employee & forecast access
                </span>
              </div>
            </div>

            {companyCampaigns.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4">Campaign Name</th>
                      <th className="py-2.5 px-4">Platform</th>
                      <th className="py-2.5 px-4">Allocated Budget</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Scope</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
                    {companyCampaigns.slice(0, 6).map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{c.name}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{c.platform}</td>
                        <td className="py-2.5 px-4 font-mono text-blue-600 dark:text-blue-400">
                          {formatUsd(c.budget ?? c.spend ?? 0)}
                        </td>
                        <td className="py-2.5 px-4 uppercase text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          {c.status}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {c.organization ? c.organization : 'Platform Benchmark'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Role Access Matrix Summary for Organization Admin */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {ASSIGNABLE_ROLES.map((r) => (
              <div
                key={r.value}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${r.badgeClass}`}>
                    {r.label}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{r.description}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {/* User Directory Table (Org Admins for Super Admin | Company Employees for Org Admin) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {isSuperAdmin
                ? 'Organization Admins Directory'
                : `${orgTitle} Employees & Role Permissions`}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSuperAdmin
                ? selectedOrg === 'All'
                  ? 'Viewing registered Organization Admins only — you can edit basic details or delete Org Admin accounts'
                  : `Viewing registered Organization Admins for: ${selectedOrg}`
                : `Full employee control for ${orgTitle}: edit employee details, assign roles from dropdown, or remove accounts`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isSuperAdmin ? 'Search org admin or company...' : 'Search company employee...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search accounts"
                className="pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            {isSuperAdmin ? (
              <select
                value={selectedOrg}
                onChange={(e) => setSelectedOrg(e.target.value)}
                aria-label="Filter by organization"
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="All">All Organizations</option>
                {organizations.map((org) => (
                  <option key={org.organization} value={org.organization}>
                    {org.organization} ({org.adminCount} admin{org.adminCount === 1 ? '' : 's'})
                  </option>
                ))}
              </select>
            ) : (
              <>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  aria-label="Filter by role"
                  className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="All">All Roles</option>
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setAddEmployeeError(null);
                    setIsAddEmployeeOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Employee
                </button>
              </>
            )}
          </div>
        </div>

        {actionNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {actionNotice}
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {actionError}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">{isSuperAdmin ? 'Organization Admin' : 'Employee'}</th>
                <th className="py-3 px-4">Organization</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4 text-right">
                  {isSuperAdmin ? 'Basic Info / Remove' : 'Role & Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
              {usersLoading ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Loading organization accounts...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    {isSuperAdmin
                      ? 'No registered Organization Admins match your filter.'
                      : `No registered employees found in ${orgTitle}.`}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u: User) => {
                  const roleMeta = getRoleMeta(u.role);
                  const isSelf = Boolean(currentUserId && String(u.id) === String(currentUserId));
                  const isBusy = updatingUserId === u.id;
                  const selectRoleValue =
                    normalizeRoleKey(u.role) === 'admin' ? 'org_admin' : normalizeRoleKey(u.role);

                  return (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                          <span>{u.name || '—'}</span>
                          {isSelf && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                              You
                            </span>
                          )}
                        </div>
                        {u.jobTitle && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{u.jobTitle}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          {u.company}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${roleMeta.badgeClass}`}
                        >
                          {roleMeta.label}
                        </span>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                          {roleMeta.permissionsSummary}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">
                        {u.created_at
                          ? new Date(Number(u.created_at) || u.created_at).toLocaleDateString('en-US')
                          : 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {!isSuperAdmin && (
                            <select
                              aria-label={`Assign role for ${u.email}`}
                              value={selectRoleValue}
                              disabled={isBusy || isSelf}
                              title={isSelf ? 'Cannot change your own active Admin session role' : 'Assign employee role'}
                              onChange={(e) => handleRoleChange(u, e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {u.role === 'user' && (
                                <option value="user" disabled>
                                  Standard User (Legacy)
                                </option>
                              )}
                              {ASSIGNABLE_ROLES.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            disabled={isBusy}
                            aria-label={`Edit info for ${u.email}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-medium transition"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            disabled={isBusy || isSelf}
                            title={isSelf ? 'Cannot delete your own active session account' : 'Delete account'}
                            aria-label={`Delete user ${u.email}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50 rounded-lg text-[11px] font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Basic Info Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isSuperAdmin ? 'Edit Organization Admin Details' : 'Edit Employee Basic Info'}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close edit user dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBasicInfo} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Job Title
                </label>
                <input
                  type="text"
                  value={editJobTitle}
                  onChange={(e) => setEditJobTitle(e.target.value)}
                  placeholder="e.g. Marketing Head"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              {isSuperAdmin && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Organization / Company
                  </label>
                  <input
                    type="text"
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBasicInfo}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition disabled:opacity-60"
                >
                  {savingBasicInfo ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Employee Modal (Organization Admin Only) */}
      {isAddEmployeeOpen && !isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={() => setIsAddEmployeeOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-blue-500" />
                  Add Employee to {orgTitle}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Create a team member account scoped strictly to your organization
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddEmployeeOpen(false)}
                aria-label="Close add employee dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addEmployeeError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs">
                {addEmployeeError}
              </div>
            )}

            <form onSubmit={handleCreateEmployee} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={newEmpName}
                  onChange={(e) => setNewEmpName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  required
                  aria-label="Employee Full Name"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Job Title
                  </label>
                  <input
                    type="text"
                    value={newEmpJobTitle}
                    onChange={(e) => setNewEmpJobTitle(e.target.value)}
                    placeholder="e.g. Performance Lead"
                    aria-label="Employee Job Title"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                    Role
                  </label>
                  <select
                    value={newEmpRole}
                    onChange={(e) => setNewEmpRole(e.target.value)}
                    aria-label="New Employee Role"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {ASSIGNABLE_ROLES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={newEmpEmail}
                  onChange={(e) => setNewEmpEmail(e.target.value)}
                  placeholder="employee@company.com"
                  required
                  aria-label="Employee Email Address"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
                  Initial Password
                </label>
                <input
                  type="password"
                  value={newEmpPassword}
                  onChange={(e) => setNewEmpPassword(e.target.value)}
                  placeholder="Min 8 chars, 1 letter & 1 number"
                  required
                  aria-label="Employee Initial Password"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddEmployeeOpen(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingEmployee}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition disabled:opacity-60"
                >
                  {creatingEmployee ? 'Creating Employee...' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
