import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { LoanApplication } from "@/models/LoanApplication";
import { Branch } from "@/models/Branch";
import { requireAuth } from "@/lib/auth";
import { canViewLoan, validateLoanUpdatePermissions, hasPermission } from "@/lib/rbac";
import { logAuditEvent } from "@/lib/audit";
import { INDIAN_PHONE_REGEX, INDIAN_PINCODE_REGEX } from "@/lib/validations/loan";

const WORKFLOW_STATUS_VALUES = [
  "New Lead",
  "In Process",
  "Logged in",
  "Sanctioned",
  "Disbursed",
  "Deffered",
  "No response",
  "Rejected",
  "Closed",
  "Pending",
  "Under Review",
  "Approved",
  "Completed",
  "On Hold",
] as const;

const ALLOWED_CIBIL_PROOF_MIME = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
] as const;

const cibilProofSchema = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.enum(ALLOWED_CIBIL_PROOF_MIME),
    size: z.number().int().min(1).max(2 * 1024 * 1024, "Proof of Cibil Score file must be 2 MB or smaller"),
    dataUrl: z
      .string()
      .min(1)
      .max(3 * 1024 * 1024, "Encoded file exceeds maximum allowed size")
      .refine(
        (val) => /^data:(application\/pdf|image\/(jpeg|jpg|png|webp));base64,[A-Za-z0-9+/=]+$/i.test(val),
        "Invalid Proof of Cibil Score file format (only PDF, JPG, PNG, or WEBP allowed)"
      ),
  })
  .nullable();

const bankLoginSchema = z.object({
  _id: z.string().optional(),
  bankName: z.string().trim().max(120),
  loggedInDate: z.string().trim().max(30),
  applicationNumber: z.string().trim().max(80),
  decision: z.enum(["Pending", "Approved", "Rejected"]).default("Pending"),
});

const patchLoanSchema = z
  .object({
    sdmId: z.string().trim().min(2).max(50).optional(),
    studentName: z.string().trim().min(2).max(120).optional(),
    contactNumber: z.string().trim().regex(INDIAN_PHONE_REGEX, "Invalid 10-digit Indian mobile number").optional(),
    email: z.string().trim().email("Invalid email address").toLowerCase().or(z.literal("")).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().regex(INDIAN_PINCODE_REGEX, "Invalid 6-digit Indian PIN code").or(z.literal("")).optional(),
    residentialAddress: z.string().trim().max(500).optional(),
    country: z.string().trim().min(2).max(80).optional(),
    universityCollege: z.string().trim().max(150).optional(),
    course: z.string().trim().min(2).max(100).optional(),
    courseDuration: z.string().trim().max(50).optional(),
    loanAmount: z.number().min(0, "Loan amount cannot be negative").max(100000000).optional(),
    neetScore: z.number().int().min(0).max(720).nullable().optional(),
    coApplicantRelation: z.string().trim().max(50).optional(),
    coApplicantDetails: z.string().trim().max(1000).optional(),
    parentName: z.string().trim().max(120).optional(),
    motherName: z.string().trim().max(120).optional(),
    cibilScore: z.number().min(0).max(900).nullable().optional(),
    motherCibilScore: z.number().min(0).max(900).nullable().optional(),
    studentCibilScore: z.number().min(0).max(900).nullable().optional(),
    cibilProof: cibilProofSchema.optional(),
    bankLogins: z.array(bankLoginSchema).max(50).optional(),
    branchId: z.string().trim().optional(),
    counselorName: z.string().trim().min(2).max(100).optional(),
    intakeMonth: z.string().trim().max(30).optional(),
    intakeYear: z.number().int().min(2000).max(2100).optional(),
    parentGuardianIncomeSource: z.string().trim().max(150).optional(),
    currentStage: z.string().trim().min(1).max(100).optional(),
    status: z.enum(WORKFLOW_STATUS_VALUES).optional(),
    statusRemarks: z.string().trim().max(2000).optional(),
    branchRemarks: z.string().trim().max(2000).optional(),
    adminRemarks: z.string().trim().max(2000).optional(),
  })
  .strict();

