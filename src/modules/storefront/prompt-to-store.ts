import type { StorePresetId } from "./themes";

export type StoreCurrency = "INR" | "USD";
export type NicheKey = "fitness" | "tech" | "finance" | "creator";

export interface PromptToStoreInput {
  niche: string;
  creatorName: string;
  currency: StoreCurrency;
}

export interface StarterOfferDraft {
  slug: string;
  kind: "digital" | "booking_1on1" | "webinar" | "course" | "community" | "link";
  title: string;
  description: string;
  priceMinor: number;
  currency: StoreCurrency;
  sortOrder: number;
}

export interface StarterFlowDraft {
  name: string;
  channelScope: "whatsapp" | "instagram" | "omnichannel";
  keyword: string;
  fuzzyHinglish: boolean;
  replyMessage: string;
}

export interface StarterStoreDraft {
  niche: NicheKey;
  headline: string;
  bio: string;
  suggestedPreset: StorePresetId;
  offers: StarterOfferDraft[];
  starterFlow: StarterFlowDraft;
}

export interface StarterCopyEnhancer {
  enhance(
    draft: StarterStoreDraft,
    input: PromptToStoreInput
  ): Promise<StarterStoreDraft> | StarterStoreDraft;
}

interface NicheOfferTemplate {
  slug: string;
  kind: StarterOfferDraft["kind"];
  title: string;
  description: string;
  priceMinor: Record<StoreCurrency, number>;
}

interface NicheTemplate {
  suggestedPreset: StorePresetId;
  headline: (creatorName: string) => string;
  bio: (creatorName: string) => string;
  offers: [NicheOfferTemplate, NicheOfferTemplate, NicheOfferTemplate];
  flow: {
    name: string;
    channelScope: StarterFlowDraft["channelScope"];
    keyword: string;
    replyMessage: (creatorName: string) => string;
  };
}

const NICHE_MATCHERS: Array<{ key: NicheKey; pattern: RegExp }> = [
  { key: "tech", pattern: /\b(tech|code|coding|dev|developer|software|saas|ai|indie|design)\b/i },
  {
    key: "finance",
    pattern: /\bfinanc|\b(fintech|invest|investing|stock|stocks|tax|money|wealth|trading)\b/i,
  },
  { key: "fitness", pattern: /\b(fitness|gym|yoga|workout|nutrition|health|strength|coach)\b/i },
];

