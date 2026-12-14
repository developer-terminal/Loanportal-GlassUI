"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Filter,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Building2,
  Calendar,
  Sparkles,
  Download,
  Upload,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/feedback/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { toast } from "@/components/ui/toaster";
import { formatCurrency, formatDate } from "@/lib/utils";
import { ImportCsvDialog } from "@/components/loans/import-csv-dialog";
import { useAuth } from "@/context/auth-context";
import { useFinancialYear } from "@/context/financial-year-context";
import { useDebounce } from "@/hooks/use-debounce";
import { apiFetch } from "@/lib/api-client";
import type { UserSession, WorkflowStatus } from "@/types";

interface LoanListItem {
  _id: string;
  sdmId: string;
  studentName: string;
  contactNumber: string;
  branchId: {
    _id: string;
    name: string;
    code: string;
  };
  course: string;
  country: string;
  loanAmount: number;
  intakeMonth: string;
  intakeYear: number;
  currentStage: string;
  status: WorkflowStatus;
  branchRemarks?: string;
  adminRemarks?: string;
  createdAt: string;
}

interface BranchItem {
  _id: string;
  name: string;
  code: string;
  status: string;
}

const INTAKE_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const INTAKE_YEARS = [2024, 2025, 2026, 2027, 2028];

const DATE_PRESETS = [
  { id: "all", label: "All Time" },
  { id: "30d", label: "Last 30 Days" },
  { id: "90d", label: "Last 90 Days" },
  { id: "6m", label: "Last 6 Months" },
  { id: "1y", label: "Last 12 Months" },
  { id: "custom", label: "Custom Window" },
];

