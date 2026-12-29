"use client";

import { ArrowUpRight, ExternalLink, Smartphone } from "lucide-react";
import { useEffect } from "react";

interface SmartDeepLinkRedirectProps {
  title: string;
  destinationUrl: string;
  nativeUri: string;
  appLabel: string;
}

export function SmartDeepLinkRedirect({
  title,
  destinationUrl,
  nativeUri,
  appLabel,
}: SmartDeepLinkRedirectProps) {
  useEffect(() => {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent);
    if (!isMobile) {
      window.location.replace(destinationUrl);
      return;
    }

    const fallbackTimer = window.setTimeout(() => {
      window.location.replace(destinationUrl);
    }, 650);

    try {
      window.location.href = nativeUri;
    } catch {
      window.location.replace(destinationUrl);
    }

    return () => window.clearTimeout(fallbackTimer);
  }, [destinationUrl, nativeUri]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-subtle px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-border bg-background p-6 text-center shadow-xs sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-subtle text-primary">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Opening directly in {appLabel} so you stay signed in instead of getting stuck in an in-app browser...
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <a
            href={nativeUri}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <span>Open in {appLabel} App</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          <a
            href={destinationUrl}
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground hover:border-primary"
          >
            <span>Continue in Browser</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>
    </main>
  );
}
