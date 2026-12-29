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
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    handle: text("handle").notNull(),
    displayName: text("display_name").notNull(),
    bio: text("bio").notNull().default(""),
    avatarUrl: text("avatar_url"),
    themeConfigJson: jsonb("theme_config_json")
      .$type<{
        preset: "studio_paper" | "minimal_mono" | "sandstone_warm" | "midnight_slate";
        layout: "list" | "bento_pro";
        hideBrandBadge?: boolean;
        bgMode?: "solid" | "gradient" | "mesh" | "pattern" | "animated" | "image";
        patternId?:
          | "dots"
          | "grid"
          | "diagonal"
          | "waves"
          | "stairs"
          | "terrain"
          | "cornered_stairs"
          | "sunset_mountains"
          | "mint_zigzag"
          | "golden_waves"
          | "neon_mesh"
          | "terracotta_rings"
          | "rose_dusk"
          | "crimson_steps"
          | "tangerine_grid"
          | "midnight_diagonal";
        buttonShape?: "sharp" | "rounded" | "pill";
        buttonFill?: "filled" | "outline";
        cardStyle?: "filled" | "outline" | "soft_shadow" | "hard_shadow" | "glass";
        fontPair?:
          | "jakarta"
          | "poppins"
          | "dm_sans"
          | "space_grotesk"
          | "oswald"
          | "serif"
          | "lora"
          | "playfair"
          | "roboto_slab"
          | "mono"
          | "kalam"
          | "patrick_hand";
        headerStyle?: "classic" | "banner" | "split";
        socialStyle?: "themed" | "original";
        accentHex?: string;
        bannerColorHex?: string;
        bgColorHex?: string;
        gradientStartHex?: string;
        gradientEndHex?: string;
        gradientAngle?: number;
        animatedStyle?: "sunburst" | "tessellation" | "stripes" | "diamonds";
        animatedColorHex?: string;
        bgImageUrl?: string;
        bgScrimPct?: number;
      }>()
      .notNull()
      .default({ preset: "studio_paper", layout: "list" }),
    storeSettingsJson: jsonb("store_settings_json")
      .$type<{
        metaTitle?: string;
        metaDescription?: string;
        sensitiveWarning?: boolean;
        footerPosition?: "bottom" | "pinned";
        gaMeasurementId?: string;
        metaPixelId?: string;
        socialLinks?: {
          instagram?: string;
          youtube?: string;
          x?: string;
          linkedin?: string;
          whatsapp?: string;
          website?: string;
        };
      }>()
      .notNull()
      .default({}),
    currencyDefault: text("currency_default").notNull().default("INR"),
    countryCode: text("country_code").notNull().default("IN"),
    taxProfileJson: jsonb("tax_profile_json").$type<{
      gstin?: string;
      stateCode?: string;
      legalName?: string;
    }>(),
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
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("editor"), // owner | agency_admin | editor | analyst
    invitedBy: text("invited_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("workspace_members_ws_user_idx").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ]
);

export const paymentRails = pgTable(
  "payment_rails",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    railType: text("rail_type").notNull(), // upi_direct | razorpay_byo | cashfree_byo | stripe_byo | sandbox_test
    label: text("label").notNull(),
    publicConfigJson: jsonb("public_config_json")
      .$type<{ upiId?: string; upiName?: string; keyId?: string }>()
      .notNull()
      .default({}),
    encryptedSecrets: text("encrypted_secrets"), // strictly excluded from public projections
    isDefault: boolean("is_default").notNull().default(false),
    isLive: boolean("is_live").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("payment_rails_ws_idx").on(t.workspaceId)]
);

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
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
    bumpProductId: text("bump_product_id"),
    bumpDiscountBps: integer("bump_discount_bps").notNull().default(0),
    upsellProductId: text("upsell_product_id"),
    splitRulesJson: jsonb("split_rules_json")
      .$type<Array<{ label: string; role: "co_creator" | "affiliate"; shareBps: number }>>()
      .notNull()
      .default([]),
    fulfillmentJson: jsonb("fulfillment_json")
      .$type<{
        fileKey?: string;
        targetUrl?: string;
        bonusTitle?: string;
        shareThreshold?: number;
        courseLessons?: Array<{
          id: string;
          title: string;
          durationMin?: number;
          videoUrl?: string;
          notes?: string;
        }>;
        eventStartsAt?: string;
        eventLocation?: string;
      }>()
      .notNull()
      .default({}),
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
  productId: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  durationMinutes: integer("duration_minutes").notNull().default(30),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  weeklySlotsJson: jsonb("weekly_slots_json")
    .$type<Record<string, Array<{ start: string; end: string }>>>()
    .notNull()
    .default({}),
});