const ADMIN_NAME_FIELDS = ["parentName", "motherName"] as const;
const CIBIL_FIELDS = ["cibilScore", "motherCibilScore", "studentCibilScore"] as const;

function parseNullableCibil(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return isNaN(num) ? null : num;
}

function normalizeBankLogins(entries: Array<{ bankName: string; loggedInDate: string; applicationNumber: string; decision?: "Pending" | "Approved" | "Rejected" }>) {
  return entries
    .map((e) => ({
      bankName: e.bankName.trim(),
      loggedInDate: e.loggedInDate.trim(),
      applicationNumber: e.applicationNumber.trim(),
      decision: (e.decision || "Pending") as "Pending" | "Approved" | "Rejected",
    }))
    .filter((e) => e.bankName || e.loggedInDate || e.applicationNumber);
}

function findInvalidBackdatedBankLogin(
  incoming: Array<{ bankName: string; loggedInDate: string; applicationNumber: string }>,
  existing: Array<{ bankName?: string; loggedInDate?: string; applicationNumber?: string }> = []
): string | null {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const existingDateSet = new Set(existing.map((e) => (e.loggedInDate || "").trim()).filter(Boolean));
  for (const row of incoming) {
    if (row.loggedInDate && row.loggedInDate < todayIso && !existingDateSet.has(row.loggedInDate)) {
      return `Back-dated 'Date of Logged in' (${row.loggedInDate}) is not allowed.`;
    }
  }
  return null;
}

function sanitizeCibilProofForResponse(proof: { fileName?: string; mimeType?: string; size?: number; uploadedAt?: Date | string } | null | undefined) {
  if (!proof || !proof.fileName) return null;
  return {
    fileName: proof.fileName,
    mimeType: proof.mimeType || "application/octet-stream",
    size: Number(proof.size) || 0,
    uploadedAt: proof.uploadedAt || null,
  };
}

