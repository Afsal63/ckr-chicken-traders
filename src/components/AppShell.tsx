"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingCart,
  Store,
  Truck,
  Building2,
  Users,
  Wallet,
  Package,
  TrendingUp,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  RefreshCw,
  Languages,
  Download,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function AppShell({
  children,
  demoMode = false,
}: {
  children: React.ReactNode;
  demoMode?: boolean;
}) {
  const { user, lang, setLang, t, isOnline, pendingQueue, isSyncing, triggerSync, clearUser } =
    useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosInstallable, setIsIosInstallable] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    const isStandalone =
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true);
    if (isStandalone) return;

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) && !("MSStream" in window);
    if (isIos) {
      setIsIosInstallable(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsIosInstallable(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallPrompt(null);
      }
      return;
    }
    if (isIosInstallable) {
      setShowIosTip((prev) => !prev);
    }
  };

  const navItems = [
    { href: "/dashboard", label: t.nav.dashboard, icon: LayoutDashboard },
    { href: "/purchases", label: t.nav.purchases, icon: ShoppingCart },
    { href: "/sales", label: t.nav.sales, icon: Store },
    { href: "/expenses", label: t.nav.expenses, icon: Truck },
    { href: "/outlets", label: t.nav.outlets, icon: Building2 },
    { href: "/suppliers", label: t.nav.suppliers, icon: Users },
    { href: "/payments", label: t.nav.payments, icon: Wallet },
    { href: "/inventory", label: t.nav.inventory, icon: Package },
    { href: "/pnl", label: t.nav.pnl, icon: TrendingUp },
    { href: "/reports", label: t.nav.reports, icon: FileBarChart2 },
    { href: "/settings", label: t.nav.settings, icon: Settings },
  ];

  const mobileBottomItems = [
    { href: "/dashboard", label: t.nav.dashboard, icon: LayoutDashboard },
    { href: "/purchases", label: t.nav.purchases, icon: ShoppingCart },
    { href: "/sales", label: t.nav.sales, icon: Store },
    { href: "/expenses", label: t.nav.expenses, icon: Truck },
    { href: "/reports", label: t.nav.reports, icon: FileBarChart2 },
  ];

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearUser();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-dvh flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 no-print">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-600 flex items-center justify-center font-black text-white text-lg shrink-0">
              CKR
            </div>
            <div>
              <h1 className="font-bold text-base leading-tight text-white">
                {t.brandName}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">{t.brandSub}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors min-h-11",
                  active
                    ? "bg-amber-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {user && (
            <div className="px-2">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-xs text-amber-400 font-medium">{user.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t.nav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-amber-700 text-white font-black text-xs flex items-center justify-center shrink-0">
                CKR
              </div>
              <span className="font-bold text-slate-900 truncate text-sm sm:text-base">
                {t.brandName}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {demoMode && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                Demo Mode (No DB)
              </span>
            )}
            {/* Offline/Online & Pending Sync Indicator */}
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold",
                isOnline
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              )}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {isOnline ? t.status.online : t.status.offline}
              </span>
            </div>

            {pendingQueue.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!isOnline || isSyncing}
                onClick={() => triggerSync()}
                className="border-amber-400 bg-amber-50 text-amber-900"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")}
                />
                <span>
                  {t.status.syncNow} ({pendingQueue.length})
                </span>
              </Button>
            )}

            {/* Language Toggle EN / ML */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLang(lang === "en" ? "ml" : "en")}
              aria-label="Switch language"
            >
              <Languages className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <span>{lang === "en" ? "മലയാളം" : "English"}</span>
            </Button>

            {(installPrompt || isIosInstallable) && (
              <Button
                type="button"
                size="sm"
                onClick={handleInstallClick}
                aria-label="Install mobile app"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Install App</span>
              </Button>
            )}
          </div>
        </header>

        {showIosTip && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950 flex items-center justify-between gap-2 no-print">
            <span>
              To install on iPhone/iPad: tap the Safari <strong>Share</strong> icon, then choose{" "}
              <strong>Add to Home Screen</strong>.
            </span>
            <button
              type="button"
              onClick={() => setShowIosTip(false)}
              className="font-bold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Mobile Full Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <div
              className="fixed inset-0 bg-slate-900/60"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col h-full z-10">
              <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-amber-600 flex items-center justify-center font-black text-white text-sm">
                    CKR
                  </div>
                  <span className="font-bold text-white">{t.brandName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-2 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {navItems.map((item) => {
                  const active = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium",
                        active
                          ? "bg-amber-600 text-white"
                          : "text-slate-300 hover:bg-slate-800"
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-sm font-medium text-red-300 hover:bg-slate-800"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t.nav.logout}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Page Main Content */}
        <main className="flex-1 p-3 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>

        {/* Mobile Bottom Quick Nav */}
        <nav
          aria-label="Quick mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 safe-bottom-bar no-print"
        >
          <div className="grid grid-cols-5 gap-1 pt-1">
            {mobileBottomItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[11px] font-semibold min-h-12",
                    active ? "text-amber-800 bg-amber-50" : "text-slate-600"
                  )}
                >
                  <Icon className="h-5 w-5 mb-0.5" aria-hidden="true" />
                  <span className="truncate max-w-full">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
