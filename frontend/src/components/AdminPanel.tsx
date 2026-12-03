'use client';

import React from 'react';
import { useQuery, useMutation } from '@apollo/client/react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { GET_ALL_USERS, GET_SYSTEM_STATS, UPDATE_USER_ROLE_MUTATION } from '@/graphql/campaignMutations';
import { SystemStatsData, AllUsersData, User } from '@/types/graphql';

export default function AdminPanel() {
  const { data: statsData, loading: statsLoading, refetch: refetchStats } = useQuery<SystemStatsData>(GET_SYSTEM_STATS, {
    fetchPolicy: 'network-only',
  });

  const { data: usersData, loading: usersLoading, refetch: refetchUsers } = useQuery<AllUsersData>(GET_ALL_USERS, {
    fetchPolicy: 'network-only',
  });

  const [updateUserRole, { loading: updatingRole }] = useMutation(UPDATE_USER_ROLE_MUTATION, {
    onCompleted: () => {
      refetchUsers();
      refetchStats();
    },
  });

  const stats = statsData?.getSystemStats;
  const users = usersData?.getAllUsers || [];

  const handleToggleRole = (id: string, currentRole: string) => {
    const nextRole = currentRole === 'admin' ? 'user' : 'admin';
    updateUserRole({ variables: { id, role: nextRole } });
  };

  return (
    <div className="space-y-6">
      {/* System Telemetry & Health */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-purple-500" />
              Admin Console & System Statistics
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Microservice infrastructure diagnostics and cache health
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
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Registered Users</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.totalUsers}</p>
              <span className="text-[10px] text-slate-500">PostgreSQL auth store</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Active ML Algorithm</p>
              <p className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-1 truncate">{stats.bestModel}</p>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400">● {stats.mlEngineStatus}</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Redis Cache Hit Rate</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {stats.cache?.hitRate || '0.0%'}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {stats.cache?.hits || 0} hits / {stats.cache?.misses || 0} misses
              </span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">Cached Prediction Keys</p>
              <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">
                {stats.cache?.totalKeys || 0}
              </p>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">TTL 3600s active</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* User Accounts Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">User Accounts & Role Permissions</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage user access levels between standard User and system Admin
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">User Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Account Created</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 bg-white dark:bg-slate-950/40">
              {usersLoading ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Loading accounts...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((u: User) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {u.name || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{u.email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          u.role === 'admin'
                            ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20'
                            : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px]">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleRole(u.id, u.role)}
                        disabled={updatingRole}
                        className="px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] rounded-lg transition"
                      >
                        Change to {u.role === 'admin' ? 'User' : 'Admin'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
