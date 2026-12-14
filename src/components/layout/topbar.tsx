"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Menu, Plus, Search, Sparkles, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { toast } from "@/components/ui/toaster";
import { useFinancialYear } from "@/context/financial-year-context";
import type { UserRole } from "@/types";

interface TopbarProps {
  onOpenMobileNav: () => void;
  currentUser?: {
    name: string;
    email: string;
    role: UserRole;
    branchName?: string | null;
  } | null;
  dbStatus?: {
    connected: boolean;
    state: string;
  };
}

export function Topbar({
  onOpenMobileNav,
  currentUser,
}: TopbarProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = React.useState("");
  const { financialYear, availableYears, setFinancialYear, addFinancialYear } = useFinancialYear();
  const [isAddYearOpen, setIsAddYearOpen] = React.useState(false);
  const [newYearInput, setNewYearInput] = React.useState("");
  const [isAddingYear, setIsAddingYear] = React.useState(false);
  const addYearBoxRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isAddYearOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (addYearBoxRef.current && !addYearBoxRef.current.contains(e.target as Node)) {
        setIsAddYearOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isAddYearOpen]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      router.push(`/loans?search=${encodeURIComponent(q)}`);
    } else {
      router.push("/loans");
    }
  };

  const handleAddYearSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(newYearInput.trim());
    if (!Number.isInteger(parsed) || parsed < 2026 || parsed > 2100) {
      toast.error("Please enter a valid 4-digit year (2026 - 2100)");
      return;
    }
    setIsAddingYear(true);
    const result = await addFinancialYear(parsed);
    setIsAddingYear(false);
    if (!result.ok) {
      toast.error(result.error || "Failed to add financial year");
      return;
    }
    toast.success(`Financial Year ${parsed} added`);
    setNewYearInput("");
    setIsAddYearOpen(false);
  };

  return (
    <header className="glass-pill sticky top-3 z-30 flex h-14 w-full items-center justify-between gap-3 rounded-full px-3 sm:px-4">
      {/* Left: Mobile Menu + Brand/Welcome */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onOpenMobileNav}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/85 dark:bg-white/15 text-foreground hover:bg-white transition-colors md:hidden cursor-pointer"
          aria-label="Open mobile navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white border border-white/90 p-0.5 shadow-sm overflow-hidden transition-transform group-hover:scale-105">
            <Image
              src="/logo.png"
              alt="Education Loan Portal Logo"
              width={36}
              height={36}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="hidden sm:flex flex-col min-w-0">
            <span className="text-xs font-bold tracking-tight text-foreground truncate">
              EDUCATION LOAN PORTAL
            </span>
            <span className="text-[10px] font-medium text-foreground/75 truncate">
              {currentUser?.branchName ? currentUser.branchName : "Enterprise Loan Hub"}
            </span>
          </div>
        </Link>
      </div>

      {/* Center: High-Contrast Liquid Glass Search Pill + Financial Year Selector */}
      <div className="flex flex-1 items-center justify-end md:justify-center gap-2.5 min-w-0">
        <form
          onSubmit={handleSearch}
          className="hidden md:flex flex-1 max-w-md items-center gap-2 rounded-full bg-white/80 dark:bg-white/10 px-3.5 py-1.5 border border-white/85 dark:border-white/15 shadow-xs transition-all focus-within:bg-white dark:focus-within:bg-white/15 focus-within:ring-2 focus-within:ring-[#722f37]/30"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#881337] to-[#722f37] shadow-xs">
            <Sparkles className="h-2.5 w-2.5 text-white" />
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, SDM ID, or course..."
            className="w-full bg-transparent text-xs font-medium text-foreground placeholder:text-foreground/60 focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Search loans"
            className="text-foreground/70 hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Financial Year Selector */}
        <div ref={addYearBoxRef} className="relative shrink-0">
          <div className="flex items-center gap-1.5 rounded-full bg-white/80 dark:bg-white/10 pl-3 pr-2 py-1.5 border border-white/85 dark:border-white/15 shadow-xs">
            <Calendar className="h-3.5 w-3.5 text-[#722f37] dark:text-rose-300 shrink-0" />
            <span className="hidden lg:inline text-[11px] font-semibold text-foreground/70">
              FY
            </span>
            <select
              aria-label="Financial Year"
              value={financialYear}
              onChange={(e) => {
                const yr = Number(e.target.value);
                setFinancialYear(yr);
                toast.info(`Switched to Financial Year ${yr}`);
              }}
              className="bg-transparent text-xs font-bold text-foreground focus:outline-none cursor-pointer pr-1"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr} className="bg-background text-foreground">
                  {yr}
                </option>
              ))}
            </select>

            {currentUser?.role === "SUPERADMIN" && (
              <button
                type="button"
                onClick={() => {
                  const nextSuggested =
                    availableYears.length > 0
                      ? availableYears[availableYears.length - 1] + 1
                      : 2030;
                  setNewYearInput(String(nextSuggested));
                  setIsAddYearOpen((prev) => !prev);
                }}
                title="Add Financial Year"
                aria-label="Add Financial Year"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-[#722f37]/15 text-[#722f37] hover:bg-[#722f37] hover:text-white dark:bg-rose-400/20 dark:text-rose-200 transition-colors cursor-pointer"
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
          </div>

          {isAddYearOpen && currentUser?.role === "SUPERADMIN" && (
            <form
              onSubmit={handleAddYearSubmit}
              className="absolute right-0 top-11 z-50 w-56 rounded-2xl border border-white/80 dark:border-white/15 bg-white/95 dark:bg-neutral-900/95 p-3 shadow-xl backdrop-blur-2xl space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-foreground">
                  Add Financial Year
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddYearOpen(false)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Close"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={2026}
                  max={2100}
                  step={1}
                  value={newYearInput}
                  onChange={(e) => setNewYearInput(e.target.value)}
                  placeholder="e.g. 2030"
                  className="w-full rounded-lg border border-border/70 bg-background/80 px-2.5 py-1 text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-[#722f37]/40"
                />
                <button
                  type="submit"
                  disabled={isAddingYear}
                  className="shrink-0 rounded-lg bg-[#722f37] px-2.5 py-1 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  {isAddingYear ? "..." : "Add"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Right: Theme Toggle + User Menu */}
      <div className="flex items-center gap-2">
        <ThemeToggle className="h-9 w-9 rounded-full bg-white/85 dark:bg-white/15 border border-white/80 dark:border-white/15 hover:bg-white dark:hover:bg-white/25 text-foreground" />

        <UserMenu user={currentUser} />
      </div>
    </header>
  );
}
