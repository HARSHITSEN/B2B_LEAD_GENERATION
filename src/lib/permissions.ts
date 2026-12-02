import type { RoleKey } from "./constants";

export const PERMISSIONS = [
  "leads.read",
  "leads.write",
  "leads.delete",
  "leads.assign",
  "leads.import",
  "leads.export",
  "discovery.run",
  "reports.read",
  "employees.manage",
  "users.manage",
  "settings.read",
  "settings.write",
  "audit.read",
  "ai.use",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  SUPER_ADMIN: ALL,
  ADMIN: ALL,
  SALES_MANAGER: [
    "leads.read",
    "leads.write",
    "leads.delete",
    "leads.assign",
    "leads.import",
    "leads.export",
    "discovery.run",
    "reports.read",
    "employees.manage",
    "settings.read",
    "audit.read",
    "ai.use",
  ],
  SALES_EXECUTIVE: ["leads.read", "leads.write", "reports.read", "ai.use"],
};

export function can(role: RoleKey | undefined | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** Only a Super Admin may create/modify another Super Admin. */
export function canManageRole(actor: RoleKey, target: RoleKey): boolean {
  if (target === "SUPER_ADMIN") return actor === "SUPER_ADMIN";
  return can(actor, "users.manage");
}
