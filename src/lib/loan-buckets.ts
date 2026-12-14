import type { WorkflowStatus } from "@/types";

export const INITIAL_WORKFLOW_STATUS: WorkflowStatus = "New Lead";

export const NEW_APPLICATION_STATUSES: WorkflowStatus[] = ["New Lead", "In Process", "Pending"];

export function buildNewApplicationsFilter(): Record<string, unknown> {
  return {
    isHistorical: { $ne: true },
    adminReviewed: { $ne: true },
    status: { $in: NEW_APPLICATION_STATUSES },
  };
}

export function buildOlderApplicationsFilter(): Record<string, unknown> {
  return {
    $or: [
      { isHistorical: true },
      { adminReviewed: true },
      { status: { $nin: NEW_APPLICATION_STATUSES } },
    ],
  };
}
