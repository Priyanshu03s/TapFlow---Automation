"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Product" },
  { href: "/pricing", label: "Pricing" },
  { href: "/compare", label: "Compare" },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuId = useId();
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border/80">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-background/95 backdrop-blur-xs"
      />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-full pr-2 text-foreground transition-opacity duration-150 hover:opacity-85"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M3 4.5H13M8 4.5V12.5M10.5 9.5L13 12.5M13 12.5H10"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="text-[17px] font-semibold tracking-tight">TapFlow</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center md:flex-1 md:justify-between">
          <button
            ref={toggleBtnRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls={menuId}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border border-border bg-nav-pill px-3.5 text-sm font-medium text-foreground transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] md:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{mobileOpen ? "Close" : "Menu"}</span>
          </button>

          {mobileOpen ? (
            <div
              aria-hidden="true"
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 top-[69px] z-30 bg-foreground/25 md:hidden"
            />
          ) : null}

          <div
            id={menuId}
            className={
              mobileOpen
                ? "fixed inset-x-4 top-[76px] z-40 flex flex-col gap-4 rounded-2xl border border-border bg-background p-4 shadow-lg md:static md:inset-auto md:z-auto md:flex md:flex-1 md:flex-row md:items-center md:justify-between md:border-0 md:bg-transparent md:p-0 md:shadow-none"
                : "hidden md:flex md:flex-1 md:items-center md:justify-between"
            }
          >
            <ul className="flex flex-col gap-1 md:mx-auto md:flex-row md:items-center md:gap-1 md:rounded-full md:border md:border-border/80 md:bg-[#f0f1f2] md:p-1">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={
                        isActive
                          ? "inline-flex min-h-[44px] w-full items-center justify-between rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground shadow-xs transition-[background-color,color] duration-150 md:w-auto md:rounded-full"
                          : "inline-flex min-h-[44px] w-full items-center justify-between rounded-xl px-4 text-sm font-medium text-muted-foreground transition-[background-color,color] duration-150 hover:bg-surface-subtle hover:text-foreground md:w-auto md:rounded-full md:hover:bg-background/60"
                      }
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-col gap-2 border-t border-border pt-3 md:flex-row md:items-center md:gap-2 md:border-t-0 md:pt-0">
              <Link
                href="/signin"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-subtle"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
              >
                Start for Free
              </Link>
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}
