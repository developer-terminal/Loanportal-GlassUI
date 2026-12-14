export const FINANCIAL_YEAR_COOKIE = "loan_portal_fy";
export const DEFAULT_FINANCIAL_YEAR = 2026;
export const DEFAULT_FINANCIAL_YEARS = [2026, 2027, 2028, 2029];

export function parseFinancialYear(value: unknown, fallback = DEFAULT_FINANCIAL_YEAR): number {
  const num = Number(value);
  if (Number.isInteger(num) && num >= 2026 && num <= 2100) {
    return num;
  }
  return fallback;
}

export function normalizeFinancialYears(years: unknown): number[] {
  const valid = Array.isArray(years)
    ? years
        .map((y) => Number(y))
        .filter((y) => Number.isInteger(y) && y >= 2026 && y <= 2100)
    : [];
  const merged = Array.from(new Set([...DEFAULT_FINANCIAL_YEARS, ...valid]));
  merged.sort((a, b) => a - b);
  return merged;
}

export function getFinancialYearFromRequest(request: {
  nextUrl?: URL;
  url: string;
  cookies?: { get: (name: string) => { value: string } | undefined };
}): number {
  const urlObj = request.nextUrl ?? new URL(request.url);
  const paramVal = urlObj.searchParams.get("financialYear");
  if (paramVal !== null && paramVal.trim() !== "") {
    return parseFinancialYear(paramVal);
  }
  const cookieVal = request.cookies?.get(FINANCIAL_YEAR_COOKIE)?.value;
  if (cookieVal) {
    return parseFinancialYear(cookieVal);
  }
  return DEFAULT_FINANCIAL_YEAR;
}
