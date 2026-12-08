"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { validateClaimHandle } from "@/lib/handle-routing";
import { createStarterWorkspaceAction } from "@/modules/storefront/actions";

interface SignupFormProps {
  initialHandle?: string;
  initialPlan?: string;
  initialCurrency?: "INR" | "USD";
}

export function SignupForm({
  initialHandle = "",
  initialPlan,
  initialCurrency,
}: SignupFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [handle, setHandle] = useState(initialHandle);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedHandle = handle.trim();

    if (!trimmedName) {
      setErrorMsg("Enter your full name or studio name.");
      return;
    }

    if (trimmedHandle) {
      const check = validateClaimHandle(trimmedHandle);
      if (!check.ok) {
        setErrorMsg(check.reason);
        return;
      }
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      if (!accountCreated) {
        const signUpRes = await authClient.signUp.email({
          name: trimmedName,
          email: trimmedEmail,
          password,
        });

        if (signUpRes.error) {
          setErrorMsg(
            signUpRes.error.message || "Could not create your account. Please check your details."
          );
          return;
        }
        setAccountCreated(true);
      }

      const workspaceRes = await createStarterWorkspaceAction({
        handle: trimmedHandle,
        displayName: trimmedName,
        ...(initialCurrency ? { currencyDefault: initialCurrency } : {}),
      });

      if (!workspaceRes.ok) {
        setErrorMsg(workspaceRes.error);
        return;
      }

      router.push("/dashboard/storefront");
      router.refresh();
    } catch (error) {
      setErrorMsg(
        error instanceof Error && error.message
          ? error.message
          : "Something went wrong while creating your workspace."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
      <form onSubmit={handleSubmit} className="space-y-4">
        {initialPlan || initialCurrency ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
            <span>
              {initialPlan
                ? `Selected plan: ${initialPlan.toUpperCase()}${initialCurrency ? ` · ${initialCurrency}` : ""} (0% platform fee)`
                : `Default currency: ${initialCurrency} (0% platform fee)`}
            </span>
          </div>
        ) : null}

        <div>
          <label htmlFor="signup-name" className="block text-xs font-semibold text-foreground">
            Full name
          </label>
          <input
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ananya Verma"
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70"
          />
        </div>

        <div>
          <label htmlFor="signup-handle" className="block text-xs font-semibold text-foreground">
            Storefront handle
          </label>
          <div className="mt-1.5 flex min-h-[44px] items-center rounded-xl border border-border bg-surface-subtle px-3.5 focus-within:border-primary">
            <span className="select-none font-mono text-sm text-muted-foreground">
              tapflow.bio/@
            </span>
            <input
              id="signup-handle"
              name="handle"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value.replace(/^@+/, ""));
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="ananya"
              className="min-h-[42px] w-full bg-transparent pl-0.5 font-mono text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Optional — leave blank to generate a clean handle from your name.
          </p>
        </div>

        <div>
          <label htmlFor="signup-email" className="block text-xs font-semibold text-foreground">
            Email address
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            required
            disabled={accountCreated}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 disabled:bg-surface-subtle disabled:text-muted-foreground"
          />
        </div>

        <div>
          <label htmlFor="signup-password" className="block text-xs font-semibold text-foreground">
            Password
          </label>
          <div className="relative mt-1.5 flex items-center">
            <input
              id="signup-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              enterKeyHint="done"
              minLength={8}
              required
              disabled={accountCreated}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="min-h-[44px] w-full rounded-xl border border-border bg-background py-2 pl-3.5 pr-12 text-sm text-foreground placeholder:text-muted-foreground/70 disabled:bg-surface-subtle disabled:text-muted-foreground"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>
            {isSubmitting
              ? "Creating your storefront..."
              : accountCreated
                ? "Claim Handle & Continue"
                : "Create Account & Launch Store"}
          </span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-4 text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/signin"
          className="inline-flex min-h-[44px] items-center font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </div>
    </div>
  );
}