export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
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
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    buyerEmail: text("buyer_email").notNull(),
    buyerPhone: text("buyer_phone"),
    buyerUserId: text("buyer_user_id"),
    railType: text("rail_type").notNull(),
    grossMinor: integer("gross_minor").notNull(),
    taxMinor: integer("tax_minor").notNull().default(0),
    currency: text("currency").notNull().default("INR"),
    status: text("status").notNull().default("pending"), // pending | awaiting_proof | settling | paid | refunded | failed
    gatewayRef: text("gateway_ref"),
    invoiceNumber: text("invoice_number"),
    attributionId: text("attribution_id"),
    bumpProductId: text("bump_product_id"),
    bumpMinor: integer("bump_minor").notNull().default(0),
    utrReference: text("utr_reference"),
    buyerGstin: text("buyer_gstin"),
    buyerStateCode: text("buyer_state_code"),
    taxBreakdownJson: jsonb("tax_breakdown_json").$type<{
      taxableMinor: number;
      cgstMinor: number;
      sgstMinor: number;
      igstMinor: number;
      taxRateBps: number;
    }>(),
    shareCode: text("share_code").unique(),
    shareCount: integer("share_count").notNull().default(0),
    couponId: text("coupon_id"),
    couponCode: text("coupon_code"),
    discountMinor: integer("discount_minor").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("orders_ws_status_created_idx").on(t.workspaceId, t.status, t.createdAt),
    uniqueIndex("orders_ws_invoice_unique_idx")
      .on(t.workspaceId, t.invoiceNumber)
      .where(sql`${t.invoiceNumber} IS NOT NULL`),
  ]
);

