# TapFlow Milestone 1 (Foundation, Schema, Auth/RBAC, Editorial UI & Storefront Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify TapFlow's runnable Milestone 1 unified Next.js monolith: git + pnpm workspace, Drizzle Postgres schema (`Neon` / offline `PGlite`), Better Auth + multi-workspace Agency RBAC, SuperProfile-inspired anti-slop editorial marketing site & pricing page, public `/@handle` storefront (`4` themes + `List`/`Bento` layouts), deterministic `Prompt-to-Store` onboarding, Story Offer/QR card generator, and full Vitest + Playwright verification.

**Architecture:** Single unified Next.js App Router TypeScript monolith (`Option 1`) with modular domain boundaries in `src/modules/` and explicit adapter seams strictly where implementations vary (`db`, `payments`, `channels`, `storage`). Milestone 1 lands the runnable Core, Auth/RBAC, Storefront, and Editorial UI first; Milestones 2 (`Checkout, Splits, GST & Attribution`), 3 (`Omnichannel AutoDM, Simulator & Telegram Ops Bot`), and 4 (`Remote MCP, WebMCP, Agency Polish & SEO E2E`) will each receive dedicated zero-placeholder plans immediately after Milestone 1 verifies green.

**Tech Stack:** Node.js `v24.20.0`, `pnpm`, Next.js `15` (App Router, TypeScript), Tailwind CSS `v4` (`@theme` OKLCH tokens), Drizzle ORM (`drizzle-orm` + `drizzle-kit`), `@electric-sql/pglite` (offline dev/test) & `@neondatabase/serverless` (cloud Postgres), Better Auth (`better-auth`), Zod (`zod`), `lucide-react`, `nanoid`, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-08-tapflow-design.md`](../../specs/2026-12-08-tapflow-design.md)

## Global Constraints

- Budget & business model constraint: `$0` launch infrastructure budget (`0% Commission, Direct-to-Creator / BYO-Rail OS`), zero paid external SaaS dependencies required to develop or run locally.
- Better Auth owns `src/db/auth-schema.ts` (`user`, `session`, `account`, `verification`); TapFlow owns the 12 domain tables in `src/db/schema.ts` with zero table-name collisions.
- Non-sequential public IDs (`uuid` / `nanoid`) across public workspaces, products, orders, entitlements, attribution tokens, and proposals.
- Money stored strictly in integer minor units (`priceMinor`, `grossMinor`, `taxMinor`) + `taxRateBps`.
- Case-insensitive handle uniqueness via `LOWER(handle)` unique index + active `(workspaceId, startsAt)` booking slot lock.
- Strict explicit column projections (`no SELECT *`) + cursor pagination + server-only credential projections (`payment_rails`, `channel_connections`).
- Environment-gated `useSecureCookies` (`process.env.NODE_ENV === "production"` and HTTPS), HttpOnly cookies only (`no localStorage JWTs`, `no ?impersonate= URL hooks`), DB-backed rate limits (`storage: "database"`).
- Anti-slop UI contract: `Plus Jakarta Sans` + italic `Instrument Serif` + `JetBrains Mono` (`tabular-nums`), calm `#ffffff` / `#f7f9fa` / `#fff4ed` + `#0052ff` cobalt + `#0e9f6e` verified UPI emerald + single `#0b0b0b` Bento zone, `0` emoji badges, `1` `<h1>` per page, `<!DOCTYPE html>`, `modern-web-guidance` checked before interactive UI primitives (`<dialog>`, `<label>`, focus rings).

## Pre-Agreed Seams Under Test (`tdd` Gate)

1. **`db` Seam (`src/db/index.ts`):** Isolated `PGlite` test database client executing exact PostgreSQL Drizzle DDL, unique `LOWER(handle)`, and active booking exclusion constraints. *(Catches schema constraint & migration bugs; swaps transparently with Neon `DATABASE_URL` in prod.)*
2. **`workspaces` RBAC Seam (`src/modules/workspaces/rbac.ts`):** `createWorkspace`, `requireWorkspaceRole`, and `switchActiveWorkspace`. *(Catches cross-tenant access leaks and agency role escalation.)*
3. **`storefront` Public Query Seam (`src/modules/storefront/queries.ts` & `themes.ts`):** `getPublicStorefrontByHandle` and `resolveThemeVariables`. *(Catches secret leakage, broken handle casing/reserved words, and unsafe CSS injection.)*
4. **`prompt-to-store` & `story-card` Pure Generators (`src/modules/storefront/prompt-to-store.ts`, `story-card.ts`):** Deterministic draft storefront & SVG share card generation. *(Catches missing default currency/offer formatting without needing live LLM keys.)*
5. **Browser & Hydration Render Seam (`Playwright`):** Live `/` marketing hero claim CTA, `/pricing` INR/USD + Monthly/Annual sync, `/@handle` storefront render, `0` React hydration errors, `1` `<h1>`, `0` horizontal overflow at `390×844` & `1440×900`.

## File Structure (Milestone 1)

- Create: `.gitignore`, `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `drizzle.config.ts`, `vitest.config.ts`, `.env.example`, `.env.schema`
- Create: `src/lib/env.ts` — Zod-validated environment reader (dual `DATABASE_URL` / `DIRECT_URL` + local `PGlite` mode toggle)
- Create: `src/db/index.ts`, `src/db/auth-schema.ts`, `src/db/schema.ts`, `src/db/migrate.ts`
- Create: `src/lib/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/lib/auth-client.ts`
- Create: `src/modules/workspaces/reserved-handles.ts`, `src/modules/workspaces/rbac.ts`
- Create: `src/modules/storefront/themes.ts`, `src/modules/storefront/queries.ts`, `src/modules/storefront/prompt-to-store.ts`, `src/modules/storefront/story-card.ts`, `src/modules/storefront/actions.ts`
- Create: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/nav/Navbar.tsx`, `src/components/marketing/HeroSandbox.tsx`, `src/components/marketing/PricingCalculator.tsx`
- Create: `src/app/(marketing)/page.tsx`, `src/app/(marketing)/pricing/page.tsx`, `src/app/(marketing)/compare/page.tsx`, `src/app/(marketing)/signup/page.tsx`, `src/app/(marketing)/signin/page.tsx`
- Create: `src/app/[handle]/page.tsx`, `src/components/storefront/StorefrontShell.tsx`
- Create: `src/app/dashboard/layout.tsx`, `src/app/dashboard/page.tsx`, `src/app/dashboard/storefront/page.tsx`, `src/components/dashboard/StorefrontBuilder.tsx`
- Create: `tests/unit/env.test.ts`, `tests/integration/db-constraints.test.ts`, `tests/integration/workspace-rbac.test.ts`, `tests/integration/storefront-query.test.ts`, `tests/unit/prompt-story.test.ts`, `tests/e2e/milestone-1.spec.ts`

---

