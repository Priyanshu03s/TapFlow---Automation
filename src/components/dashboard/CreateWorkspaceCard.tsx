"use client";

import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { FormEvent, useState } from "react";
import { createStarterWorkspaceAction } from "@/modules/storefront/actions";

interface CreateWorkspaceCardProps {
  defaultDisplayName: string;
  heading?: string;
}

export function CreateWorkspaceCard({
  defaultDisplayName,
  heading = "Create your TapFlow storefront",
}: CreateWorkspaceCardProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [handle, setHandle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const res = await createStarterWorkspaceAction({
        displayName: displayName.trim() || defaultDisplayName,
        handle: handle.trim(),
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      router.push("/dashboard/storefront");
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">{heading}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Choose your public @handle to launch your storefront and start adding digital offers.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="new-ws-name" className="block text-xs font-semibold text-foreground">
            Creator or brand name
          </label>
          <input
            id="new-ws-name"
            name="displayName"
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
          />
        </div>

        <div>
          <label htmlFor="new-ws-handle" className="block text-xs font-semibold text-foreground">
            Storefront handle
          </label>
          <div className="mt-1.5 flex min-h-[44px] items-center rounded-xl border border-border bg-surface-subtle px-3.5 focus-within:border-primary">
            <span className="select-none font-mono text-sm text-muted-foreground">
              tapflow.bio/@
            </span>
            <input
              id="new-ws-handle"
              name="handle"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={handle}
              onChange={(e) => setHandle(e.target.value.replace(/^@+/, ""))}
              placeholder="studio"
              className="min-h-[42px] w-full bg-transparent pl-0.5 font-mono text-sm text-foreground focus:outline-none"
            />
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
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60"
        >
          <span>{isSubmitting ? "Creating workspace..." : "Create Workspace"}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