export default function LoansListPage() {
  const router = useRouter();
  const { user: currentUser, isLoading: isAuthLoading } = useAuth();
  const { financialYear } = useFinancialYear();
  const [branches, setBranches] = React.useState<BranchItem[]>([]);
  const [loans, setLoans] = React.useState<LoanListItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isExporting, setIsExporting] = React.useState(false);
  const [isImportOpen, setIsImportOpen] = React.useState(false);
  const [showAdvancedSearch, setShowAdvancedSearch] = React.useState(false);
  const [fetchError, setFetchError] = React.useState<string | null>(null);

  // Global search & targeted search
  const [searchTerm, setSearchTerm] = React.useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("search") || "";
    }
    return "";
  });
  const [sdmIdFilter, setSdmIdFilter] = React.useState("");
  const [studentNameFilter, setStudentNameFilter] = React.useState("");
  const [contactNumberFilter, setContactNumberFilter] = React.useState("");

  // Filters state
  const [statusFilter, setStatusFilter] = React.useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("status") || "";
    }
    return "";
  });
  const [branchFilter, setBranchFilter] = React.useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("branchId") || "";
    }
    return "";
  });
  const [intakeMonthFilter, setIntakeMonthFilter] = React.useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("intakeMonth") || "";
    }
    return "";
  });
  const [intakeYearFilter, setIntakeYearFilter] = React.useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("intakeYear") || "";
    }
    return "";
  });

  // Date filters
  const [dateRangeFilter, setDateRangeFilter] = React.useState("all");
  const [startDateFilter, setStartDateFilter] = React.useState("");
  const [endDateFilter, setEndDateFilter] = React.useState("");

  // Sorting state
  const [sortBy, setSortBy] = React.useState<string>("createdAt");
  const [sortOrder, setSortOrder] = React.useState<"asc" | "desc">("desc");

  // Server-side pagination state
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(25);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);
  const [reloadTrigger, setReloadTrigger] = React.useState(0);

  // Debounce search inputs to prevent excessive API requests
  const debouncedSearch = useDebounce(searchTerm, 300);
  const debouncedSdmId = useDebounce(sdmIdFilter, 300);
  const debouncedStudentName = useDebounce(studentNameFilter, 300);
  const debouncedContact = useDebounce(contactNumberFilter, 300);

  // 1. Fetch branches for branch filter dropdown (for Admin / Superadmin / Viewer)
  React.useEffect(() => {
    if (isAuthLoading || !currentUser) return;
    apiFetch("/api/branches")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.data)) {
          setBranches(data.data);
        }
      })
      .catch((err) => console.error("Failed to load branches:", err));
  }, [isAuthLoading, currentUser]);

  const effectiveBranchFilter =
    currentUser?.role === "BRANCH_USER" && currentUser.branchId
      ? currentUser.branchId
      : branchFilter;

  // 2. Fetch loans whenever debounced filters, pagination, or sorting change
  React.useEffect(() => {
    if (isAuthLoading || !currentUser) return;

    let ignore = false;
    async function load() {
      setIsLoading(true);
      setFetchError(null);
      try {
        const params = new URLSearchParams();
        params.set("financialYear", String(financialYear));
        params.set("page", String(page));
        params.set("limit", String(limit));
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (debouncedSdmId.trim()) params.set("sdmId", debouncedSdmId.trim());
        if (debouncedStudentName.trim()) params.set("studentName", debouncedStudentName.trim());
        if (debouncedContact.trim()) params.set("contactNumber", debouncedContact.trim());
        if (statusFilter) params.set("status", statusFilter);
        if (effectiveBranchFilter) params.set("branchId", effectiveBranchFilter);
        if (intakeMonthFilter) params.set("intakeMonth", intakeMonthFilter);
        if (intakeYearFilter) params.set("intakeYear", intakeYearFilter);

        // Date range
        if (dateRangeFilter && dateRangeFilter !== "all") {
          params.set("dateRange", dateRangeFilter);
        }
        if (dateRangeFilter === "custom") {
          if (startDateFilter) params.set("startDate", startDateFilter);
          if (endDateFilter) params.set("endDate", endDateFilter);
        }

        params.set("sortBy", sortBy);
        params.set("sortOrder", sortOrder);

        const res = await apiFetch(`/api/loans?${params.toString()}`);
        const data = await res.json();
        if (!ignore && data?.success) {
          const nextTotalPages = data.pagination?.totalPages || 1;
          setLoans(data.data || []);
          setTotalPages(nextTotalPages);
          setTotalCount(data.pagination?.total || 0);
          if (page > nextTotalPages) {
            setPage(1);
          }
        } else if (!ignore && !res.ok) {
          setFetchError(data?.error || "Failed to load loan applications.");
        }
      } catch (err: unknown) {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : "Failed to fetch loans";
          setFetchError(msg);
          console.error("Failed to fetch loans:", err);
        }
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
  }, [
    isAuthLoading,
    currentUser,
    financialYear,
    page,
    limit,
    debouncedSearch,
    debouncedSdmId,
    debouncedStudentName,
    debouncedContact,
    statusFilter,
    effectiveBranchFilter,
    intakeMonthFilter,
    intakeYearFilter,
    dateRangeFilter,
    startDateFilter,
    endDateFilter,
    sortBy,
    sortOrder,
    reloadTrigger,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setReloadTrigger((r) => r + 1);
  };

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortOrder(field === "studentName" || field === "sdmId" ? "asc" : "desc");
    }
    setPage(1);
  };

  const clearAllFilters = () => {
    setSearchTerm("");
    setSdmIdFilter("");
    setStudentNameFilter("");
    setContactNumberFilter("");
    setStatusFilter("");
    setBranchFilter("");
    setIntakeMonthFilter("");
    setIntakeYearFilter("");
    setDateRangeFilter("all");
    setStartDateFilter("");
    setEndDateFilter("");
    setSortBy("createdAt");
    setSortOrder("desc");
    setPage(1);
    toast.success("Filters reset to default view");
  };

  const hasActiveFilters = Boolean(
    searchTerm ||
      sdmIdFilter ||
      studentNameFilter ||
      contactNumberFilter ||
      statusFilter ||
      branchFilter ||
      intakeMonthFilter ||
      intakeYearFilter ||
      dateRangeFilter !== "all" ||
      startDateFilter ||
      endDateFilter
  );

  // CSV Export that strictly matches current filters
  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      params.set("financialYear", String(financialYear));
      if (searchTerm.trim()) params.set("search", searchTerm.trim());
      if (sdmIdFilter.trim()) params.set("sdmId", sdmIdFilter.trim());
      if (studentNameFilter.trim()) params.set("studentName", studentNameFilter.trim());
      if (contactNumberFilter.trim()) params.set("contactNumber", contactNumberFilter.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (branchFilter) params.set("branchId", branchFilter);
      if (intakeMonthFilter) params.set("intakeMonth", intakeMonthFilter);
      if (intakeYearFilter) params.set("intakeYear", intakeYearFilter);

      if (dateRangeFilter && dateRangeFilter !== "all") {
        params.set("dateRange", dateRangeFilter);
      }
      if (dateRangeFilter === "custom") {
        if (startDateFilter) params.set("startDate", startDateFilter);
        if (endDateFilter) params.set("endDate", endDateFilter);
      }

      params.set("sortBy", sortBy);
      params.set("sortOrder", sortOrder);

      const downloadUrl = `/api/loans/export?${params.toString()}`;
      const res = await apiFetch(downloadUrl);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || "Failed to generate CSV export");
        return;
      }

      const isTruncated = res.headers.get("X-Export-Truncated") === "true";
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = objectUrl;
      link.setAttribute("download", `loan_applications_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);

      if (isTruncated) {
        toast.warning("Export capped at 5,000 rows. Apply narrower filters to export all matching records.");
      } else {
        toast.success("CSV export downloaded.");
      }
    } catch (err) {
      console.error("Export error:", err);
      toast.error("Failed to generate CSV export");
    } finally {
      setIsExporting(false);
    }
  };

  const getStatusBadgeVariant = (st: WorkflowStatus) => {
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
        return "secondary" as const;
      default:
        return "secondary" as const;
    }
  };

  const renderSortIndicator = (field: string) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-3 w-3 text-muted-foreground/40 inline ml-1" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="h-3 w-3 text-primary inline ml-1 font-bold" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary inline ml-1 font-bold" />
    );
  };

  const isBranchUser = currentUser?.role === "BRANCH_USER";
  const canImport = currentUser?.role === "SUPERADMIN" || currentUser?.role === "BRANCH_USER";

  return (
    <DashboardShell initialUser={currentUser}>
      <div className="space-y-6 pb-12">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Application Management
              </h1>
              {currentUser?.branchName ? (
                <Badge variant="outline" className="text-xs">
                  {currentUser.branchName}
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-xs gap-1">
                  <Sparkles className="h-3 w-3 text-primary" />
                  All Regional Branches
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isBranchUser
                ? "Manage and monitor student loan applications originating from your assigned branch"
                : currentUser?.role === "VIEWER"
                ? "Read-only application oversight. Search, filter across 22 branches and intakes, sort records, and export dossiers."
                : "Central adjudication directory. Search, filter by branch & intake, sort records, export data, and update workflow status."}
            </p>
          </div>

          {/* Action Buttons: New App, CSV Export, CSV Import */}
          <div className="flex flex-wrap items-center gap-2">
            {/* CSV Export Button (Matches current active filters) */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={isExporting || totalCount === 0}
              className="gap-1.5 shadow-xs text-xs"
              title="Export current filtered view to CSV"
            >
              <Download className={`h-3.5 w-3.5 ${isExporting ? "animate-bounce" : ""}`} />
              <span>{isExporting ? "Exporting..." : "Export CSV"}</span>
            </Button>

            {/* CSV Import Button (SuperAdmin & Branch User) */}
            {canImport && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsImportOpen(true)}
                className="gap-1.5 shadow-xs text-xs"
                title="Batch import loan applications via CSV"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import CSV</span>
              </Button>
            )}

            {/* New Application Creation */}
            {(isBranchUser || currentUser?.role === "SUPERADMIN") && (
              <Button size="sm" variant="gradient" asChild className="gap-2 shadow-xs text-xs">
                <Link href="/loans/new">
                  <PlusCircle className="h-4 w-4" />
                  <span>New Application</span>
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Multi-Dimensional Search & Filter Bar */}
        <Card className="glass-card">
          <CardContent className="p-4 space-y-3">
            {/* Top Row: Global Search & Action Buttons */}
            <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Global Search: SDM ID, Student Name, Contact Number, Course, Country..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>

              <div className="flex w-full md:w-auto items-center gap-2">
                <Button type="submit" variant="default" size="sm" className="h-9 gap-1.5 px-3 text-xs">
                  <Filter className="h-3.5 w-3.5" />
                  <span>Search</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAdvancedSearch((prev) => !prev)}
                  className={`h-9 gap-1.5 text-xs ${showAdvancedSearch ? "bg-accent text-accent-foreground" : ""}`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Advanced</span>
                  <ChevronDown className={`h-3 w-3 transition-transform ${showAdvancedSearch ? "rotate-180" : ""}`} />
                </Button>

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearAllFilters}
                    className="h-9 gap-1 text-xs"
                    title="Clear all active filters"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </Button>
                )}
              </div>
            </form>

            {/* Targeted Search Drawer (SDM ID, Student Name, Phone Number) */}
            {showAdvancedSearch && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 pb-1 border-t border-border/60 animate-in fade-in-50 duration-150">
                <div>
                  <label htmlFor="sdmIdInput" className="text-[10px] font-semibold uppercase text-muted-foreground mb-1 block">
                    Specific SDM ID
                  </label>
                  <Input
                    id="sdmIdInput"
                    placeholder="e.g. SDM-2026-001"
                    value={sdmIdFilter}
                    onChange={(e) => {
                      setSdmIdFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="studentNameInput" className="text-[10px] font-semibold uppercase text-muted-foreground mb-1 block">
                    Specific Student Name
                  </label>
                  <Input
                    id="studentNameInput"
                    placeholder="e.g. Aarav Sharma"
                    value={studentNameFilter}
                    onChange={(e) => {
                      setStudentNameFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="contactNumberInput" className="text-[10px] font-semibold uppercase text-muted-foreground mb-1 block">
                    Specific Contact Number
                  </label>
                  <Input
                    id="contactNumberInput"
                    placeholder="e.g. +91 98111 22334"
                    value={contactNumberFilter}
                    onChange={(e) => {
                      setContactNumberFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            {/* Dropdowns Row: Branch, Status, Intake Month, Intake Year */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
              {/* Branch Filter */}
              {!isBranchUser ? (
                <div>
                  <label htmlFor="branchSelect" className="text-[10px] font-semibold text-muted-foreground mb-1 block uppercase">
                    Branch Filter
                  </label>
                  <Select
                    id="branchSelect"
                    value={branchFilter}
                    onChange={(e) => {
                      setBranchFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 text-xs"
                  >
                    <option value="">All 22 Branches</option>
                    {branches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.code} - {b.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <div>
                  <label htmlFor="assignedBranchInput" className="text-[10px] font-semibold text-muted-foreground mb-1 block uppercase">
                    Origination Branch
                  </label>
                  <div className="flex h-8 items-center rounded-lg border border-border/80 bg-muted/40 px-2.5 text-xs text-muted-foreground">
                    <Building2 className="h-3.5 w-3.5 mr-1.5 text-primary" />
                    <span className="truncate">{currentUser?.branchName || "Assigned Branch"}</span>
                  </div>
                </div>
              )}

              {/* Status Filter */}
              <div>
                <label htmlFor="statusSelect" className="text-[10px] font-semibold text-muted-foreground mb-1 block uppercase">
                  Workflow Status
                </label>
                <Select
                  id="statusSelect"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="New Lead">New Lead</option>
                  <option value="Closed">Closed</option>
                  <option value="Deffered">Deffered</option>
                  <option value="In Process">In Process</option>
                  <option value="Logged in">Logged in</option>
                  <option value="No response">No response</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Sanctioned">Sanctioned</option>
                  <option value="Disbursed">Disbursed</option>
                </Select>
              </div>

              {/* Intake Month */}
              <div>
                <label htmlFor="intakeMonthSelect" className="text-[10px] font-semibold text-muted-foreground mb-1 block uppercase">
                  Intake Month
                </label>
                <Select
                  id="intakeMonthSelect"
                  value={intakeMonthFilter}
                  onChange={(e) => {
                    setIntakeMonthFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 text-xs"
                >
                  <option value="">All Intake Months</option>
                  {INTAKE_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Intake Year */}
              <div>
                <label htmlFor="intakeYearSelect" className="text-[10px] font-semibold text-muted-foreground mb-1 block uppercase">
                  Intake Year
                </label>
                <Select
                  id="intakeYearSelect"
                  value={intakeYearFilter}
                  onChange={(e) => {
                    setIntakeYearFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 text-xs"
                >
                  <option value="">All Intake Years</option>
                  {INTAKE_YEARS.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Date Filtering Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-border/60">
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase mr-1 flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  <span>Date:</span>
                </span>
                {DATE_PRESETS.map((preset) => {
                  const isActive = dateRangeFilter === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => {
                        setDateRangeFilter(preset.id);
                        setPage(1);
                      }}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-all ${
                        isActive
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Custom Date Pickers */}
              {dateRangeFilter === "custom" && (
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={startDateFilter}
                    onChange={(e) => {
                      setStartDateFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 text-[11px] w-32"
                    title="Start Date"
                  />
                  <span className="text-muted-foreground text-xs">to</span>
                  <Input
                    type="date"
                    value={endDateFilter}
                    onChange={(e) => {
                      setEndDateFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-7 text-[11px] w-32"
                    title="End Date"
                  />
                </div>
              )}

              {/* Current Active Filter Counter */}
              <div className="text-[11px] text-muted-foreground font-medium ml-auto">
                Found <span className="font-bold text-foreground">{totalCount}</span> application{totalCount === 1 ? "" : "s"}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Loan Applications Data Table */}
        <Card className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="p-6">
                <TableSkeleton rows={8} columns={7} />
              </div>
            ) : fetchError ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-destructive font-medium">{fetchError}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setReloadTrigger((r) => r + 1)}
                >
                  Retry Loading Records
                </Button>
              </div>
            ) : loans.length === 0 ? (
              <EmptyState
                title="No loan applications found"
                description={
                  hasActiveFilters
                    ? "No records match your search or filter criteria. Try adjusting or resetting filters."
                    : "No loan applications have been submitted to the portal yet."
                }
                actionLabel={hasActiveFilters ? "Reset All Filters" : undefined}
                onAction={hasActiveFilters ? clearAllFilters : undefined}
              />
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border/80 bg-muted/40 font-semibold text-muted-foreground">
                    <th
                      className="px-2.5 xl:px-3 py-3 cursor-pointer hover:text-foreground transition-colors whitespace-nowrap"
                      onClick={() => handleSort("sdmId")}
                    >
                      <span>SDM ID</span>
                      {renderSortIndicator("sdmId")}
                    </th>
                    <th
                      className="px-2.5 xl:px-3 py-3 cursor-pointer hover:text-foreground transition-colors"
                      onClick={() => handleSort("studentName")}
                    >
                      <span>Student Details</span>
                      {renderSortIndicator("studentName")}
                    </th>
                    <th className="px-2.5 xl:px-3 py-3">Branch</th>
                    <th className="px-2.5 xl:px-3 py-3">Course & Destination</th>
                    <th
                      className="px-2.5 xl:px-3 py-3 text-right cursor-pointer hover:text-foreground transition-colors whitespace-nowrap"
                      onClick={() => handleSort("loanAmount")}
                    >
                      <span>Loan Amount</span>
                      {renderSortIndicator("loanAmount")}
                    </th>
                    <th
                      className="px-2.5 xl:px-3 py-3 cursor-pointer hover:text-foreground transition-colors whitespace-nowrap"
                      onClick={() => handleSort("intakeYear")}
                    >
                      <span>Intake</span>
                      {renderSortIndicator("intakeYear")}
                    </th>
                    <th className="px-2.5 xl:px-3 py-3">Current Stage</th>
                    <th
                      className="px-2.5 xl:px-3 py-3 cursor-pointer hover:text-foreground transition-colors whitespace-nowrap"
                      onClick={() => handleSort("status")}
                    >
                      <span>Status</span>
                      {renderSortIndicator("status")}
                    </th>
                    <th
                      className="px-2.5 xl:px-3 py-3 cursor-pointer hover:text-foreground transition-colors whitespace-nowrap"
                      onClick={() => handleSort("createdAt")}
                    >
                      <span>Created</span>
                      {renderSortIndicator("createdAt")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {loans.map((loan) => (
                    <tr
                      key={loan._id}
                      role="button"
                      tabIndex={0}
                      onClick={() => router.push(`/loans/${loan._id}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(`/loans/${loan._id}`);
                        }
                      }}
                      className="group cursor-pointer transition-colors hover:bg-white/60 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:bg-white/70"
                    >
                      <td className="px-2.5 xl:px-3 py-3 font-mono font-medium text-foreground whitespace-nowrap">
                        <span className="group-hover:underline text-primary">
                          {loan.sdmId}
                        </span>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3">
                        <div className="font-semibold text-foreground whitespace-nowrap">{loan.studentName}</div>
                        <div className="text-[11px] text-muted-foreground font-mono whitespace-nowrap">{loan.contactNumber}</div>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                            {loan.branchId?.code || "BR"}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground truncate max-w-[115px]" title={loan.branchId?.name}>
                            {loan.branchId?.name || "Unknown Branch"}
                          </span>
                        </div>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3">
                        <div className="font-medium text-foreground truncate max-w-[150px]" title={loan.course}>
                          {loan.course}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{loan.country}</div>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3 text-right font-mono font-bold text-foreground whitespace-nowrap">
                        {formatCurrency(loan.loanAmount)}
                      </td>
                      <td className="px-2.5 xl:px-3 py-3 text-[11px] text-muted-foreground whitespace-nowrap">
                        {loan.intakeMonth.slice(0, 3)} {loan.intakeYear}
                      </td>
                      <td className="px-2.5 xl:px-3 py-3">
                        <span className="inline-block max-w-[130px] truncate text-[11px] text-muted-foreground" title={loan.currentStage}>
                          {loan.currentStage}
                        </span>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3 whitespace-nowrap">
                        <Badge variant={getStatusBadgeVariant(loan.status)} className="text-[11px]">
                          {loan.status}
                        </Badge>
                      </td>
                      <td className="px-2.5 xl:px-3 py-3 text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDate(loan.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Server-Side Pagination & Page Size Toolbar */}
          {!isLoading && loans.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 border-t border-border/60 text-xs text-muted-foreground bg-muted/20">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <Select
                  value={String(limit)}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 w-16 text-xs"
                >
                  <option value="10">10</option>
                  <option value="15">15</option>
                  <option value="25">25</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </Select>
                <span className="hidden sm:inline">
                  Showing {(page - 1) * limit + 1} to {Math.min(page * limit, totalCount)} of {totalCount} records
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="mr-2">
                  Page <span className="font-semibold text-foreground">{page}</span> of{" "}
                  <span className="font-semibold text-foreground">{totalPages}</span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="h-7 w-7 p-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="h-7 w-7 p-0"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* CSV Import Modal */}
      {canImport && (
        <ImportCsvDialog
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onSuccess={() => {
            setReloadTrigger((r) => r + 1);
          }}
          userRole={currentUser?.role}
          userBranchCode={currentUser?.branchName || undefined}
        />
      )}
    </DashboardShell>
  );
}
