"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Eye, Loader2, Sparkles, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/empty-state";
import { toast } from "@/components/ui/toaster";
import { formatCurrency, formatDate } from "@/lib/utils";
import { useFinancialYear } from "@/context/financial-year-context";
import type { WorkflowStatus } from "@/types";

export interface DashboardLoanRow {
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

interface DashboardApplicationsTableProps {
  title: string;
  subtitle: string;
  bucket: "new" | "older";
  iconType: "new" | "older";
  initialLoans: DashboardLoanRow[];
  totalCount: number;
  viewAllHref: string;
  showBranchColumn: boolean;
  actionLabel: "Review" | "View";
  emptyTitle: string;
  emptyDescription: string;
}

const PAGE_SIZE = 5;

function getStatusBadgeVariant(st: WorkflowStatus) {
  switch (st) {
    case "New Lead":
      return "default" as const;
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
    default:
      return "secondary" as const;
  }
}

function normalizeLoanRow(raw: Record<string, unknown>): DashboardLoanRow {
  const rawBranch = raw.branchId as { name?: unknown; code?: unknown } | null | undefined;
  return {
    _id: String(raw._id || ""),
    sdmId: String(raw.sdmId || ""),
    studentName: String(raw.studentName || ""),
    course: String(raw.course || ""),
    country: String(raw.country || ""),
    loanAmount: Number(raw.loanAmount) || 0,
    currentStage: String(raw.currentStage || "New Lead"),
    status: (raw.status || "New Lead") as WorkflowStatus,
    createdAt: raw.createdAt
      ? new Date(raw.createdAt as string | Date).toISOString()
      : new Date().toISOString(),
    branchId:
      rawBranch && typeof rawBranch === "object"
        ? { name: String(rawBranch.name || "Branch"), code: String(rawBranch.code || "") }
        : { name: "Branch", code: "" },
  };
}

export function DashboardApplicationsTable({
  title,
  subtitle,
  bucket,
  iconType,
  initialLoans,
  totalCount,
  viewAllHref,
  showBranchColumn,
  actionLabel,
  emptyTitle,
  emptyDescription,
}: DashboardApplicationsTableProps) {
  const { financialYear } = useFinancialYear();
  const [extraLoans, setExtraLoans] = React.useState<DashboardLoanRow[]>([]);
  const [totalOverride, setTotalOverride] = React.useState<number | null>(null);
  const [page, setPage] = React.useState<number>(1);
  const [isLoadingMore, setIsLoadingMore] = React.useState<boolean>(false);

  const loans = React.useMemo(() => {
    const seen = new Set(initialLoans.map((row) => row._id));
    return [...initialLoans, ...extraLoans.filter((row) => !seen.has(row._id))];
  }, [initialLoans, extraLoans]);

  const total = totalOverride ?? totalCount;
  const remaining = Math.max(0, total - loans.length);
  const nextBatchSize = Math.min(PAGE_SIZE, remaining);

  const handleViewMore = async () => {
    if (isLoadingMore || remaining <= 0) return;
    setIsLoadingMore(true);
    const nextPage = page + 1;
    try {
      const res = await fetch(
        `/api/loans?bucket=${bucket}&financialYear=${financialYear}&page=${nextPage}&limit=${PAGE_SIZE}&sortBy=createdAt&sortOrder=desc`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json?.error || "Failed to load more applications");
        return;
      }
      const incoming = Array.isArray(json.data)
        ? json.data.map((item: Record<string, unknown>) => normalizeLoanRow(item))
        : [];
      setExtraLoans((prev) => {
        const seen = new Set(prev.map((row) => row._id));
        const uniqueIncoming = incoming.filter((row: DashboardLoanRow) => !seen.has(row._id));
        return [...prev, ...uniqueIncoming];
      });
      if (typeof json.pagination?.total === "number") {
        setTotalOverride(json.pagination.total);
      }
      setPage(nextPage);
    } catch {
      toast.error("Network error while loading more applications");
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <div className="glass-card rounded-[24px] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-black/10 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            {iconType === "new" ? (
              <Sparkles className="h-4 w-4 text-[#722f37] dark:text-rose-300" />
            ) : (
              <TrendingUp className="h-4 w-4 text-[#722f37] dark:text-rose-300" />
            )}
            <span>{title}</span>
            <span className="inline-flex items-center rounded-full bg-black/[0.06] dark:bg-white/10 px-2 py-0.5 text-[11px] font-mono font-semibold text-foreground/80">
              {total}
            </span>
          </h2>
          <p className="text-xs text-foreground/75 mt-0.5">{subtitle}</p>
        </div>
        <Button variant="outline" size="sm" asChild className="gap-1.5 text-xs h-8">
          <Link href={viewAllHref}>
            <span>View All Records</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      {loans.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} className="py-10 border-0" />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/5 text-foreground/80 font-bold">
                  <th className="py-3 px-4">SDM ID</th>
                  <th className="py-3 px-4">Student Name</th>
                  {showBranchColumn && <th className="py-3 px-4">Originating Branch</th>}
                  <th className="py-3 px-4">Course & Country</th>
                  <th className="py-3 px-4 text-right">Loan Amount</th>
                  <th className="py-3 px-4">Current Stage</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 dark:divide-white/10">
                {loans.map((loan) => (
                  <tr
                    key={String(loan._id)}
                    className="transition-colors hover:bg-white/60 dark:hover:bg-white/5"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-foreground whitespace-nowrap">
                      {loan.sdmId}
                    </td>
                    <td className="py-3 px-4 font-semibold text-foreground">{loan.studentName}</td>
                    {showBranchColumn && (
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
                      <Badge variant={getStatusBadgeVariant(loan.status)}>{loan.status}</Badge>
                    </td>
                    <td className="py-3 px-4 text-foreground/75 whitespace-nowrap font-medium">
                      {formatDate(loan.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button variant="outline" size="sm" asChild className="h-7 px-3 text-xs gap-1">
                        <Link href={`/loans/${loan._id}`}>
                          <Eye className="h-3.5 w-3.5 text-[#722f37] dark:text-rose-300" />
                          <span>{actionLabel}</span>
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {remaining > 0 && (
            <div className="p-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-3 bg-black/[0.015] dark:bg-white/[0.02]">
              <span className="text-[11px] font-medium text-foreground/70">
                Showing {loans.length} of {total} applications
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleViewMore}
                disabled={isLoadingMore}
                className="h-8 px-3.5 text-xs gap-1.5"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Loading...</span>
                  </>
                ) : (
                  <>
                    <span>View More (+{nextBatchSize})</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