### Task 1: Repo Init, Next.js + Tailwind v4 `@theme` + Env Schema & Vitest Harness

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.env.example`, `.env.schema`, `src/lib/env.ts`, `src/app/globals.css`
- Test: `tests/unit/env.test.ts`

**Interfaces:**
- Produces: `loadEnvConfig(raw?: Record<string, string | undefined>): TapFlowEnv` (`src/lib/env.ts`), CSS custom property palette & `@theme` tokens (`src/app/globals.css`).

- [ ] **Step 1: Initialize git repo cleanly & scaffold base package manifest (preserve existing analysis folders)**

Run:
```powershell
git init
```
Create `.gitignore`:
```gitignore
node_modules/
.next/
out/
.env
.env.local
.pglite/
uploads/
playwright-report/
test-results/
superprofile-analysis/rea/scripts-*/
```

Create `package.json`:
```json
{
  "name": "tapflow",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev --turbopack",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "db:migrate": "tsx src/db/migrate.ts",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@electric-sql/pglite": "^0.3.3",
    "@neondatabase/serverless": "^1.0.0",
    "better-auth": "^1.2.8",
    "drizzle-orm": "^0.43.1",
    "lucide-react": "^0.511.0",
    "nanoid": "^5.1.5",
    "next": "^15.3.2",
    "react": "^19.1.0",
    "react-dom": "^19.1.0",
    "zod": "^3.24.4"
  },
  "devDependencies": {
    "@playwright/test": "^1.52.0",
    "@tailwindcss/postcss": "^4.1.6",
    "@types/node": "^22.15.18",
    "@types/react": "^19.1.2",
    "@types/react-dom": "^19.1.3",
    "drizzle-kit": "^0.31.1",
    "tailwindcss": "^4.1.6",
    "tsx": "^4.19.4",
    "typescript": "^5.8.3",
    "vitest": "^3.1.3"
  }
}
```

Create `.env.schema` and `.env.example` (never expose secrets in `.env` in repo):
```env
# TapFlow Environment Schema (Varlock-compatible rules)
# @sensitive=false
NODE_ENV=development
NEXT_PUBLIC_APP_URL=http://localhost:3000
DB_DRIVER=pglite
PGLITE_DATA_DIR=.pglite/tapflow

# @sensitive=true
DATABASE_URL=
DIRECT_URL=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
APP_ENCRYPTION_KEY=
```

Create `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `vitest.config.ts`:
```ts
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
```

```js
// postcss.config.mjs
export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
```

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules", "superprofile-analysis"]
}
```

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

Run `pnpm install` once manifests are in place.

- [ ] **Step 2: Write the failing test (`tests/unit/env.test.ts`)**

```ts
import { describe, it, expect } from "vitest";
import { loadEnvConfig } from "@/lib/env";

