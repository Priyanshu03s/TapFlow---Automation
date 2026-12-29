# TapFlow Plan 6 — 1:1 Bookings & Calendar Availability UI

**Goal:** Complete the end-to-end 1:1 booking experience on top of the existing `booking_configs` and `bookings` tables:
1. **Pure Slot & Timezone Engine (`src/modules/bookings/slots.ts`):** IANA-timezone-aware weekly availability validation and 14-day conflict-free slot generation using `Intl.DateTimeFormat` (zero external date libs).
2. **Bookings Service, Queries & Actions (`src/modules/bookings/`):** RBAC-gated (`analyst`+ read, `editor`+ mutate) availability config upsert, bookings list, meeting URL (`https://`-only) & status updates.
3. **Public Storefront Slots API (`GET /api/storefront/bookings/slots`):** Returns available slots for a published `booking_1on1` product without leaking buyer emails or internal IDs.
4. **Creator Dashboard (`/dashboard/bookings`):** Manage upcoming 1:1 sessions (meeting link, confirm/cancel) and configure per-offer duration, IANA timezone, and Mon–Sun time windows.
5. **Storefront Slot Picker & Buyer Order View:** Buyers pick a real available slot inside `StorefrontShell` checkout for `booking_1on1` offers and see their scheduled slot + meeting link on `/orders/[orderId]`.

## Tasks
1. **Slot Engine & Bookings Module (TDD):** `src/modules/bookings/slots.ts`, `src/modules/bookings/service.ts`, `src/modules/bookings/queries.ts`, `src/modules/bookings/actions.ts`, plus unit & integration tests.
2. **Public Slots API & Order Details:** `src/app/api/storefront/bookings/slots/route.ts` and booking details in `src/app/orders/[orderId]/page.tsx`.
3. **Dashboard `/dashboard/bookings` & Nav:** `src/components/dashboard/DashboardShellHeader.tsx`, `src/app/dashboard/bookings/page.tsx`, `src/components/dashboard/BookingsManager.tsx`.
4. **Storefront Slot Picker:** `src/components/storefront/StorefrontShell.tsx` slot selector when checking out `booking_1on1` offers.
5. **E2E & Full Verification:** `tests/e2e/bookings-calendar.spec.ts` + `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`.
