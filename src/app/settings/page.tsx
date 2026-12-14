"use client";

import * as React from "react";
import Link from "next/link";
import {
  Database,
  Shield,
  IndianRupee,
  RefreshCw,
  Layers,
  Sparkles,
  Server,
  Lock,
  ShieldAlert,
  Calendar,
  Plus,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CardSkeletonGrid } from "@/components/feedback/table-skeleton";
import { toast } from "@/components/ui/toaster";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { useFinancialYear } from "@/context/financial-year-context";
import { apiFetch } from "@/lib/api-client";

interface SystemSettingsData {
  appName: string;
  version: string;
  environment: string;
  database: {
    connected: boolean;
    host?: string;
    databaseName?: string;
    state?: string;
  };
  counts: {
    branches: number;
    users: number;
    loans: number;
    auditLogs: number;
  };
  policies: {
    sessionExpiry: string;
    defaultCurrency: string;
    minLoanAmount: number;
    maxLoanAmount: number;
    allowCrossBranchAuditing: boolean;
  };
}

export default function SystemSettingsPage() {
  const { user: currentUser, isLoading: isAuthLoading } = useAuth();
  const { financialYear, availableYears, addFinancialYear } = useFinancialYear();
  const [settings, setSettings] = React.useState<SystemSettingsData | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [reloadTrigger, setReloadTrigger] = React.useState(0);
  const [newYearInput, setNewYearInput] = React.useState("");
  const [isAddingYear, setIsAddingYear] = React.useState(false);

  const handleAddYear = async (e: React.FormEvent) => {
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
    setReloadTrigger((r) => r + 1);
  };

  // Fetch system settings
  React.useEffect(() => {
    if (isAuthLoading) return;
    if (!currentUser || currentUser.role !== "SUPERADMIN") {
      const id = setTimeout(() => setIsLoading(false), 0);
      return () => clearTimeout(id);
    }

    let ignore = false;
    async function load() {
      try {
        const res = await apiFetch(`/api/settings?financialYear=${financialYear}`);
        if (res.ok) {
          const data = await res.json();
          if (!ignore && data.success) {
            setSettings(data.data);
          }
        }
      } catch (err) {
        console.error("Failed to load settings:", err);
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [currentUser, isAuthLoading, financialYear, reloadTrigger]);

  // Unauthorized access guard for non-SuperAdmins
  if (!isAuthLoading && currentUser && currentUser.role !== "SUPERADMIN") {
    return (
      <DashboardShell initialUser={currentUser}>
        <div className="flex min-h-[65vh] items-center justify-center p-4">
          <Card className="glass-card max-w-md w-full text-center border-amber-500/20 p-6 md:p-8 shadow-xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500 mb-4 ring-8 ring-amber-500/5">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <CardTitle className="text-xl font-bold text-foreground">
              SuperAdmin Access Required
            </CardTitle>
            <CardDescription className="mt-2 text-sm text-muted-foreground">
              Platform security, cluster controls, and maintenance modes are strictly restricted to SuperAdmin accounts.
            </CardDescription>
            <div className="mt-6 flex justify-center gap-3">
              <Link href="/">
                <Button variant="default">Return to Dashboard</Button>
              </Link>
            </div>
          </Card>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell initialUser={currentUser}>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                System Settings & Platform Governance
              </h1>
              <Badge variant="purple" className="text-xs gap-1">
                <Sparkles className="h-3 w-3" />
                SuperAdmin Master Console
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Global configuration, MongoDB Atlas connection cluster parameters, financial limits, and operational maintenance controls.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setIsLoading(true);
              setReloadTrigger((r) => r + 1);
              toast.info("Refreshed cluster diagnostics");
            }}
            className="gap-2 h-9 self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Diagnostics</span>
          </Button>
        </div>

        {isLoading || !settings ? (
          <div className="space-y-6">
            <CardSkeletonGrid count={4} />
            <div className="rounded-2xl border border-border/60 bg-card/40 p-6 space-y-4">
              <div className="h-4 w-48 rounded bg-muted/60 animate-shimmer" />
              <div className="h-32 rounded-xl bg-muted/30 animate-shimmer" />
            </div>
          </div>
        ) : (
          <>
            {/* 4 Health & Environment Diagnostic Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="glass-card">
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Database Cluster
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                    <Database className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
                    <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-xl font-bold text-foreground font-mono">
                      {settings.database.connected ? "Connected" : "Disconnected"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 truncate">
                    Atlas DB: {settings.database.databaseName || "loan_portal"}
                  </p>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Software Build
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Server className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-xl font-bold text-foreground font-mono truncate">
                    {settings.version}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 capitalize">
                    Node Environment: {settings.environment}
                  </p>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Regional Network
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                    <Layers className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-xl font-bold text-foreground font-mono">
                    {settings.counts.branches} Branches
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {settings.counts.users} Registered Personnel
                  </p>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardHeader className="pb-2 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Security & RBAC
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500">
                    <Shield className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-xl font-bold text-foreground font-mono">
                    Strict RBAC
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {settings.counts.auditLogs} Audit Events Recorded
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Detailed System Configuration Sections */}
            <div className="grid gap-6 md:grid-cols-2">
              {/* Security & Access Policies */}
              <Card className="glass-card">
                <CardHeader className="pb-3 border-b border-border/50">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                    <Lock className="h-4 w-4 text-primary" />
                    <span>Security & Authentication Governance</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Cryptographic tokens, session lifespans, and access control policies
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-3 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Session Expiration:</span>
                    <span className="font-mono font-semibold text-foreground">
                      {settings.policies.sessionExpiry} (HTTP-only JWT)
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Hashing Algorithm:</span>
                    <span className="font-mono font-semibold text-foreground">
                      bcryptjs (Salt rounds: 12)
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Cross-Branch Auditing:</span>
                    <Badge variant="success" className="text-[10px]">
                      Enabled (SuperAdmin & Admin)
                    </Badge>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Branch User Isolation:</span>
                    <Badge variant="info" className="text-[10px]">
                      Enforced (Strict IDOR Protected)
                    </Badge>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-muted-foreground">Audit Log Persistence:</span>
                    <span className="font-semibold text-foreground">Permanent Immutable DB Collection</span>
                  </div>
                </CardContent>
              </Card>

              {/* Financial Origination Parameters */}
              <Card className="glass-card">
                <CardHeader className="pb-3 border-b border-border/50">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                    <IndianRupee className="h-4 w-4 text-emerald-500" />
                    <span>Financial Parameters & Application Rules</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Loan sanction thresholds, accepted currencies, and intake cycles
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-3 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Default Currency:</span>
                    <span className="font-semibold text-foreground font-mono">
                      {settings.policies.defaultCurrency}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Minimum Loan Amount:</span>
                    <span className="font-mono font-bold text-foreground">₹50,000</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Maximum Sanction Ceiling:</span>
                    <span className="font-mono font-bold text-foreground">₹2,00,00,000 (2 Crores)</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-border/40">
                    <span className="text-muted-foreground">Intake Calendar Range:</span>
                    <span className="text-foreground">2024 to 2028 (Monthly intakes)</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-muted-foreground">Total Portfolio (FY {financialYear}):</span>
                    <span className="font-mono font-bold text-primary">
                      {settings.counts.loans} Registered Applications
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Financial Year Management (SuperAdmin Only) */}
            <Card className="glass-card">
              <CardHeader className="pb-3 border-b border-border/50">
                <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                  <Calendar className="h-4 w-4 text-primary" />
                  <span>Financial Year Management</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Manage active financial years available in the portal selector (starts from 2026; no prior years)
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {availableYears.map((yr) => (
                    <Badge
                      key={yr}
                      variant={yr === financialYear ? "default" : "outline"}
                      className="text-xs font-mono px-3 py-1"
                    >
                      FY {yr}
                    </Badge>
                  ))}
                </div>

                <form onSubmit={handleAddYear} className="flex flex-wrap items-center gap-2 max-w-sm">
                  <Input
                    type="number"
                    min={2026}
                    max={2100}
                    step={1}
                    value={newYearInput}
                    onChange={(e) => setNewYearInput(e.target.value)}
                    placeholder={`Next year (e.g. ${
                      availableYears.length > 0 ? availableYears[availableYears.length - 1] + 1 : 2030
                    })`}
                    className="h-9 text-xs font-mono flex-1 min-w-[160px]"
                    disabled={isAddingYear}
                  />
                  <Button type="submit" size="sm" disabled={isAddingYear} className="h-9 gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    <span>{isAddingYear ? "Adding..." : "Add Financial Year"}</span>
                  </Button>
                </form>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
