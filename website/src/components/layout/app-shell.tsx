"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { SCOPE_ALL, useShellStore } from "@/lib/shell-store";
import { subscribeWebsiteRealtime, useWebsiteRealtime } from "@/lib/realtime-client";
import {
  handleWebsiteIncomingNotification,
  resetWebsiteNotificationBatcher,
  resolveWebsiteNotificationLink,
  setWebsiteNotificationMenuOpen,
} from "@/lib/notification-manager";
import { useWebsiteNotificationPrefs, type GroupingWindowMs } from "@/lib/notification-prefs";
import { bindWebsiteAudioUnlock, previewWebsiteNotificationSound } from "@/lib/sound-manager";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { NAV_SECTIONS, canAccess } from "@/lib/nav";
import type { CustomPermissions, RoleMatrix } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useT, T, navKeyFromHref } from "@/lib/i18n";
import { LanguageToggleClient } from "@/components/shared/language-toggle-client";
import { GlobalSearch, MobileGlobalSearch } from "@/components/layout/global-search";
import {
  CompanyScopeSelect,
  type ScopeCompany,
} from "@/components/layout/company-scope-select";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Bell,
  LogOut,
  UserRound,
  ChevronDown,
  Loader2,
  Settings2,
  Volume2,
} from "lucide-react";

export type ShellUser = {
  name: string;
  nameMy?: string | null;
  email: string;
  role: string;
  /** Display name of the role (handles custom roles not present in dicts). */
  roleName?: string;
  photoUrl?: string | null;
  employeeId?: string | null;
  permissions?: CustomPermissions | null;
  rolePermissions?: RoleMatrix | null;
  isSuperAdmin?: boolean;
  companyId?: string | null;
};

export type ShellBranding = {
  siteName: string;
  siteNameMy: string;
  smallLogoUrl: string;
};

type NotificationItem = {
  id: string;
  title: string;
  body: string | null;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
};

const SECTION_I18N: Record<string, string> = {
  Overview: "nav.section.overview",
  Organization: "nav.section.organization",
  "Time & Attendance": "nav.section.time",
  "People Ops": "nav.section.people",
  Resources: "nav.section.resources",
  System: "nav.section.system",
};

