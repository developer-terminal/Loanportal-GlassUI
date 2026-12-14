import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { LoanApplication } from "@/models/LoanApplication";
import { Branch } from "@/models/Branch";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAuditEvent } from "@/lib/audit";
import {
  INITIAL_WORKFLOW_STATUS,
  buildNewApplicationsFilter,
  buildOlderApplicationsFilter,
} from "@/lib/loan-buckets";
import {
  getFinancialYearFromRequest,
  parseFinancialYear,
} from "@/lib/financial-year";

const createLoanSchema = z.object({
  counselorName: z.string().trim().min(2, "Counselor name is required").max(100),
  studentName: z.string().min(1, "Student name is required").trim(),
  contactNumber: z.string().min(10, "Contact number must be at least 10 digits").trim(),
  email: z.string().min(1, "Email is required").email("Invalid email address").trim(),
  state: z.string().min(1, "State / Union Territory is required").trim(),
  pincode: z.string().min(1, "Pincode is required").trim(),
  residentialAddress: z.string().min(1, "Residential address is required").trim(),
  country: z.string().min(1, "Country is required").trim(),
  universityCollege: z.string().min(1, "University / College is required").trim(),
  course: z.string().min(1, "Course is required").trim(),
  courseDuration: z.string().min(1, "Course duration is required").trim(),
  loanAmount: z.number({ message: "Loan requirement must be at least ₹10,000" }).min(10000, "Loan requirement must be at least ₹10,000"),
  neetScore: z.number().int().min(0).max(720).nullable().optional(),
  coApplicantRelation: z.string().min(1, "Co-Applicant relation is required").trim(),
  coApplicantDetails: z.string().min(1, "Co-Applicant details are required").trim(),
  sdmId: z.string().trim().max(50, "SDM ID cannot exceed 50 characters").optional(),
  branchId: z.string().optional(),
  intakeMonth: z.string().trim().optional().default("September"),
  intakeYear: z.number().int().optional().default(() => new Date().getFullYear()),
  financialYear: z.coerce.number().int().min(2026).max(2100).optional(),
  parentGuardianIncomeSource: z.string().trim().optional().default("Family / Co-Applicant"),
  currentStage: z.string().trim().default("Initial Inquiry"),
  branchRemarks: z.string().trim().default(""),
});

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    await connectToDatabase();

    const searchParams = request.nextUrl.searchParams;
    const requestedBranchId = searchParams.get("branchId");
    const status = searchParams.get("status");
    const search = searchParams.get("search");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limitParam = parseInt(searchParams.get("limit") || "25", 10);
    const limit = [5, 10, 15, 25, 50, 100].includes(limitParam) ? limitParam : 25;
    const skip = (page - 1) * limit;
    const bucket = searchParams.get("bucket");
    const activeFinancialYear = getFinancialYearFromRequest(request);

    const filter: Record<string, unknown> = {
      financialYear: activeFinancialYear,
    };

    // 1. Strict Server-Side Branch Isolation for BRANCH_USER
    if (user.role === "BRANCH_USER") {
      if (!user.branchId) {
        return NextResponse.json(
          { success: false, error: "Branch user is not assigned to a branch", code: "NO_BRANCH_ASSIGNED" },
          { status: 403 }
        );
      }
      // If user passed a branchId param that doesn't match their own, reject
      if (requestedBranchId && requestedBranchId !== user.branchId) {
        return NextResponse.json(
          { success: false, error: "Access denied to unauthorized branch records", code: "FORBIDDEN_BRANCH_ACCESS" },
          { status: 403 }
        );
      }
      try {
        filter.branchId = new Types.ObjectId(user.branchId);
      } catch {
        filter.branchId = user.branchId;
      }
    } else {
      // SUPERADMIN, ADMIN, VIEWER can query across branches or filter
      if (requestedBranchId) {
        try {
          filter.branchId = new Types.ObjectId(requestedBranchId);
        } catch {
          filter.branchId = requestedBranchId;
        }
      }
    }

    const andConditions: Record<string, unknown>[] = [];

    // Status filter
    if (status) {
      filter.status = status;
    } else if (bucket === "new") {
      Object.assign(filter, buildNewApplicationsFilter());
    } else if (bucket === "older") {
      andConditions.push(buildOlderApplicationsFilter());
    }

    // Intake Month & Year filters
    const intakeMonth = searchParams.get("intakeMonth");
    const intakeYear = searchParams.get("intakeYear");
    if (intakeMonth) filter.intakeMonth = intakeMonth;
    if (intakeYear) filter.intakeYear = parseInt(intakeYear, 10);

    const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Specific field-targeted search filters
    const sdmIdParam = searchParams.get("sdmId");
    const studentNameParam = searchParams.get("studentName");
    const contactNumberParam = searchParams.get("contactNumber");

    if (sdmIdParam?.trim()) {
      filter.sdmId = { $regex: escapeRegex(sdmIdParam.trim()), $options: "i" };
    }
    if (studentNameParam?.trim()) {
      filter.studentName = { $regex: escapeRegex(studentNameParam.trim()), $options: "i" };
    }
    if (contactNumberParam?.trim()) {
      filter.contactNumber = { $regex: escapeRegex(contactNumberParam.trim()), $options: "i" };
    }

    // Global search query (searches SDM ID, student name, contact number, course, country)
    if (search?.trim()) {
      const searchRegex = { $regex: escapeRegex(search.trim()), $options: "i" };
      andConditions.push({
        $or: [
          { sdmId: searchRegex },
          { studentName: searchRegex },
          { contactNumber: searchRegex },
          { course: searchRegex },
          { country: searchRegex },
        ],
      });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    // Date range filtering (presets: 30d, 90d, 6m, 1y, or custom startDate / endDate)
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const dateRange = searchParams.get("dateRange");

    let filterStart: Date | null = null;
    let filterEnd: Date | null = null;

    if (dateRange && dateRange !== "all") {
      const now = new Date();
      if (dateRange === "30d") filterStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      else if (dateRange === "90d") filterStart = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      else if (dateRange === "6m") filterStart = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);
      else if (dateRange === "1y") filterStart = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
      filterEnd = now;
    } else if (startDate || endDate) {
      if (startDate) {
        filterStart = new Date(startDate);
        if (isNaN(filterStart.getTime())) {
          return NextResponse.json(
            { success: false, error: "Invalid startDate parameter" },
            { status: 400 }
          );
        }
      }
      if (endDate) {
        const e = new Date(endDate);
        if (isNaN(e.getTime())) {
          return NextResponse.json(
            { success: false, error: "Invalid endDate parameter" },
            { status: 400 }
          );
        }
        e.setHours(23, 59, 59, 999);
        filterEnd = e;
      }
    }

    if (filterStart || filterEnd) {
      const dateQuery: Record<string, unknown> = {};
      if (filterStart) dateQuery.$gte = filterStart;
      if (filterEnd) dateQuery.$lte = filterEnd;
      filter.createdAt = dateQuery;
    }

    // Stable column sorting with unique tie-breaker to prevent pagination duplication/skipping
    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? 1 : -1;
    const allowedSortFields = ["createdAt", "loanAmount", "studentName", "status", "sdmId", "intakeYear"];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : "createdAt";
    const sortConfig: Record<string, 1 | -1> = {
      [sortField]: sortOrder as 1 | -1,
      _id: sortOrder as 1 | -1,
    };

    const hasFilters = Object.keys(filter).length > 0;

    const [loans, total] = await Promise.all([
      LoanApplication.find(filter)
        .select("sdmId studentName contactNumber branchId counselorName course country loanAmount intakeMonth intakeYear currentStage status branchRemarks adminRemarks createdAt updatedAt")
        .populate("branchId", "name code status")
        .sort(sortConfig)
        .skip(skip)
        .limit(limit)
        .lean(),
      hasFilters
        ? LoanApplication.countDocuments(filter)
        : LoanApplication.estimatedDocumentCount(),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return NextResponse.json({
      success: true,
      data: loans,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
      userRole: user.role,
      userBranchId: user.branchId,
    });
  } catch (err: unknown) {
    console.error("[loans:GET] Error fetching loans:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch loan applications" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    // RBAC: Only BRANCH_USER and SUPERADMIN can create loan applications
    if (!hasPermission(user.role, "loan:create")) {
      return NextResponse.json(
        {
          success: false,
          error: `Role '${user.role}' is not authorized to create loan applications`,
          code: "FORBIDDEN_ROLE_CANNOT_CREATE",
        },
        { status: 403 }
      );
    }

    await connectToDatabase();
    const body = await request.json();
    const parsed = createLoanSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation error",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Enforce Branch Assignment
    let targetBranchId: string;
    if (user.role === "BRANCH_USER") {
      if (!user.branchId) {
        return NextResponse.json(
          { success: false, error: "Branch user is not assigned to any branch" },
          { status: 403 }
        );
      }
      targetBranchId = user.branchId;
    } else {
      // Superadmin must supply or have a valid branchId
      if (!data.branchId) {
        return NextResponse.json(
          { success: false, error: "Branch ID is required for application creation" },
          { status: 400 }
        );
      }
      targetBranchId = data.branchId;
    }

    // Verify branch exists & is active
    const branchDoc = await Branch.findById(targetBranchId);
    if (!branchDoc || branchDoc.status !== "active") {
      return NextResponse.json(
        { success: false, error: "Target branch not found or is inactive" },
        { status: 400 }
      );
    }

    let finalSdmId = data.sdmId?.trim() || "";
    if (finalSdmId) {
      const duplicate = await LoanApplication.exists({ sdmId: finalSdmId });
      if (duplicate) {
        return NextResponse.json(
          { success: false, error: `SDM ID '${finalSdmId}' already exists in the system` },
          { status: 409 }
        );
      }
    } else {
      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = `SDM-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
        const exists = await LoanApplication.exists({ sdmId: candidate });
        if (!exists) {
          finalSdmId = candidate;
          break;
        }
      }
      if (!finalSdmId) {
        finalSdmId = `SDM-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
      }
    }

    // Create loan application with workflow status initialized strictly to 'Pending'
    const newLoan = await LoanApplication.create({
      sdmId: finalSdmId,
      studentName: data.studentName,
      contactNumber: data.contactNumber,
      email: data.email || "",
      state: data.state || "",
      pincode: data.pincode || "",
      residentialAddress: data.residentialAddress || "",
      branchId: targetBranchId,
      counselorName: data.counselorName,
      course: data.course,
      universityCollege: data.universityCollege || "",
      courseDuration: data.courseDuration || "",
      country: data.country,
      loanAmount: data.loanAmount,
      neetScore: data.neetScore !== undefined ? data.neetScore : null,
      coApplicantRelation: data.coApplicantRelation || "",
      coApplicantDetails: data.coApplicantDetails || "",
      intakeMonth: data.intakeMonth || "September",
      intakeYear: data.intakeYear || new Date().getFullYear(),
      financialYear: data.financialYear
        ? parseFinancialYear(data.financialYear)
        : getFinancialYearFromRequest(request),
      parentGuardianIncomeSource:
        data.parentGuardianIncomeSource ||
        (data.coApplicantDetails ? `Co-Applicant (${data.coApplicantRelation || "Parent"})` : "Family Income"),
      currentStage: data.currentStage || "New Lead",
      status: INITIAL_WORKFLOW_STATUS, // Always begins in New Lead until Admin updates it
      isHistorical: false,
      adminReviewed: false,
      statusHistory: [
        {
          fromStatus: "None",
          toStatus: INITIAL_WORKFLOW_STATUS,
          changedBy: user.id,
          changedByName: user.name,
          remarks: "New lead submitted by branch",
          timestamp: new Date(),
        },
      ],
      branchRemarks: data.branchRemarks || "",
      adminRemarks: "", // Branch users cannot set admin remarks
      createdBy: user.id,
      updatedBy: null,
    });

    const populated = await LoanApplication.findById(newLoan._id)
      .populate("branchId", "name code")
      .populate("createdBy", "name email");

    // Audit log
    await logAuditEvent({
      userId: user.id,
      action: "LOAN_APPLICATION_CREATED",
      entity: "LoanApplication",
      entityId: String(newLoan._id),
      newValue: {
        sdmId: newLoan.sdmId,
        studentName: newLoan.studentName,
        branchId: targetBranchId,
        loanAmount: newLoan.loanAmount,
        status: newLoan.status,
      },
      request,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Loan application created successfully",
        data: populated,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[loans:POST] Error creating loan:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create loan application" },
      { status: 500 }
    );
  }
}