export const entitlements = pgTable("entitlements", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  buyerEmail: text("buyer_email").notNull(),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  grantType: text("grant_type").notNull(), // file | telegram | booking | course
  accessTokenHash: text("access_token_hash").notNull(),
  expiresAt: timestamp("expires_at"),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const ledgerSplits = pgTable("ledger_splits", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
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
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // whatsapp | instagram | messenger | telegram
  externalAccountId: text("external_account_id").notNull(),
  encryptedToken: text("encrypted_token").notNull(),
  webhookSecretHash: text("webhook_secret_hash").notNull(),
  status: text("status").notNull().default("connected"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const automationFlows = pgTable(
  "automation_flows",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    channelScope: text("channel_scope").notNull(), // whatsapp | instagram | messenger | telegram | omnichannel
    triggerType: text("trigger_type").notNull(),
    triggerRulesJson: jsonb("trigger_rules_json")
      .$type<{
        keywords: string[];
        fuzzyHinglish: boolean;
        excludeKeywords?: string[];
        triggerSource?: "post_reel_comment" | "story_reply" | "dm_message" | "bot_command";
        postScope?: "any_post" | "specific_post";
        postUrlOrId?: string;
        publicCommentReply?: string;
      }>()
      .notNull()
      .default({ keywords: [], fuzzyHinglish: true }),
    draftStepsJson: jsonb("draft_steps_json").$type<Array<Record<string, unknown>>>().notNull().default([]),
    liveStepsJson: jsonb("live_steps_json").$type<Array<Record<string, unknown>>>(),
    status: text("status").notNull().default("draft"), // draft | live | paused
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("automation_flows_ws_status_idx").on(t.workspaceId, t.status)]
);

export const automationRuns = pgTable(
  "automation_runs",
  {
    id: text("id").primaryKey(),
    flowId: text("flow_id")
      .notNull()
      .references(() => automationFlows.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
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
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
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
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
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
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email"),
    phone: text("phone"),
    sourceChannel: text("source_channel").notNull(),
    attributionId: text("attribution_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("leads_ws_created_idx").on(t.workspaceId, t.createdAt)]
);

export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    scopesJson: jsonb("scopes_json").$type<string[]>().notNull().default([]),
    label: text("label").notNull(),
    mintedByUserId: text("minted_by_user_id"),
    allowLowRiskApprove: boolean("allow_low_risk_approve").notNull().default(false),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("mcp_tokens_ws_idx").on(t.workspaceId)]
);

export const changeProposals = pgTable(
  "change_proposals",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    actorType: text("actor_type").notNull(), // remote_mcp | webmcp
    targetEntity: text("target_entity").notNull(),
    targetId: text("target_id").notNull(),
    beforeJson: jsonb("before_json").$type<Record<string, unknown>>().notNull(),
    afterJson: jsonb("after_json").$type<Record<string, unknown>>().notNull(),
    riskLevel: text("risk_level").notNull().default("live_mutation"),
    status: text("status").notNull().default("pending_approval"), // pending_approval | approved | rejected | applied
    reviewedByUserId: text("reviewed_by_user_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("change_proposals_ws_status_idx").on(t.workspaceId, t.status, t.createdAt)]
);

export const verifiedReviews = pgTable(
  "verified_reviews",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    buyerEmail: text("buyer_email").notNull(),
    rating: integer("rating").notNull(),
    quote: text("quote").notNull(),
    status: text("status").notNull().default("published"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("verified_reviews_ws_status_idx").on(t.workspaceId, t.status, t.createdAt)]
);

export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    eventName: text("event_name").notNull(),
    productId: text("product_id"),
    attributionId: text("attribution_id"),
    orderId: text("order_id"),
    metaJson: jsonb("meta_json").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("analytics_events_ws_name_created_idx").on(t.workspaceId, t.eventName, t.createdAt)]
);

export const shortLinks = pgTable(
  "short_links",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    destinationUrl: text("destination_url").notNull(),
    deepLinkApp: text("deep_link_app").notNull().default("auto"),
    clicksCount: integer("clicks_count").notNull().default(0),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("short_links_slug_lower_idx").on(sql`lower(${t.slug})`),
    index("short_links_ws_idx").on(t.workspaceId, t.createdAt),
  ]
);

export const leadMagnets = pgTable(
  "lead_magnets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    campaignType: text("campaign_type").notNull().default("lead_magnet"), // lead_magnet | giveaway
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    rewardLabel: text("reward_label").notNull(),
    deliveryUrl: text("delivery_url"),
    coverImageUrl: text("cover_image_url"),
    customThankYouMessage: text("custom_thank_you_message"),
    successTitle: text("success_title"),
    successButtonText: text("success_button_text"),
    buttonText: text("button_text"),
    buttonColorHex: text("button_color_hex"),
    buttonTextColorHex: text("button_text_color_hex"),
    themeStyle: text("theme_style").notNull().default("light_cobalt"),
    customFieldsJson: jsonb("custom_fields_json")
      .$type<
        Array<{
          id: string;
          label: string;
          type: "text" | "number" | "link" | "single_select" | "yes_no";
          required: boolean;
          options?: string[];
        }>
      >()
      .notNull()
      .default([]),
    showOnStorefront: boolean("show_on_storefront").notNull().default(false),
    templateEnabled: boolean("template_enabled").notNull().default(false),
    templateCode: text("template_code"),
    templateUsageCount: integer("template_usage_count").notNull().default(0),
    automationHookChannel: text("automation_hook_channel"),
    requirePhone: boolean("require_phone").notNull().default(false),
    endsAt: timestamp("ends_at"),
    winnerEntryId: text("winner_entry_id"),
    status: text("status").notNull().default("active"), // draft | active | paused | ended
    entriesCount: integer("entries_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lead_magnets_ws_slug_idx").on(t.workspaceId, sql`lower(${t.slug})`),
    uniqueIndex("lead_magnets_template_code_idx").on(sql`upper(${t.templateCode})`),
    index("lead_magnets_ws_status_idx").on(t.workspaceId, t.status, t.createdAt),
  ]
);

export const leadMagnetEntries = pgTable(
  "lead_magnet_entries",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => leadMagnets.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    socialHandle: text("social_handle"),
    responsesJson: jsonb("responses_json").$type<Record<string, string>>().notNull().default({}),
    referralCode: text("referral_code"),
    referredByEntryId: text("referred_by_entry_id"),
    bonusEntries: integer("bonus_entries").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lead_magnet_entries_campaign_email_idx").on(t.campaignId, sql`lower(${t.email})`),
    index("lead_magnet_entries_ws_created_idx").on(t.workspaceId, t.createdAt),
  ]
);

