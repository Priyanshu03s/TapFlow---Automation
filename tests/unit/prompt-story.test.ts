import { describe, it, expect } from "vitest";
import {
  buildStarterStoreDraft,
  buildEnhancedStoreDraft,
  type StarterCopyEnhancer,
} from "@/modules/storefront/prompt-to-store";
import { renderStoryOfferSvg } from "@/modules/storefront/story-card";
import { TAPFLOW_MARK_PATHS } from "@/lib/brand-identity";

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe("Prompt-to-Store & Story Promo Card", () => {
  it("builds deterministic starter offers and matching DM keyword in INR or USD without requiring paid LLM keys", () => {
    const draft = buildStarterStoreDraft({
      niche: "fitness coach",
      creatorName: "Rohan",
      currency: "INR",
    });

    expect(draft.niche).toBe("fitness");
    expect(draft.offers).toHaveLength(3);
    expect(
      draft.offers.every(
        (o) => o.currency === "INR" && Number.isInteger(o.priceMinor) && o.priceMinor > 0
      )
    ).toBe(true);
    expect(draft.starterFlow.keyword.length).toBeGreaterThan(2);
    expect(EMOJI_REGEX.test(JSON.stringify(draft))).toBe(false);

    const usdDraft = buildStarterStoreDraft({
      niche: "tech indie hacker",
      creatorName: "Maya",
      currency: "USD",
    });
    expect(usdDraft.niche).toBe("tech");
    expect(usdDraft.offers).toHaveLength(3);
    expect(
      usdDraft.offers.every(
        (o) => o.currency === "USD" && Number.isInteger(o.priceMinor) && o.priceMinor > 0
      )
    ).toBe(true);

    const financeDraft = buildStarterStoreDraft({
      niche: "personal finance",
      creatorName: "Aarav",
      currency: "INR",
    });
    expect(financeDraft.niche).toBe("finance");
    expect(financeDraft.offers).toHaveLength(3);

    const financialCoachDraft = buildStarterStoreDraft({
      niche: "financial coach",
      creatorName: "Meera",
      currency: "INR",
    });
    expect(financialCoachDraft.niche).toBe("finance");

    const fintechDraft = buildStarterStoreDraft({
      niche: "fintech builder",
      creatorName: "Kabir",
      currency: "USD",
    });
    expect(fintechDraft.niche).toBe("finance");

    const fallbackDraft = buildStarterStoreDraft({
      niche: "pottery studio",
      creatorName: "Ira",
      currency: "USD",
    });
    expect(fallbackDraft.niche).toBe("creator");
    expect(fallbackDraft.offers).toHaveLength(3);
  });

  it("supports an optional BYO LLM enhancer seam while staying deterministic when omitted", async () => {
    const base = await buildEnhancedStoreDraft({
      niche: "fitness coach",
      creatorName: "Rohan",
      currency: "INR",
    });
    expect(base.offers).toHaveLength(3);

    const customEnhancer: StarterCopyEnhancer = {
      enhance: (draft) => ({
        ...draft,
        headline: "Custom Strength Systems by Rohan",
      }),
    };
    const enhanced = await buildEnhancedStoreDraft(
      { niche: "fitness coach", creatorName: "Rohan", currency: "INR" },
      customEnhancer
    );
    expect(enhanced.headline).toBe("Custom Strength Systems by Rohan");
  });

  it("escapes user-controlled XML entities inside generated Story SVG cards", () => {
    const svg = renderStoryOfferSvg({
      brandHandle: "@rohan",
      title: `Meal <Guide> & "Checklist"`,
      priceFormatted: "₹499",
    });

    expect(svg).toContain("<svg");
    expect(svg).toContain('width="1080"');
    expect(svg).toContain('height="1920"');
    expect(svg).not.toContain("<Guide>");
    expect(svg).toContain("&lt;Guide&gt;");
    expect(svg).toContain("&amp;");
    expect(svg).toContain("&quot;Checklist&quot;");
    expect(svg).toContain("@rohan");
    expect(svg).toContain("tapflow.bio/@rohan");
    expect(svg).toContain("₹499");
    expect(svg).toContain("TapFlow · 0% Platform Fee");
    expect(svg).toContain(TAPFLOW_MARK_PATHS[0]);
    expect(EMOJI_REGEX.test(svg)).toBe(false);
  });

  it("escapes XML entities across handle, price, and sanitizes unsafe accentHex values", () => {
    const svg = renderStoryOfferSvg({
      brandHandle: `rohan's<tag>`,
      title: "1:1 Audit",
      priceFormatted: `<script>"alert"</script> & '0'`,
      accentHex: `red" onclick="alert(1)`,
    });

    expect(svg).not.toContain("<tag>");
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("onclick=");
    expect(svg).toContain("rohan&apos;s&lt;tag&gt;");
    expect(svg).toContain("&lt;script&gt;&quot;alert&quot;&lt;/script&gt; &amp; &apos;0&apos;");
  });

  it("clips overflowing line 3, wraps single >22-char words, and truncates long brand handles cleanly", () => {
    const extractTitleLines = (svg: string) =>
      Array.from(svg.matchAll(/font-size="72"[^>]*>([^<]+)<\/text>/g)).map((m) => m[1]);

    const longSentenceSvg = renderStoryOfferSvg({
      brandHandle: "@averylongcreatorhandlethatexceedsthirtychars",
      title: "Complete Digital Creator Business Launch System and Weekly Growth Playbook 2026",
      priceFormatted: "₹1,999",
    });

    const sentenceLines = extractTitleLines(longSentenceSvg);
    expect(sentenceLines).toHaveLength(3);
    for (const line of sentenceLines) {
      expect(line.length).toBeLessThanOrEqual(22);
    }
    expect(sentenceLines[2]?.endsWith("...")).toBe(true);

    const handleMatch = longSentenceSvg.match(/font-size="28"[^>]*>([^<]+)<\/text>/);
    const renderedHandle = handleMatch?.[1] ?? "";
    expect(renderedHandle.startsWith("@")).toBe(true);
    expect(renderedHandle.length).toBeLessThanOrEqual(30);
    expect(renderedHandle.endsWith("...")).toBe(true);
    expect(longSentenceSvg).toContain(`tapflow.bio/${renderedHandle}`);

    const longWordSvg = renderStoryOfferSvg({
      brandHandle: "creator",
      title: "Supercalifragilisticexpialidocious",
      priceFormatted: "Free",
    });
    const longWordLines = extractTitleLines(longWordSvg);
    expect(longWordLines.length).toBeLessThanOrEqual(3);
    expect(longWordLines.length).toBeGreaterThanOrEqual(2);
    for (const line of longWordLines) {
      expect(line.length).toBeLessThanOrEqual(22);
    }

    const hugeWordSvg = renderStoryOfferSvg({
      brandHandle: "creator",
      title: "A".repeat(80),
      priceFormatted: "$19",
    });
    const hugeWordLines = extractTitleLines(hugeWordSvg);
    expect(hugeWordLines).toHaveLength(3);
    for (const line of hugeWordLines) {
      expect(line.length).toBeLessThanOrEqual(22);
    }
    expect(hugeWordLines[2]?.endsWith("...")).toBe(true);
  });
});