describe("loadEnvConfig", () => {
  it("defaults safely to offline pglite in development when DATABASE_URL is absent", () => {
    const cfg = loadEnvConfig({ NODE_ENV: "development" });
    expect(cfg.dbDriver).toBe("pglite");
    expect(cfg.useSecureCookies).toBe(false);
    expect(cfg.pgliteDataDir).toBe(".pglite/tapflow");
  });

  it("enables secure cookies and requires non-empty DATABASE_URL + DIRECT_URL when dbDriver is neon in production", () => {
    expect(() =>
      loadEnvConfig({ NODE_ENV: "production", DB_DRIVER: "neon" })
    ).toThrow(/DATABASE_URL/);

    const prod = loadEnvConfig({
      NODE_ENV: "production",
      DB_DRIVER: "neon",
      DATABASE_URL: "postgresql://user:pass@ep-cool-pooler.neon.tech/tapflow",
      DIRECT_URL: "postgresql://user:pass@ep-cool.neon.tech/tapflow",
      BETTER_AUTH_SECRET: "a".repeat(32),
      APP_ENCRYPTION_KEY: "b".repeat(32),
      NEXT_PUBLIC_APP_URL: "https://tapflow.bio",
    });
    expect(prod.dbDriver).toBe("neon");
    expect(prod.useSecureCookies).toBe(true);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm test tests/unit/env.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/env"`.

- [ ] **Step 4: Write minimal implementation (`src/lib/env.ts` + `src/app/globals.css`)**

```ts
// src/lib/env.ts
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DB_DRIVER: z.enum(["pglite", "neon"]).default("pglite"),
  PGLITE_DATA_DIR: z.string().default(".pglite/tapflow"),
  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().optional(),
  BETTER_AUTH_URL: z.string().optional(),
  APP_ENCRYPTION_KEY: z.string().optional(),
});

export interface TapFlowEnv {
  nodeEnv: "development" | "test" | "production";
  appUrl: string;
  dbDriver: "pglite" | "neon";
  pgliteDataDir: string;
  databaseUrl?: string;
  directUrl?: string;
  authSecret: string;
  encryptionKey: string;
  useSecureCookies: boolean;
}

export function loadEnvConfig(raw: Record<string, string | undefined> = process.env): TapFlowEnv {
  const parsed = EnvSchema.parse(raw);
  if (parsed.DB_DRIVER === "neon") {
    if (!parsed.DATABASE_URL?.trim()) {
      throw new Error("DATABASE_URL is required when DB_DRIVER=neon");
    }
    if (!parsed.DIRECT_URL?.trim()) {
      throw new Error("DIRECT_URL is required when DB_DRIVER=neon for migrations");
    }
  }
  const authSecret =
    parsed.BETTER_AUTH_SECRET?.trim() ||
    (parsed.NODE_ENV !== "production" ? "tapflow_dev_only_secret_at_least_32_bytes_long" : "");
  const encryptionKey =
    parsed.APP_ENCRYPTION_KEY?.trim() ||
    (parsed.NODE_ENV !== "production" ? "tapflow_dev_encryption_key_32bytes" : "");

  if (parsed.NODE_ENV === "production" && authSecret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET (>=32 chars) is required in production");
  }
  if (parsed.NODE_ENV === "production" && encryptionKey.length < 32) {
    throw new Error("APP_ENCRYPTION_KEY (>=32 chars) is required in production");
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    appUrl: parsed.NEXT_PUBLIC_APP_URL,
    dbDriver: parsed.DB_DRIVER,
    pgliteDataDir: parsed.PGLITE_DATA_DIR,
    databaseUrl: parsed.DATABASE_URL?.trim() || undefined,
    directUrl: parsed.DIRECT_URL?.trim() || undefined,
    authSecret,
    encryptionKey,
    useSecureCookies: parsed.NODE_ENV === "production" && parsed.NEXT_PUBLIC_APP_URL.startsWith("https://"),
  };
}
```

```css
/* src/app/globals.css — Tailwind CSS v4 CSS-first tokens */
@import "tailwindcss";

@theme {
  --font-sans: var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif;
  --font-serif: var(--font-instrument), "Instrument Serif", Georgia, serif;
  --font-mono: var(--font-jetbrains), "JetBrains Mono", monospace;

  --color-background: oklch(100% 0 0);
  --color-surface-subtle: oklch(98.2% 0.002 247);
  --color-surface-warm: oklch(96.8% 0.018 48);
  --color-surface-dark: oklch(14.5% 0 0);
  --color-foreground: oklch(12.2% 0.032 272);
  --color-muted-foreground: oklch(44% 0.015 264);

  --color-primary: oklch(49.5% 0.24 264);
  --color-primary-hover: oklch(44.5% 0.24 264);
  --color-primary-foreground: oklch(100% 0 0);

  --color-verified: oklch(59% 0.145 162);
  --color-verified-surface: oklch(95.5% 0.03 162);

  --color-border: oklch(91.5% 0.006 264);
  --color-nav-pill: oklch(95.5% 0.003 247);

  --ease-ui: cubic-bezier(0.23, 1, 0.32, 1);
}

:root {
  color-scheme: light;
}

button:focus-visible,
a:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
```

- [ ] **Step 5: Run test to verify it passes & commit**

Run: `pnpm test tests/unit/env.test.ts`
Expected: PASS (`2/2` tests).

```powershell
git add .gitignore package.json tsconfig.json vitest.config.ts .env.example .env.schema src/lib/env.ts src/app/globals.css tests/unit/env.test.ts
git commit -m "chore: bootstrap TapFlow Next.js monolith, OKLCH design tokens, and env config"
```

---

### Task 2: Database Adapter Seam (`PGlite` / `Neon`) & Section 1 Core Drizzle Schema

**Files:**
- Create: `src/db/auth-schema.ts`, `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `drizzle.config.ts`
- Test: `tests/integration/db-constraints.test.ts`

**Interfaces:**
- Consumes: `loadEnvConfig` (`src/lib/env.ts`)
- Produces: `createDb(options?: { driver: "pglite" | "neon"; dataDir?: string; memory?: boolean; connectionString?: string }): Promise<TapFlowDb>`, exported Drizzle tables (`user`, `session`, `account`, `verification`, `workspaces`, `workspaceMembers`, `paymentRails`, `products`, `bookingConfigs`, `bookings`, `orders`, `entitlements`, `ledgerSplits`, `channelConnections`, `automationFlows`, `automationRuns`, `dmJobs`, `attributionTouches`, `leads`, `mcpTokens`, `changeProposals`).

- [ ] **Step 1: Write the failing test (`tests/integration/db-constraints.test.ts`)**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { workspaces, products, bookings } from "@/db/schema";

describe("Database constraints (Section 1 invariants)", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values({
      id: "user_1",
      name: "Priyanshu",
      email: "creator@example.com",
      emailVerified: true,
    });
  });

  it("enforces case-insensitive unique LOWER(handle) on workspaces", async () => {
    await db.insert(workspaces).values({
      id: "ws_1",
      ownerUserId: "user_1",
      handle: "Priyanshu",
      displayName: "Priyanshu Studio",
    });

    await expect(
      db.insert(workspaces).values({
        id: "ws_2",
        ownerUserId: "user_1",
        handle: "priyanshu",
        displayName: "Duplicate Handle",
      })
    ).rejects.toThrow();
  });

  it("prevents concurrent double-booking for the same workspace slot while active", async () => {
    await db.insert(workspaces).values({
      id: "ws_1",
      ownerUserId: "user_1",
      handle: "coach",
      displayName: "Coach",
    });
    await db.insert(products).values({
      id: "prod_1",
      workspaceId: "ws_1",
      slug: "call-1on1",
      kind: "booking_1on1",
      title: "30m Audit",
      priceMinor: 149900,
      currency: "INR",
      status: "published",
    });

    const startsAt = new Date("2026-12-15T10:00:00Z");
    const endsAt = new Date("2026-12-15T10:30:00Z");

    await db.insert(bookings).values({
      id: "bk_1",
      workspaceId: "ws_1",
      productId: "prod_1",
      buyerEmail: "buyer1@example.com",
      startsAt,
      endsAt,
      status: "confirmed",
    });

    await expect(
      db.insert(bookings).values({
        id: "bk_2",
        workspaceId: "ws_1",
        productId: "prod_1",
        buyerEmail: "buyer2@example.com",
        startsAt,
        endsAt,
        status: "confirmed",
      })
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/integration/db-constraints.test.ts`
Expected: FAIL with `Cannot find module "@/db"`.

- [ ] **Step 3: Implement `src/db/auth-schema.ts`, `src/db/schema.ts`, `src/db/index.ts`, `src/db/migrate.ts`, `drizzle.config.ts`**

Create `src/db/auth-schema.ts` (isolated Better Auth Drizzle model names `user`, `session`, `account`, `verification`, `rateLimit`):
```ts
import { pgTable, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";

export const user = pgTable("ba_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("ba_session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  activeWorkspaceId: text("active_workspace_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const account = pgTable("ba_account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("ba_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const rateLimit = pgTable("ba_rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});
```

Create `src/db/schema.ts` (12 TapFlow domain groups with integer minor units, UUID/nanoid IDs, indexes):
```ts
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth-schema";

export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    handle: text("handle").notNull(),
    displayName: text("display_name").notNull(),
    bio: text("bio").notNull().default(""),
    avatarUrl: text("avatar_url"),
    themeConfigJson: jsonb("theme_config_json")
      .$type<{ preset: "studio_paper" | "minimal_mono" | "sandstone_warm" | "midnight_slate"; layout: "list" | "bento_pro" }>()
      .notNull()
      .default({ preset: "studio_paper", layout: "list" }),
    currencyDefault: text("currency_default").notNull().default("INR"),
    countryCode: text("country_code").notNull().default("IN"),
    taxProfileJson: jsonb("tax_profile_json").$type<{ gstin?: string; stateCode?: string; legalName?: string }>(),
    planTier: text("plan_tier").notNull().default("free"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("workspaces_handle_lower_idx").on(sql`lower(${t.handle})`)]
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("editor"), // owner | agency_admin | editor | analyst
    invitedBy: text("invited_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("workspace_members_ws_user_idx").on(t.workspaceId, t.userId)]
);

export const paymentRails = pgTable("payment_rails", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  railType: text("rail_type").notNull(), // upi_direct | razorpay_byo | cashfree_byo | stripe_byo | sandbox_test
  label: text("label").notNull(),
  publicConfigJson: jsonb("public_config_json").$type<{ upiId?: string; upiName?: string; keyId?: string }>().notNull().default({}),
  encryptedSecrets: text("encrypted_secrets"), // strictly excluded from public projections
  isDefault: boolean("is_default").notNull().default(false),
  isLive: boolean("is_live").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    kind: text("kind").notNull(), // digital | booking_1on1 | webinar | course | community | link
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    priceMinor: integer("price_minor").notNull().default(0),
    compareAtMinor: integer("compare_at_minor"),
    currency: text("currency").notNull().default("INR"),
    geoPppUsdMinor: integer("geo_ppp_usd_minor"),
    pwywMinMinor: integer("pwyw_min_minor"),
    taxRateBps: integer("tax_rate_bps").notNull().default(0),
    fulfillmentJson: jsonb("fulfillment_json").$type<{ fileKey?: string; targetUrl?: string; bonusTitle?: string; shareThreshold?: number }>().notNull().default({}),
    status: text("status").notNull().default("draft"), // draft | published | archived
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("products_ws_slug_idx").on(t.workspaceId, t.slug),
    index("products_ws_status_idx").on(t.workspaceId, t.status, t.sortOrder),
  ]
);

export const bookingConfigs = pgTable("booking_configs", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  durationMinutes: integer("duration_minutes").notNull().default(30),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  weeklySlotsJson: jsonb("weekly_slots_json").$type<Record<string, Array<{ start: string; end: string }>>>().notNull().default({}),
});

export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    orderId: text("order_id"),
    buyerEmail: text("buyer_email").notNull(),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    status: text("status").notNull().default("confirmed"), // confirmed | pending_payment | cancelled
    meetingUrl: text("meeting_url"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bookings_active_slot_lock_idx")
      .on(t.workspaceId, t.startsAt)
      .where(sql`${t.status} IN ('confirmed', 'pending_payment')`),
  ]
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id),
    buyerEmail: text("buyer_email").notNull(),
    buyerPhone: text("buyer_phone"),
    buyerUserId: text("buyer_user_id"),
    railType: text("rail_type").notNull(),
    grossMinor: integer("gross_minor").notNull(),
    taxMinor: integer("tax_minor").notNull().default(0),
    currency: text("currency").notNull().default("INR"),
    status: text("status").notNull().default("pending"), // pending | awaiting_proof | paid | refunded | failed
    gatewayRef: text("gateway_ref"),
    invoiceNumber: text("invoice_number"),
    attributionId: text("attribution_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("orders_ws_status_created_idx").on(t.workspaceId, t.status, t.createdAt)]
);

export const entitlements = pgTable("entitlements", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  buyerEmail: text("buyer_email").notNull(),
  productId: text("product_id").notNull().references(() => products.id),
  grantType: text("grant_type").notNull(), // file | telegram | booking | course
  accessTokenHash: text("access_token_hash").notNull(),
  expiresAt: timestamp("expires_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const ledgerSplits = pgTable("ledger_splits", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  recipientLabel: text("recipient_label").notNull(),
  recipientRole: text("recipient_role").notNull(), // owner | co_creator | affiliate
  shareBps: integer("share_bps").notNull(),
  recipientShareMinor: integer("recipient_share_minor").notNull(),
  currency: text("currency").notNull(),
  settlementStatus: text("settlement_status").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const channelConnections = pgTable("channel_connections", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // whatsapp | instagram | messenger | telegram
  externalAccountId: text("external_account_id").notNull(),
  encryptedToken: text("encrypted_token").notNull(),
  webhookSecretHash: text("webhook_secret_hash").notNull(),
  status: text("status").notNull().default("connected"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const automationFlows = pgTable("automation_flows", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  channelScope: text("channel_scope").notNull(), // whatsapp | instagram | messenger | telegram | omnichannel
  triggerType: text("trigger_type").notNull(),
  triggerRulesJson: jsonb("trigger_rules_json").$type<{ keywords: string[]; fuzzyHinglish: boolean }>().notNull().default({ keywords: [], fuzzyHinglish: true }),
  draftStepsJson: jsonb("draft_steps_json").$type<Array<Record<string, unknown>>>().notNull().default([]),
  liveStepsJson: jsonb("live_steps_json").$type<Array<Record<string, unknown>>>(),
  status: text("status").notNull().default("draft"), // draft | live | paused
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const automationRuns = pgTable(
  "automation_runs",
  {
    id: text("id").primaryKey(),
    flowId: text("flow_id").notNull().references(() => automationFlows.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    externalMessageId: text("external_message_id").notNull(),
    contactRef: text("contact_ref").notNull(),
    status: text("status").notNull(),
    isSimulation: boolean("is_simulation").notNull().default(false),
    stepLogJson: jsonb("step_log_json").$type<Array<Record<string, unknown>>>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("automation_runs_dedupe_idx").on(t.workspaceId, t.channel, t.externalMessageId)]
);

export const dmJobs = pgTable(
  "dm_jobs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    jobType: text("job_type").notNull(), // abandoned_cart | delayed_dm | review_request
    payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
    runAt: timestamp("run_at").notNull(),
    status: text("status").notNull().default("queued"), // queued | done | cancelled | failed
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("dm_jobs_status_run_at_idx").on(t.status, t.runAt)]
);

export const attributionTouches = pgTable("attribution_touches", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  signedToken: text("signed_token").notNull().unique(),
  sourceChannel: text("source_channel").notNull(),
  postOrKeywordRef: text("post_or_keyword_ref"),
  utmJson: jsonb("utm_json").$type<Record<string, string>>().notNull().default({}),
  convertedOrderId: text("converted_order_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const leads = pgTable(
  "leads",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email"),
    phone: text("phone"),
    sourceChannel: text("source_channel").notNull(),
    attributionId: text("attribution_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("leads_ws_created_idx").on(t.workspaceId, t.createdAt)]
);

export const mcpTokens = pgTable("mcp_tokens", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  scopesJson: jsonb("scopes_json").$type<string[]>().notNull().default([]),
  label: text("label").notNull(),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const changeProposals = pgTable("change_proposals", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  actorType: text("actor_type").notNull(), // remote_mcp | webmcp
  targetEntity: text("target_entity").notNull(),
  targetId: text("target_id").notNull(),
  beforeJson: jsonb("before_json").$type<Record<string, unknown>>().notNull(),
  afterJson: jsonb("after_json").$type<Record<string, unknown>>().notNull(),
  riskLevel: text("risk_level").notNull().default("live_mutation"),
  status: text("status").notNull().default("pending_approval"), // pending_approval | approved | rejected | applied
  reviewedByUserId: text("reviewed_by_user_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
```

Create `src/db/index.ts`:
```ts
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzleNeon, NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as authSchema from "./auth-schema";
import * as domainSchema from "./schema";
import { loadEnvConfig } from "@/lib/env";

const mergedSchema = { ...authSchema, ...domainSchema };
export type TapFlowDb =
  | PgliteDatabase<typeof mergedSchema>
  | NeonHttpDatabase<typeof mergedSchema>;

const pgliteRegistry = new Map<string, Pglite>();

export async function createDb(options?: {
  driver?: "pglite" | "neon";
  dataDir?: string;
  memory?: boolean;
  connectionString?: string;
}): Promise<TapFlowDb> {
  const env = loadEnvConfig();
  const driver = options?.driver ?? env.dbDriver;

  if (driver === "neon") {
    const conn = options?.connectionString ?? env.databaseUrl;
    if (!conn) throw new Error("DATABASE_URL missing for Neon driver");
    const sql = neon(conn);
    return drizzleNeon(sql, { schema: mergedSchema });
  }

  if (options?.memory) {
    const client = new PGlite();
    return drizzlePglite(client, { schema: mergedSchema });
  }

  const dataDir = options?.dataDir ?? env.pgliteDataDir;
  let client = pgliteRegistry.get(dataDir);
  if (!client) {
    client = new PGlite(dataDir);
    pgliteRegistry.set(dataDir, client);
  }
  return drizzlePglite(client, { schema: mergedSchema });
}

export async function applyCoreSqlConstraints(db: TapFlowDb): Promise<void> {
  // Bootstrap tables idempotently for local PGlite & test runs without external CLI dependency
  const statements = [
    `CREATE TABLE IF NOT EXISTS ba_user (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false, image text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS ba_session (id text PRIMARY KEY, expires_at timestamp NOT NULL, token text NOT NULL UNIQUE, ip_address text, user_agent text, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, active_workspace_id text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS ba_account (id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, access_token text, refresh_token text, id_token text, access_token_expires_at timestamp, refresh_token_expires_at timestamp, scope text, password text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS ba_verification (id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamp NOT NULL, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS ba_rate_limit (id text PRIMARY KEY, key text NOT NULL, count integer NOT NULL, last_request integer NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS workspaces (id text PRIMARY KEY, owner_user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, handle text NOT NULL, display_name text NOT NULL, bio text NOT NULL DEFAULT '', avatar_url text, theme_config_json jsonb NOT NULL DEFAULT '{"preset":"studio_paper","layout":"list"}'::jsonb, currency_default text NOT NULL DEFAULT 'INR', country_code text NOT NULL DEFAULT 'IN', tax_profile_json jsonb, plan_tier text NOT NULL DEFAULT 'free', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS workspaces_handle_lower_idx ON workspaces (lower(handle))`,
    `CREATE TABLE IF NOT EXISTS workspace_members (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, role text NOT NULL DEFAULT 'editor', invited_by text, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS workspace_members_ws_user_idx ON workspace_members (workspace_id, user_id)`,
    `CREATE TABLE IF NOT EXISTS payment_rails (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, rail_type text NOT NULL, label text NOT NULL, public_config_json jsonb NOT NULL DEFAULT '{}'::jsonb, encrypted_secrets text, is_default boolean NOT NULL DEFAULT false, is_live boolean NOT NULL DEFAULT true, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug text NOT NULL, kind text NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '', price_minor integer NOT NULL DEFAULT 0, compare_at_minor integer, currency text NOT NULL DEFAULT 'INR', geo_ppp_usd_minor integer, pwyw_min_minor integer, tax_rate_bps integer NOT NULL DEFAULT 0, fulfillment_json jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'draft', sort_order integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS products_ws_slug_idx ON products (workspace_id, slug)`,
    `CREATE INDEX IF NOT EXISTS products_ws_status_idx ON products (workspace_id, status, sort_order)`,
    `CREATE TABLE IF NOT EXISTS booking_configs (id text PRIMARY KEY, product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, duration_minutes integer NOT NULL DEFAULT 30, timezone text NOT NULL DEFAULT 'Asia/Kolkata', weekly_slots_json jsonb NOT NULL DEFAULT '{}'::jsonb)`,
    `CREATE TABLE IF NOT EXISTS bookings (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, order_id text, buyer_email text NOT NULL, starts_at timestamp NOT NULL, ends_at timestamp NOT NULL, status text NOT NULL DEFAULT 'confirmed', meeting_url text, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot_lock_idx ON bookings (workspace_id, starts_at) WHERE status IN ('confirmed', 'pending_payment')`,
    `CREATE TABLE IF NOT EXISTS orders (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id), buyer_email text NOT NULL, buyer_phone text, buyer_user_id text, rail_type text NOT NULL, gross_minor integer NOT NULL, tax_minor integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'INR', status text NOT NULL DEFAULT 'pending', gateway_ref text, invoice_number text, attribution_id text, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS entitlements (id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, buyer_email text NOT NULL, product_id text NOT NULL REFERENCES products(id), grant_type text NOT NULL, access_token_hash text NOT NULL, expires_at timestamp, revoked_at timestamp, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS ledger_splits (id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, recipient_label text NOT NULL, recipient_role text NOT NULL, share_bps integer NOT NULL, recipient_share_minor integer NOT NULL, currency text NOT NULL, settlement_status text NOT NULL DEFAULT 'pending', created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS channel_connections (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, channel text NOT NULL, external_account_id text NOT NULL, encrypted_token text NOT NULL, webhook_secret_hash text NOT NULL, status text NOT NULL DEFAULT 'connected', created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS automation_flows (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name text NOT NULL, channel_scope text NOT NULL, trigger_type text NOT NULL, trigger_rules_json jsonb NOT NULL DEFAULT '{"keywords":[],"fuzzyHinglish":true}'::jsonb, draft_steps_json jsonb NOT NULL DEFAULT '[]'::jsonb, live_steps_json jsonb, status text NOT NULL DEFAULT 'draft', updated_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS automation_runs (id text PRIMARY KEY, flow_id text NOT NULL REFERENCES automation_flows(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, channel text NOT NULL, external_message_id text NOT NULL, contact_ref text NOT NULL, status text NOT NULL, is_simulation boolean NOT NULL DEFAULT false, step_log_json jsonb NOT NULL DEFAULT '[]'::jsonb, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE UNIQUE INDEX IF NOT EXISTS automation_runs_dedupe_idx ON automation_runs (workspace_id, channel, external_message_id)`,
    `CREATE TABLE IF NOT EXISTS dm_jobs (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, job_type text NOT NULL, payload_json jsonb NOT NULL, run_at timestamp NOT NULL, status text NOT NULL DEFAULT 'queued', idempotency_key text NOT NULL UNIQUE, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS attribution_touches (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, signed_token text NOT NULL UNIQUE, source_channel text NOT NULL, post_or_keyword_ref text, utm_json jsonb NOT NULL DEFAULT '{}'::jsonb, converted_order_id text, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS leads (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, email text, phone text, source_channel text NOT NULL, attribution_id text, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS mcp_tokens (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, scopes_json jsonb NOT NULL DEFAULT '[]'::jsonb, label text NOT NULL, revoked_at timestamp, created_at timestamp NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS change_proposals (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, actor_type text NOT NULL, target_entity text NOT NULL, target_id text NOT NULL, before_json jsonb NOT NULL, after_json jsonb NOT NULL, risk_level text NOT NULL DEFAULT 'live_mutation', status text NOT NULL DEFAULT 'pending_approval', reviewed_by_user_id text, created_at timestamp NOT NULL DEFAULT now())`,
  ];

  for (const stmt of statements) {
    await (db as PgliteDatabase<typeof mergedSchema>).execute(sqlTag(stmt));
  }
}

import { sql as sqlTag } from "drizzle-orm";
```

```ts
// drizzle.config.ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: ["./src/db/auth-schema.ts", "./src/db/schema.ts"],
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
```

```ts
// src/db/migrate.ts
import { createDb, applyCoreSqlConstraints } from "./index";

async function main() {
  const db = await createDb();
  await applyCoreSqlConstraints(db);
  console.log("TapFlow schema and constraints applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 4: Run test to verify it passes & commit**

Run: `pnpm test tests/integration/db-constraints.test.ts`
Expected: PASS (`2/2` tests).

```powershell
git add src/db drizzle.config.ts tests/integration/db-constraints.test.ts
git commit -m "feat(db): add PGlite/Neon Drizzle adapter seam and core schema invariants"
```

---

### Task 3: Better Auth (`HttpOnly` Cookies + DB Rate Limits) & Multi-Workspace Agency RBAC

**Files:**
- Create: `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/app/api/auth/[...all]/route.ts`, `src/modules/workspaces/reserved-handles.ts`, `src/modules/workspaces/rbac.ts`
- Test: `tests/integration/workspace-rbac.test.ts`

**Interfaces:**
- Consumes: `createDb` (`src/db`), `loadEnvConfig` (`src/lib/env.ts`)
- Produces: `auth` (`src/lib/auth.ts`), `isReservedHandle(handle)`, `createWorkspaceForUser(db, input)`, `requireWorkspaceRole(db, userId, workspaceId, minRole)`, `listWorkspacesForUser(db, userId)`, `WorkspaceRole`.

- [ ] **Step 1: Write the failing test (`tests/integration/workspace-rbac.test.ts`)**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { workspaceMembers } from "@/db/schema";
import { createWorkspaceForUser, requireWorkspaceRole, listWorkspacesForUser } from "@/modules/workspaces/rbac";

describe("Workspace & Agency RBAC", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values([
      { id: "u_owner", name: "Owner", email: "owner@example.com", emailVerified: true },
      { id: "u_agency", name: "Agency", email: "agency@example.com", emailVerified: true },
      { id: "u_stranger", name: "Stranger", email: "stranger@example.com", emailVerified: true },
    ]);
  });

  it("blocks reserved handles cleanly", async () => {
    await expect(
      createWorkspaceForUser(db, { userId: "u_owner", handle: "pricing", displayName: "Nope" })
    ).rejects.toThrow(/reserved/i);
  });

  it("grants owner full control, allows agency_admin edits, and denies non-members", async () => {
    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "studio-k",
      displayName: "Studio K",
    });

    await db.insert(workspaceMembers).values({
      id: "wm_agency",
      workspaceId: ws.id,
      userId: "u_agency",
      role: "agency_admin",
      invitedBy: "u_owner",
    });

    const ownerCheck = await requireWorkspaceRole(db, "u_owner", ws.id, "owner");
    expect(ownerCheck.role).toBe("owner");

    const agencyCheck = await requireWorkspaceRole(db, "u_agency", ws.id, "editor");
    expect(agencyCheck.role).toBe("agency_admin");

    await expect(requireWorkspaceRole(db, "u_agency", ws.id, "owner")).rejects.toThrow(/forbidden/i);
    await expect(requireWorkspaceRole(db, "u_stranger", ws.id, "analyst")).rejects.toThrow(/forbidden/i);

    const clientList = await listWorkspacesForUser(db, "u_agency");
    expect(clientList.map((w) => w.handle)).toEqual(["studio-k"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/integration/workspace-rbac.test.ts`
Expected: FAIL with `Cannot find module "@/modules/workspaces/rbac"`.

- [ ] **Step 3: Implement `reserved-handles.ts`, `rbac.ts`, `src/lib/auth.ts`, `src/lib/auth-client.ts`, route handler**

```ts
// src/modules/workspaces/reserved-handles.ts
const RESERVED = new Set([
  "pricing", "auto-dm", "whatsapp", "compare", "mcp", "blog",
  "dashboard", "signin", "signup", "api", "admin", "about",
  "terms", "privacy", "llms.txt", "robots.txt", "sitemap.xml",
]);

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export function isReservedHandle(raw: string): boolean {
  const clean = normalizeHandle(raw);
  return clean.length < 2 || !/^[a-z0-9][a-z0-9-_]{1,38}$/.test(clean) || RESERVED.has(clean);
}
```

```ts
// src/modules/workspaces/rbac.ts
import { and, eq, asc } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { TapFlowDb } from "@/db";
import { workspaces, workspaceMembers } from "@/db/schema";
import { isReservedHandle, normalizeHandle } from "./reserved-handles";

export type WorkspaceRole = "owner" | "agency_admin" | "editor" | "analyst";

const ROLE_WEIGHT: Record<WorkspaceRole, number> = {
  analyst: 1,
  editor: 2,
  agency_admin: 3,
  owner: 4,
};

export async function createWorkspaceForUser(
  db: TapFlowDb,
  input: { userId: string; handle: string; displayName: string; currencyDefault?: "INR" | "USD" }
) {
  const cleanHandle = normalizeHandle(input.handle);
  if (isReservedHandle(cleanHandle)) {
    throw new Error(`Handle "${cleanHandle}" is invalid or reserved`);
  }

  const wsId = `ws_${nanoid(16)}`;
  const [created] = await db
    .insert(workspaces)
    .values({
      id: wsId,
      ownerUserId: input.userId,
      handle: cleanHandle,
      displayName: input.displayName.trim(),
      currencyDefault: input.currencyDefault ?? "INR",
    })
    .returning({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      currencyDefault: workspaces.currencyDefault,
    });

  await db.insert(workspaceMembers).values({
    id: `wm_${nanoid(16)}`,
    workspaceId: wsId,
    userId: input.userId,
    role: "owner",
    invitedBy: input.userId,
  });

  return created;
}

export async function requireWorkspaceRole(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  minRole: WorkspaceRole
) {
  const [membership] = await db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);

  if (!membership) {
    throw new Error("Forbidden: no access to workspace");
  }
  const actualRole = membership.role as WorkspaceRole;
  if ((ROLE_WEIGHT[actualRole] ?? 0) < ROLE_WEIGHT[minRole]) {
    throw new Error(`Forbidden: requires ${minRole} role`);
  }
  return { ...membership, role: actualRole };
}

export async function listWorkspacesForUser(db: TapFlowDb, userId: string) {
  return db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      planTier: workspaces.planTier,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.createdAt));
}
```

```ts
// src/lib/auth.ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createDb, applyCoreSqlConstraints } from "@/db";
import * as authSchema from "@/db/auth-schema";
import { loadEnvConfig } from "@/lib/env";

const env = loadEnvConfig();

let cachedAuth: ReturnType<typeof betterAuth> | null = null;

export async function getAuth() {
  if (cachedAuth) return cachedAuth;
  const db = await createDb();
  if (env.dbDriver === "pglite") {
    await applyCoreSqlConstraints(db);
  }
  cachedAuth = betterAuth({
    appName: "TapFlow",
    baseURL: env.appUrl,
    secret: env.authSecret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authSchema.user,
        session: authSchema.session,
        account: authSchema.account,
        verification: authSchema.verification,
        rateLimit: authSchema.rateLimit,
      },
    }),
    emailAndPassword: { enabled: true },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      cookieCache: { enabled: true, strategy: "jwe", maxAge: 60 * 5 },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
    },
    advanced: {
      useSecureCookies: env.useSecureCookies,
    },
  });
  return cachedAuth;
}
```

Create `src/app/api/auth/[...all]/route.ts` and `src/lib/auth-client.ts` (`createAuthClient` from `better-auth/react`).

- [ ] **Step 4: Run test to verify it passes & commit**

Run: `pnpm test tests/integration/workspace-rbac.test.ts`
Expected: PASS (`2/2` tests).

```powershell
git add src/lib/auth.ts src/lib/auth-client.ts src/app/api/auth src/modules/workspaces tests/integration/workspace-rbac.test.ts
git commit -m "feat(auth): add Better Auth HttpOnly session handler and multi-workspace Agency RBAC"
```

---

### Task 4: Safe Storefront Themes (`4` OKLCH Presets) & Non-Secret Public Query Seam

**Files:**
- Create: `src/modules/storefront/themes.ts`, `src/modules/storefront/queries.ts`
- Test: `tests/integration/storefront-query.test.ts`

**Interfaces:**
- Consumes: `workspaces`, `products`, `paymentRails` (`src/db/schema.ts`), `normalizeHandle` (`src/modules/workspaces/reserved-handles.ts`)
- Produces: `resolveThemeVariables(config)`, `getPublicStorefrontByHandle(db, rawHandle): Promise<PublicStorefrontDto | null>`.

- [ ] **Step 1: Write the failing test (`tests/integration/storefront-query.test.ts`)**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { paymentRails, products } from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { resolveThemeVariables } from "@/modules/storefront/themes";

describe("Public Storefront Query & Theme Isolation", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values({ id: "u_1", name: "Creator", email: "c@example.com", emailVerified: true });
    const ws = await createWorkspaceForUser(db, { userId: "u_1", handle: "Ananya", displayName: "Ananya" });

    await db.insert(paymentRails).values({
      id: "pr_1",
      workspaceId: ws.id,
      railType: "razorpay_byo",
      label: "Primary Razorpay",
      publicConfigJson: { keyId: "rzp_test_public" },
      encryptedSecrets: "SECRET_SHOULD_NEVER_SERIALIZE",
      isDefault: true,
    });

    await db.insert(products).values([
      { id: "p_pub", workspaceId: ws.id, slug: "notion-kit", kind: "digital", title: "Notion Kit", priceMinor: 49900, currency: "INR", status: "published", sortOrder: 1 },
      { id: "p_draft", workspaceId: ws.id, slug: "secret-draft", kind: "digital", title: "Unpublished", priceMinor: 99900, currency: "INR", status: "draft", sortOrder: 2 },
    ]);
  });

  it("resolves handle case-insensitively, excludes draft products, and never leaks payment secrets", async () => {
    const store = await getPublicStorefrontByHandle(db, "@ANANYA");
    expect(store).not.toBeNull();
    expect(store!.workspace.handle).toBe("ananya");
    expect(store!.products.map((p) => p.slug)).toEqual(["notion-kit"]);
    expect(JSON.stringify(store)).not.toContain("SECRET_SHOULD_NEVER_SERIALIZE");
  });

  it("maps only whitelisted theme keys to safe OKLCH CSS variables", () => {
    const vars = resolveThemeVariables({ preset: "midnight_slate", layout: "bento_pro" });
    expect(vars["--store-bg"]).toContain("oklch");
    expect((vars as Record<string, string>)["background-image"]).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/integration/storefront-query.test.ts`
Expected: FAIL with `Cannot find module "@/modules/storefront/queries"`.

- [ ] **Step 3: Implement `src/modules/storefront/themes.ts` and `src/modules/storefront/queries.ts`**

```ts
// src/modules/storefront/themes.ts
export type StorePresetId = "studio_paper" | "minimal_mono" | "sandstone_warm" | "midnight_slate";
export type StoreLayoutMode = "list" | "bento_pro";

export const THEME_PRESETS: Record<
  StorePresetId,
  Record<"--store-bg" | "--store-card" | "--store-ink" | "--store-muted" | "--store-accent" | "--store-accent-fg" | "--store-border", string>
> = {
  studio_paper: {
    "--store-bg": "oklch(98.5% 0.003 247)",
    "--store-card": "oklch(100% 0 0)",
    "--store-ink": "oklch(12.2% 0.032 272)",
    "--store-muted": "oklch(44% 0.015 264)",
    "--store-accent": "oklch(49.5% 0.24 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(91.5% 0.006 264)",
  },
  minimal_mono: {
    "--store-bg": "oklch(100% 0 0)",
    "--store-card": "oklch(97.5% 0 0)",
    "--store-ink": "oklch(10% 0 0)",
    "--store-muted": "oklch(45% 0 0)",
    "--store-accent": "oklch(10% 0 0)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(88% 0 0)",
  },
  sandstone_warm: {
    "--store-bg": "oklch(96.8% 0.018 48)",
    "--store-card": "oklch(100% 0 0)",
    "--store-ink": "oklch(18% 0.02 35)",
    "--store-muted": "oklch(45% 0.02 45)",
    "--store-accent": "oklch(49.5% 0.24 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(90% 0.02 48)",
  },
  midnight_slate: {
    "--store-bg": "oklch(14.5% 0 0)",
    "--store-card": "oklch(20% 0.005 264)",
    "--store-ink": "oklch(97% 0.005 264)",
    "--store-muted": "oklch(72% 0.01 264)",
    "--store-accent": "oklch(62% 0.20 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(29% 0.01 264)",
  },
};

export function resolveThemeVariables(config?: { preset?: string; layout?: string }) {
  const presetKey = (config?.preset && config.preset in THEME_PRESETS ? config.preset : "studio_paper") as StorePresetId;
  return { ...THEME_PRESETS[presetKey] };
}
```

```ts
// src/modules/storefront/queries.ts
import { and, asc, eq, sql } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { products, workspaces } from "@/db/schema";
import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";

export async function getPublicStorefrontByHandle(db: TapFlowDb, rawHandle: string) {
  const handle = normalizeHandle(rawHandle);
  if (isReservedHandle(handle)) return null;

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      avatarUrl: workspaces.avatarUrl,
      themeConfigJson: workspaces.themeConfigJson,
      currencyDefault: workspaces.currencyDefault,
      planTier: workspaces.planTier,
    })
    .from(workspaces)
    .where(sql`lower(${workspaces.handle}) = ${handle}`)
    .limit(1);

  if (!ws) return null;

  const publishedProducts = await db
    .select({
      id: products.id,
      slug: products.slug,
      kind: products.kind,
      title: products.title,
      description: products.description,
      priceMinor: products.priceMinor,
      compareAtMinor: products.compareAtMinor,
      currency: products.currency,
      sortOrder: products.sortOrder,
    })
    .from(products)
    .where(and(eq(products.workspaceId, ws.id), eq(products.status, "published")))
    .orderBy(asc(products.sortOrder))
    .limit(50);

  return { workspace: ws, products: publishedProducts };
}
```

- [ ] **Step 4: Run test to verify it passes & commit**

Run: `pnpm test tests/integration/storefront-query.test.ts`
Expected: PASS (`2/2` tests).

```powershell
git add src/modules/storefront/themes.ts src/modules/storefront/queries.ts tests/integration/storefront-query.test.ts
git commit -m "feat(storefront): add non-secret handle query seam and safe OKLCH theme presets"
```

---

### Task 5: Prompt-to-Store Onboarding Engine & Story/WhatsApp Promo Card (`Free`)

**Files:**
- Create: `src/modules/storefront/prompt-to-store.ts`, `src/modules/storefront/story-card.ts`
- Test: `tests/unit/prompt-story.test.ts`

**Interfaces:**
- Produces: `buildStarterStoreDraft(input: { niche: string; creatorName: string; currency: "INR" | "USD" })`, `renderStoryOfferSvg(input: { brandHandle: string; title: string; priceFormatted: string; accentHex?: string }): string`.

- [ ] **Step 1: Write the failing test (`tests/unit/prompt-story.test.ts`)**

```ts
import { describe, it, expect } from "vitest";
import { buildStarterStoreDraft } from "@/modules/storefront/prompt-to-store";
import { renderStoryOfferSvg } from "@/modules/storefront/story-card";

describe("Prompt-to-Store & Story Promo Card", () => {
  it("builds deterministic starter offers and matching DM keyword in INR or USD without requiring paid LLM keys", () => {
    const draft = buildStarterStoreDraft({
      niche: "fitness coach",
      creatorName: "Rohan",
      currency: "INR",
    });

    expect(draft.offers).toHaveLength(3);
    expect(draft.offers.every((o) => o.currency === "INR" && o.priceMinor > 0)).toBe(true);
    expect(draft.starterFlow.keyword.length).toBeGreaterThan(2);
  });

  it("escapes user-controlled XML entities inside generated Story SVG cards", () => {
    const svg = renderStoryOfferSvg({
      brandHandle: "@rohan",
      title: `Meal <Guide> & "Checklist"`,
      priceFormatted: "₹499",
    });
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("<Guide>");
    expect(svg).toContain("&lt;Guide&gt;");
    expect(svg).toContain("@rohan");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test tests/unit/prompt-story.test.ts`
Expected: FAIL with `Cannot find module "@/modules/storefront/prompt-to-store"`.

- [ ] **Step 3: Implement `src/modules/storefront/prompt-to-store.ts` & `src/modules/storefront/story-card.ts`**

Implement deterministic niche templates (`fitness`, `tech`, `finance`, `creator` fallback) producing 3 integer-minor-unit offers + 1 starter AutoDM flow, and XML-escaped SVG `1080×1920` Story Promo Card renderer embedding clean handle + price + `tapflow.bio/@handle` pill.

- [ ] **Step 4: Run test to verify it passes & commit**

Run: `pnpm test tests/unit/prompt-story.test.ts`
Expected: PASS (`2/2` tests).

```powershell
git add src/modules/storefront/prompt-to-store.ts src/modules/storefront/story-card.ts tests/unit/prompt-story.test.ts
git commit -m "feat(storefront): add zero-key Prompt-to-Store generator and SVG Story promo card"
```

---

### Task 6: Editorial Marketing Shell, Pricing Calculator & Public `/@handle` Storefront UI

**Files:**
- Create: `src/app/layout.tsx`, `src/components/nav/Navbar.tsx`, `src/components/marketing/HeroSandbox.tsx`, `src/components/marketing/PricingCalculator.tsx`, `src/app/(marketing)/page.tsx`, `src/app/(marketing)/pricing/page.tsx`, `src/app/(marketing)/compare/page.tsx`, `src/app/[handle]/page.tsx`, `src/components/storefront/StorefrontShell.tsx`

**Interfaces:**
- Consumes: `getPublicStorefrontByHandle`, `resolveThemeVariables`, `Next.js Font` (`Plus_Jakarta_Sans`, `Instrument_Serif`, `JetBrains_Mono`), semantic `<dialog>` & `<button>` patterns checked against `modern-web-guidance`.

- [ ] **Step 1: Run `modern-web-guidance` checks before building interactive hero & `<dialog>` UI**

Run:
```powershell
pnpx modern-web-guidance@latest search "accessible confirmation dialog"
pnpx modern-web-guidance@latest search "responsive navigation drawer"
```

- [ ] **Step 2: Build Root Layout, Typography & Responsive Segmented Pill Navbar (`src/app/layout.tsx`, `src/components/nav/Navbar.tsx`)**
  - Loads `Plus_Jakarta_Sans`, italic `Instrument_Serif`, and `JetBrains_Mono` via `next/font/google`.
  - Clean desktop pill nav (`Home`, `AutoDM`, `Pricing`, `Compare`, `MCP`, `Sign In`, `Start for Free` `#0052ff` CTA) + accessible `<button aria-expanded>` mobile drawer at `< 768px` (fixing SuperProfile's hidden mobile nav defect).

- [ ] **Step 3: Build Split Interactive Hero (`/`) + Dark `#0b0b0b` Bento Showcase + Transparent `/pricing` Calculator + `/compare`**
  - Left Hero: Editorial Sans + italic `Instrument Serif` headline -> Linktree-style inline `tapflow.bio/[handle]` input routing straight to `/signup?handle=...`.
  - Right Hero: Real interactive mobile storefront preview + clickable IG/WhatsApp DM trigger demo switching between DM step -> `₹1,499 UPI Verified` card -> `0% Fee Attribution`.
  - `/pricing`: Working `INR ₹` / `USD $` + `Monthly` / `Annual` toggle updating ALL cards, comparison table, and ROI calculator in sync; zero hidden transaction fees (`0%` Direct BYO-Gateway clearly explained).

- [ ] **Step 4: Build Public Storefront Page (`src/app/[handle]/page.tsx` + `StorefrontShell.tsx`)**
  - Server Component `async function StorefrontPage({ params }: { params: Promise<{ handle: string }> })` awaits `params`, decodes `decodeURIComponent(handle)` (supporting both `/@handle` and `/%40handle`), and invokes `React.cache(getPublicStorefrontByHandle)`.
  - Dynamic `generateMetadata`, valid `ProfilePage` + `Product` JSON-LD, `4` OKLCH theme variables applied cleanly on wrapper, Classic List vs Bento 2-column grid, semantic `<dialog>` quick-checkout preview drawer.

- [ ] **Step 5: Verify build & typecheck**

Run:
```powershell
pnpm typecheck
pnpm build
```
Expected: Exit `0` with zero TypeScript errors and zero Next.js build errors.

```powershell
git add src/app src/components
git commit -m "feat(ui): build editorial marketing site, transparent pricing calculator, and /@handle storefront"
```

---

### Task 7: Auth Pages (`/signup`, `/signin`), Dashboard Workspace Switcher, Storefront Builder & Playwright E2E Verification

**Files:**
- Create: `src/app/(marketing)/signup/page.tsx`, `src/app/(marketing)/signin/page.tsx`, `src/modules/storefront/actions.ts`, `src/app/dashboard/layout.tsx`, `src/app/dashboard/page.tsx`, `src/app/dashboard/storefront/page.tsx`, `src/components/dashboard/StorefrontBuilder.tsx`
- Test: `tests/e2e/milestone-1.spec.ts`

**Interfaces:**
- Consumes: `authClient`, `getAuth`, `requireWorkspaceRole`, `listWorkspacesForUser`, `buildStarterStoreDraft`, `renderStoryOfferSvg`
- Produces: Authenticated creator dashboard (`/dashboard`), Storefront editor + live responsive preview + Story Card download + full JSON export (`zero lock-in`).

- [ ] **Step 1: Write Playwright E2E vertical-slice test (`tests/e2e/milestone-1.spec.ts`)**

```ts
import { test, expect } from "@playwright/test";

test.describe("TapFlow Milestone 1 End-to-End", () => {
  test("marketing home claim -> signup -> storefront builder -> live /@handle with zero hydration errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("http://localhost:3000/");
    await expect(page.locator("h1")).toHaveCount(1);

    await page.getByLabel("Claim your TapFlow handle").fill("e2ecreator");
    await page.getByRole("button", { name: /Claim/i }).click();
    await expect(page).toHaveURL(/\/signup\?handle=e2ecreator/);

    await page.getByLabel("Full Name").fill("E2E Creator");
    await page.getByLabel("Email").fill(`creator-${Date.now()}@example.com`);
    await page.getByLabel("Password").fill("StrongPass123!");
    await page.getByRole("button", { name: /Create Account/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await page.goto("http://localhost:3000/dashboard/storefront");
    await page.getByRole("button", { name: /Generate Starter Store/i }).click();

    await page.goto("http://localhost:3000/@e2ecreator");
    await expect(page.locator("h1")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("mobile 390x844 has no horizontal overflow on marketing or pricing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/", "/pricing"]) {
      await page.goto(`http://localhost:3000${path}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow).toBe(false);
    }
  });
});
```

- [ ] **Step 2: Run E2E test to verify it fails (app routes missing)**

Run: `pnpm test:e2e tests/e2e/milestone-1.spec.ts`
Expected: FAIL on missing `/signup` & `/dashboard/storefront` flows.

- [ ] **Step 3: Implement `/signup`, `/signin`, Server Actions (`src/modules/storefront/actions.ts`), and `/dashboard/storefront` Builder**
  - `/signup` pre-fills `?handle=...`, explicitly requires `<label>` + `autocomplete`, creates the user via `authClient.signUp.email`, calls `createStarterWorkspaceAction({ handle })` on success (zero `sign_up_Complete` event firing before server confirmation).
  - All Server Actions verify session (`getAuth().api.getSession`) + `requireWorkspaceRole(db, userId, workspaceId, "editor")` (`server-auth-actions` rule).
  - `/dashboard/storefront` offers `Prompt-to-Store`, product CRUD, theme preset + `Classic / Bento` toggle, `Download Story Offer SVG`, and `Export Workspace JSON`.

- [ ] **Step 4: Run complete Vitest, Typecheck, Build & Playwright E2E Suite**

Run:
```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```
Expected: All unit, integration, typecheck, production build, and Playwright E2E assertions PASS (`0` errors, `0` skipped).

- [ ] **Step 5: Commit Milestone 1**

```powershell
git add src/app src/modules tests/e2e/milestone-1.spec.ts
git commit -m "feat(milestone-1): complete auth pages, storefront builder dashboard, and E2E verification"
```

---

## Self-Review Results (Inline Check)
1. **Spec coverage:** Covers Milestone 1 scope (Foundation, Option 1 Stack, Schema Invariants, Better Auth + Agency RBAC, Visual Direction, Marketing/Pricing/Compare, `/@handle` Themes + List/Bento, Prompt-to-Store, Story Offer/QR Card, Verified Exports). Milestones 2–4 remain cleanly scheduled in follow-up plans (`plan-2-checkout-splits-attribution`, `plan-3-omnichannel-autodm-simulator`, `plan-4-mcp-webmcp-seo`).
2. **Placeholder scan:** No `TBD`, `TODO`, or generic `"add validation"` stubs. Every test & module lists exact interfaces and commands.
3. **Type consistency:** `createDb`, `loadEnvConfig`, `createWorkspaceForUser`, `requireWorkspaceRole`, `getPublicStorefrontByHandle`, `resolveThemeVariables`, `buildStarterStoreDraft`, `renderStoryOfferSvg` match identically across `Interfaces` blocks and test imports.
