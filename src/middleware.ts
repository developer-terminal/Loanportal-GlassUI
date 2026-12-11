import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const AUTH_COOKIE_NAME = "loan_portal_session";
const rawSecret = (process.env.JWT_SECRET || "").trim().replace(/^["']|["']$/g, "");
if (!rawSecret || rawSecret.length < 16) {
  throw new Error("JWT_SECRET environment variable is required and must be at least 16 characters");
}
const JWT_SECRET_KEY = new TextEncoder().encode(rawSecret);

// Routes that do not require authentication
const PUBLIC_PATHS = [
  "/login",
  "/api/auth/login",
  "/api/health",
  "/api/documents/checklist",
  "/favicon.ico",
];

// Superadmin only frontend paths and management APIs
const SUPERADMIN_ONLY_PATHS = [
  "/branches",
  "/users",
  "/api/users",
  "/api/seed",
  "/settings",
  "/api/settings",
  "/audit-logs",
  "/api/audit-logs",
  "/diagnostics",
];

// Admin & Superadmin analytics
const ADMIN_OR_SUPERADMIN_PATHS = [
  "/analytics",
  "/api/analytics",
];

// Loan creation is restricted to SuperAdmin and Branch Officers
const LOAN_CREATION_PATHS = [
  "/loans/new",
];

const STATIC_ASSET_EXT_REGEX = /\.(?:ico|png|jpg|jpeg|avif|svg|webp|gif|css|js|woff2?|ttf|map)$/i;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Allow public static assets and Next internals (never bypass /api/ routes)
  if (
    pathname.startsWith("/_next") ||
    (!pathname.startsWith("/api/") && STATIC_ASSET_EXT_REGEX.test(pathname))
  ) {
    return NextResponse.next();
  }

  // 2. Check if route is public
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(path + "/"));

  // 3. Extract token from cookie or header
  const token =
    request.cookies.get(AUTH_COOKIE_NAME)?.value ||
    request.headers.get("authorization")?.replace("Bearer ", "");

  let payload: Record<string, unknown> | null = null;
  if (token) {
    try {
      const verified = await jwtVerify(token, JWT_SECRET_KEY, {
        clockTolerance: "60s",
      });
      payload = verified.payload as Record<string, unknown>;
    } catch (err) {
      console.warn("[middleware] Session JWT verification rejected:", err instanceof Error ? err.message : String(err));
      payload = null;
    }
  }

  // 4. Handle authenticated users visiting /login
  if (pathname === "/login") {
    if (payload) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }
    return NextResponse.next();
  }

  // 5. Allow other public routes
  if (isPublic) {
    return NextResponse.next();
  }

  // 6. If not authenticated:
  if (!payload) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, error: "Authentication required", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const userRole = String(payload.role || "");

  // 7. Role Guard: SUPERADMIN ONLY
  const isSuperAdminPath = SUPERADMIN_ONLY_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );
  if (isSuperAdminPath && userRole !== "SUPERADMIN") {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Superadmin access required", code: "FORBIDDEN_SUPERADMIN_REQUIRED" },
        { status: 403 }
      );
    }
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  // 8. Role Guard: ADMIN OR SUPERADMIN ONLY (Analytics)
  const isAdminOrSuperPath = ADMIN_OR_SUPERADMIN_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );
  if (isAdminOrSuperPath && userRole !== "SUPERADMIN" && userRole !== "ADMIN") {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Administrative access required", code: "FORBIDDEN_ADMIN_REQUIRED" },
        { status: 403 }
      );
    }
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  // 9. Role Guard: Loan Creation (/loans/new)
  const isLoanCreationPath = LOAN_CREATION_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );
  if (isLoanCreationPath && userRole !== "SUPERADMIN" && userRole !== "BRANCH_USER") {
    const loansUrl = request.nextUrl.clone();
    loansUrl.pathname = "/loans";
    return NextResponse.redirect(loansUrl);
  }

  // 10. Forward request with trusted user context in headers
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-user-id", String(payload.userId || ""));
  requestHeaders.set("x-user-role", userRole);
  if (payload.branchId) {
    requestHeaders.set("x-user-branch-id", String(payload.branchId));
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/ (static files, image optimization, and HMR WebSocket)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/|favicon.ico).*)",
  ],
};
