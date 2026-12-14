import Link from "next/link";
import { cookies } from "next/headers";
import { Types } from "mongoose";
import "@/models";
import { connectToDatabase, getDatabaseStatus } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { LoanApplication } from "@/models/LoanApplication";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  DashboardApplicationsTable,
  type DashboardLoanRow,
} from "@/components/dashboard/dashboard-applications-table";
import { Button } from "@/components/ui/button";
import type { WorkflowStatus } from "@/types";
import {
  buildNewApplicationsFilter,
  buildOlderApplicationsFilter,
} from "@/lib/loan-buckets";
import {
  FINANCIAL_YEAR_COOKIE,
  parseFinancialYear,
} from "@/lib/financial-year";
import {
  FileText,
  Clock,
  Layers,
  CheckCircle2,
  XCircle,
  IndianRupee,
  Clock3,
  PhoneOff,
  Archive,
  PlusCircle,
  ShieldAlert,
  BarChart3,
} from "lucide-react";
import { StaggerContainer, StaggerItem } from "@/components/motion/motion-components";

function serializeDashboardLoans(rows: Array<Record<string, unknown>>): DashboardLoanRow[] {
  return rows.map((loan) => {
    const rawBranch = loan.branchId as { name?: unknown; code?: unknown } | null | undefined;
    const branchObj =
      rawBranch && typeof rawBranch === "object"
        ? {
            name: String(rawBranch.name || "Branch"),
            code: String(rawBranch.code || ""),
          }
        : { name: "Branch", code: "" };

    return {
      _id: String(loan._id || ""),
      sdmId: String(loan.sdmId || ""),
      studentName: String(loan.studentName || ""),
      course: String(loan.course || ""),
      country: String(loan.country || ""),
      loanAmount: Number(loan.loanAmount) || 0,
      currentStage: String(loan.currentStage || "Inquiry"),
      status: (loan.status || "In Process") as WorkflowStatus,
      createdAt: loan.createdAt
        ? new Date(loan.createdAt as string | Date).toISOString()
        : new Date().toISOString(),
      branchId: branchObj,
    };
  });
}

