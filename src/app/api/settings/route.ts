import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase, getDatabaseStatus } from "@/lib/db";
import { Branch } from "@/models/Branch";
import { User } from "@/models/User";
import { LoanApplication } from "@/models/LoanApplication";
import { AuditLog } from "@/models/AuditLog";
import { PortalConfig } from "@/models/PortalConfig";
import { requireRole } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  DEFAULT_FINANCIAL_YEAR,
  DEFAULT_FINANCIAL_YEARS,
  getFinancialYearFromRequest,
  normalizeFinancialYears,
} from "@/lib/financial-year";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireRole(request, ["SUPERADMIN"]);
    if ("status" in authResult) return authResult;

    await connectToDatabase();
    const dbStatus = await getDatabaseStatus();
    const activeFinancialYear = getFinancialYearFromRequest(request);

    const [branchCount, userCount, loanCount, auditCount, portalConfig] = await Promise.all([
      Branch.estimatedDocumentCount(),
      User.estimatedDocumentCount(),
      LoanApplication.countDocuments({ financialYear: activeFinancialYear }),
      AuditLog.estimatedDocumentCount(),
      PortalConfig.findOne({ key: "global" }).lean(),
    ]);

    const financialYears = normalizeFinancialYears(
      portalConfig?.financialYears || DEFAULT_FINANCIAL_YEARS
    );

    return NextResponse.json({
      success: true,
      data: {
        appName: env.NEXT_PUBLIC_APP_NAME,
        version: "v1.0.0 Enterprise Edition",
        environment: env.NODE_ENV,
        database: {
          connected: dbStatus.connected,
          host: dbStatus.host,
          databaseName: dbStatus.name,
          state: dbStatus.state,
        },
        counts: {
          branches: branchCount,
          users: userCount,
          loans: loanCount,
          auditLogs: auditCount,
        },
        policies: {
          sessionExpiry: env.JWT_EXPIRES_IN || "7d",
          defaultCurrency: "INR (Indian Rupee)",
          minLoanAmount: 50000,
          maxLoanAmount: 20000000,
          allowCrossBranchAuditing: true,
        },
        financialYears,
        activeFinancialYear: activeFinancialYear || DEFAULT_FINANCIAL_YEAR,
      },
    });
  } catch (err: unknown) {
    console.error("[settings:GET] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to retrieve system settings" },
      { status: 500 }
    );
  }
}
