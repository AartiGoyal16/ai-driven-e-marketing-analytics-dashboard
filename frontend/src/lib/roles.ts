export type CanonicalOrgRole = 'org_admin' | 'marketing_head' | 'analyst' | 'viewer';
export type UserRole = 'super_admin' | CanonicalOrgRole | 'admin' | 'user';

export interface RoleDefinition {
  value: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  permissionsSummary: string;
  badgeClass: string;
}

export const SUPER_ADMIN_DEFINITION: RoleDefinition = {
  value: 'super_admin',
  label: 'Platform Super Admin',
  shortLabel: 'Super Admin',
  description:
    'Platform provider governance: view registered organizations and edit or remove Organization Admin accounts without altering internal company employee roles.',
  permissionsSummary: 'Platform org directory & Org Admin management',
  badgeClass:
    'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30',
};

export const ROLE_DEFINITIONS: Record<CanonicalOrgRole, RoleDefinition> = {
  org_admin: {
    value: 'org_admin',
    label: 'Organization Admin',
    shortLabel: 'Org Admin',
    description:
      'Company administrator: manage registered employees in your organization, assign roles, edit/remove members, and oversee all company marketing data.',
    permissionsSummary: 'Company employees, role governance & all org marketing data',
    badgeClass:
      'bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25',
  },
  marketing_head: {
    value: 'marketing_head',
    label: 'Marketing Head',
    shortLabel: 'Marketing Head',
    description:
      'Full marketing department control: create, edit & delete campaigns, run ML forecasts & simulations, and audit organization predictions.',
    permissionsSummary: 'Full campaigns (incl. delete), ML & org audits',
    badgeClass:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
  },
  analyst: {
    value: 'analyst',
    label: 'Marketing Analyst',
    shortLabel: 'Analyst',
    description:
      'Day-to-day campaign operations: create & edit campaigns, analyze charts, generate ML predictions, and track own forecast audits.',
    permissionsSummary: 'Create/edit campaigns, ML & own audits',
    badgeClass:
      'bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/25',
  },
  viewer: {
    value: 'viewer',
    label: 'Viewer',
    shortLabel: 'Viewer',
    description:
      'Read-only stakeholder access: inspect campaigns, analytics charts, What-If simulator, and export reports without modifying data.',
    permissionsSummary: 'Read-only analytics & exports',
    badgeClass:
      'bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/25',
  },
};

export const ASSIGNABLE_ROLES: RoleDefinition[] = [
  ROLE_DEFINITIONS.org_admin,
  ROLE_DEFINITIONS.marketing_head,
  ROLE_DEFINITIONS.analyst,
  ROLE_DEFINITIONS.viewer,
];

export function normalizeRoleKey(role?: string | null): UserRole {
  const clean = String(role || 'analyst').trim().toLowerCase();
  if (clean === 'super_admin') return 'super_admin';
  if (clean === 'org_admin' || clean === 'admin') return clean as UserRole;
  if (clean === 'marketing_head' || clean === 'analyst' || clean === 'viewer' || clean === 'user') {
    return clean as UserRole;
  }
  return 'analyst';
}

export function getRoleMeta(role?: string | null): RoleDefinition {
  const key = normalizeRoleKey(role);
  if (key === 'super_admin') {
    return SUPER_ADMIN_DEFINITION;
  }
  if (key === 'admin') {
    return {
      ...ROLE_DEFINITIONS.org_admin,
      value: 'admin',
      label: 'Organization Admin',
      shortLabel: 'Admin',
    };
  }
  if (key === 'user') {
    return {
      ...ROLE_DEFINITIONS.analyst,
      value: 'user',
      label: 'Standard User (Analyst)',
      shortLabel: 'User (Analyst)',
    };
  }
  return ROLE_DEFINITIONS[key];
}

export function isSuperAdminRole(role?: string | null): boolean {
  return normalizeRoleKey(role) === 'super_admin';
}

export function isOrgAdminRole(role?: string | null): boolean {
  const key = normalizeRoleKey(role);
  return key === 'org_admin' || key === 'admin';
}

export function isAdminRole(role?: string | null): boolean {
  return isSuperAdminRole(role) || isOrgAdminRole(role);
}

export function canDeleteCampaigns(role?: string | null): boolean {
  const key = normalizeRoleKey(role);
  return key === 'super_admin' || key === 'org_admin' || key === 'admin' || key === 'marketing_head';
}

export function canEditCampaigns(role?: string | null): boolean {
  return normalizeRoleKey(role) !== 'viewer';
}

export function canMutatePredictions(role?: string | null): boolean {
  return normalizeRoleKey(role) !== 'viewer';
}
