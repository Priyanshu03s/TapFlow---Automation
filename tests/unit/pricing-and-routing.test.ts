import { describe, it, expect } from "vitest";
import {
  ANNUAL_DISCOUNT_RATE,
  PRICING_PLANS,
  computeFeeComparison,
  computePlanPricing,
  formatMinorCurrency,
  formatWholeCurrency,
} from "@/lib/pricing";
import {
  buildClaimHandleHref,
  parseStorefrontHandleParam,
  validateClaimHandle,
} from "@/lib/handle-routing";

describe("Pricing Math & Currency Formatting", () => {
  it("applies consistent 20% annual discount across INR and USD plans", () => {
    expect(ANNUAL_DISCOUNT_RATE).toBe(0.2);

    const starter = PRICING_PLANS.find((p) => p.id === "starter")!;
    const pro = PRICING_PLANS.find((p) => p.id === "pro")!;
    const agency = PRICING_PLANS.find((p) => p.id === "agency")!;

    expect(computePlanPricing(starter.monthlyPrice.INR, "annual")).toEqual({
      monthlyEquivalent: 0,
      billedTotal: 0,
      annualSavings: 0,
      discountPercent: 0,
    });

    const proInrAnnual = computePlanPricing(pro.monthlyPrice.INR, "annual");
    expect(pro.monthlyPrice.INR).toBe(699);
    expect(proInrAnnual.monthlyEquivalent).toBe(559);
    expect(proInrAnnual.billedTotal).toBe(559 * 12);
    expect(proInrAnnual.annualSavings).toBe((699 - 559) * 12);
    expect(proInrAnnual.discountPercent).toBe(20);

    const proUsdAnnual = computePlanPricing(pro.monthlyPrice.USD, "annual");
    expect(pro.monthlyPrice.USD).toBe(24);
    expect(proUsdAnnual.monthlyEquivalent).toBe(19);
    expect(proUsdAnnual.billedTotal).toBe(19 * 12);
    expect(proUsdAnnual.annualSavings).toBe((24 - 19) * 12);

    const agencyInrAnnual = computePlanPricing(agency.monthlyPrice.INR, "annual");
    expect(agency.monthlyPrice.INR).toBe(1999);
    expect(agencyInrAnnual.monthlyEquivalent).toBe(1599);
    expect(agencyInrAnnual.billedTotal).toBe(1599 * 12);

    const agencyUsdAnnual = computePlanPricing(agency.monthlyPrice.USD, "annual");
    expect(agency.monthlyPrice.USD).toBe(69);
    expect(agencyUsdAnnual.monthlyEquivalent).toBe(55);
    expect(agencyUsdAnnual.billedTotal).toBe(55 * 12);
  });

  it("computes 0% platform fee comparison and net monthly/annual savings consistently", () => {
    const result = computeFeeComparison({
      monthlyGmv: 100000,
      currency: "INR",
      billing: "annual",
      competitorCommissionPct: 7,
      planId: "pro",
    });

    expect(result.tapflowPlatformFee).toBe(0);
    expect(result.tapflowSubscription).toBe(559);
    expect(result.tapflowTotal).toBe(559);
    expect(result.competitorFee).toBe(7000);
    expect(result.monthlySavings).toBe(7000 - 559);
    expect(result.annualSavings).toBe((7000 - 559) * 12);
  });

  it("formats whole and minor-unit INR/USD prices cleanly", () => {
    expect(formatWholeCurrency(1999, "INR")).toBe("₹1,999");
    expect(formatWholeCurrency(100000, "INR")).toBe("₹1,00,000");
    expect(formatWholeCurrency(24, "USD")).toBe("$24");

    expect(formatMinorCurrency(0, "INR")).toBe("Free");
    expect(formatMinorCurrency(49900, "INR")).toBe("₹499");
    expect(formatMinorCurrency(49950, "INR")).toBe("₹499.50");
    expect(formatMinorCurrency(1200, "USD")).toBe("$12");
    expect(formatMinorCurrency(1250, "USD")).toBe("$12.50");
  });
});

describe("@handle Route Parsing & Claim Validation", () => {
  it("enforces @ prefix, decodes percent-encoded params, and rejects reserved or malformed inputs", () => {
    expect(parseStorefrontHandleParam("@ananya")).toBe("@ananya");
    expect(parseStorefrontHandleParam("%40ananya")).toBe("@ananya");
    expect(parseStorefrontHandleParam("%40Ananya_Dev")).toBe("@Ananya_Dev");

    expect(parseStorefrontHandleParam("ananya")).toBeNull();
    expect(parseStorefrontHandleParam("@@ananya")).toBeNull();
    expect(parseStorefrontHandleParam("%40%40ananya")).toBeNull();
    expect(parseStorefrontHandleParam("%E0%A4%A")).toBeNull();
    expect(parseStorefrontHandleParam("@pricing")).toBeNull();
    expect(parseStorefrontHandleParam("%40api")).toBeNull();
    expect(parseStorefrontHandleParam("@a")).toBeNull();
  });

  it("validates claim inputs and builds clean /signup?handle= links", () => {
    expect(validateClaimHandle(" @Rohan_Fit ")).toEqual({
      ok: true,
      normalized: "rohan_fit",
    });
    expect(buildClaimHandleHref(" @Rohan_Fit ")).toBe("/signup?handle=rohan_fit");
    expect(buildClaimHandleHref("")).toBe("/signup");

    const reserved = validateClaimHandle("pricing");
    expect(reserved.ok).toBe(false);

    const tooShort = validateClaimHandle("x");
    expect(tooShort.ok).toBe(false);
  });
});
