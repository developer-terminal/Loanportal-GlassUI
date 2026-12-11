import Link from "next/link";
import { Types } from "mongoose";
import "@/models";
import { connectToDatabase, getDatabaseStatus } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { LoanApplication } from "@/models/LoanApplication";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PipelineChart, type MonthlyPipelinePoint } from "@/components/dashboard/pipeline-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/empty-state";
import { formatCurrency, formatCompactINR, formatDate } from "@/lib/utils";
import type { WorkflowStatus } from "@/types";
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
  ArrowRight,
  Eye,
  Sparkles,
  TrendingUp,
  ShieldAlert,
  BarChart3,
} from "lucide-react";
import { StaggerContainer, StaggerItem } from "@/components/motion/motion-components";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function HomePage() {
  const dbStatus = await getDatabaseStatus();
  const sessionUser = await getSessionUser();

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
    totalAmount: 0,
    sanctionedAmount: 0,
    disbursedAmount: 0,
  };

  interface SafeRecentLoan {
    _id: string;
    sdmId: string;
    studentName: string;
    course: string;
    country: string;
    loanAmount: number;
    currentStage: string;
    status: WorkflowStatus;
    createdAt: string;
    branchId: { name: string; code: string };
  }

  let recentLoans: SafeRecentLoan[] = [];
  let monthlyData: MonthlyPipelinePoint[] = [];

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

      const [statusStats, monthlyAgg, recent] = await Promise.all([
        LoanApplication.aggregate([
          { $match: branchFilter },
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              amount: { $sum: "$loanAmount" },
            },
          },
        ]),
        LoanApplication.aggregate([
          { $match: branchFilter },
          {
            $group: {
              _id: {
                year: { $year: "$createdAt" },
                month: { $month: "$createdAt" },
              },
              pipeline: {
                $sum: {
                  $cond: [
                    {
                      $in: [
                        "$status",
                        ["Logged in", "Pending", "In Process", "Under Review", "Deffered", "On Hold", "No response"],
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              disbursed: {
                $sum: {
                  $cond: [
                    { $in: ["$status", ["Sanctioned", "Approved", "Disbursed", "Closed", "Completed"]] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
          { $sort: { "_id.year": -1, "_id.month": -1 } },
          { $limit: 6 },
        ]),
        LoanApplication.find(branchFilter)
          .populate("branchId", "name code")
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
      ]);

      let total = 0;
      let totalAmount = 0;
      if (Array.isArray(statusStats)) {
        for (const s of statusStats) {
          const count = Number(s.count) || 0;
          const amount = Number(s.amount) || 0;
          total += count;
          totalAmount += amount;

          if (s._id === "Logged in" || s._id === "Pending") metrics.loggedIn += count;
          else if (s._id === "In Process" || s._id === "Under Review") metrics.inProcess += count;
          else if (s._id === "Sanctioned" || s._id === "Approved") {
            metrics.sanctioned += count;
            metrics.sanctionedAmount += amount;
          } else if (s._id === "Disbursed") {
            metrics.disbursed += count;
            metrics.disbursedAmount += amount;
          } else if (s._id === "Deffered" || s._id === "On Hold") metrics.deffered += count;
          else if (s._id === "No response") metrics.noResponse += count;
          else if (s._id === "Rejected") metrics.rejected += count;
          else if (s._id === "Closed" || s._id === "Completed") metrics.closed += count;
        }
      }
      metrics.total = total;
      metrics.totalAmount = totalAmount;

      if (Array.isArray(monthlyAgg) && monthlyAgg.length > 0) {
        monthlyData = monthlyAgg
          .slice()
          .reverse()
          .map((m: { _id: { month: number }; pipeline: number; disbursed: number }) => ({
            month: MONTH_NAMES[(Number(m._id?.month || 1) - 1) % 12],
            pipeline: Number(m.pipeline) || 0,
            disbursed: Number(m.disbursed) || 0,
          }));
      }

      recentLoans = (recent || []).map((loan) => {
        const rawBranch = loan.branchId as unknown as { name?: unknown; code?: unknown } | null | undefined;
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
          status: (loan.status || "Logged in") as WorkflowStatus,
          createdAt: loan.createdAt
            ? new Date(loan.createdAt as string | Date).toISOString()
            : new Date().toISOString(),
          branchId: branchObj,
        };
      });
    } catch (err) {
      console.error("[HomePage] Error loading dashboard data:", err);
    }
  }

  if (monthlyData.length === 0) {
    monthlyData = [
      { month: "Jan", pipeline: 0, disbursed: 0 },
      { month: "Feb", pipeline: 0, disbursed: 0 },
      { month: "Mar", pipeline: 0, disbursed: 0 },
      { month: "Apr", pipeline: 0, disbursed: 0 },
      { month: "May", pipeline: 0, disbursed: 0 },
      { month: "Jun", pipeline: 0, disbursed: 0 },
    ];
  }

  const getStatusBadgeVariant = (st: WorkflowStatus) => {
    switch (st) {
      case "Sanctioned":
      case "Approved":
        return "success" as const;
      case "Disbursed":
        return "teal" as const;
      case "Logged in":
      case "Pending":
        return "warning" as const;
      case "In Process":
      case "Under Review":
        return "info" as const;
      case "Deffered":
      case "On Hold":
        return "purple" as const;
      case "No response":
        return "orange" as const;
      case "Rejected":
        return "destructive" as const;
      case "Closed":
      case "Completed":
        return "secondary" as const;
      default:
        return "secondary" as const;
    }
  };

  const isAdminOrSuper = sessionUser?.role === "ADMIN" || sessionUser?.role === "SUPERADMIN";
  const isSuperAdmin = sessionUser?.role === "SUPERADMIN";

  const approvedOrDisbursedAmount = metrics.disbursedAmount + metrics.sanctionedAmount;
  const progressPercent =
    metrics.totalAmount > 0
      ? Math.min(100, Math.round((approvedOrDisbursedAmount / metrics.totalAmount) * 100))
      : 0;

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
      title: "Logged in",
      count: metrics.loggedIn,
      subtitle: "Newly registered",
      icon: Clock,
      href: "/loans?status=Logged%20in",
      featured: false,
      iconClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/50",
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
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#722f37] text-white px-3 py-1 text-xs font-semibold shadow-xs">
                  <Sparkles className="h-3.5 w-3.5" />
                  {sessionUser?.role === "BRANCH_USER"
                    ? "Branch Operations Workstation"
                    : sessionUser?.role === "ADMIN"
                    ? "Central Operations & Review Hub"
                    : sessionUser?.role === "VIEWER"
                    ? "Executive Auditor Console"
                    : "Executive Governance Hub"}
                </span>
                <span className="inline-flex items-center rounded-full bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 px-3 py-1 text-xs font-semibold text-foreground">
                  {sessionUser?.branchName || "All 22 Branches"}
                </span>
                <span className="inline-flex items-center rounded-full bg-rose-100/90 dark:bg-rose-950/60 border border-rose-300/70 dark:border-rose-700/50 px-3 py-1 text-xs font-bold font-mono text-[#722f37] dark:text-rose-200">
                  Portfolio: {formatCompactINR(metrics.totalAmount)}
                </span>
              </div>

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

        {/* Portfolio Summary + Pipeline Chart Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 glass-card rounded-[24px] p-5 flex flex-col justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-foreground/65">
                Financial Summary
              </span>
              <div className="mt-2 flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl font-bold font-mono tracking-tight text-foreground">
                  {formatCompactINR(metrics.totalAmount)}
                </span>
                <span className="rounded-full bg-[#722f37]/15 dark:bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-[#722f37] dark:text-rose-200">
                  {progressPercent}% Sanctioned / Disbursed
                </span>
              </div>
              <p className="text-xs text-foreground/75 mt-1">
                Combined value across {metrics.total} active & historical loan applications.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-foreground/85">Approval & Disbursement</span>
                <span className="font-mono font-bold text-[#722f37] dark:text-rose-300 whitespace-nowrap">
                  {formatCompactINR(approvedOrDisbursedAmount)} / {formatCompactINR(metrics.totalAmount)}
                </span>
              </div>
              <div className="h-3 w-full rounded-full hatched-track overflow-hidden p-0.5 border border-black/10 dark:border-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#9f1239] to-[#722f37] transition-all duration-500"
                  style={{ width: `${Math.max(4, progressPercent)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-2xl bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/10 p-3">
                <div className="text-[11px] font-semibold text-foreground/75">Sanctioned Value</div>
                <div className="mt-1 text-base font-bold font-mono text-foreground">
                  {formatCompactINR(metrics.sanctionedAmount)}
                </div>
              </div>
              <div className="rounded-2xl bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/10 p-3">
                <div className="text-[11px] font-semibold text-foreground/75">Disbursed Value</div>
                <div className="mt-1 text-base font-bold font-mono text-[#722f37] dark:text-rose-300">
                  {formatCompactINR(metrics.disbursedAmount)}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 glass-card rounded-[24px] p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">Application Pipeline</h2>
                <p className="text-xs text-foreground/75">
                  Monthly active pipeline vs sanctioned & disbursed applications
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-foreground/85 shrink-0">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#881337]" />
                  Sanctioned / Disbursed
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-neutral-900 dark:bg-neutral-400" />
                  Pipeline
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white/75 dark:bg-white/5 border border-black/5 dark:border-white/10 p-3">
              <PipelineChart data={monthlyData} />
            </div>
          </div>
        </div>

        {/* Recent Applications Table */}
        <div className="glass-card rounded-[24px] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-black/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#722f37] dark:text-rose-300" />
                <span>Recent Applications</span>
              </h2>
              <p className="text-xs text-foreground/75 mt-0.5">
                {sessionUser?.role === "BRANCH_USER"
                  ? `Latest submissions from ${sessionUser.branchName || "your workstation"}`
                  : "Real-time stream of incoming applications across all branch operations"}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild className="gap-1.5 text-xs h-8">
              <Link href="/loans">
                <span>View All Records</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          {recentLoans.length === 0 ? (
            <EmptyState
              title="No recent applications"
              description={
                sessionUser?.role === "BRANCH_USER"
                  ? "No loan requests have been submitted yet for this branch. Create the first application to get started."
                  : "No loan applications registered in the system yet."
              }
              className="py-10 border-0"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/5 text-foreground/80 font-bold">
                    <th className="py-3 px-4">SDM ID</th>
                    <th className="py-3 px-4">Student Name</th>
                    {sessionUser?.role !== "BRANCH_USER" && (
                      <th className="py-3 px-4">Originating Branch</th>
                    )}
                    <th className="py-3 px-4">Course & Country</th>
                    <th className="py-3 px-4 text-right">Loan Amount</th>
                    <th className="py-3 px-4">Current Stage</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {recentLoans.map((loan) => (
                    <tr
                      key={String(loan._id)}
                      className="transition-colors hover:bg-white/60 dark:hover:bg-white/5"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-foreground whitespace-nowrap">
                        {loan.sdmId}
                      </td>
                      <td className="py-3 px-4 font-semibold text-foreground">
                        {loan.studentName}
                      </td>
                      {sessionUser?.role !== "BRANCH_USER" && (
                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground">
                            {loan.branchId?.name || "Branch"}
                          </span>
                          <span className="block text-[10px] text-foreground/65 font-mono">
                            {loan.branchId?.code || ""}
                          </span>
                        </td>
                      )}
                      <td className="py-3 px-4 text-foreground/80">
                        <span className="text-foreground font-semibold">{loan.course}</span> (
                        {loan.country})
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-foreground whitespace-nowrap">
                        {formatCurrency(loan.loanAmount)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block rounded-full bg-black/[0.06] dark:bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                          {loan.currentStage}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge variant={getStatusBadgeVariant(loan.status)}>
                          {loan.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-foreground/75 whitespace-nowrap font-medium">
                        {formatDate(loan.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button variant="outline" size="sm" asChild className="h-7 px-3 text-xs gap-1">
                          <Link href={`/loans/${loan._id}`}>
                            <Eye className="h-3.5 w-3.5 text-[#722f37] dark:text-rose-300" />
                            <span>{isAdminOrSuper ? "Review" : "View"}</span>
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
