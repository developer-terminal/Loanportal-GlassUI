"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, Search, Database, CheckCircle2, XCircle, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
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
  dbStatus = { connected: true, state: "connected" },
}: TopbarProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = React.useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      router.push(`/loans?search=${encodeURIComponent(q)}`);
    } else {
      router.push("/loans");
    }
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

      {/* Center: High-Contrast Liquid Glass Search Pill */}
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

      {/* Right: DB Status + Theme Toggle + User Menu */}
      <div className="flex items-center gap-2">
        <div
          className={`hidden lg:flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border shadow-xs ${
            dbStatus.connected
              ? "bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border-emerald-300/80 dark:border-emerald-700/60"
              : "bg-amber-100/90 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-300/80 dark:border-amber-700/60"
          }`}
          title={`Database: ${dbStatus.state}`}
        >
          <Database className="h-3 w-3" />
          <span>{dbStatus.connected ? "MongoDB: Online" : "Connecting"}</span>
          {dbStatus.connected ? (
            <CheckCircle2 className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <XCircle className="h-3 w-3 text-amber-700 animate-pulse" />
          )}
        </div>

        <ThemeToggle className="h-9 w-9 rounded-full bg-white/85 dark:bg-white/15 border border-white/80 dark:border-white/15 hover:bg-white dark:hover:bg-white/25 text-foreground" />

        <UserMenu user={currentUser} />
      </div>
    </header>
  );
}
