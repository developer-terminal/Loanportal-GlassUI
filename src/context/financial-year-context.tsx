"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { apiFetch } from "@/lib/api-client";
import {
  DEFAULT_FINANCIAL_YEAR,
  DEFAULT_FINANCIAL_YEARS,
  FINANCIAL_YEAR_COOKIE,
  normalizeFinancialYears,
  parseFinancialYear,
} from "@/lib/financial-year";

interface FinancialYearContextType {
  financialYear: number;
  availableYears: number[];
  isLoadingYears: boolean;
  setFinancialYear: (year: number) => void;
  addFinancialYear: (year: number) => Promise<{ ok: boolean; error?: string; years?: number[] }>;
  refreshFinancialYears: () => Promise<void>;
}

const FinancialYearContext = React.createContext<FinancialYearContextType | undefined>(undefined);

function readFinancialYearCookie(): number | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${FINANCIAL_YEAR_COOKIE}=`));
  if (!match) return null;
  const raw = decodeURIComponent(match.split("=").slice(1).join("="));
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 2026 && parsed <= 2100 ? parsed : null;
}

function writeFinancialYearCookie(year: number) {
  if (typeof document === "undefined") return;
  document.cookie = `${FINANCIAL_YEAR_COOKIE}=${encodeURIComponent(
    String(year)
  )}; path=/; max-age=31536000; SameSite=Lax`;
}

export function FinancialYearProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [financialYear, setFinancialYearState] = React.useState<number>(DEFAULT_FINANCIAL_YEAR);
  const [availableYears, setAvailableYears] = React.useState<number[]>([...DEFAULT_FINANCIAL_YEARS]);
  const [isLoadingYears, setIsLoadingYears] = React.useState<boolean>(false);

  const syncFromServer = React.useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const cookieYear = readFinancialYearCookie();
      const res = await apiFetch("/api/financial-years");
      if (res.ok) {
        const json = await res.json();
        const serverYears = normalizeFinancialYears(json?.data?.years);
        const defaultYear = parseFinancialYear(json?.data?.defaultYear, DEFAULT_FINANCIAL_YEAR);
        setAvailableYears(serverYears);
        if (cookieYear && serverYears.includes(cookieYear)) {
          setFinancialYearState(cookieYear);
        } else {
          writeFinancialYearCookie(defaultYear);
          setFinancialYearState(defaultYear);
        }
      } else if (cookieYear) {
        setFinancialYearState(cookieYear);
      }
    } catch (err) {
      console.error("Failed to fetch financial years:", err);
      const cookieYear = readFinancialYearCookie();
      if (cookieYear) setFinancialYearState(cookieYear);
    }
  }, [isAuthenticated]);

  React.useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    let ignore = false;
    async function load() {
      setIsLoadingYears(true);
      try {
        const cookieYear = readFinancialYearCookie();
        const res = await apiFetch("/api/financial-years");
        if (ignore) return;
        if (res.ok) {
          const json = await res.json();
          if (ignore) return;
          const serverYears = normalizeFinancialYears(json?.data?.years);
          const defaultYear = parseFinancialYear(json?.data?.defaultYear, DEFAULT_FINANCIAL_YEAR);
          setAvailableYears(serverYears);
          if (cookieYear && serverYears.includes(cookieYear)) {
            setFinancialYearState(cookieYear);
          } else {
            writeFinancialYearCookie(defaultYear);
            setFinancialYearState(defaultYear);
          }
        } else if (cookieYear) {
          setFinancialYearState(cookieYear);
        }
      } catch (err) {
        if (!ignore) {
          console.error("Failed to fetch financial years:", err);
          const cookieYear = readFinancialYearCookie();
          if (cookieYear) setFinancialYearState(cookieYear);
        }
      } finally {
        if (!ignore) setIsLoadingYears(false);
      }
    }
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      ignore = true;
      clearTimeout(id);
    };
  }, [isAuthLoading, isAuthenticated]);

  const setFinancialYear = React.useCallback(
    (year: number) => {
      const validYear = parseFinancialYear(year, DEFAULT_FINANCIAL_YEAR);
      writeFinancialYearCookie(validYear);
      setFinancialYearState(validYear);
      router.refresh();
    },
    [router]
  );

  const addFinancialYear = React.useCallback(async (year: number) => {
    const parsed = Number(year);
    if (!Number.isInteger(parsed) || parsed < 2026 || parsed > 2100) {
      return { ok: false, error: "Enter a valid 4-digit year (2026 - 2100)" };
    }
    try {
      const res = await apiFetch("/api/financial-years", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: parsed }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        return { ok: false, error: json?.error || "Failed to add financial year" };
      }
      const nextYears = normalizeFinancialYears(json?.data?.years);
      setAvailableYears(nextYears);
      return { ok: true, years: nextYears };
    } catch {
      return { ok: false, error: "Network error while adding financial year" };
    }
  }, []);

  const value = React.useMemo(
    () => ({
      financialYear,
      availableYears,
      isLoadingYears,
      setFinancialYear,
      addFinancialYear,
      refreshFinancialYears: syncFromServer,
    }),
    [financialYear, availableYears, isLoadingYears, setFinancialYear, addFinancialYear, syncFromServer]
  );

  return <FinancialYearContext.Provider value={value}>{children}</FinancialYearContext.Provider>;
}

export function useFinancialYear() {
  const ctx = React.useContext(FinancialYearContext);
  if (!ctx) {
    throw new Error("useFinancialYear must be used within FinancialYearProvider");
  }
  return ctx;
}
