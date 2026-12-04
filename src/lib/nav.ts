import type { Permission } from "./rbac";

export type NavItem = { href: string; label: string; icon: string; perm: Permission; badge?: "approvals" | "exceptions" | "calls" };
export type NavSection = { title: string; items: NavItem[] };

/** Sidebar information architecture (icons are lucide names resolved in the client). */
export const NAV: NavSection[] = [
  { title: "Overview", items: [
    { href: "/dashboard", label: "Command Center", icon: "LayoutDashboard", perm: "dashboard:view" },
    { href: "/agents", label: "AI Agent Center", icon: "Sparkles", perm: "ai:view" },
  ] },
  { title: "Farmer & Procurement", items: [
    { href: "/farmers", label: "Farmer Management", icon: "Users", perm: "farmers:view" },
    { href: "/land", label: "Land Intelligence", icon: "Map", perm: "land:view" },
    { href: "/calls", label: "AI Call Management", icon: "PhoneCall", perm: "calls:view", badge: "calls" },
    { href: "/procurement", label: "Orders & Procurement", icon: "ClipboardList", perm: "procurement:view" },
    { href: "/contracts", label: "Contracts & Pricing", icon: "FileSignature", perm: "contracts:view" },
  ] },
  { title: "Field Operations", items: [
    { href: "/operators", label: "Operator Management", icon: "HardHat", perm: "operators:view" },
    { href: "/dispatch", label: "Dispatch & Scheduling", icon: "Route", perm: "dispatch:view" },
    { href: "/collections", label: "Collection Management", icon: "Truck", perm: "dispatch:view" },
    { href: "/inventory", label: "Inventory", icon: "Warehouse", perm: "inventory:view" },
    { href: "/quality", label: "Quality & Weighment", icon: "Scale", perm: "quality:view" },
  ] },
  { title: "Industrial Operations", items: [
    { href: "/machines", label: "Production & Machines", icon: "Factory", perm: "production:view" },
    { href: "/shifts", label: "Machine Operator Shifts", icon: "CalendarClock", perm: "production:view" },
    { href: "/products", label: "Product Management", icon: "Package", perm: "products:view" },
    { href: "/economics", label: "Product Economics", icon: "ChartPie", perm: "economics:view" },
    { href: "/maintenance", label: "Maintenance & Spares", icon: "Wrench", perm: "maintenance:view" },
  ] },
  { title: "Business Management", items: [
    { href: "/sales", label: "Buyers & Sales", icon: "Handshake", perm: "sales:view" },
    { href: "/finance", label: "Finance & Revenue", icon: "Landmark", perm: "finance:view" },
    { href: "/analytics", label: "Analytics & Reports", icon: "ChartLine", perm: "analytics:view" },
  ] },
  { title: "System", items: [
    { href: "/exceptions", label: "Exception Center", icon: "TriangleAlert", perm: "exceptions:view", badge: "exceptions" },
    { href: "/approvals", label: "Notifications & Approvals", icon: "BellRing", perm: "approvals:view", badge: "approvals" },
    { href: "/admin", label: "Administration", icon: "Settings", perm: "admin:manage" },
    { href: "/audit", label: "Audit Logs", icon: "ScrollText", perm: "audit:view" },
  ] },
];

export function findNav(pathname: string) {
  for (const s of NAV) for (const i of s.items) if (pathname === i.href || pathname.startsWith(i.href + "/")) return { section: s, item: i };
  return null;
}
