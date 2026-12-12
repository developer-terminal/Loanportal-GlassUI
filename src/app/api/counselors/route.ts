import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { Counselor } from "@/models/Counselor";
import { Branch } from "@/models/Branch";
import { requireAuth, requireRole } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";

const createCounselorSchema = z.object({
  name: z.string().trim().min(2, "Counselor name must be at least 2 characters").max(100),
  branchId: z.string().trim().min(1, "Branch selection is required"),
  status: z.enum(["active", "inactive"]).default("active"),
});

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    await connectToDatabase();

    const searchParams = request.nextUrl.searchParams;
    const requestedBranchId = searchParams.get("branchId")?.trim() || "";
    const statusParam = searchParams.get("status")?.trim() || "active";
    const search = searchParams.get("search")?.trim() || "";

    const filter: Record<string, unknown> = {};

    // Strict branch isolation: Branch users can ONLY see counselors in their own branch
    if (user.role === "BRANCH_USER") {
      if (!user.branchId) {
        return NextResponse.json(
          { success: false, error: "Branch user is not assigned to a branch", code: "NO_BRANCH_ASSIGNED" },
          { status: 403 }
        );
      }
      if (requestedBranchId && requestedBranchId !== user.branchId) {
        return NextResponse.json(
          { success: false, error: "Access denied to unauthorized branch counselors", code: "FORBIDDEN_BRANCH_ACCESS" },
          { status: 403 }
        );
      }
      try {
        filter.branchId = new Types.ObjectId(user.branchId);
      } catch {
        filter.branchId = user.branchId;
      }
      filter.status = "active";
    } else {
      if (requestedBranchId) {
        if (!Types.ObjectId.isValid(requestedBranchId)) {
          return NextResponse.json({ success: false, error: "Invalid branchId" }, { status: 400 });
        }
        filter.branchId = new Types.ObjectId(requestedBranchId);
      }
      if (statusParam !== "all") {
        filter.status = statusParam === "inactive" ? "inactive" : "active";
      }
    }

    if (search) {
      filter.name = { $regex: escapeRegex(search), $options: "i" };
    }

    const counselors = await Counselor.find(filter)
      .populate("branchId", "name code status")
      .sort({ name: 1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: counselors,
      count: counselors.length,
    });
  } catch (err: unknown) {
    console.error("[Counselors GET] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch counselors" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireRole(request, ["SUPERADMIN"]);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    await connectToDatabase();
    const body = await request.json();
    const parsed = createCounselorSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { name, branchId, status } = parsed.data;
    if (!Types.ObjectId.isValid(branchId)) {
      return NextResponse.json({ success: false, error: "Invalid branch ID" }, { status: 400 });
    }

    const branchDoc = await Branch.findById(branchId).lean();
    if (!branchDoc) {
      return NextResponse.json({ success: false, error: "Selected branch not found" }, { status: 404 });
    }

    const duplicate = await Counselor.findOne({
      branchId: new Types.ObjectId(branchId),
      name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
    }).lean();

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error: `Counselor '${name}' already exists in ${branchDoc.name}`,
          code: "DUPLICATE_COUNSELOR",
        },
        { status: 409 }
      );
    }

    const created = await Counselor.create({
      name,
      branchId: new Types.ObjectId(branchId),
      status,
    });

    const populated = await Counselor.findById(created._id)
      .populate("branchId", "name code status")
      .lean();

    await logAuditEvent({
      userId: user.id,
      action: "COUNSELOR_CREATED",
      entity: "Counselor",
      entityId: String(created._id),
      newValue: { name, branchId, branchName: branchDoc.name, status },
      request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Counselor '${name}' added to ${branchDoc.name}`,
        data: populated,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[Counselors POST] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to add counselor" },
      { status: 500 }
    );
  }
}
