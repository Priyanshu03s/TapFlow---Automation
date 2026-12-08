import { describe, it, expect } from "vitest";
import { UserFacingError } from "@/lib/errors";
import {
  createSecretOfferToken,
  verifySecretOfferToken,
  resolveOfferPrice,
  computeGstBreakdown,
  type PriceableOffer,
} from "@/modules/commerce/pricing-tax";

describe("DM secret offer tokens", () => {
  const secret = "tapflow_test_secret_32_bytes_minimum_xx";

  it("creates dm1.<base64url>.<sigHex> tokens and verifies valid unexpired payloads", () => {
    const expiresAtEpoch = Math.floor(Date.now() / 1000) + 300;
    const token = createSecretOfferToken(
      {
        productId: "prod_1",
        offerMinor: 49900,
        currency: "INR",
        expiresAtEpoch,
      },
      secret
    );

    const parts = token.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("dm1");
    expect(parts[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[2]).toMatch(/^[0-9a-f]{64}$/);

    expect(verifySecretOfferToken(token, secret)).toEqual({
      productId: "prod_1",
      offerMinor: 49900,
      currency: "INR",
      expiresAtEpoch,
    });

    const zeroOffer = createSecretOfferToken(
      { productId: "prod_free", offerMinor: 0, currency: "USD", expiresAtEpoch },
      secret
    );
    expect(verifySecretOfferToken(zeroOffer, secret)?.offerMinor).toBe(0);
  });

  it("returns null for expired, tampered, wrong-secret, or malformed tokens", () => {
    const future = Math.floor(Date.now() / 1000) + 300;
    const valid = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: future },
      secret
    );

    const expired = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: 1000 },
      secret
    );
    expect(verifySecretOfferToken(expired, secret)).toBeNull();

    const nowBoundary = Math.floor(Date.now() / 1000);
    const exactBoundary = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: nowBoundary },
      secret
    );
    expect(verifySecretOfferToken(exactBoundary, secret)).toBeNull();

    const tamperedSig = valid.slice(0, -1) + (valid.endsWith("0") ? "1" : "0");
    expect(verifySecretOfferToken(tamperedSig, secret)).toBeNull();

    const parts = valid.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ productId: "prod_1", offerMinor: 100, currency: "INR", expiresAtEpoch: future })
    ).toString("base64url");
    expect(verifySecretOfferToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`, secret)).toBeNull();

    expect(verifySecretOfferToken(valid, "different_secret_32_bytes_minimum_xx")).toBeNull();
    expect(verifySecretOfferToken(valid, "   ")).toBeNull();
    expect(verifySecretOfferToken("", secret)).toBeNull();
    expect(verifySecretOfferToken("dm2.abc.def", secret)).toBeNull();
    expect(verifySecretOfferToken("dm1.not_json", secret)).toBeNull();
    expect(verifySecretOfferToken(`${valid} `, secret)).toBeNull();
  });

  it("rejects invalid inputs when creating secret offer tokens", () => {
    const future = Math.floor(Date.now() / 1000) + 300;

    expect(() =>
      createSecretOfferToken(
        { productId: "prod_1", offerMinor: -1, currency: "INR", expiresAtEpoch: future },
        secret
      )
    ).toThrow();

    expect(() =>
      createSecretOfferToken(
        { productId: "prod_1", offerMinor: 499.5, currency: "INR", expiresAtEpoch: future },
        secret
      )
    ).toThrow();

    expect(() =>
      createSecretOfferToken(
        {
          productId: "prod_1",
          offerMinor: 49900,
          currency: "EUR" as "INR",
          expiresAtEpoch: future,
        },
        secret
      )
    ).toThrow();

    expect(() =>
      createSecretOfferToken(
        { productId: "   ", offerMinor: 49900, currency: "INR", expiresAtEpoch: future },
        secret
      )
    ).toThrow();

    expect(() =>
      createSecretOfferToken(
        { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: future },
        "   \t  "
      )
    ).toThrow();
  });
});

describe("Server price resolution precedence, PWYW & order bump", () => {
  const secret = "tapflow_test_secret_32_bytes_minimum_xx";
  const baseProduct: PriceableOffer = {
    id: "prod_1",
    priceMinor: 99900,
    currency: "INR",
    geoPppUsdMinor: 1900,
    pwywMinMinor: null,
    taxRateBps: 1800,
  };

  it("enforces DM Secret > Geo-PPP > Base precedence and falls back on expired/tampered/wrong-product tokens", () => {
    const future = Math.floor(Date.now() / 1000) + 600;
    const validToken = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: future },
      secret
    );

    const secretQuote = resolveOfferPrice({
      product: baseProduct,
      countryCode: "US",
      secretToken: validToken,
      secret,
    });
    expect(secretQuote).toEqual({
      unitMinor: 49900,
      bumpMinor: 0,
      grossMinor: 49900,
      currency: "INR",
      priceSource: "dm_secret",
    });

    const expiredToken = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 1000, currency: "INR", expiresAtEpoch: 1000 },
      secret
    );
    expect(
      resolveOfferPrice({
        product: baseProduct,
        countryCode: "US",
        secretToken: expiredToken,
        secret,
      })
    ).toEqual({
      unitMinor: 1900,
      bumpMinor: 0,
      grossMinor: 1900,
      currency: "USD",
      priceSource: "geo_ppp",
    });

    const tamperedToken = validToken.slice(0, -1) + (validToken.endsWith("0") ? "1" : "0");
    expect(
      resolveOfferPrice({
        product: baseProduct,
        countryCode: " gb ",
        secretToken: tamperedToken,
        secret,
      })
    ).toEqual({
      unitMinor: 1900,
      bumpMinor: 0,
      grossMinor: 1900,
      currency: "USD",
      priceSource: "geo_ppp",
    });

    const wrongProductToken = createSecretOfferToken(
      { productId: "prod_other", offerMinor: 1000, currency: "INR", expiresAtEpoch: future },
      secret
    );
    expect(
      resolveOfferPrice({
        product: baseProduct,
        countryCode: " in ",
        secretToken: wrongProductToken,
        secret,
      })
    ).toEqual({
      unitMinor: 99900,
      bumpMinor: 0,
      grossMinor: 99900,
      currency: "INR",
      priceSource: "base",
    });

    expect(
      resolveOfferPrice({
        product: { ...baseProduct, geoPppUsdMinor: null },
        countryCode: "US",
        secret,
      })
    ).toEqual({
      unitMinor: 99900,
      bumpMinor: 0,
      grossMinor: 99900,
      currency: "INR",
      priceSource: "base",
    });

    expect(
      resolveOfferPrice({
        product: baseProduct,
        countryCode: "   ",
        secret,
      }).priceSource
    ).toBe("base");
  });

  it("enforces PWYW minimum floor, accepts valid higher PWYW prices, and ignores pwywCustomMinor on non-PWYW products", () => {
    const pwywProduct: PriceableOffer = {
      ...baseProduct,
      priceMinor: 50000,
      pwywMinMinor: 29900,
    };

    expect(() =>
      resolveOfferPrice({
        product: pwywProduct,
        pwywCustomMinor: 10000,
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: pwywProduct,
        pwywCustomMinor: 10000,
        secret,
      })
    ).toThrow(/minimum/i);

    const exactMin = resolveOfferPrice({
      product: pwywProduct,
      pwywCustomMinor: 29900,
      secret,
    });
    expect(exactMin).toEqual({
      unitMinor: 29900,
      bumpMinor: 0,
      grossMinor: 29900,
      currency: "INR",
      priceSource: "pwyw",
    });

    const higherPwyw = resolveOfferPrice({
      product: pwywProduct,
      pwywCustomMinor: 75000,
      secret,
    });
    expect(higherPwyw).toEqual({
      unitMinor: 75000,
      bumpMinor: 0,
      grossMinor: 75000,
      currency: "INR",
      priceSource: "pwyw",
    });

    const nonPwywIgnored = resolveOfferPrice({
      product: baseProduct,
      pwywCustomMinor: 100,
      secret,
    });
    expect(nonPwywIgnored).toEqual({
      unitMinor: 99900,
      bumpMinor: 0,
      grossMinor: 99900,
      currency: "INR",
      priceSource: "base",
    });

    const usdSecretToken = createSecretOfferToken(
      {
        productId: pwywProduct.id,
        offerMinor: 1000,
        currency: "USD",
        expiresAtEpoch: Math.floor(Date.now() / 1000) + 600,
      },
      secret
    );
    const secretWinsOverPwyw = resolveOfferPrice({
      product: pwywProduct,
      countryCode: "US",
      secretToken: usdSecretToken,
      pwywCustomMinor: 35000,
      secret,
    });
    expect(secretWinsOverPwyw).toEqual({
      unitMinor: 1000,
      bumpMinor: 0,
      grossMinor: 1000,
      currency: "USD",
      priceSource: "dm_secret",
    });

    const pwywChargesProductCurrencyNotGeoPpp = resolveOfferPrice({
      product: pwywProduct,
      countryCode: "US",
      pwywCustomMinor: 35000,
      secret,
    });
    expect(pwywChargesProductCurrencyNotGeoPpp).toEqual({
      unitMinor: 35000,
      bumpMinor: 0,
      grossMinor: 35000,
      currency: "INR",
      priceSource: "pwyw",
    });

    expect(() =>
      resolveOfferPrice({
        product: pwywProduct,
        pwywCustomMinor: 100_000_001,
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: pwywProduct,
        pwywCustomMinor: 30000.5,
        secret,
      })
    ).toThrow(UserFacingError);
  });

  it("computes integer 1-click order bump discounts, validates configured bumpProductId, and rejects non-convertible currencies", () => {
    const mainWithBump: PriceableOffer = {
      id: "prod_main",
      priceMinor: 100000,
      currency: "INR",
      geoPppUsdMinor: 2500,
      bumpProductId: "prod_bump",
      bumpDiscountBps: 5000,
    };
    const bumpProduct: PriceableOffer = {
      id: "prod_bump",
      priceMinor: 20000,
      currency: "INR",
      geoPppUsdMinor: 800,
    };

    const inrWithBump = resolveOfferPrice({
      product: mainWithBump,
      bumpProduct,
      includeBump: true,
      secret,
    });
    expect(inrWithBump).toEqual({
      unitMinor: 100000,
      bumpMinor: 10000,
      grossMinor: 110000,
      currency: "INR",
      priceSource: "base",
    });

    const withoutBump = resolveOfferPrice({
      product: mainWithBump,
      bumpProduct,
      includeBump: false,
      secret,
    });
    expect(withoutBump).toEqual({
      unitMinor: 100000,
      bumpMinor: 0,
      grossMinor: 100000,
      currency: "INR",
      priceSource: "base",
    });

    const oddDiscount = resolveOfferPrice({
      product: { ...mainWithBump, bumpDiscountBps: 3333 },
      bumpProduct: { id: "prod_bump", priceMinor: 999, currency: "INR" },
      includeBump: true,
      secret,
    });
    expect(oddDiscount.bumpMinor).toBe(667);
    expect(oddDiscount.grossMinor).toBe(100667);

    const globalGeoBump = resolveOfferPrice({
      product: mainWithBump,
      bumpProduct,
      includeBump: true,
      countryCode: "US",
      secret,
    });
    expect(globalGeoBump).toEqual({
      unitMinor: 2500,
      bumpMinor: 400,
      grossMinor: 2900,
      currency: "USD",
      priceSource: "geo_ppp",
    });

    expect(() =>
      resolveOfferPrice({
        product: mainWithBump,
        bumpProduct: { id: "prod_wrong", priceMinor: 20000, currency: "INR" },
        includeBump: true,
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: mainWithBump,
        bumpProduct: { id: "prod_bump", priceMinor: 20000, currency: "INR", geoPppUsdMinor: null },
        includeBump: true,
        countryCode: "US",
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: { ...mainWithBump, bumpProductId: null },
        bumpProduct,
        includeBump: true,
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: { ...mainWithBump, bumpProductId: undefined },
        bumpProduct,
        includeBump: true,
        secret,
      })
    ).toThrow(UserFacingError);

    expect(() =>
      resolveOfferPrice({
        product: { ...mainWithBump, bumpProductId: null },
        includeBump: true,
        secret,
      })
    ).toThrow(UserFacingError);
  });
});

describe("GST breakdown calculation", () => {
  it("computes exempt supply when taxRateBps is 0", () => {
    expect(
      computeGstBreakdown({
        grossInclusiveMinor: 49900,
        taxRateBps: 0,
        sellerStateCode: "HR",
        buyerStateCode: "HR",
      })
    ).toEqual({
      taxableMinor: 49900,
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: 0,
      taxMinor: 0,
      taxRateBps: 0,
      supplyType: "exempt",
    });
  });

  it("computes intra-state CGST+SGST and inter-state IGST in exact minor units", () => {
    const intra = computeGstBreakdown({
      grossInclusiveMinor: 118000,
      taxRateBps: 1800,
      sellerStateCode: "HR",
      buyerStateCode: "HR",
    });
    expect(intra).toEqual({
      taxableMinor: 100000,
      cgstMinor: 9000,
      sgstMinor: 9000,
      igstMinor: 0,
      taxMinor: 18000,
      taxRateBps: 1800,
      supplyType: "intra_state",
    });

    const intraCaseInsensitive = computeGstBreakdown({
      grossInclusiveMinor: 118000,
      taxRateBps: 1800,
      sellerStateCode: " hr ",
      buyerStateCode: "HR",
    });
    expect(intraCaseInsensitive.supplyType).toBe("intra_state");
    expect(intraCaseInsensitive.cgstMinor).toBe(9000);

    const inter = computeGstBreakdown({
      grossInclusiveMinor: 118000,
      taxRateBps: 1800,
      sellerStateCode: "HR",
      buyerStateCode: "MH",
    });
    expect(inter).toEqual({
      taxableMinor: 100000,
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: 18000,
      taxMinor: 18000,
      taxRateBps: 1800,
      supplyType: "inter_state",
    });

    const missingBuyerState = computeGstBreakdown({
      grossInclusiveMinor: 118000,
      taxRateBps: 1800,
      sellerStateCode: "HR",
      buyerStateCode: null,
    });
    expect(missingBuyerState.supplyType).toBe("inter_state");
    expect(missingBuyerState.igstMinor).toBe(18000);
  });

  it("preserves exact odd-paisa reconciliation invariant taxable + cgst + sgst + igst === grossInclusiveMinor", () => {
    // 10000 @ 1800 bps -> taxable = Math.round(10000 * 10000 / 11800) = 8475, taxMinor = 1525 -> 762 + 763
    const oddIntra = computeGstBreakdown({
      grossInclusiveMinor: 10000,
      taxRateBps: 1800,
      sellerStateCode: "KA",
      buyerStateCode: "KA",
    });
    expect(oddIntra.taxableMinor).toBe(8475);
    expect(oddIntra.taxMinor).toBe(1525);
    expect(oddIntra.cgstMinor).toBe(762);
    expect(oddIntra.sgstMinor).toBe(763);
    expect(oddIntra.igstMinor).toBe(0);
    expect(
      oddIntra.taxableMinor + oddIntra.cgstMinor + oddIntra.sgstMinor + oddIntra.igstMinor
    ).toBe(10000);

    const sampleGrossValues = [0, 1, 99, 101, 999, 1001, 49900, 123457];
    const sampleRates = [0, 500, 1200, 1800, 2800];

    for (const grossInclusiveMinor of sampleGrossValues) {
      for (const taxRateBps of sampleRates) {
        for (const buyerStateCode of ["KA", "MH", null]) {
          const result = computeGstBreakdown({
            grossInclusiveMinor,
            taxRateBps,
            sellerStateCode: "KA",
            buyerStateCode,
          });
          expect(
            result.taxableMinor + result.cgstMinor + result.sgstMinor + result.igstMinor
          ).toBe(grossInclusiveMinor);
          expect(result.cgstMinor + result.sgstMinor + result.igstMinor).toBe(result.taxMinor);
        }
      }
    }
  });

  it("rejects negative or non-integer amounts and out-of-range tax rates", () => {
    expect(() =>
      computeGstBreakdown({ grossInclusiveMinor: -1, taxRateBps: 1800 })
    ).toThrow();
    expect(() =>
      computeGstBreakdown({ grossInclusiveMinor: 100.5, taxRateBps: 1800 })
    ).toThrow();
    expect(() =>
      computeGstBreakdown({ grossInclusiveMinor: 10000, taxRateBps: -1 })
    ).toThrow();
    expect(() =>
      computeGstBreakdown({ grossInclusiveMinor: 10000, taxRateBps: 10001 })
    ).toThrow();
    expect(() =>
      computeGstBreakdown({ grossInclusiveMinor: 10000, taxRateBps: 18.5 })
    ).toThrow();
  });
});
