import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { LoanApplication } from "@/models/LoanApplication";
import { requireAuth } from "@/lib/auth";
import { canViewLoan } from "@/lib/rbac";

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
      return NextResponse.json({ success: false, error: "Invalid loan application ID" }, { status: 400 });
    }

    await connectToDatabase();
    const loan = await LoanApplication.findById(id).select("branchId cibilProof").lean();
    if (!loan) {
      return NextResponse.json({ success: false, error: "Loan application not found" }, { status: 404 });
    }

    if (!canViewLoan(user, String(loan.branchId))) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You are not authorized to view this document" },
        { status: 403 }
      );
    }

    if (!loan.cibilProof?.dataUrl) {
      return NextResponse.json({ success: false, error: "Proof of Cibil Score not attached" }, { status: 404 });
    }

    const match = loan.cibilProof.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ success: false, error: "Invalid stored file encoding" }, { status: 500 });
    }

    const mimeType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    const isDownload = request.nextUrl.searchParams.get("download") === "1";
    const safeFileName = (loan.cibilProof.fileName || "proof-of-cibil-score").replace(/["\r\n]/g, "_");

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeFileName}"`,
        "Content-Length": String(buffer.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: unknown) {
    console.error("[CIBIL Proof GET] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load Proof of Cibil Score" },
      { status: 500 }
    );
  }
}
