"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { getDict, Lang } from "@/lib/i18n";
import {
  getQueuedTransactions,
  QueuedTransaction,
  syncPendingTransactions,
} from "@/lib/offline-sync";

export interface AppUser {
  userId: string;
  username: string;
  name: string;
  role: "ADMIN" | "STAFF";
  preferredLang: string;
}

interface AppContextValue {
  user: AppUser | null;
  lang: Lang;
  t: ReturnType<typeof getDict>;
  setLang: (lang: Lang) => Promise<void>;
  isOnline: boolean;
  pendingQueue: QueuedTransaction[];
  isSyncing: boolean;
  triggerSync: () => Promise<{ synced: number; failed: number }>;
  refreshUser: () => Promise<void>;
  clearUser: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  initialUser,
  children,
}: {
  initialUser: AppUser | null;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<AppUser | null>(initialUser);
  const [lang, setLangState] = useState<Lang>(
    initialUser?.preferredLang === "ml" ? "ml" : "en"
  );

  useEffect(() => {
    setUser(initialUser);
    if (initialUser?.preferredLang) {
      setLangState(initialUser.preferredLang === "ml" ? "ml" : "en");
    }
  }, [initialUser]);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<QueuedTransaction[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const refreshQueue = useCallback(async () => {
    const items = await getQueuedTransactions();
    setPendingQueue(items);
  }, []);

  const triggerSync = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await syncPendingTransactions();
      await refreshQueue();
      return res;
    } finally {
      setIsSyncing(false);
    }
  }, [refreshQueue]);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    refreshQueue();

    // Register PWA Service Worker
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const handleOnline = () => {
      setIsOnline(true);
      triggerSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleSyncUpdated = () => {
      refreshQueue();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("ckr-sync-updated", handleSyncUpdated);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("ckr-sync-updated", handleSyncUpdated);
    };
  }, [refreshQueue, triggerSync]);

  const setLang = async (newLang: Lang) => {
    setLangState(newLang);
    try {
      await fetch("/api/auth/lang", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang: newLang }),
      });
    } catch {
      // Ignore if offline
    }
  };

  const refreshUser = async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        if (data.user?.preferredLang) {
          setLangState(data.user.preferredLang === "ml" ? "ml" : "en");
        }
      }
    } catch {
      // Ignore offline
    }
  };

  const clearUser = () => {
    setUser(null);
  };

  return (
    <AppContext.Provider
      value={{
        user,
        lang,
        t: getDict(lang),
        setLang,
        isOnline,
        pendingQueue,
        isSyncing,
        triggerSync,
        refreshUser,
        clearUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
