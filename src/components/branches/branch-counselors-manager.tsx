"use client";

import * as React from "react";
import {
  Users,
  PlusCircle,
  Search,
  ArrowRightLeft,
  Trash2,
  Building2,
  Loader2,
  X,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/feedback/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toaster";
import { apiFetch } from "@/lib/api-client";
import { useDebounce } from "@/hooks/use-debounce";

export interface CounselorBranchOption {
  _id: string;
  name: string;
  code: string;
  status?: string;
}

interface CounselorRecord {
  _id: string;
  name: string;
  status: "active" | "inactive";
  branchId?: CounselorBranchOption | null;
  createdAt?: string;
}

interface BranchCounselorsManagerProps {
  branches?: CounselorBranchOption[];
}

export function BranchCounselorsManager({ branches: propBranches }: BranchCounselorsManagerProps) {
  const [fetchedBranches, setFetchedBranches] = React.useState<CounselorBranchOption[]>([]);
  const branches = React.useMemo(
    () => (propBranches && propBranches.length > 0 ? propBranches : fetchedBranches),
    [propBranches, fetchedBranches]
  );
  const [counselors, setCounselors] = React.useState<CounselorRecord[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [branchFilter, setBranchFilter] = React.useState("ALL");
  const [searchTerm, setSearchTerm] = React.useState("");
  const [reloadTick, setReloadTick] = React.useState(0);

  const debouncedSearch = useDebounce(searchTerm, 250);

  // Add Counselor Modal
  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [addName, setAddName] = React.useState("");
  const [addBranchId, setAddBranchId] = React.useState("");
  const [isAdding, setIsAdding] = React.useState(false);
  const [addError, setAddError] = React.useState<string | null>(null);

  // Transfer Counselor Modal
  const [transferTarget, setTransferTarget] = React.useState<CounselorRecord | null>(null);
  const [transferBranchId, setTransferBranchId] = React.useState("");
  const [isTransferring, setIsTransferring] = React.useState(false);
  const [transferError, setTransferError] = React.useState<string | null>(null);

  // Remove Counselor Confirm
  const [deleteTarget, setDeleteTarget] = React.useState<CounselorRecord | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    if (propBranches && propBranches.length > 0) return;
    apiFetch("/api/branches")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.data)) {
          setFetchedBranches(data.data);
        }
      })
      .catch(() => {});
  }, [propBranches]);

  React.useEffect(() => {
    let ignore = false;
    async function loadCounselors() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ status: "all" });
        if (branchFilter !== "ALL") params.set("branchId", branchFilter);
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

        const res = await apiFetch(`/api/counselors?${params.toString()}`);
        const json = await res.json();
        if (!ignore && res.ok && json.success) {
          setCounselors(json.data || []);
        }
      } catch {
        if (!ignore) toast.error("Failed to load branch counselors");
      } finally {
        if (!ignore) setIsLoading(false);
      }
    }
    loadCounselors();
    return () => {
      ignore = true;
    };
  }, [branchFilter, debouncedSearch, reloadTick]);

  const handleAddCounselor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim() || !addBranchId) {
      setAddError("Counselor name and branch are required.");
      return;
    }
    setIsAdding(true);
    setAddError(null);
    try {
      const res = await apiFetch("/api/counselors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: addName.trim(), branchId: addBranchId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAddError(data.error || "Failed to add counselor");
      } else {
        toast.success(data.message || "Counselor added");
        setIsAddOpen(false);
        setAddName("");
        setAddBranchId("");
        setReloadTick((t) => t + 1);
      }
    } catch {
      setAddError("Network error while adding counselor");
    } finally {
      setIsAdding(false);
    }
  };

  const handleTransferCounselor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !transferBranchId) {
      setTransferError("Please select a target branch.");
      return;
    }
    setIsTransferring(true);
    setTransferError(null);
    try {
      const res = await apiFetch(`/api/counselors/${transferTarget._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchId: transferBranchId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTransferError(data.error || "Failed to transfer counselor");
      } else {
        toast.success(data.message || "Counselor transferred");
        setTransferTarget(null);
        setReloadTick((t) => t + 1);
      }
    } catch {
      setTransferError("Network error while transferring counselor");
    } finally {
      setIsTransferring(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await apiFetch(`/api/counselors/${deleteTarget._id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to remove counselor");
      } else {
        toast.success(data.message || "Counselor removed");
        setDeleteTarget(null);
        setReloadTick((t) => t + 1);
      }
    } catch {
      toast.error("Network error while removing counselor");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div id="counselors" className="space-y-4">
      <Card className="glass-card overflow-hidden">
        <CardHeader className="p-4 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <span>Branch Counselors Directory</span>
              <Badge variant="secondary" className="text-[11px] font-mono">
                {counselors.length}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Add, remove, or transfer counselors between branches. Each branch only sees its own assigned counselors.
            </CardDescription>
          </div>

          <Button
            size="sm"
            onClick={() => {
              setAddError(null);
              setAddName("");
              setAddBranchId(branchFilter !== "ALL" ? branchFilter : branches[0]?._id || "");
              setIsAddOpen(true);
            }}
            className="gap-1.5 text-xs h-9 shrink-0"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Add Counselor</span>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {/* Filter Bar */}
          <div className="p-4 border-b border-border/50 flex flex-col sm:flex-row items-center gap-3 bg-muted/20">
            <div className="relative flex-1 w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search counselor by name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>

            <div className="flex w-full sm:w-auto items-center gap-2">
              <div className="w-56">
                <Select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-9 text-xs"
                >
                  <option value="ALL">All Branches ({branches.length})</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setReloadTick((t) => t + 1)}
                className="h-9 w-9 text-muted-foreground hover:text-foreground shrink-0"
                title="Refresh counselors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={4} />
            </div>
          ) : counselors.length === 0 ? (
            <EmptyState
              title="No counselors found"
              description={
                searchTerm || branchFilter !== "ALL"
                  ? "No counselors match the selected branch or search filter."
                  : "No branch counselors added yet."
              }
              actionLabel="Add Counselor"
              onAction={() => setIsAddOpen(true)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/30 text-muted-foreground font-semibold">
                    <th className="py-3 px-4">Counselor Name</th>
                    <th className="py-3 px-4">Assigned Branch</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {counselors.map((c) => (
                    <tr key={c._id} className="transition-colors hover:bg-accent/40">
                      <td className="py-3 px-4 font-semibold text-foreground">{c.name}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-primary/80" />
                          <span className="font-medium text-foreground">
                            {c.branchId?.name || "Unassigned"}
                          </span>
                          {c.branchId?.code && (
                            <span className="text-[10px] font-mono text-muted-foreground">
                              ({c.branchId.code})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant={c.status === "active" ? "success" : "secondary"}
                          className="text-[10px]"
                        >
                          {c.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setTransferTarget(c);
                              setTransferBranchId(c.branchId?._id || branches[0]?._id || "");
                              setTransferError(null);
                            }}
                            className="h-7 gap-1 text-xs"
                          >
                            <ArrowRightLeft className="h-3 w-3 text-primary" />
                            <span>Transfer Branch</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(c)}
                            className="h-7 gap-1 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Remove</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ADD COUNSELOR MODAL */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setIsAddOpen(false)} />
          <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl backdrop-blur-xl z-10">
            <div className="flex items-center justify-between pb-3 border-b border-border/60">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <PlusCircle className="h-4 w-4 text-primary" />
                <span>Add Branch Counselor</span>
              </h3>
              <button onClick={() => setIsAddOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddCounselor} className="space-y-4 pt-4">
              {addError && (
                <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
                  {addError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Select Branch <span className="text-rose-500">*</span>
                </label>
                <Select
                  required
                  value={addBranchId}
                  onChange={(e) => setAddBranchId(e.target.value)}
                  className="h-9 text-xs"
                >
                  <option value="">Select branch name...</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Counselor Full Name <span className="text-rose-500">*</span>
                </label>
                <Input
                  required
                  placeholder="Enter counselor name"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
                <Button type="button" variant="outline" size="sm" onClick={() => setIsAddOpen(false)} disabled={isAdding}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isAdding} className="gap-1.5">
                  {isAdding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Add Counselor</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TRANSFER BRANCH MODAL */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setTransferTarget(null)} />
          <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl backdrop-blur-xl z-10">
            <div className="flex items-center justify-between pb-3 border-b border-border/60">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-primary" />
                <span>Transfer Counselor</span>
              </h3>
              <button onClick={() => setTransferTarget(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleTransferCounselor} className="space-y-4 pt-4">
              {transferError && (
                <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-400">
                  {transferError}
                </div>
              )}

              <div className="rounded-xl bg-muted/40 border border-border/60 p-3 text-xs space-y-1">
                <div>
                  <span className="text-muted-foreground">Counselor: </span>
                  <strong className="text-foreground">{transferTarget.name}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Current Branch: </span>
                  <strong className="text-foreground">{transferTarget.branchId?.name || "Unassigned"}</strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Transfer To Branch <span className="text-rose-500">*</span>
                </label>
                <Select
                  required
                  value={transferBranchId}
                  onChange={(e) => setTransferBranchId(e.target.value)}
                  className="h-9 text-xs"
                >
                  <option value="">Select destination branch...</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTransferTarget(null)}
                  disabled={isTransferring}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isTransferring} className="gap-1.5">
                  {isTransferring && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Confirm Transfer</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE COUNSELOR CONFIRM */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={`Remove ${deleteTarget?.name || "Counselor"}?`}
        description={`This will remove '${deleteTarget?.name}' from ${deleteTarget?.branchId?.name || "this branch"} so they no longer appear in the branch's counselor dropdown.`}
        confirmLabel="Remove Counselor"
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}
