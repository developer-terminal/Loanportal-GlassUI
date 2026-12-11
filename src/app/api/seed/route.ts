import { NextRequest, NextResponse } from "next/server";
import { runDatabaseSeed } from "@/lib/seed";
import { requireRole } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const authResult = await requireRole(request, ["SUPERADMIN"]);
  if ("status" in authResult) return authResult;

  try {
    const seedResult = await runDatabaseSeed();
    return NextResponse.json(
      {
        success: seedResult.success,
        message: seedResult.message,
        results: seedResult.results,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error("[seed] Error seeding database:", err);
    return NextResponse.json({ success: false, error: "Database seeding failed" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json(
    { success: false, error: "Method not allowed. Use POST with SuperAdmin authentication." },
    { status: 405 }
  );
}
