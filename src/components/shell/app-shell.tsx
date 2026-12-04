"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { Command } from "cmdk";
import {
  PanelLeftClose, PanelLeftOpen, Search, Bell, ChevronRight, LogOut, Settings, UserRound, ShieldCheck, CheckCheck, Menu as MenuIcon,
  X, ClipboardCheck, Loader2, CornerDownLeft, Sparkles,
} from "lucide-react";
import { NAV, findNav } from "@/lib/nav";
import { can, ROLES, type Role } from "@/lib/rbac";
import { cn, fmt } from "@/lib/utils";
import { iconFor } from "./icons";
import { LogoMark, Wordmark } from "./logo";
import { Badge, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Popover, Kbd, DemoTag } from "@/components/ui";
import { logoutAction, switchRoleAction } from "@/server/actions/auth";
import { markNotificationsRead } from "@/server/actions/system";
import { toast } from "sonner";

export type ShellUser = { id: string; name: string; email: string; role: Role; title: string | null };
export type ShellNotification = { id: string; title: string; body: string | null; link: string | null; severity: string; read: boolean; createdAt: string };
export type ShellCounts = { approvals: number; exceptions: number; calls: number; unread: number };

export function AppShell({ user, counts, notifications, children }: { user: ShellUser; counts: ShellCounts; notifications: ShellNotification[]; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const pathname = usePathname();

  // Read the persisted preference after hydration (localStorage is unavailable during SSR).
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem("ff-sidebar") === "1");
  }, []);
  const [seenPath, setSeenPath] = React.useState(pathname);
  if (seenPath !== pathname) { setSeenPath(pathname); setMobileOpen(false); }
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem("ff-sidebar", c ? "0" : "1");
      return !c;
    });
  };

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 border-r border-black/20 bg-forest-950 text-white transition-[width] duration-300 ease-out lg:block", collapsed ? "w-[68px]" : "w-[252px]")}>
        <SidebarContent user={user} counts={counts} collapsed={collapsed} onToggle={toggle} />
      </aside>
      {/* Mobile sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-[272px] bg-forest-950 text-white lg:hidden" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", bounce: 0, duration: 0.3 }}>
              <button className="absolute right-3 top-4 rounded p-1 text-white/60 hover:text-white" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
              <SidebarContent user={user} counts={counts} collapsed={false} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} counts={counts} notifications={notifications} onSearch={() => setPaletteOpen(true)} onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 pb-16 pt-5 sm:px-6 lg:px-8">{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} role={user.role} />
    </div>
  );
}

function SidebarContent({ user, counts, collapsed, onToggle }: { user: ShellUser; counts: ShellCounts; collapsed: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const active = findNav(pathname)?.item.href;
  return (
    <div className="relative flex h-full flex-col">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-emerald-500/[0.07] to-transparent" />
      <div className={cn("relative flex h-14 items-center gap-2.5 border-b border-white/[0.06]", collapsed ? "justify-center px-0" : "px-4")}>
        <Link href="/dashboard" className="flex items-center gap-2.5" aria-label="FibreFlow home">
          <LogoMark className="size-7" />
          {!collapsed && <Wordmark dark />}
        </Link>
        {!collapsed && onToggle && (
          <button onClick={onToggle} className="ml-auto rounded-md p-1.5 text-white/40 transition hover:bg-white/5 hover:text-white" aria-label="Collapse sidebar"><PanelLeftClose className="size-4" /></button>
        )}
      </div>
      {collapsed && onToggle && (
        <button onClick={onToggle} className="relative mx-auto mt-2 rounded-md p-1.5 text-white/40 hover:bg-white/5 hover:text-white" aria-label="Expand sidebar"><PanelLeftOpen className="size-4" /></button>
      )}
      <nav className="scrollbar-thin relative flex-1 overflow-y-auto px-2.5 py-3" aria-label="Main">
        {NAV.map((section) => {
          const items = section.items.filter((i) => can(user.role, i.perm));
          if (!items.length) return null;
          return (
            <div key={section.title} className="mb-3">
              {!collapsed ? <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-[0.12em] text-white/30">{section.title}</div> : <div className="mx-3 my-2 h-px bg-white/[0.06]" />}
              {items.map((item) => {
                const Icon = iconFor(item.icon);
                const isActive = active === item.href;
                const count = item.badge ? counts[item.badge] : 0;
                const link = (
                  <Link key={item.href} href={item.href} aria-current={isActive ? "page" : undefined} className={cn("group relative flex h-8 items-center gap-2.5 rounded-lg text-[13px] transition-colors", collapsed ? "justify-center px-0" : "px-2.5", isActive ? "text-white" : "text-white/55 hover:bg-white/[0.04] hover:text-white/90")}>
                    {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-white/[0.08] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
                    {isActive && <motion.span layoutId="nav-bar" className="absolute -left-2.5 top-1.5 h-5 w-[3px] rounded-r bg-emerald-400" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
                    <Icon className={cn("relative size-[17px] shrink-0", isActive ? "text-emerald-300" : "text-white/45 group-hover:text-white/80", item.icon === "Sparkles" && "text-emerald-300")} />
                    {!collapsed && <span className="relative truncate">{item.label}</span>}
                    {!collapsed && count > 0 && <span className="relative ml-auto rounded-md bg-emerald-500/15 px-1.5 text-[10.5px] font-medium text-emerald-300 num">{count}</span>}
                    {collapsed && count > 0 && <span className="absolute right-2.5 top-1.5 size-1.5 rounded-full bg-emerald-400" />}
                  </Link>
                );
                return collapsed ? <div key={item.href} title={item.label}>{link}</div> : link;
              })}
            </div>
          );
        })}
      </nav>
      <div className={cn("relative border-t border-white/[0.06] p-3", collapsed && "px-2")}>
        {!collapsed ? (
          <div className="glass flex items-center gap-2.5 rounded-xl p-2.5">
            <div className="grid size-8 place-items-center rounded-lg bg-emerald-500/15 text-[12px] font-semibold text-emerald-300">{user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</div>
            <div className="min-w-0">
              <div className="truncate text-[12.5px] font-medium">{user.name}</div>
              <div className="truncate text-[11px] text-white/45">{ROLES[user.role].label}</div>
            </div>
          </div>
        ) : (
          <div className="mx-auto grid size-8 place-items-center rounded-lg bg-emerald-500/15 text-[11px] font-semibold text-emerald-300">{user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</div>
        )}
      </div>
    </div>
  );
}

function Topbar({ user, counts, notifications, onSearch, onMenu }: { user: ShellUser; counts: ShellCounts; notifications: ShellNotification[]; onSearch: () => void; onMenu: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const nav = findNav(pathname);
  const crumbs = pathname.split("/").filter(Boolean);
  const [pending, start] = React.useTransition();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button className="rounded-md p-1.5 text-ink-2 hover:bg-sunken lg:hidden" onClick={onMenu} aria-label="Open menu"><MenuIcon className="size-5" /></button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px]">
        <span className="hidden text-ink-3 sm:inline">{nav?.section.title ?? "FibreFlow"}</span>
        <ChevronRight className="hidden size-3.5 text-ink-3 sm:inline" />
        <Link href={nav?.item.href ?? "/dashboard"} className={cn("truncate font-medium", crumbs.length > 1 ? "text-ink-2 hover:text-ink" : "text-ink")}>{nav?.item.label ?? "Dashboard"}</Link>
        {crumbs.length > 1 && (
          <>
            <ChevronRight className="size-3.5 text-ink-3" />
            <span className="truncate font-mono text-[12px] font-medium text-ink">{decodeURIComponent(crumbs[crumbs.length - 1])}</span>
          </>
        )}
      </nav>
      <div className="ml-auto flex items-center gap-1.5">
        <button onClick={onSearch} className="hidden h-8 w-64 shrink-0 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[12.5px] text-ink-3 shadow-[0_1px_1px_rgb(0_0_0/0.02)] transition hover:border-line-strong md:flex" aria-label="Search">
          <Search className="size-3.5 shrink-0" /> <span className="truncate whitespace-nowrap">Search farmers, orders…</span>
          <span className="ml-auto flex gap-0.5"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
        </button>
        <button onClick={onSearch} className="rounded-lg p-2 text-ink-2 hover:bg-sunken md:hidden" aria-label="Search"><Search className="size-4" /></button>
        {can(user.role, "approvals:view") && (
          <Link href="/approvals" className="relative flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] text-ink-2 hover:bg-sunken" aria-label={`${counts.approvals} pending approvals`}>
            <ClipboardCheck className="size-4" />
            <span className="hidden sm:inline">Approvals</span>
            {counts.approvals > 0 && <span className="rounded-md bg-warn-bg px-1.5 text-[11px] font-semibold text-warn num ring-1 ring-warn/20">{counts.approvals}</span>}
          </Link>
        )}
        <Popover
          className="w-[360px] p-0"
          trigger={
            <button className="relative rounded-lg p-2 text-ink-2 hover:bg-sunken" aria-label={`Notifications (${counts.unread} unread)`}>
              <Bell className="size-4" />
              {counts.unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-emerald ring-2 ring-bg" />}
            </button>
          }
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="text-[13px] font-semibold">Notifications</div>
            <button disabled={pending} onClick={() => start(async () => { await markNotificationsRead(); toast.success("All notifications marked as read"); })} className="flex items-center gap-1 text-[12px] text-emerald-strong hover:underline">
              {pending ? <Loader2 className="size-3 animate-spin" /> : <CheckCheck className="size-3.5" />} Mark all read
            </button>
          </div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {notifications.length === 0 && <div className="px-4 py-10 text-center text-[12.5px] text-ink-3">You&apos;re all caught up.</div>}
            {notifications.map((n) => (
              <button key={n.id} onClick={() => n.link && router.push(n.link)} className="flex w-full gap-3 border-b border-line/60 px-4 py-3 text-left transition last:border-0 hover:bg-surface-2">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-line-strong" : n.severity === "critical" ? "bg-bad" : n.severity === "warning" ? "bg-warn" : n.severity === "success" ? "bg-ok" : "bg-info")} />
                <span className="min-w-0">
                  <span className={cn("block text-[12.5px] leading-snug", n.read ? "text-ink-2" : "font-medium text-ink")}>{n.title}</span>
                  {n.body && <span className="block truncate text-[11.5px] text-ink-3">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-ink-3">{fmt.ago(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
          <Link href="/approvals?tab=notifications" className="block border-t border-line px-4 py-2.5 text-center text-[12px] font-medium text-emerald-strong hover:bg-surface-2">View all notifications</Link>
        </Popover>
        <Menu>
          <MenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-sunken" aria-label="Account menu">
              <span className="grid size-7 place-items-center rounded-lg bg-forest-900 text-[11px] font-semibold text-emerald-300">{user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
              <span className="hidden text-left xl:block">
                <span className="block text-[12px] font-medium leading-tight">{user.name}</span>
                <span className="block text-[10.5px] leading-tight text-ink-3">{ROLES[user.role].short}</span>
              </span>
            </button>
          </MenuTrigger>
          <MenuContent className="w-64">
            <div className="px-2.5 py-2">
              <div className="text-[13px] font-medium">{user.name}</div>
              <div className="text-[11.5px] text-ink-3">{user.email}</div>
              <Badge tone="brand" className="mt-1.5">{ROLES[user.role].label}</Badge>
            </div>
            <MenuSeparator />
            <MenuItem onSelect={() => router.push("/admin?tab=profile")}><UserRound /> Profile settings</MenuItem>
            {can(user.role, "admin:manage") && <MenuItem onSelect={() => router.push("/admin")}><Settings /> Administration</MenuItem>}
            <MenuSeparator />
            <MenuLabel>Switch demo role <DemoTag kind="DEMO DATA" className="ml-1" /></MenuLabel>
            {Object.entries(ROLES).map(([k, r]) => (
              <MenuItem key={k} disabled={k === user.role} onSelect={() => start(async () => { await switchRoleAction(k); toast.success(`Now viewing as ${r.label}`); router.refresh(); })}>
                <ShieldCheck /> {r.label}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem danger onSelect={() => logoutAction()}><LogOut /> Sign out</MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
}

type SearchHit = { type: string; id: string; title: string; subtitle: string; href: string };

function CommandPalette({ open, onOpenChange, role }: { open: boolean; onOpenChange: (v: boolean) => void; role: Role }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      if (q.trim().length < 2) return setHits([]);
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setHits((await r.json()).results);
      } catch {}
      setLoading(false);
    }, 160);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, open]);
  if (!open && q) setQ("");
  const go = (href: string) => { onOpenChange(false); router.push(href); };
  const pages = NAV.flatMap((s) => s.items).filter((i) => can(role, i.perm));
  const grouped = hits.reduce<Record<string, SearchHit[]>>((a, h) => ((a[h.type] ??= []).push(h), a), {});

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-start justify-center bg-forest-950/40 px-4 pt-[12vh] backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => onOpenChange(false)}>
          <motion.div initial={{ y: -8, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -8, scale: 0.98 }} transition={{ type: "spring", bounce: 0.15, duration: 0.3 }} className="w-full max-w-[620px] overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-pop)]" onClick={(e) => e.stopPropagation()}>
            <Command shouldFilter={false} label="Global search" onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}>
              <div className="flex items-center gap-2.5 border-b border-line px-4">
                <Search className="size-4 text-ink-3" />
                <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search farmer IDs, names, orders, machines, batches, products, references…" className="h-12 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
                {loading && <Loader2 className="size-4 animate-spin text-ink-3" />}
                <Kbd>ESC</Kbd>
              </div>
              <Command.List className="scrollbar-thin max-h-[420px] overflow-y-auto p-2">
                {q.trim().length >= 2 && !loading && hits.length === 0 && <Command.Empty className="px-3 py-8 text-center text-[13px] text-ink-3">No records match “{q}”.</Command.Empty>}
                {Object.entries(grouped).map(([type, items]) => (
                  <Command.Group key={type} heading={type} className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-3">
                    {items.map((h) => (
                      <Command.Item key={h.type + h.id} value={h.type + h.id} onSelect={() => go(h.href)} className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] data-[selected=true]:bg-sunken">
                        <span className="w-24 shrink-0 font-mono text-[11.5px] text-ink-3">{h.id}</span>
                        <span className="min-w-0 flex-1 truncate">{h.title}<span className="ml-2 text-ink-3">{h.subtitle}</span></span>
                        <CornerDownLeft className="size-3.5 text-ink-3 opacity-0 [[data-selected=true]_&]:opacity-100" />
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
                {q.trim().length < 2 && (
                  <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-3">
                    <Command.Item value="ask" onSelect={() => go("/agents/ask")} className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] data-[selected=true]:bg-sunken">
                      <Sparkles className="size-4 text-emerald" /> Ask FibreFlow — Chief Operations Agent <DemoTag kind="SIMULATED AI" />
                    </Command.Item>
                    {pages.map((p) => {
                      const Icon = iconFor(p.icon);
                      return (
                        <Command.Item key={p.href} value={p.href} onSelect={() => go(p.href)} className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] data-[selected=true]:bg-sunken">
                          <Icon className="size-4 text-ink-3" /> {p.label}
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                )}
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
