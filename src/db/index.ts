import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzleNeon, NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { sql as sqlTag } from "drizzle-orm";
import * as authSchema from "./auth-schema";
import * as domainSchema from "./schema";
import { loadEnvConfig } from "@/lib/env";

export * from "./auth-schema";
export * from "./schema";

export const schema = { ...authSchema, ...domainSchema };
export type TapFlowSchema = typeof schema;
export type TapFlowDb =
  | PgliteDatabase<TapFlowSchema>
  | NeonHttpDatabase<TapFlowSchema>;

const globalForPglite = globalThis as typeof globalThis & {
  __tapflowPgliteRegistry?: Map<string, PGlite>;
  __tapflowInitPromises?: Map<string, Promise<void>>;
  __tapflowInitSchemaVersions?: Map<string, string>;
};

const pgliteRegistry = (globalForPglite.__tapflowPgliteRegistry ??= new Map<string, PGlite>());
const initPromiseRegistry = (globalForPglite.__tapflowInitPromises ??= new Map<
  string,
  Promise<void>
>());
const initVersionRegistry = (globalForPglite.__tapflowInitSchemaVersions ??= new Map<
  string,
  string
>());

const CORE_SQL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ba_user (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false, image text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ba_session (id text PRIMARY KEY, expires_at timestamp NOT NULL, token text NOT NULL UNIQUE, ip_address text, user_agent text, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, active_workspace_id text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ba_session_user_id_idx ON ba_session (user_id)`,
  `CREATE TABLE IF NOT EXISTS ba_account (id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, access_token text, refresh_token text, id_token text, access_token_expires_at timestamp, refresh_token_expires_at timestamp, scope text, password text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ba_account_user_id_idx ON ba_account (user_id)`,
  `CREATE TABLE IF NOT EXISTS ba_verification (id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamp NOT NULL, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ba_verification_identifier_idx ON ba_verification (identifier)`,
  `CREATE TABLE IF NOT EXISTS ba_rate_limit (id text PRIMARY KEY, key text NOT NULL UNIQUE, count integer NOT NULL, last_request bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS workspaces (id text PRIMARY KEY, owner_user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, handle text NOT NULL, display_name text NOT NULL, bio text NOT NULL DEFAULT '', avatar_url text, theme_config_json jsonb NOT NULL DEFAULT '{"preset":"studio_paper","layout":"list"}'::jsonb, store_settings_json jsonb NOT NULL DEFAULT '{}'::jsonb, currency_default text NOT NULL DEFAULT 'INR', country_code text NOT NULL DEFAULT 'IN', tax_profile_json jsonb, plan_tier text NOT NULL DEFAULT 'free', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS store_settings_json jsonb NOT NULL DEFAULT '{}'::jsonb`,
  `CREATE UNIQUE INDEX IF NOT EXISTS workspaces_handle_lower_idx ON workspaces (lower(handle))`,
  `CREATE TABLE IF NOT EXISTS workspace_members (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, role text NOT NULL DEFAULT 'editor', invited_by text, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS workspace_members_ws_user_idx ON workspace_members (workspace_id, user_id)`,
  `CREATE INDEX IF NOT EXISTS workspace_members_user_idx ON workspace_members (user_id)`,
  `CREATE TABLE IF NOT EXISTS payment_rails (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, rail_type text NOT NULL, label text NOT NULL, public_config_json jsonb NOT NULL DEFAULT '{}'::jsonb, encrypted_secrets text, is_default boolean NOT NULL DEFAULT false, is_live boolean NOT NULL DEFAULT true, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS payment_rails_ws_idx ON payment_rails (workspace_id)`,
  `CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug text NOT NULL, kind text NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '', price_minor integer NOT NULL DEFAULT 0, compare_at_minor integer, currency text NOT NULL DEFAULT 'INR', geo_ppp_usd_minor integer, pwyw_min_minor integer, tax_rate_bps integer NOT NULL DEFAULT 0, bump_product_id text, bump_discount_bps integer NOT NULL DEFAULT 0, upsell_product_id text, split_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb, fulfillment_json jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'draft', sort_order integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS bump_product_id text`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS bump_discount_bps integer NOT NULL DEFAULT 0`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS upsell_product_id text`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS split_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb`,
  `CREATE UNIQUE INDEX IF NOT EXISTS products_ws_slug_idx ON products (workspace_id, slug)`,
  `CREATE INDEX IF NOT EXISTS products_ws_status_idx ON products (workspace_id, status, sort_order)`,
  `CREATE TABLE IF NOT EXISTS booking_configs (id text PRIMARY KEY, product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, duration_minutes integer NOT NULL DEFAULT 30, timezone text NOT NULL DEFAULT 'Asia/Kolkata', weekly_slots_json jsonb NOT NULL DEFAULT '{}'::jsonb)`,
  `CREATE TABLE IF NOT EXISTS bookings (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, order_id text, buyer_email text NOT NULL, starts_at timestamp NOT NULL, ends_at timestamp NOT NULL, status text NOT NULL DEFAULT 'confirmed', meeting_url text, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS bookings_active_slot_lock_idx ON bookings (workspace_id, starts_at) WHERE status IN ('confirmed', 'pending_payment')`,
  `CREATE TABLE IF NOT EXISTS orders (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id), buyer_email text NOT NULL, buyer_phone text, buyer_user_id text, rail_type text NOT NULL, gross_minor integer NOT NULL, tax_minor integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'INR', status text NOT NULL DEFAULT 'pending', gateway_ref text, invoice_number text, attribution_id text, bump_product_id text, bump_minor integer NOT NULL DEFAULT 0, utr_reference text, buyer_gstin text, buyer_state_code text, tax_breakdown_json jsonb, share_code text, share_count integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS bump_product_id text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS bump_minor integer NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS utr_reference text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_gstin text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_state_code text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_breakdown_json jsonb`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS share_code text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS share_count integer NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_id text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code text`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_minor integer NOT NULL DEFAULT 0`,
  `CREATE UNIQUE INDEX IF NOT EXISTS orders_share_code_idx ON orders (share_code)`,
  `CREATE INDEX IF NOT EXISTS orders_ws_status_created_idx ON orders (workspace_id, status, created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS orders_ws_invoice_unique_idx ON orders (workspace_id, invoice_number) WHERE invoice_number IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS entitlements (id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, buyer_email text NOT NULL, product_id text NOT NULL REFERENCES products(id), grant_type text NOT NULL, access_token_hash text NOT NULL, expires_at timestamp, revoked_at timestamp, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ledger_splits (id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, recipient_label text NOT NULL, recipient_role text NOT NULL, share_bps integer NOT NULL, recipient_share_minor integer NOT NULL, currency text NOT NULL, settlement_status text NOT NULL DEFAULT 'pending', created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS channel_connections (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, channel text NOT NULL, external_account_id text NOT NULL, encrypted_token text NOT NULL, webhook_secret_hash text NOT NULL, status text NOT NULL DEFAULT 'connected', created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS automation_flows (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name text NOT NULL, channel_scope text NOT NULL, trigger_type text NOT NULL, trigger_rules_json jsonb NOT NULL DEFAULT '{"keywords":[],"fuzzyHinglish":true}'::jsonb, draft_steps_json jsonb NOT NULL DEFAULT '[]'::jsonb, live_steps_json jsonb, status text NOT NULL DEFAULT 'draft', updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS automation_flows_ws_status_idx ON automation_flows (workspace_id, status)`,
  `CREATE TABLE IF NOT EXISTS automation_runs (id text PRIMARY KEY, flow_id text NOT NULL REFERENCES automation_flows(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, channel text NOT NULL, external_message_id text NOT NULL, contact_ref text NOT NULL, status text NOT NULL, is_simulation boolean NOT NULL DEFAULT false, step_log_json jsonb NOT NULL DEFAULT '[]'::jsonb, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS automation_runs_dedupe_idx ON automation_runs (workspace_id, channel, external_message_id)`,
  `CREATE TABLE IF NOT EXISTS dm_jobs (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, job_type text NOT NULL, payload_json jsonb NOT NULL, run_at timestamp NOT NULL, status text NOT NULL DEFAULT 'queued', idempotency_key text NOT NULL UNIQUE, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS dm_jobs_status_run_at_idx ON dm_jobs (status, run_at)`,
  `CREATE TABLE IF NOT EXISTS attribution_touches (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, signed_token text NOT NULL UNIQUE, source_channel text NOT NULL, post_or_keyword_ref text, utm_json jsonb NOT NULL DEFAULT '{}'::jsonb, converted_order_id text, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS leads (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, email text, phone text, source_channel text NOT NULL, attribution_id text, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS leads_ws_created_idx ON leads (workspace_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS mcp_tokens (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, scopes_json jsonb NOT NULL DEFAULT '[]'::jsonb, label text NOT NULL, minted_by_user_id text, allow_low_risk_approve boolean NOT NULL DEFAULT false, revoked_at timestamp, created_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE mcp_tokens ADD COLUMN IF NOT EXISTS minted_by_user_id text`,
  `ALTER TABLE mcp_tokens ADD COLUMN IF NOT EXISTS allow_low_risk_approve boolean NOT NULL DEFAULT false`,
  `CREATE INDEX IF NOT EXISTS mcp_tokens_ws_idx ON mcp_tokens (workspace_id)`,
  `CREATE TABLE IF NOT EXISTS change_proposals (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, actor_type text NOT NULL, target_entity text NOT NULL, target_id text NOT NULL, before_json jsonb NOT NULL, after_json jsonb NOT NULL, risk_level text NOT NULL DEFAULT 'live_mutation', status text NOT NULL DEFAULT 'pending_approval', reviewed_by_user_id text, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS change_proposals_ws_status_idx ON change_proposals (workspace_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS verified_reviews (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE, order_id text NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE, buyer_email text NOT NULL, rating integer NOT NULL, quote text NOT NULL, status text NOT NULL DEFAULT 'published', created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS verified_reviews_ws_status_idx ON verified_reviews (workspace_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS analytics_events (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, event_name text NOT NULL, product_id text, attribution_id text, order_id text, meta_json jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS analytics_events_ws_name_created_idx ON analytics_events (workspace_id, event_name, created_at)`,
  `CREATE TABLE IF NOT EXISTS short_links (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug text NOT NULL, title text NOT NULL, destination_url text NOT NULL, deep_link_app text NOT NULL DEFAULT 'auto', clicks_count integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'active', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS short_links_slug_lower_idx ON short_links (lower(slug))`,
  `CREATE INDEX IF NOT EXISTS short_links_ws_idx ON short_links (workspace_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS lead_magnets (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug text NOT NULL, campaign_type text NOT NULL DEFAULT 'lead_magnet', title text NOT NULL, description text NOT NULL DEFAULT '', reward_label text NOT NULL, delivery_url text, cover_image_url text, custom_thank_you_message text, success_title text, success_button_text text, button_text text, button_color_hex text, button_text_color_hex text, theme_style text NOT NULL DEFAULT 'light_cobalt', custom_fields_json jsonb NOT NULL DEFAULT '[]'::jsonb, show_on_storefront boolean NOT NULL DEFAULT false, template_enabled boolean NOT NULL DEFAULT false, template_code text, template_usage_count integer NOT NULL DEFAULT 0, automation_hook_channel text, require_phone boolean NOT NULL DEFAULT false, ends_at timestamp, winner_entry_id text, status text NOT NULL DEFAULT 'active', entries_count integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS cover_image_url text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS custom_thank_you_message text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS success_title text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS success_button_text text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS button_text text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS button_color_hex text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS button_text_color_hex text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS theme_style text NOT NULL DEFAULT 'light_cobalt'`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS custom_fields_json jsonb NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS show_on_storefront boolean NOT NULL DEFAULT false`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS template_enabled boolean NOT NULL DEFAULT false`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS template_code text`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS template_usage_count integer NOT NULL DEFAULT 0`,
  `ALTER TABLE lead_magnets ADD COLUMN IF NOT EXISTS automation_hook_channel text`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lead_magnets_ws_slug_idx ON lead_magnets (workspace_id, lower(slug))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lead_magnets_template_code_idx ON lead_magnets (upper(template_code))`,
  `CREATE INDEX IF NOT EXISTS lead_magnets_ws_status_idx ON lead_magnets (workspace_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS lead_magnet_entries (id text PRIMARY KEY, campaign_id text NOT NULL REFERENCES lead_magnets(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name text NOT NULL, email text NOT NULL, phone text, social_handle text, responses_json jsonb NOT NULL DEFAULT '{}'::jsonb, referral_code text, referred_by_entry_id text, bonus_entries integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now())`,
  `ALTER TABLE lead_magnet_entries ADD COLUMN IF NOT EXISTS responses_json jsonb NOT NULL DEFAULT '{}'::jsonb`,
  `ALTER TABLE lead_magnet_entries ADD COLUMN IF NOT EXISTS referral_code text`,
  `ALTER TABLE lead_magnet_entries ADD COLUMN IF NOT EXISTS referred_by_entry_id text`,
  `ALTER TABLE lead_magnet_entries ADD COLUMN IF NOT EXISTS bonus_entries integer NOT NULL DEFAULT 0`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lead_magnet_entries_campaign_email_idx ON lead_magnet_entries (campaign_id, lower(email))`,
  `CREATE INDEX IF NOT EXISTS lead_magnet_entries_ws_created_idx ON lead_magnet_entries (workspace_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS scheduled_posts (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, platform text NOT NULL DEFAULT 'instagram', post_format text NOT NULL DEFAULT 'post', caption text NOT NULL, media_url text, first_comment text, hashtags text, linked_flow_id text, linked_lead_magnet_id text, scheduled_for timestamp, timezone text NOT NULL DEFAULT 'Asia/Kolkata', status text NOT NULL DEFAULT 'draft', published_at timestamp, failure_reason text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS scheduled_posts_ws_status_idx ON scheduled_posts (workspace_id, status, scheduled_for)`,
  `CREATE TABLE IF NOT EXISTS communities (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text, platform text NOT NULL DEFAULT 'telegram', name text NOT NULL, description text NOT NULL DEFAULT '', handle_or_guild_id text NOT NULL, invite_url text NOT NULL, plans_json jsonb NOT NULL DEFAULT '[]'::jsonb, status text NOT NULL DEFAULT 'active', members_count integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS communities_ws_status_idx ON communities (workspace_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS community_memberships (id text PRIMARY KEY, community_id text NOT NULL REFERENCES communities(id) ON DELETE CASCADE, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, order_id text, plan_id text NOT NULL, plan_label text NOT NULL, member_name text NOT NULL, member_email text NOT NULL, member_phone text, platform_handle text, invite_token text NOT NULL, status text NOT NULL DEFAULT 'active', expires_at timestamp, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS community_memberships_ws_comm_idx ON community_memberships (workspace_id, community_id, status)`,
  `CREATE INDEX IF NOT EXISTS community_memberships_order_idx ON community_memberships (order_id)`,
  `CREATE TABLE IF NOT EXISTS coupons (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, code text NOT NULL, description text NOT NULL DEFAULT '', discount_type text NOT NULL DEFAULT 'percent', discount_value integer NOT NULL, currency text NOT NULL DEFAULT 'INR', min_order_minor integer NOT NULL DEFAULT 0, max_redemptions integer, redeemed_count integer NOT NULL DEFAULT 0, applies_to_product_id text, expires_at timestamp, status text NOT NULL DEFAULT 'active', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS coupons_ws_code_idx ON coupons (workspace_id, upper(code))`,
  `CREATE INDEX IF NOT EXISTS coupons_ws_status_idx ON coupons (workspace_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS broadcasts (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, segment text NOT NULL DEFAULT 'all', channel text NOT NULL DEFAULT 'email', subject text NOT NULL, body_text text NOT NULL, cta_label text, cta_url text, attached_coupon_code text, recipient_count integer NOT NULL DEFAULT 0, delivered_count integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'sent', created_at timestamp NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS broadcasts_ws_created_idx ON broadcasts (workspace_id, created_at)`,
] as const;

/**
 * Creates a Drizzle database instance backed by PGlite (offline dev/test) or Neon HTTP (prod).
 */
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
    if (!conn) {
      throw new Error("DATABASE_URL missing for Neon driver");
    }
    const client = neon(conn);
    return drizzleNeon(client, { schema });
  }

  if (options?.memory) {
    const client = new PGlite();
    return drizzlePglite(client, { schema });
  }

  const dataDir = options?.dataDir ?? env.pgliteDataDir;
  let client = pgliteRegistry.get(dataDir);
  if (!client) {
    // PGlite's NodeFS creates only the final segment; pre-creating parent dirs prevents ENOENT on fresh checkouts.
    if (!dataDir.startsWith("memory://") && !dataDir.startsWith("idb://")) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    client = new PGlite(dataDir);
    pgliteRegistry.set(dataDir, client);
  }
  return drizzlePglite(client, { schema });
}

/**
 * Deterministic fingerprint of CORE_SQL_STATEMENTS so Next.js HMR re-applies
 * new tables/columns against a live dev server when schema DDL changes.
 */
const CORE_SQL_FINGERPRINT = (() => {
  let hash = 2166136261;
  for (const stmt of CORE_SQL_STATEMENTS) {
    for (let i = 0; i < stmt.length; i += 1) {
      hash ^= stmt.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${CORE_SQL_STATEMENTS.length}:${(hash >>> 0).toString(36)}`;
})();

/**
 * Idempotently bootstraps TapFlow tables, indexes, and partial locks for PGlite and local runs.
 */
export async function applyCoreSqlConstraints(db: TapFlowDb): Promise<void> {
  for (const stmt of CORE_SQL_STATEMENTS) {
    await db.execute(sqlTag.raw(stmt));
  }
}

/**
 * Returns the shared runtime database instance and applies PGlite schema constraints once per schema version.
 */
export async function getInitializedDb(): Promise<TapFlowDb> {
  const env = loadEnvConfig();
  const db = await createDb();
  if (env.dbDriver === "pglite") {
    let initPromise = initPromiseRegistry.get(env.pgliteDataDir);
    const appliedVersion = initVersionRegistry.get(env.pgliteDataDir);
    if (!initPromise || appliedVersion !== CORE_SQL_FINGERPRINT) {
      initVersionRegistry.set(env.pgliteDataDir, CORE_SQL_FINGERPRINT);
      initPromise = applyCoreSqlConstraints(db).catch((error) => {
        if (initPromiseRegistry.get(env.pgliteDataDir) === initPromise) {
          initPromiseRegistry.delete(env.pgliteDataDir);
          initVersionRegistry.delete(env.pgliteDataDir);
        }
        throw error;
      });
      initPromiseRegistry.set(env.pgliteDataDir, initPromise);
    }
    await initPromise;
  }
  return db;
}
