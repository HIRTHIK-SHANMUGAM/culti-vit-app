/** Role-based access control. Shared by server (enforcement) and client (hiding actions). */
export const ROLES = {
  super_admin: { label: "Super Administrator", short: "Super Admin" },
  operations_manager: { label: "Operations Manager", short: "Operations" },
  procurement_manager: { label: "Procurement Manager", short: "Procurement" },
  field_ops_manager: { label: "Field Operations Manager", short: "Field Ops" },
  production_manager: { label: "Production Manager", short: "Production" },
  finance_manager: { label: "Finance Manager", short: "Finance" },
  viewer: { label: "Viewer", short: "Viewer" },
} as const;
export type Role = keyof typeof ROLES;

export const PERMISSIONS = [
  "dashboard:view",
  "farmers:view", "farmers:write",
  "land:view", "land:write", "land:verify",
  "calls:view", "calls:write",
  "procurement:view", "procurement:write",
  "contracts:view", "contracts:write", "pricing:approve",
  "operators:view", "operators:write",
  "dispatch:view", "dispatch:write",
  "inventory:view", "inventory:write", "inventory:adjust",
  "quality:view", "quality:write",
  "production:view", "production:write",
  "maintenance:view", "maintenance:write",
  "products:view", "products:write",
  "economics:view",
  "sales:view", "sales:write",
  "finance:view", "finance:write",
  "analytics:view",
  "exceptions:view", "exceptions:write", "exceptions:close",
  "approvals:view", "approvals:decide",
  "ai:view", "ai:run",
  "admin:manage", "audit:view", "demo:reset",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const views = (...mods: string[]) => mods.map((m) => `${m}:view` as Permission);
const ALL_VIEWS = PERMISSIONS.filter((p) => p.endsWith(":view"));

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [...PERMISSIONS],
  operations_manager: [
    ...ALL_VIEWS.filter((p) => p !== "audit:view"),
    "farmers:write", "land:write", "land:verify", "calls:write", "procurement:write", "operators:write", "dispatch:write",
    "inventory:write", "quality:write", "exceptions:write", "exceptions:close", "approvals:decide", "ai:run",
  ],
  procurement_manager: [
    "dashboard:view", ...views("farmers", "land", "calls", "procurement", "contracts", "dispatch", "inventory", "quality", "exceptions", "approvals", "ai", "analytics"),
    "farmers:write", "land:write", "calls:write", "procurement:write", "contracts:write", "pricing:approve", "exceptions:write", "approvals:decide", "ai:run",
  ],
  field_ops_manager: [
    "dashboard:view", ...views("farmers", "land", "procurement", "operators", "dispatch", "inventory", "quality", "exceptions", "approvals", "ai", "analytics"),
    "operators:write", "dispatch:write", "quality:write", "inventory:write", "exceptions:write", "approvals:decide", "ai:run",
  ],
  production_manager: [
    "dashboard:view", ...views("inventory", "quality", "production", "maintenance", "products", "economics", "operators", "exceptions", "approvals", "ai", "analytics"),
    "inventory:write", "inventory:adjust", "production:write", "maintenance:write", "products:write", "quality:write", "exceptions:write", "approvals:decide", "ai:run",
  ],
  finance_manager: [
    "dashboard:view", ...views("farmers", "procurement", "contracts", "sales", "finance", "economics", "products", "production", "exceptions", "approvals", "ai", "analytics", "audit"),
    "finance:write", "sales:write", "pricing:approve", "exceptions:write", "exceptions:close", "approvals:decide", "ai:run",
  ],
  viewer: ["dashboard:view", ...views("farmers", "land", "procurement", "production", "products", "economics", "sales", "analytics", "ai", "exceptions")],
};

export function can(role: Role | string | undefined, perm: Permission) {
  if (!role) return false;
  return (ROLE_PERMISSIONS[role as Role] ?? []).includes(perm);
}

/** Which approval types each role may decide. */
export const APPROVAL_PERMISSION: Record<string, Permission> = {
  procurement_order: "procurement:write",
  order_dispatch: "procurement:write",
  dispatch_assignments: "dispatch:write",
  price_change: "pricing:approve",
  contract_rate_change: "pricing:approve",
  farmer_account_review: "farmers:write",
  maintenance_task: "maintenance:write",
  financial_adjustment: "finance:write",
  exception_draft: "exceptions:write",
};
