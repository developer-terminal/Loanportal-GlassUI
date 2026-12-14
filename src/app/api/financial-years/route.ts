import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { PortalConfig } from "@/models/PortalConfig";
import { requireAuth, requireRole } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import {
  DEFAULT_FINANCIAL_YEAR,
  DEFAULT_FINANCIAL_YEARS,
  normalizeFinancialYears,
} from "@/lib/financial-year";

export const dynamic = "force-dynamic";

async function getOrInitConfig() {
  const existing = await PortalConfig.findOne({ key: "global" });
  if (!existing) {
    return await PortalConfig.create({
      key: "global",
      financialYears: [...DEFAULT_FINANCIAL_YEARS],
      defaultFinancialYear: DEFAULT_FINANCIAL_YEAR,
    });
  }
  const normalized = normalizeFinancialYears(existing.financialYears);
  if (
    normalized.length !== existing.financialYears.length ||
    normalized.some((yr, i) => yr !== existing.financialYears[i])
  ) {
    existing.financialYears = normalized;
    await existing.save();
  }
  return existing;
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("status" in authResult) return authResult;

    await connectToDatabase();
    const config = await getOrInitConfig();
    const years = normalizeFinancialYears(config.financialYears);

    return NextResponse.json({
      success: true,
      data: {
        years,
        defaultYear: config.defaultFinancialYear || DEFAULT_FINANCIAL_YEAR,
      },
    });
  } catch (err) {
    console.error("[financial-years:GET] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch financial years" },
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

    let body: { year?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parsedYear = Number(body.year);
    if (!Number.isInteger(parsedYear) || parsedYear < 2026 || parsedYear > 2100) {
      return NextResponse.json(
        {
          success: false,
          error: "Financial year must be a valid 4-digit year from 2026 to 2100",
        },
        { status: 400 }
      );
    }

    const config = await getOrInitConfig();
    const currentYears = normalizeFinancialYears(config.financialYears);

    if (currentYears.includes(parsedYear)) {
      return NextResponse.json(
        {
          success: false,
          error: `Financial year ${parsedYear} already exists`,
          code: "DUPLICATE_YEAR",
        },
        { status: 409 }
      );
    }

    const updatedYears = normalizeFinancialYears([...currentYears, parsedYear]);
    config.financialYears = updatedYears;
    await config.save();

    await logAuditEvent({
      userId: user.id,
      action: "SYSTEM_SETTINGS_UPDATED",
      entity: "PortalConfig",
      entityId: String(config._id),
      oldValue: { financialYears: currentYears },
      newValue: { financialYears: updatedYears, addedYear: parsedYear },
      request,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Financial year ${parsedYear} added successfully`,
        data: {
          years: updatedYears,
          defaultYear: config.defaultFinancialYear || DEFAULT_FINANCIAL_YEAR,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[financial-years:POST] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to add financial year" },
      { status: 500 }
    );
  }
}