export const scheduledPosts = pgTable(
  "scheduled_posts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    platform: text("platform").notNull().default("instagram"), // instagram | facebook | linkedin
    postFormat: text("post_format").notNull().default("post"), // post | reel | carousel | story
    caption: text("caption").notNull(),
    mediaUrl: text("media_url"),
    firstComment: text("first_comment"),
    hashtags: text("hashtags"),
    linkedFlowId: text("linked_flow_id"),
    linkedLeadMagnetId: text("linked_lead_magnet_id"),
    scheduledFor: timestamp("scheduled_for"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    status: text("status").notNull().default("draft"), // draft | scheduled | published | failed
    publishedAt: timestamp("published_at"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("scheduled_posts_ws_status_idx").on(t.workspaceId, t.status, t.scheduledFor)]
);

export const communities = pgTable(
  "communities",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: text("product_id"),
    platform: text("platform").notNull().default("telegram"), // telegram | discord
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    handleOrGuildId: text("handle_or_guild_id").notNull(),
    inviteUrl: text("invite_url").notNull(),
    plansJson: jsonb("plans_json")
      .$type<
        Array<{
          id: string;
          label: string;
          intervalUnit: "days" | "months" | "lifetime";
          intervalCount: number;
          priceMinor: number;
          compareAtMinor?: number | null;
          currency: "INR" | "USD";
          roleName?: string;
          active: boolean;
        }>
      >()
      .notNull()
      .default([]),
    status: text("status").notNull().default("active"), // active | paused
    membersCount: integer("members_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("communities_ws_status_idx").on(t.workspaceId, t.status, t.createdAt)]
);

export const communityMemberships = pgTable(
  "community_memberships",
  {
    id: text("id").primaryKey(),
    communityId: text("community_id")
      .notNull()
      .references(() => communities.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    orderId: text("order_id"),
    planId: text("plan_id").notNull(),
    planLabel: text("plan_label").notNull(),
    memberName: text("member_name").notNull(),
    memberEmail: text("member_email").notNull(),
    memberPhone: text("member_phone"),
    platformHandle: text("platform_handle"),
    inviteToken: text("invite_token").notNull(),
    status: text("status").notNull().default("active"), // active | expired | revoked
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("community_memberships_ws_comm_idx").on(t.workspaceId, t.communityId, t.status),
    index("community_memberships_order_idx").on(t.orderId),
  ]
);

export const coupons = pgTable(
  "coupons",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    description: text("description").notNull().default(""),
    discountType: text("discount_type").notNull().default("percent"), // percent | fixed_minor
    discountValue: integer("discount_value").notNull(), // 1..100 for percent | minor units for fixed_minor
    currency: text("currency").notNull().default("INR"),
    minOrderMinor: integer("min_order_minor").notNull().default(0),
    maxRedemptions: integer("max_redemptions"),
    redeemedCount: integer("redeemed_count").notNull().default(0),
    appliesToProductId: text("applies_to_product_id"),
    expiresAt: timestamp("expires_at"),
    status: text("status").notNull().default("active"), // active | paused
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("coupons_ws_code_idx").on(t.workspaceId, sql`upper(${t.code})`),
    index("coupons_ws_status_idx").on(t.workspaceId, t.status, t.createdAt),
  ]
);

export const broadcasts = pgTable(
  "broadcasts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    segment: text("segment").notNull().default("all"), // all | buyers | leads_only | community_members | repeat_buyers
    channel: text("channel").notNull().default("email"), // email | whatsapp_copy | telegram_copy
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    ctaLabel: text("cta_label"),
    ctaUrl: text("cta_url"),
    attachedCouponCode: text("attached_coupon_code"),
    recipientCount: integer("recipient_count").notNull().default(0),
    deliveredCount: integer("delivered_count").notNull().default(0),
    status: text("status").notNull().default("sent"), // sent | partial | prepared
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("broadcasts_ws_created_idx").on(t.workspaceId, t.createdAt)]
);
