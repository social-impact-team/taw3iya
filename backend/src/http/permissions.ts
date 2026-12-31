import type { Role } from '@shared';

/** The permission matrix. Routes name a permission, never a role. */
const ADMIN_PERMISSIONS = [
  'posts:manage', 'media:upload', 'categories:manage', 'campaigns:manage', 'comments:moderate',
  'users:read', 'users:create', 'users:approve', 'users:sanction', 'users:delete', 'admins:manage',
  'analytics:read', 'analytics:export', 'activity:read', 'settings:manage',
] as const;
export type Permission = (typeof ADMIN_PERMISSIONS)[number];
const matrix: Record<Role, ReadonlySet<Permission>> = { user: new Set(), admin: new Set(ADMIN_PERMISSIONS) };
export const can = (role: string, p: Permission) => matrix[role as Role]?.has(p) ?? false;
