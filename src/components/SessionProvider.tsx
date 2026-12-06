"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { SessionUserDTO } from "@/types/chess";

interface SessionContextValue {
  user: SessionUserDTO | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<SessionUserDTO | null>>;
}

const SessionContext = createContext<SessionContextValue>({
  user: null,
  loading: true,
  refreshSession: async () => {},
  setUser: () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUserDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/session", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
      }
    } catch (err) {
      console.error("Failed to fetch session:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setUser(data.user ?? null);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch session:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, refreshSession, setUser }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