function buildCibilProofDocument(proof: z.infer<typeof cibilProofSchema> | undefined) {
  if (!proof) return null;
  return {
    fileName: proof.fileName,
    mimeType: proof.mimeType,
    size: proof.size,
    dataUrl: proof.dataUrl,
    uploadedAt: new Date(),
  };
}

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid loan application ID", code: "INVALID_ID" },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const loan = await LoanApplication.findById(id)
      .populate("branchId", "name code status")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .lean();

    if (!loan) {
      return NextResponse.json(
        { success: false, error: "Loan application not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    // IDOR Protection: Branch user can only view their own branch's record
    const loanBranchId = (loan.branchId as { _id?: unknown })?._id
      ? String((loan.branchId as { _id: unknown })._id)
      : String(loan.branchId);

    if (!canViewLoan(user, loanBranchId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: You are not authorized to view loan records from another branch",
          code: "FORBIDDEN_BRANCH_RECORD",
        },
        { status: 403 }
      );
    }

    const statusHistory =
      Array.isArray(loan.statusHistory) && loan.statusHistory.length > 0
        ? loan.statusHistory
        : [
            {
              fromStatus: "None",
              toStatus: loan.status || "New Lead",
              changedByName: (loan.createdBy as { name?: string })?.name || "Branch Officer",
              remarks: "Application registered at branch",
              timestamp: loan.createdAt,
            },
          ];

    return NextResponse.json({
      success: true,
      data: {
        ...loan,
        cibilProof: sanitizeCibilProofForResponse(loan.cibilProof),
        statusHistory,
      },
    });
  } catch (err: unknown) {
    console.error("[loans:item:GET] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch loan record" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid loan application ID", code: "INVALID_ID" },
        { status: 400 }
      );
    }

    const rawBody = await request.json();
    const normalizedBody: Record<string, unknown> = { ...rawBody };
    for (const cibilField of CIBIL_FIELDS) {
      if (cibilField in normalizedBody) {
        const rawVal = normalizedBody[cibilField];
        if (rawVal === "" || rawVal === undefined) {
          normalizedBody[cibilField] = null;
        } else if (rawVal !== null) {
          const n = Number(rawVal);
          normalizedBody[cibilField] = isNaN(n) ? rawVal : n;
        }
      }
    }

    const parsedBody = patchLoanSchema.safeParse(normalizedBody);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsedBody.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }
    const body = parsedBody.data;

    await connectToDatabase();
    const loan = await LoanApplication.findById(id);

    if (!loan) {
      return NextResponse.json(
        { success: false, error: "Loan application not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const loanBranchId = String(loan.branchId);

    // Validate role permissions & field restrictions
    const permCheck = validateLoanUpdatePermissions(user, loanBranchId, body);
    if (!permCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: permCheck.reason || "Forbidden: Action not permitted for your role",
          code: "FORBIDDEN_ACTION",
        },
        { status: 403 }
      );
    }

    // Capture old values for audit trail
    const oldValue: Record<string, unknown> = {};
    const newValue: Record<string, unknown> = {};

    // Validate SDM ID uniqueness before applying any role update
    if ("sdmId" in body && typeof body.sdmId === "string" && body.sdmId.trim()) {
      const nextSdm = body.sdmId.trim();
      const duplicateSdm = await LoanApplication.exists({
        sdmId: nextSdm,
        _id: { $ne: loan._id },
      });
      if (duplicateSdm) {
        return NextResponse.json(
          { success: false, error: `SDM ID '${nextSdm}' already exists on another record` },
          { status: 409 }
        );
      }
    }

    // Apply allowed updates based on role
    if (user.role === "SUPERADMIN") {
      if ("branchId" in body && body.branchId) {
        if (!Types.ObjectId.isValid(String(body.branchId))) {
          return NextResponse.json(
            { success: false, error: "Invalid target branch ID" },
            { status: 400 }
          );
        }
        const targetBranch = await Branch.findById(body.branchId).lean();
        if (!targetBranch || targetBranch.status !== "active") {
          return NextResponse.json(
            { success: false, error: "Target branch not found or is inactive" },
            { status: 400 }
          );
        }
      }
      const prevStatus = loan.status;
      const prevAdminRemarks = loan.adminRemarks || "";
      if ("status" in body && body.status && body.status !== prevStatus) {
        loan.statusHistory = loan.statusHistory || [];
        loan.statusHistory.push({
          fromStatus: prevStatus,
          toStatus: body.status,
          changedBy: new Types.ObjectId(user.id) as unknown as typeof loan.createdBy,
          changedByName: user.name,
          remarks:
            body.statusRemarks ||
            body.adminRemarks ||
            `Status updated from ${prevStatus} to ${body.status}`,
          timestamp: new Date(),
        });
        loan.markModified("statusHistory");
        if (!("currentStage" in body && body.currentStage)) {
          oldValue.currentStage = loan.currentStage;
          loan.currentStage = body.status;
          loan.set("currentStage", body.status);
          loan.markModified("currentStage");
          newValue.currentStage = body.status;
        }
      } else if (
        "adminRemarks" in body &&
        typeof body.adminRemarks === "string" &&
        body.adminRemarks.trim().length > 0 &&
        body.adminRemarks.trim() !== prevAdminRemarks.trim()
      ) {
        loan.statusHistory = loan.statusHistory || [];
        loan.statusHistory.push({
          fromStatus: prevStatus,
          toStatus: body.status || prevStatus,
          changedBy: new Types.ObjectId(user.id) as unknown as typeof loan.createdBy,
          changedByName: user.name,
          remarks: body.adminRemarks.trim(),
          timestamp: new Date(),
        });
        loan.markModified("statusHistory");
      }
      const superadminEditableFields = [
        "sdmId",
        "studentName",
        "contactNumber",
        "email",
        "state",
        "pincode",
        "residentialAddress",
        "country",
        "universityCollege",
        "course",
        "courseDuration",
        "loanAmount",
        "neetScore",
        "coApplicantRelation",
        "coApplicantDetails",
        "branchId",
        "counselorName",
        "intakeMonth",
        "intakeYear",
        "parentGuardianIncomeSource",
        "currentStage",
        "status",
        "branchRemarks",
        "adminRemarks",
      ] as const;

      for (const key of superadminEditableFields) {
        if (key in body && body[key] !== undefined) {
          const val = body[key];
          oldValue[key] = (loan as unknown as Record<string, unknown>)[key];
          (loan as unknown as Record<string, unknown>)[key] = val;
          loan.set(key, val);
          loan.markModified(key);
          newValue[key] = val;
        }
      }
      for (const nameField of ADMIN_NAME_FIELDS) {
        if (nameField in body) {
          const val = typeof body[nameField] === "string" ? body[nameField].trim() : "";
          (loan as unknown as Record<string, unknown>)[nameField] = val;
          loan.set(nameField, val);
          loan.markModified(nameField);
          newValue[nameField] = val;
        }
      }
      for (const cibilField of CIBIL_FIELDS) {
        if (cibilField in body) {
          const parsed = parseNullableCibil(body[cibilField]);
          (loan as unknown as Record<string, unknown>)[cibilField] = parsed;
          loan.set(cibilField, parsed);
          loan.markModified(cibilField);
          newValue[cibilField] = parsed;
        }
      }
      if ("cibilProof" in body) {
        oldValue.cibilProof = sanitizeCibilProofForResponse(loan.cibilProof);
        const proofVal = buildCibilProofDocument(body.cibilProof);
        loan.cibilProof = proofVal;
        loan.set("cibilProof", proofVal);
        loan.markModified("cibilProof");
        newValue.cibilProof = sanitizeCibilProofForResponse(proofVal);
      }
      if ("bankLogins" in body && Array.isArray(body.bankLogins)) {
        const cleaned = normalizeBankLogins(body.bankLogins);
        const dateErr = findInvalidBackdatedBankLogin(cleaned, loan.bankLogins || []);
        if (dateErr) {
          return NextResponse.json({ success: false, error: dateErr }, { status: 400 });
        }
        oldValue.bankLogins = loan.bankLogins;
        loan.bankLogins = cleaned;
        loan.set("bankLogins", cleaned);
        loan.markModified("bankLogins");
        newValue.bankLogins = cleaned;
      }
    } else if (user.role === "ADMIN") {
      // Admin updates workflow status, admin remarks, parent name, cibil score, sdmId, and processing stage
      if ("sdmId" in body && typeof body.sdmId === "string" && body.sdmId.trim()) {
        const nextSdm = body.sdmId.trim();
        oldValue.sdmId = loan.sdmId;
        loan.sdmId = nextSdm;
        loan.set("sdmId", nextSdm);
        loan.markModified("sdmId");
        newValue.sdmId = nextSdm;
      }

      const prevStatus = loan.status;
      const prevAdminRemarks = loan.adminRemarks || "";
      const statusChanged = Boolean("status" in body && body.status && body.status !== prevStatus);

      if ("status" in body && body.status) {
        oldValue.status = prevStatus;
        if (statusChanged) {
          loan.statusHistory = loan.statusHistory || [];
          loan.statusHistory.push({
            fromStatus: prevStatus,
            toStatus: body.status,
            changedBy: new Types.ObjectId(user.id) as unknown as typeof loan.createdBy,
            changedByName: user.name,
            remarks:
              body.statusRemarks ||
              body.adminRemarks ||
              `Workflow status updated from ${prevStatus} to ${body.status} by ${user.name}`,
            timestamp: new Date(),
          });
          loan.markModified("statusHistory");
        }
        loan.status = body.status;
        loan.set("status", body.status);
        loan.markModified("status");
        newValue.status = body.status;
        if (statusChanged && !("currentStage" in body && body.currentStage)) {
          oldValue.currentStage = loan.currentStage;
          loan.currentStage = body.status;
          loan.set("currentStage", body.status);
          loan.markModified("currentStage");
          newValue.currentStage = body.status;
        }
      }
      if ("adminRemarks" in body && body.adminRemarks !== undefined) {
        oldValue.adminRemarks = prevAdminRemarks;
        loan.adminRemarks = body.adminRemarks;
        loan.set("adminRemarks", body.adminRemarks);
        loan.markModified("adminRemarks");
        newValue.adminRemarks = body.adminRemarks;

        const trimmedRemark = body.adminRemarks.trim();
        if (!statusChanged && trimmedRemark.length > 0 && trimmedRemark !== prevAdminRemarks.trim()) {
          loan.statusHistory = loan.statusHistory || [];
          loan.statusHistory.push({
            fromStatus: prevStatus,
            toStatus: body.status || prevStatus,
            changedBy: new Types.ObjectId(user.id) as unknown as typeof loan.createdBy,
            changedByName: user.name,
            remarks: trimmedRemark,
            timestamp: new Date(),
          });
          loan.markModified("statusHistory");
        }
      }
      if ("currentStage" in body && body.currentStage) {
        oldValue.currentStage = loan.currentStage;
        loan.currentStage = body.currentStage;
        loan.set("currentStage", body.currentStage);
        loan.markModified("currentStage");
        newValue.currentStage = body.currentStage;
      }
      for (const nameField of ADMIN_NAME_FIELDS) {
        if (nameField in body) {
          oldValue[nameField] = (loan as unknown as Record<string, unknown>)[nameField];
          const val = typeof body[nameField] === "string" ? body[nameField].trim() : "";
          (loan as unknown as Record<string, unknown>)[nameField] = val;
          loan.set(nameField, val);
          loan.markModified(nameField);
          newValue[nameField] = val;
        }
      }
      for (const cibilField of CIBIL_FIELDS) {
        if (cibilField in body) {
          oldValue[cibilField] = (loan as unknown as Record<string, unknown>)[cibilField];
          const parsedCibil = parseNullableCibil(body[cibilField]);
          (loan as unknown as Record<string, unknown>)[cibilField] = parsedCibil;
          loan.set(cibilField, parsedCibil);
          loan.markModified(cibilField);
          newValue[cibilField] = parsedCibil;
        }
      }
      if ("cibilProof" in body) {
        oldValue.cibilProof = sanitizeCibilProofForResponse(loan.cibilProof);
        const proofVal = buildCibilProofDocument(body.cibilProof);
        loan.cibilProof = proofVal;
        loan.set("cibilProof", proofVal);
        loan.markModified("cibilProof");
        newValue.cibilProof = sanitizeCibilProofForResponse(proofVal);
      }
      if ("bankLogins" in body && Array.isArray(body.bankLogins)) {
        const cleaned = normalizeBankLogins(body.bankLogins);
        const dateErr = findInvalidBackdatedBankLogin(cleaned, loan.bankLogins || []);
        if (dateErr) {
          return NextResponse.json({ success: false, error: dateErr }, { status: 400 });
        }
        oldValue.bankLogins = loan.bankLogins;
        loan.bankLogins = cleaned;
        loan.set("bankLogins", cleaned);
        loan.markModified("bankLogins");
        newValue.bankLogins = cleaned;
      }
    } else if (user.role === "BRANCH_USER") {
      // Branch user can NEVER modify parentName, CIBIL scores, cibilProof, or bankLogins
      if (
        "parentName" in body ||
        "motherName" in body ||
        "cibilScore" in body ||
        "motherCibilScore" in body ||
        "studentCibilScore" in body ||
        "cibilProof" in body ||
        "bankLogins" in body
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden: Branch users cannot change Parent Name, CIBIL Scores, Proof of Cibil Score, or Bank Login entries. These details are filled by admin only and are strictly read-only for branch users.",
            code: "FORBIDDEN_ADMIN_FIELD",
          },
          { status: 403 }
        );
      }

      // Branch user updates branch remarks and application fields (including optional SDM ID), but NEVER status or adminRemarks
      const branchEditableFields = [
        "sdmId",
        "studentName",
        "contactNumber",
        "email",
        "state",
        "pincode",
        "residentialAddress",
        "country",
        "universityCollege",
        "course",
        "courseDuration",
        "loanAmount",
        "neetScore",
        "coApplicantRelation",
        "coApplicantDetails",
        "intakeMonth",
        "intakeYear",
        "parentGuardianIncomeSource",
        "currentStage",
        "branchRemarks",
      ] as const;

      for (const field of branchEditableFields) {
        if (field in body && body[field] !== undefined) {
          oldValue[field] = (loan as unknown as Record<string, unknown>)[field];
          (loan as unknown as Record<string, unknown>)[field] = body[field];
          loan.set(field, body[field]);
          loan.markModified(field);
          newValue[field] = body[field];
        }
      }
    }

    const adminAdjudicationKeys = [
      "status",
      "adminRemarks",
      "parentName",
      "motherName",
      "cibilScore",
      "motherCibilScore",
      "studentCibilScore",
      "cibilProof",
      "bankLogins",
    ];
    const isAdminAdjudicationUpdate =
      (user.role === "ADMIN" || user.role === "SUPERADMIN") &&
      adminAdjudicationKeys.some((k) => k in body);

    if (isAdminAdjudicationUpdate) {
      loan.adminReviewed = true;
      loan.set("adminReviewed", true);
      loan.markModified("adminReviewed");
    }

    loan.updatedBy = user.id as unknown as typeof loan.updatedBy;
    await loan.save();

    // Direct MongoDB persistence safety net to guarantee parentName and CIBIL scores are saved in MongoDB
    if (user.role === "ADMIN" || user.role === "SUPERADMIN") {
      const directAdminUpdates: Record<string, unknown> = {};
      if (isAdminAdjudicationUpdate) {
        directAdminUpdates.adminReviewed = true;
      }
      for (const nameField of ADMIN_NAME_FIELDS) {
        if (nameField in body) {
          directAdminUpdates[nameField] =
            typeof body[nameField] === "string" ? body[nameField].trim() : "";
        }
      }
      for (const cibilField of CIBIL_FIELDS) {
        if (cibilField in body) {
          directAdminUpdates[cibilField] = parseNullableCibil(body[cibilField]);
        }
      }
      if ("cibilProof" in body) {
        directAdminUpdates.cibilProof = buildCibilProofDocument(body.cibilProof);
      }
      if ("bankLogins" in body && Array.isArray(body.bankLogins)) {
        directAdminUpdates.bankLogins = normalizeBankLogins(body.bankLogins);
      }
      if (Object.keys(directAdminUpdates).length > 0) {
        await LoanApplication.collection.updateOne(
          { _id: new Types.ObjectId(id) },
          { $set: directAdminUpdates }
        );
      }
    }

    const updatedDoc = await LoanApplication.findById(id)
      .populate("branchId", "name code")
      .populate("createdBy", "name email role")
      .populate("updatedBy", "name email role")
      .lean();

    // Audit log update
    await logAuditEvent({
      userId: user.id,
      action: "LOAN_APPLICATION_UPDATED",
      entity: "LoanApplication",
      entityId: String(loan._id),
      oldValue,
      newValue,
      request,
    });

    return NextResponse.json({
      success: true,
      message: "Loan application updated successfully",
      data: updatedDoc
        ? {
            ...updatedDoc,
            cibilProof: sanitizeCibilProofForResponse(updatedDoc.cibilProof),
          }
        : updatedDoc,
    });
  } catch (err: unknown) {
    console.error("[loans:item:PATCH] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update loan record" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    // RBAC: Superadmin ONLY
    if (!hasPermission(user.role, "loan:delete")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: Only Superadmin can delete loan applications",
          code: "FORBIDDEN_DELETE",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid loan application ID", code: "INVALID_ID" },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const loan = await LoanApplication.findById(id);

    if (!loan) {
      return NextResponse.json(
        { success: false, error: "Loan application not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    await LoanApplication.findByIdAndDelete(id);

    // Audit log delete
    await logAuditEvent({
      userId: user.id,
      action: "LOAN_APPLICATION_DELETED",
      entity: "LoanApplication",
      entityId: id,
      oldValue: {
        sdmId: loan.sdmId,
        studentName: loan.studentName,
        branchId: String(loan.branchId),
        status: loan.status,
      },
      request,
    });

    return NextResponse.json({
      success: true,
      message: "Loan application permanently deleted",
    });
  } catch (err: unknown) {
    console.error("[loans:item:DELETE] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to delete loan record" },
      { status: 500 }
    );
  }
}
