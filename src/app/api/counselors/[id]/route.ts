import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { Counselor } from "@/models/Counselor";
import { Branch } from "@/models/Branch";
import { requireRole } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";

const patchCounselorSchema = z
  .object({
    name: z.string().trim().min(2, "Counselor name must be at least 2 characters").max(100).optional(),
    branchId: z.string().trim().min(1).optional(),
    status: z.enum(["active", "inactive"]).optional(),
  })
  .strict();

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireRole(request, ["SUPERADMIN"]);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Invalid counselor ID" }, { status: 400 });
    }

    await connectToDatabase();
    const existing = await Counselor.findById(id).populate("branchId", "name code");
    if (!existing) {
      return NextResponse.json({ success: false, error: "Counselor not found" }, { status: 404 });
    }

    const rawBody = await request.json();
    const parsed = patchCounselorSchema.safeParse(rawBody);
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

    const updates = parsed.data;
    const targetName = updates.name ?? existing.name;
    const oldBranchId = String(existing.branchId?._id || existing.branchId);
    const targetBranchId = updates.branchId ?? oldBranchId;

    if (!Types.ObjectId.isValid(targetBranchId)) {
      return NextResponse.json({ success: false, error: "Invalid target branch ID" }, { status: 400 });
    }

    const targetBranch = await Branch.findById(targetBranchId).lean();
    if (!targetBranch) {
      return NextResponse.json({ success: false, error: "Target branch not found" }, { status: 404 });
    }

    const duplicate = await Counselor.findOne({
      _id: { $ne: existing._id },
      branchId: new Types.ObjectId(targetBranchId),
      name: { $regex: `^${escapeRegex(targetName)}$`, $options: "i" },
    }).lean();

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error: `Counselor '${targetName}' already exists in ${targetBranch.name}`,
          code: "DUPLICATE_COUNSELOR",
        },
        { status: 409 }
      );
    }

    const oldSnapshot = {
      name: existing.name,
      branchId: oldBranchId,
      status: existing.status,
    };

    if (updates.name !== undefined) existing.name = updates.name;
    if (updates.branchId !== undefined) existing.branchId = new Types.ObjectId(updates.branchId);
    if (updates.status !== undefined) existing.status = updates.status;

    await existing.save();

    const populated = await Counselor.findById(existing._id)
      .populate("branchId", "name code status")
      .lean();

    const isTransfer = updates.branchId !== undefined && updates.branchId !== oldBranchId;
    await logAuditEvent({
      userId: user.id,
      action: isTransfer ? "COUNSELOR_TRANSFERRED" : "COUNSELOR_UPDATED",
      entity: "Counselor",
      entityId: String(existing._id),
      oldValue: oldSnapshot,
      newValue: {
        name: existing.name,
        branchId: String(existing.branchId),
        branchName: targetBranch.name,
        status: existing.status,
      },
      request,
    });

    return NextResponse.json({
      success: true,
      message: isTransfer
        ? `Transferred '${existing.name}' to ${targetBranch.name}`
        : `Updated counselor '${existing.name}'`,
      data: populated,
    });
  } catch (err: unknown) {
    console.error("[Counselors PATCH] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update counselor" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireRole(request, ["SUPERADMIN"]);
    if ("status" in authResult) return authResult;
    const { user } = authResult;

    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, error: "Invalid counselor ID" }, { status: 400 });
    }

    await connectToDatabase();
    const existing = await Counselor.findById(id).populate("branchId", "name code").lean();
    if (!existing) {
      return NextResponse.json({ success: false, error: "Counselor not found" }, { status: 404 });
    }

    await Counselor.deleteOne({ _id: new Types.ObjectId(id) });

    await logAuditEvent({
      userId: user.id,
      action: "COUNSELOR_DELETED",
      entity: "Counselor",
      entityId: id,
      oldValue: {
        name: existing.name,
        branchId: String((existing.branchId as unknown as { _id?: unknown })?._id || existing.branchId),
      },
      request,
    });

    return NextResponse.json({
      success: true,
      message: `Removed counselor '${existing.name}'`,
    });
  } catch (err: unknown) {
    console.error("[Counselors DELETE] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to remove counselor" },
      { status: 500 }
    );
  }
}