export default async function HomePage() {
  const dbStatus = await getDatabaseStatus();
  const sessionUser = await getSessionUser();
  const cookieStore = await cookies();
  const selectedFinancialYear = parseFinancialYear(
    cookieStore.get(FINANCIAL_YEAR_COOKIE)?.value
  );

  const metrics = {
    total: 0,
    loggedIn: 0,
    inProcess: 0,
    sanctioned: 0,
    disbursed: 0,
    deffered: 0,
    noResponse: 0,
    rejected: 0,
    closed: 0,
  };

  let newLoans: DashboardLoanRow[] = [];
  let newLoansTotal = 0;
  let olderLoans: DashboardLoanRow[] = [];
  let olderLoansTotal = 0;

  if (sessionUser && dbStatus.connected) {
    try {
      await connectToDatabase();

      let branchFilter: Record<string, unknown> = {};
      if (sessionUser.role === "BRANCH_USER" && sessionUser.branchId) {
        try {
          branchFilter = { branchId: new Types.ObjectId(sessionUser.branchId) };
        } catch {
          branchFilter = { branchId: sessionUser.branchId };
        }
      }

      const scopedFilter = { ...branchFilter, financialYear: selectedFinancialYear };
      const newFilter = { ...scopedFilter, ...buildNewApplicationsFilter() };
      const olderFilter = { ...scopedFilter, ...buildOlderApplicationsFilter() };

      const [statusStats, rawNewLoans, newCount, rawOlderLoans, olderCount] = await Promise.all([
        LoanApplication.aggregate([
          { $match: scopedFilter },
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ]),
        LoanApplication.find(newFilter)
          .populate("branchId", "name code")
          .sort({ createdAt: -1, _id: -1 })
          .limit(5)
          .lean(),
        LoanApplication.countDocuments(newFilter),
        LoanApplication.find(olderFilter)
          .populate("branchId", "name code")
          .sort({ createdAt: -1, _id: -1 })
          .limit(5)
          .lean(),
        LoanApplication.countDocuments(olderFilter),
      ]);

      let total = 0;
      if (Array.isArray(statusStats)) {
        for (const s of statusStats) {
          const count = Number(s.count) || 0;
          total += count;

          if (s._id === "Logged in" || s._id === "Pending") metrics.loggedIn += count;
          else if (s._id === "In Process" || s._id === "Under Review") metrics.inProcess += count;
          else if (s._id === "Sanctioned" || s._id === "Approved") metrics.sanctioned += count;
          else if (s._id === "Disbursed") metrics.disbursed += count;
          else if (s._id === "Deffered" || s._id === "On Hold") metrics.deffered += count;
          else if (s._id === "No response") metrics.noResponse += count;
          else if (s._id === "Rejected") metrics.rejected += count;
          else if (s._id === "Closed" || s._id === "Completed") metrics.closed += count;
        }
      }
      metrics.total = total;

      newLoans = serializeDashboardLoans(rawNewLoans as unknown as Array<Record<string, unknown>>);
      newLoansTotal = newCount;
      olderLoans = serializeDashboardLoans(rawOlderLoans as unknown as Array<Record<string, unknown>>);
      olderLoansTotal = olderCount;
    } catch (err) {
      console.error("[HomePage] Error loading dashboard data:", err);
    }
  }

  const isAdminOrSuper = sessionUser?.role === "ADMIN" || sessionUser?.role === "SUPERADMIN";
  const isSuperAdmin = sessionUser?.role === "SUPERADMIN";

  // 9 Loan Workflow Status Cards (Original Loan Portal Structure)
  const statusCards = [
    {
      title: "Total Application",
      count: metrics.total,
      subtitle: "All records",
      icon: FileText,
      href: "/loans",
      featured: true,
      iconClass: "bg-white/20 text-white border-white/30",
    },
    {
      title: "In Process",
      count: metrics.inProcess,
      subtitle: "Under processing",
      icon: Layers,
      href: "/loans?status=In%20Process",
      featured: false,
      iconClass: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700/50",
    },
    {
      title: "Logged in",
      count: metrics.loggedIn,
      subtitle: "Logged in at bank",
      icon: Clock,
      href: "/loans?status=Logged%20in",
      featured: false,
      iconClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/50",
    },
    {
      title: "Sanctioned",
      count: metrics.sanctioned,
      subtitle: "Sanction issued",
      icon: CheckCircle2,
      href: "/loans?status=Sanctioned",
      featured: false,
      iconClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/50",
    },
    {
      title: "Disbursed",
      count: metrics.disbursed,
      subtitle: "Loan disbursed",
      icon: IndianRupee,
      href: "/loans?status=Disbursed",
      featured: false,
      iconClass: "bg-rose-100 text-[#722f37] border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700/50",
    },
    {
      title: "Deffered",
      count: metrics.deffered,
      subtitle: "Put on hold",
      icon: Clock3,
      href: "/loans?status=Deffered",
      featured: false,
      iconClass: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700/50",
    },
    {
      title: "No response",
      count: metrics.noResponse,
      subtitle: "No parent response",
      icon: PhoneOff,
      href: "/loans?status=No%20response",
      featured: false,
      iconClass: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700/50",
    },
    {
      title: "Rejected",
      count: metrics.rejected,
      subtitle: "Declined / ineligible",
      icon: XCircle,
      href: "/loans?status=Rejected",
      featured: false,
      iconClass: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-700/50",
    },
    {
      title: "Closed",
      count: metrics.closed,
      subtitle: "Completed & closed",
      icon: Archive,
      href: "/loans?status=Closed",
      featured: false,
      iconClass: "bg-stone-200 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600",
    },
  ];

  return (
    <DashboardShell dbStatus={dbStatus} initialUser={sessionUser}>
      <div className="flex flex-col gap-5">
        {/* Welcome Hero Banner */}
        <div className="glass-card relative overflow-hidden rounded-[24px] p-5 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {sessionUser ? `Welcome back, ${sessionUser.name}` : "EDUCATION LOAN PORTAL"}
              </h1>
              <p className="text-xs sm:text-sm text-foreground/80 max-w-2xl leading-relaxed">
                {sessionUser?.role === "BRANCH_USER"
                  ? `You are managing loan requests originating from ${sessionUser.branchName || "your branch"}. Track submissions and view admin reviews.`
                  : sessionUser?.role === "ADMIN"
                  ? "Manage workflow status, evaluate credit underwriting milestones, and update administrative remarks across all regional branches."
                  : sessionUser?.role === "VIEWER"
                  ? "Read-only executive observation portal. Review branch origination details, loan status progressions, and underwriting remarks across all 22 branches."
                  : "Centralized loan origination, student profile tracking, and multi-branch processing platform."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {sessionUser?.role === "BRANCH_USER" && (
                <Button size="sm" variant="gradient" asChild className="gap-2">
                  <Link href="/loans/new">
                    <PlusCircle className="h-4 w-4" />
                    <span>New Application</span>
                  </Link>
                </Button>
              )}
              <Button variant="default" size="sm" asChild className="gap-2">
                <Link href="/loans">
                  <FileText className="h-4 w-4" />
                  <span>Application Management</span>
                </Link>
              </Button>
              {isAdminOrSuper && (
                <Button variant="gradient" size="sm" asChild className="gap-2">
                  <Link href="/analytics">
                    <BarChart3 className="h-4 w-4" />
                    <span>Analytics</span>
                  </Link>
                </Button>
              )}
              {isSuperAdmin && (
                <Button variant="outline" size="sm" asChild className="gap-2">
                  <Link href="/audit-logs">
                    <ShieldAlert className="h-4 w-4" />
                    <span>Audit Logs</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* 9 Loan Workflow Status Cards (2 balanced rows: 2+3 on row 1, 5 on row 2 on xl) */}
        <StaggerContainer className="grid gap-3.5 grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 items-stretch">
          {statusCards.map((card) => {
            const IconComponent = card.icon;
            return (
              <StaggerItem
                key={card.title}
                className={card.featured ? "h-full col-span-2 sm:col-span-3 xl:col-span-2" : "h-full"}
              >
                <Link
                  href={card.href}
                  className="group block rounded-[20px] focus:outline-none h-full"
                >
                  <div
                    className={
                      card.featured
                        ? "glass-wine-card card-hover h-full flex flex-col justify-between rounded-[20px] p-4 text-white"
                        : "glass-card card-hover h-full flex flex-col justify-between rounded-[20px] p-4"
                    }
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <span
                        className={
                          card.featured
                            ? "text-xs font-semibold text-white/95 truncate"
                            : "text-xs font-bold text-foreground/85 truncate"
                        }
                        title={card.title}
                      >
                        {card.title}
                      </span>
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-110 ${card.iconClass}`}
                      >
                        <IconComponent className="h-4 w-4" />
                      </div>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <div
                        className={
                          card.featured
                            ? "text-3xl font-bold font-mono tracking-tight text-white"
                            : "text-2xl font-bold font-mono tracking-tight text-foreground"
                        }
                      >
                        {card.count}
                      </div>
                      <p
                        className={
                          card.featured
                            ? "text-[11px] font-medium text-white/80 truncate"
                            : "text-[11px] font-medium text-foreground/70 truncate"
                        }
                        title={card.subtitle}
                      >
                        {card.subtitle}
                      </p>
                    </div>
                  </div>
                </Link>
              </StaggerItem>
            );
          })}
        </StaggerContainer>

        {/* New Applications Table */}
        <DashboardApplicationsTable
          key={`new-${selectedFinancialYear}`}
          title="New Applications"
          subtitle={
            sessionUser?.role === "BRANCH_USER"
              ? `Newly submitted applications from ${sessionUser.branchName || "your workstation"}`
              : "All newly submitted applications awaiting initial processing across branches"
          }
          bucket="new"
          iconType="new"
          initialLoans={newLoans}
          totalCount={newLoansTotal}
          viewAllHref="/loans?status=In%20Process"
          showBranchColumn={sessionUser?.role !== "BRANCH_USER"}
          actionLabel={isAdminOrSuper ? "Review" : "View"}
          emptyTitle="No new applications"
          emptyDescription={
            sessionUser?.role === "BRANCH_USER"
              ? "No new loan applications awaiting initial review for this branch right now."
              : "No newly submitted applications waiting right now."
          }
        />

        {/* Older / Recent Applications Table */}
        <DashboardApplicationsTable
          key={`older-${selectedFinancialYear}`}
          title="Older Applications"
          subtitle={
            sessionUser?.role === "BRANCH_USER"
              ? `Recent & processed applications from ${sessionUser.branchName || "your workstation"}`
              : "Recent & older applications in processing, sanctioned, disbursed, or closed stages"
          }
          bucket="older"
          iconType="older"
          initialLoans={olderLoans}
          totalCount={olderLoansTotal}
          viewAllHref="/loans"
          showBranchColumn={sessionUser?.role !== "BRANCH_USER"}
          actionLabel={isAdminOrSuper ? "Review" : "View"}
          emptyTitle="No older applications"
          emptyDescription={
            sessionUser?.role === "BRANCH_USER"
              ? "No processed or historical loan requests yet for this branch."
              : "No processed or historical loan applications in the system yet."
          }
        />
      </div>
    </DashboardShell>
  );
}
