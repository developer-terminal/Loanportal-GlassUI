"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { toast } from "@/components/ui/toaster";
import { useAuth } from "@/context/auth-context";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") || "/";
  const redirectPath =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : "/";
  const { setUser } = useAuth();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState("");

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both email and password.");
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        const msg =
          data?.error ||
          (res.status === 401
            ? "Invalid email or password."
            : "Authentication failed. Please try again.");
        setErrorMessage(msg);
        toast.error(msg);
        setIsLoading(false);
        return;
      }

      if (data?.user) {
        setUser(data.user);
      }

      toast.success("Authentication successful! Redirecting...");
      router.push(redirectPath);
      router.refresh();
    } catch {
      const msg = "Network error connecting to login service. Please retry.";
      setErrorMessage(msg);
      toast.error(msg);
      setIsLoading(false);
    }
  };

  return (
    <div className="relative z-10 w-full max-w-[430px] flex flex-col items-center gap-5">
      {/* Floating Liquid Glass Card */}
      <div className="relative w-full overflow-hidden rounded-[36px] bg-white/32 dark:bg-black/42 backdrop-blur-[32px] saturate-[190%] border border-white/60 dark:border-white/20 p-7 sm:p-8 shadow-[0_32px_80px_-12px_rgba(0,0,0,0.38),inset_0_1.5px_1.5px_rgba(255,255,255,0.85),inset_0_-1.5px_1.5px_rgba(255,255,255,0.18)]">
        {/* Specular Top Liquid Sheen */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/35 dark:from-white/10 to-transparent" />

        <div className="relative z-10 space-y-6">
          {/* Brand Medallion & Title */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-white/85 dark:bg-white/95 backdrop-blur-xl border border-white/90 p-1.5 shadow-[0_14px_34px_-6px_rgba(0,0,0,0.28),inset_0_1px_1px_rgba(255,255,255,0.95)] ring-4 ring-white/30 overflow-hidden">
              <Image
                src="/logo.png"
                alt="Education Loan Portal Logo"
                width={80}
                height={80}
                className="h-full w-full object-contain"
                priority
              />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-950 dark:text-white drop-shadow-[0_1px_2px_rgba(255,255,255,0.45)] dark:drop-shadow-none">
                EDUCATION LOAN PORTAL
              </h1>
              <p className="mt-1 text-xs font-medium text-neutral-900/80 dark:text-white/80">
                Sign in to access multi-branch loan operations
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-2xl border border-red-500/50 bg-red-600/20 backdrop-blur-md p-3 text-xs font-semibold text-red-950 dark:text-red-100 shadow-xs"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700 dark:text-red-300" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleLogin} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-900 dark:text-white/90 pl-1">
                Email Address
              </label>
              <div className="flex items-center gap-2.5 rounded-2xl bg-white/70 dark:bg-white/12 backdrop-blur-xl border border-white/80 dark:border-white/20 px-3.5 h-11 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] focus-within:bg-white/90 dark:focus-within:bg-white/20 focus-within:ring-2 focus-within:ring-[#722f37]/40 transition-all">
                <Mail className="h-4 w-4 shrink-0 text-neutral-700 dark:text-white/70" />
                <input
                  type="email"
                  placeholder="name@loanportal.internal"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  disabled={isLoading}
                  className="w-full bg-transparent text-sm font-medium text-neutral-950 dark:text-white placeholder:text-neutral-600/80 dark:placeholder:text-white/55 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-neutral-900 dark:text-white/90 pl-1">
                Password
              </label>
              <div className="flex items-center gap-2.5 rounded-2xl bg-white/70 dark:bg-white/12 backdrop-blur-xl border border-white/80 dark:border-white/20 px-3.5 h-11 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] focus-within:bg-white/90 dark:focus-within:bg-white/20 focus-within:ring-2 focus-within:ring-[#722f37]/40 transition-all">
                <Lock className="h-4 w-4 shrink-0 text-neutral-700 dark:text-white/70" />
                <input
                  type="password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  disabled={isLoading}
                  className="w-full bg-transparent text-sm font-medium text-neutral-950 dark:text-white placeholder:text-neutral-600/80 dark:placeholder:text-white/55 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleLogin()}
              disabled={isLoading}
              className="mt-2 w-full h-11 rounded-full bg-gradient-to-r from-[#9f1239] via-[#722f37] to-[#4c0519] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_14px_30px_-6px_rgba(114,47,55,0.6),inset_0_1.5px_1px_rgba(255,255,255,0.45)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Floating Liquid Glass Security Pill */}
      <div className="inline-flex items-center gap-2 rounded-full bg-white/40 dark:bg-black/40 backdrop-blur-2xl border border-white/60 dark:border-white/20 px-4 py-1.5 text-xs font-semibold text-neutral-950 dark:text-white shadow-[0_10px_28px_rgba(0,0,0,0.2),inset_0_1px_1px_rgba(255,255,255,0.75)]">
        <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
        <span>Server-Side RBAC & Audit Logging Active</span>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 glassy-backdrop selection:bg-primary/20 overflow-hidden">
      {/* Warm Ambient Color Gradient + Blurred Opaque BG.avif */}
      <img
        src="/BG.avif"
        alt=""
        className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover blur-xl scale-110 opacity-100"
      />
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute left-1/4 top-1/4 h-[550px] w-[550px] rounded-full bg-amber-100/40 dark:bg-rose-950/25 blur-3xl" />
        <div className="absolute right-1/4 bottom-1/4 h-[500px] w-[500px] rounded-full bg-[#722f37]/20 dark:bg-amber-900/15 blur-3xl" />
      </div>

      {/* Floating Liquid Glass Theme Toggle */}
      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle className="h-10 w-10 rounded-full bg-white/35 dark:bg-black/35 backdrop-blur-2xl border border-white/55 dark:border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.18),inset_0_1px_1px_rgba(255,255,255,0.75)] hover:bg-white/55 text-foreground" />
      </div>

      <React.Suspense
        fallback={
          <div className="relative z-10 w-full max-w-[430px] h-[440px] rounded-[36px] bg-white/30 backdrop-blur-2xl border border-white/50 animate-pulse" />
        }
      >
        <LoginFormContent />
      </React.Suspense>
    </div>
  );
}