function SidebarNav({
  role,
  permissions,
  rolePermissions,
  collapsed,
  onNavigate,
}: {
  role: string;
  permissions?: CustomPermissions | null;
  rolePermissions?: RoleMatrix | null;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const { t } = useT();

  // If pendingHref has already completed navigation to pathname, clear it declaratively without an effect
  const isNavigating =
    pendingHref !== null &&
    (pendingHref === "/dashboard"
      ? pathname !== "/dashboard"
      : !pathname.startsWith(pendingHref));

  const effectivePending = isNavigating ? pendingHref : null;
  const currentPath = effectivePending ?? pathname;

  const sections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => canAccess(role, item, permissions, rolePermissions)),
  })).filter((sec) => sec.items.length > 0);

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-4 px-3 py-2">
      {sections.map((section) => (
        <div key={section.title}>
          {!collapsed ? (
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              <T k={SECTION_I18N[section.title] ?? section.title} />
            </p>
          ) : (
            <div className="mx-3 mb-2 h-px bg-sidebar-border" />
          )}
          <ul className="space-y-1">
            {section.items.map((item) => {
              const active =
                item.href === "/dashboard"
                  ? currentPath === "/dashboard"
                  : currentPath.startsWith(item.href);
              const isItemPending = isNavigating && pendingHref === item.href;
              const Icon = item.icon;
              const label = t(navKeyFromHref(item.href));

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={true}
                    onClick={() => {
                      setPendingHref(item.href);
                      onNavigate?.();
                    }}
                    title={collapsed ? label : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150",
                      collapsed && "justify-center px-0",
                      active
                        ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    )}
                  >
                    <Icon className={cn("h-[18px] w-[18px] shrink-0", isItemPending && "animate-pulse")} />
                    {!collapsed && <span className="truncate flex-1">{label}</span>}
                    {!collapsed && isItemPending && (
                      <Loader2 className="h-3 w-3 animate-spin text-sidebar-primary-foreground/70 shrink-0 ml-auto" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand({ branding, collapsed }: { branding: ShellBranding; collapsed: boolean }) {
  const { bi } = useT();
  const siteName = bi(branding.siteName, branding.siteNameMy);
  return (
    <Link href="/dashboard" className={cn("flex items-center gap-2.5 px-4 py-4", collapsed && "justify-center px-2")}>
      <img
        src={branding.smallLogoUrl || "/logo.svg"}
        alt={`${siteName} logo`}
        className="h-9 w-9 shrink-0 rounded-lg object-contain"
      />
      {!collapsed ? (
        <div className="min-w-0">
          <p className="mm-text truncate text-sm font-semibold leading-tight">{siteName}</p>
          <p className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">
            <T k="shell.hrSystem" />
          </p>
        </div>
      ) : null}
    </Link>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="h-5 w-5 dark:hidden" />
      <Moon className="hidden h-5 w-5 dark:block" />
    </Button>
  );
}

function NotificationSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { prefs, update } = useWebsiteNotificationPrefs();

  const toggleDesktop = async (checked: boolean) => {
    if (checked && typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          update({ desktopEnabled: false });
          return;
        }
      } else if (Notification.permission === "denied") {
        update({ desktopEnabled: false });
        return;
      }
    }
    update({ desktopEnabled: checked });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Volume2 className="h-5 w-5 text-primary" />
            Notification Settings
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label className="text-sm font-semibold">Notification sound</Label>
              <p className="text-xs text-muted-foreground">
                Play an alert when new notifications arrive
              </p>
            </div>
            <Switch
              checked={prefs.soundEnabled}
              onCheckedChange={(v) => update({ soundEnabled: v })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label className="text-sm font-semibold">Desktop notifications</Label>
              <p className="text-xs text-muted-foreground">
                Show browser alerts when tab is in background
              </p>
            </div>
            <Switch
              checked={prefs.desktopEnabled}
              onCheckedChange={toggleDesktop}
            />
          </div>

          <div className="space-y-2 rounded-lg border p-3">
            <Label className="text-sm font-semibold">Notification grouping window</Label>
            <div className="grid grid-cols-3 gap-2">
              {([1000, 3000, 5000] as GroupingWindowMs[]).map((ms) => {
                const active = prefs.groupingWindowMs === ms;
                return (
                  <Button
                    key={ms}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    onClick={() => update({ groupingWindowMs: ms })}
                  >
                    {ms / 1000}s{ms === 3000 ? " (Rec)" : ""}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-lg border p-3">
            <Label className="text-sm font-semibold">Categories</Label>
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                size="sm"
                variant={prefs.categories.assetRequests ? "default" : "outline"}
                onClick={() =>
                  update({
                    categories: {
                      ...prefs.categories,
                      assetRequests: !prefs.categories.assetRequests,
                    },
                  })
                }
              >
                Assets
              </Button>
              <Button
                type="button"
                size="sm"
                variant={prefs.categories.leaveRequests ? "default" : "outline"}
                onClick={() =>
                  update({
                    categories: {
                      ...prefs.categories,
                      leaveRequests: !prefs.categories.leaveRequests,
                    },
                  })
                }
              >
                Leave
              </Button>
              <Button
                type="button"
                size="sm"
                variant={prefs.categories.system ? "default" : "outline"}
                onClick={() =>
                  update({
                    categories: {
                      ...prefs.categories,
                      system: !prefs.categories.system,
                    },
                  })
                }
              >
                System
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            <span>
              Sound: {prefs.soundEnabled ? "Enabled" : "Muted"} · Desktop:{" "}
              {prefs.desktopEnabled ? "Enabled" : "Off"} · Grouping:{" "}
              {prefs.groupingWindowMs / 1000}s
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void previewWebsiteNotificationSound()}
            >
              Test Sound
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NotificationsMenu() {
  const { lang } = useT();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const loadNotifications = useCallback(() => {
    fetch("/api/notifications?limit=30")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const list: NotificationItem[] = data.notifications ?? [];
        setItems(list);
        setUnreadCount(
          typeof data.unreadCount === "number"
            ? data.unreadCount
            : list.filter((n) => !n.isRead).length
        );
      })
      .catch(() => {
        // silent
      });
  }, []);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    const onFocus = () => loadNotifications();
    window.addEventListener("focus", onFocus);
    const unsub = subscribeWebsiteRealtime("notification", () => {
      loadNotifications();
    });
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      unsub();
    };
  }, [loadNotifications]);

  const unread = unreadCount;

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PUT" });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }

  async function handleNotificationClick(n: NotificationItem) {
    if (!n.isRead) {
      fetch(`/api/notifications/${n.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isRead: true }),
      }).catch(() => {});
      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    setWebsiteNotificationMenuOpen(false);
    router.push(resolveWebsiteNotificationLink({ link: n.link, title: n.title }));
  }

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setWebsiteNotificationMenuOpen(next);
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
            <Bell className="h-5 w-5" />
            {unread > 0 ? (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <T k="shell.notifications" />
              <span className="h-2 w-2 rounded-full bg-emerald-500" title="Live" />
            </span>
            <div className="flex items-center gap-2">
              {unread > 0 ? (
                <button onClick={markAllRead} className="text-xs font-medium text-primary hover:underline">
                  <T k="shell.markAllRead" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setWebsiteNotificationMenuOpen(false);
                  setSettingsOpen(true);
                }}
                aria-label="Notification settings"
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <ScrollArea className="max-h-72">
            {items.length === 0 ? (
              <p className={cn("px-3 py-6 text-center text-sm text-muted-foreground", lang === "my" && "mm-text")}>
                <T k="shell.noNotifications" />
              </p>
            ) : (
              items.slice(0, 12).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleNotificationClick(n)}
                  className={cn(
                    "block w-full px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent",
                    !n.isRead && "bg-accent/50"
                  )}
                >
                  <p className={cn("font-medium leading-snug", lang === "my" && "mm-text")}>{n.title}</p>
                  {n.body ? (
                    <p className={cn("mt-0.5 line-clamp-2 text-xs text-muted-foreground", lang === "my" && "mm-text")}>
                      {n.body}
                    </p>
                  ) : null}
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {new Date(n.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </button>
              ))
            )}
          </ScrollArea>
        </DropdownMenuContent>
      </DropdownMenu>

      <NotificationSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}

function UserMenu({ user }: { user: ShellUser }) {
  const { t, bi, lang } = useT();
  const router = useRouter();
  const displayName = bi(user.name, user.nameMy);
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent">
          <Avatar className="h-8 w-8">
            {user.photoUrl ? <AvatarImage src={user.photoUrl} alt={user.name} /> : null}
            <AvatarFallback className="bg-primary text-xs font-semibold text-white">{initials}</AvatarFallback>
          </Avatar>
          <div className="hidden text-left sm:block">
            <p className={cn("max-w-36 truncate text-sm font-medium leading-tight", lang === "my" && "mm-text")}>
              {displayName}
            </p>
            <p className="text-[11px] text-muted-foreground">{user.roleName ?? t(`status.${user.role}`)}</p>
          </div>
          <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className={cn("text-sm font-medium", lang === "my" && "mm-text")}>{displayName}</p>
          <p className="text-xs font-normal text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/dashboard/profile")}>
          <UserRound className="mr-2 h-4 w-4" />
          <T k="shell.myProfile" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
          <LogOut className="mr-2 h-4 w-4" />
          <T k="shell.signOut" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({
  user,
  branding,
  companies,
  children,
}: {
  user: ShellUser;
  branding: ShellBranding;
  /** Companies the user may switch between (superadmin scope select). */
  companies: ScopeCompany[];
  children: React.ReactNode;
}) {
  const { sidebarCollapsed, toggleSidebar, selectedCompanyId } = useShellStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { toast } = useToast();
  const router = useRouter();
  const isSuperAdmin = !!user.isSuperAdmin;

  // Automatically propagate X-Company-Scope header on every same-origin /api/* fetch
  // so every module page (employees, documents, assets, payroll, reports, etc.) respects
  // the active sidebar company scope without per-page boilerplate.
  useEffect(() => {
    if (!isSuperAdmin || typeof window === "undefined") return;
    const origFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const isApiCall =
        urlStr.startsWith("/api/") ||
        urlStr.startsWith(`${window.location.origin}/api/`);

      if (isApiCall) {
        const activeScope = useShellStore.getState().selectedCompanyId;
        if (activeScope && activeScope !== SCOPE_ALL) {
          const headers = new Headers(
            init?.headers ?? (input instanceof Request ? input.headers : undefined)
          );
          if (!headers.has("X-Company-Scope")) {
            headers.set("X-Company-Scope", activeScope);
          }
          return origFetch(input, { ...init, headers });
        }
      }
      return origFetch(input, init);
    };
    return () => {
      window.fetch = origFetch;
    };
  }, [isSuperAdmin]);

  useEffect(() => {
    const unbind = bindWebsiteAudioUnlock();
    return () => {
      unbind();
      resetWebsiteNotificationBatcher();
    };
  }, []);

  useWebsiteRealtime(
    "notification",
    useCallback(
      (payload) => {
        handleWebsiteIncomingNotification(payload, (link) => router.push(link));
        if (payload.action === "CREATED" && payload.title) {
          const targetLink = resolveWebsiteNotificationLink(payload);
          toast({
            title: payload.title,
            description: payload.body,
            className: "cursor-pointer",
            onClick: () => router.push(targetLink),
            action: (
              <ToastAction altText="Open" onClick={() => router.push(targetLink)}>
                Open
              </ToastAction>
            ),
          });
        }
      },
      [toast, router]
    )
  );

  const collapsed = sidebarCollapsed;

  return (
    <div className="min-h-dvh">
      <div className="glass-backdrop" />

      <div className="flex min-h-dvh flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-lg lg:hidden">
          <div className="flex h-14 items-center gap-1.5 px-3 sm:px-4">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-0">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <div className="flex h-full flex-col">
                  <Brand branding={branding} collapsed={false} />
                  {/* Plain overflow container — reliable scroll on every browser */}
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
                    <SidebarNav role={user.role} permissions={user.permissions} rolePermissions={user.rolePermissions} collapsed={false} onNavigate={() => setMobileOpen(false)} />
                  </div>
                  {isSuperAdmin && (
                    <div className="border-t p-3">
                      <CompanyScopeSelect companies={companies} />
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>
            <Brand branding={branding} collapsed />
            <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
              <MobileGlobalSearch />
              <LanguageToggleClient />
              <ThemeToggle />
              <NotificationsMenu />
              <UserMenu user={user} />
            </div>
          </div>
        </header>

        <div className="flex flex-1">
          {/* Desktop sidebar */}
          <aside
            className={cn(
              "sticky top-0 z-30 hidden h-dvh shrink-0 flex-col overflow-hidden border-r bg-sidebar transition-[width] duration-200 lg:flex",
              collapsed ? "w-[76px]" : "w-64"
            )}
          >
            <Brand branding={branding} collapsed={collapsed} />
            {/* min-h-0 + overflow-y-auto: the inner nav scrolls, sidebar stays fixed */}
            <div className="min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
              <SidebarNav role={user.role} permissions={user.permissions} rolePermissions={user.rolePermissions} collapsed={collapsed} />
            </div>
            {isSuperAdmin && (
              <div className={cn("border-t p-3", collapsed && "px-2")}>
                <CompanyScopeSelect companies={companies} collapsed={collapsed} />
              </div>
            )}
          </aside>

          {/* Content column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Desktop top bar */}
            <header className="sticky top-0 z-20 hidden h-16 items-center gap-3 border-b bg-background/70 px-6 backdrop-blur-lg lg:flex">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
              </Button>
              <GlobalSearch />
              <p className="hidden text-sm text-muted-foreground xl:block">
                {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </p>
              <div className="ml-auto flex items-center gap-1.5">
                <LanguageToggleClient />
                <ThemeToggle />
                <NotificationsMenu />
                <UserMenu user={user} />
              </div>
            </header>

            <main key={isSuperAdmin ? selectedCompanyId : "pinned"} className="flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>

            <footer className="mt-auto border-t px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <p className="text-center text-xs text-muted-foreground">
                © {new Date().getFullYear()} {branding.siteName} · <T k="shell.hrSystem" />
              </p>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
