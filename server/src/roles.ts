export const ROLES = ["writer", "validator", "admin"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { writer: 1, validator: 2, admin: 3 };

export function hasRole(userRole: Role, minimum: Role): boolean {
  return RANK[userRole] >= RANK[minimum];
}

export const STATUSES = ["new", "assigned", "pending_validation", "replied", "closed"] as const;
export type Status = (typeof STATUSES)[number];