const NICHE_TEMPLATES: Record<NicheKey, NicheTemplate> = {
  fitness: {
    suggestedPreset: "studio_paper",
    headline: (name) => `Training and nutrition systems by ${name}`,
    bio: (name) => `${name} shares structured workout splits, meal templates, and 1:1 form reviews.`,
    offers: [
      {
        slug: "macro-meal-guide",
        kind: "digital",
        title: "7-Day High-Protein Meal Guide",
        description: "Calorie-indexed daily meal prep sheets and grocery checklist.",
        priceMinor: { INR: 49900, USD: 1200 },
      },
      {
        slug: "strength-8-week-program",
        kind: "course",
        title: "8-Week Strength Progression Plan",
        description: "Four-day split tracker with progressive overload targets.",
        priceMinor: { INR: 149900, USD: 2900 },
      },
      {
        slug: "form-audit-1on1",
        kind: "booking_1on1",
        title: "30-Min Training & Diet Audit",
        description: "Video review of your current routine and weekly calorie targets.",
        priceMinor: { INR: 199900, USD: 4500 },
      },
    ],
    flow: {
      name: "Send Meal Guide",
      channelScope: "instagram",
      keyword: "PLAN",
      replyMessage: (name) =>
        `Here is the 7-Day High-Protein Meal Guide from ${name}. Open the storefront link to download.`,
    },
  },
  tech: {
    suggestedPreset: "minimal_mono",
    headline: (name) => `Developer kits and teardowns by ${name}`,
    bio: (name) => `${name} publishes production starter templates, architecture notes, and code reviews.`,
    offers: [
      {
        slug: "starter-boilerplate-kit",
        kind: "digital",
        title: "Full-Stack Launch Checklist & Kit",
        description: "Deployment scripts, schema patterns, and environment setup templates.",
        priceMinor: { INR: 79900, USD: 1900 },
      },
      {
        slug: "system-design-workshop",
        kind: "webinar",
        title: "Live Production Architecture Workshop",
        description: "90-minute walkthrough covering caching, queues, and database indexing.",
        priceMinor: { INR: 129900, USD: 2900 },
      },
      {
        slug: "codebase-review-1on1",
        kind: "booking_1on1",
        title: "45-Min Architecture & Code Review",
        description: "Direct walkthrough of your repository with written follow-up notes.",
        priceMinor: { INR: 299900, USD: 6900 },
      },
    ],
    flow: {
      name: "Send Starter Kit",
      channelScope: "omnichannel",
      keyword: "STACK",
      replyMessage: (name) =>
        `Thanks for reaching out to ${name}. Use the storefront link below for the Launch Checklist & Kit.`,
    },
  },
  finance: {
    suggestedPreset: "sandstone_warm",
    headline: (name) => `Personal finance frameworks by ${name}`,
    bio: (name) => `${name} builds practical cashflow trackers, tax checklists, and portfolio reviews.`,
    offers: [
      {
        slug: "cashflow-budget-sheet",
        kind: "digital",
        title: "Monthly Cashflow & SIP Tracker",
        description: "Automated spreadsheet for expenses, emergency fund goals, and savings rate.",
        priceMinor: { INR: 49900, USD: 1500 },
      },
      {
        slug: "tax-filing-playbook",
        kind: "digital",
        title: "Annual Tax & Deduction Playbook",
        description: "Step-by-step documentation checklist for salaried and freelance income.",
        priceMinor: { INR: 99900, USD: 2400 },
      },
      {
        slug: "portfolio-check-1on1",
        kind: "booking_1on1",
        title: "30-Min Goal & Allocation Review",
        description: "Educational review of asset mix, liquidity buffers, and risk alignment.",
        priceMinor: { INR: 249900, USD: 5900 },
      },
    ],
    flow: {
      name: "Send Cashflow Sheet",
      channelScope: "whatsapp",
      keyword: "BUDGET",
      replyMessage: (name) =>
        `Here is the Monthly Cashflow & SIP Tracker from ${name}. Tap the link to access your copy.`,
    },
  },
  creator: {
    suggestedPreset: "studio_paper",
    headline: (name) => `Digital guides and sessions by ${name}`,
    bio: (name) => `${name} curates practical templates, recorded workshops, and 1:1 advisory calls.`,
    offers: [
      {
        slug: "creator-starter-guide",
        kind: "digital",
        title: "Practical Workflow & Template Pack",
        description: "Editable Notion and PDF reference sheets ready to apply right away.",
        priceMinor: { INR: 39900, USD: 1200 },
      },
      {
        slug: "live-qa-session",
        kind: "webinar",
        title: "60-Min Live Breakdown Session",
        description: "Focused live walkthrough with replay access and resource links.",
        priceMinor: { INR: 99900, USD: 2500 },
      },
      {
        slug: "feedback-call-1on1",
        kind: "booking_1on1",
        title: "30-Min 1:1 Feedback Call",
        description: "Private session tailored to your next milestone and action plan.",
        priceMinor: { INR: 199900, USD: 4900 },
      },
    ],
    flow: {
      name: "Send Starter Guide",
      channelScope: "omnichannel",
      keyword: "GUIDE",
      replyMessage: (name) =>
        `Thanks for messaging ${name}. Open the storefront link below to grab the Workflow & Template Pack.`,
    },
  },
};

function resolveNicheKey(rawNiche: string): NicheKey {
  const normalized = rawNiche.trim();
  for (const matcher of NICHE_MATCHERS) {
    if (matcher.pattern.test(normalized)) {
      return matcher.key;
    }
  }
  return "creator";
}

function normalizeCreatorName(rawName: string): string {
  const trimmed = rawName.trim();
  return trimmed.length > 0 ? trimmed : "Creator";
}

/**
 * Generates a deterministic, zero-key starter storefront (3 integer-minor-unit offers + 1 AutoDM flow)
 * from a creator's niche, name, and currency.
 */
export function buildStarterStoreDraft(input: PromptToStoreInput): StarterStoreDraft {
  const niche = resolveNicheKey(input.niche);
  const creatorName = normalizeCreatorName(input.creatorName);
  const template = NICHE_TEMPLATES[niche];

  return {
    niche,
    headline: template.headline(creatorName),
    bio: template.bio(creatorName),
    suggestedPreset: template.suggestedPreset,
    offers: template.offers.map((offer, index) => ({
      slug: offer.slug,
      kind: offer.kind,
      title: offer.title,
      description: offer.description,
      priceMinor: offer.priceMinor[input.currency],
      currency: input.currency,
      sortOrder: index,
    })),
    starterFlow: {
      name: template.flow.name,
      channelScope: template.flow.channelScope,
      keyword: template.flow.keyword,
      fuzzyHinglish: true,
      replyMessage: template.flow.replyMessage(creatorName),
    },
  };
}

/**
 * Optional BYO LLM copy enhancement seam wrapping `buildStarterStoreDraft`.
 * Falls back cleanly to the deterministic draft when no enhancer is supplied.
 */
export async function buildEnhancedStoreDraft(
  input: PromptToStoreInput,
  enhancer?: StarterCopyEnhancer
): Promise<StarterStoreDraft> {
  const deterministic = buildStarterStoreDraft(input);
  if (!enhancer) {
    return deterministic;
  }
  return await enhancer.enhance(deterministic, input);
}
