import { describe, expect, it } from "vitest";
import {
  TAPFLOW_BRAND,
  TAPFLOW_COLORS,
  TAPFLOW_MARK_PATHS,
  TAPFLOW_MARK_VIEWBOX,
  renderEmailBrandHeaderHtml,
  renderTapFlowBadgeSvgString,
  resolveBrandAttribution,
} from "@/lib/brand-identity";

describe("TapFlow Brand Identity & Adaptive Attribution", () => {
  it("defines official TapFlow wordmark, Stitch cobalt/ice color tokens, and twin-chevron SVG geometry", () => {
    expect(TAPFLOW_BRAND.name).toBe("TapFlow");
    expect(TAPFLOW_BRAND.domain).toBe("tapflow.bio");
    expect(TAPFLOW_COLORS.cobaltDeep).toBe("#001389");
    expect(TAPFLOW_COLORS.cobaltPrimary).toBe("#0052FF");
    expect(TAPFLOW_COLORS.iceTint).toBe("#CDDFFF");
    expect(TAPFLOW_COLORS.iceLight).toBe("#E8F0FF");
    expect(TAPFLOW_MARK_VIEWBOX).toBe("0 0 100 100");
    expect(TAPFLOW_MARK_PATHS).toHaveLength(2);
    expect(TAPFLOW_MARK_PATHS[0]).toContain("M 56.47 43.49");
    expect(TAPFLOW_MARK_PATHS[1]).toContain("M 43.6 56.46");
  });

  it("renders a sanitized nested SVG badge lockup string for Story cards and SVG exports", () => {
    const clean = renderTapFlowBadgeSvgString({
      x: 128,
      y: 1680,
      size: 40,
      bgHex: "#001389",
      glyphHex: "#E8F0FF",
    });

    expect(clean).toContain("<svg");
    expect(clean).toContain('x="128"');
    expect(clean).toContain('y="1680"');
    expect(clean).toContain('fill="#001389"');
    expect(clean).toContain('fill="#E8F0FF"');
    expect(clean).toContain(TAPFLOW_MARK_PATHS[0]);
    expect(clean).toContain(TAPFLOW_MARK_PATHS[1]);

    const unsafe = renderTapFlowBadgeSvgString({
      x: 0,
      y: 0,
      size: 24,
      bgHex: `red" onclick="alert(1)`,
      glyphHex: `<script>`,
    });
    expect(unsafe).not.toContain("onclick=");
    expect(unsafe).not.toContain("<script>");
    expect(unsafe).toContain(`fill="${TAPFLOW_COLORS.cobaltDeep}"`);
    expect(unsafe).toContain(`fill="${TAPFLOW_COLORS.iceLight}"`);
  });

  it("renders XML/HTML-safe transactional email header lockup for Milestone 2 receipts", () => {
    const html = renderEmailBrandHeaderHtml({
      subtitle: `Receipt <for> "Order #101" & 'Rohan'`,
    });

    expect(html).toContain("TapFlow");
    expect(html).toContain(TAPFLOW_COLORS.cobaltDeep);
    expect(html).not.toContain("<for>");
    expect(html).toContain("&lt;for&gt;");
    expect(html).toContain("&quot;Order #101&quot;");
    expect(html).toContain("&amp;");
  });

  it("enforces adaptive co-branding: free keeps TapFlow badge visible while Pro and Agency allow white-label toggle", () => {
    expect(resolveBrandAttribution({ planTier: "free", hideBrandBadge: false })).toEqual({
      showBadge: true,
      canHideBadge: false,
    });
    expect(resolveBrandAttribution({ planTier: "free", hideBrandBadge: true })).toEqual({
      showBadge: true,
      canHideBadge: false,
    });
    expect(resolveBrandAttribution({ planTier: "pro", hideBrandBadge: false })).toEqual({
      showBadge: true,
      canHideBadge: true,
    });
    expect(resolveBrandAttribution({ planTier: "pro", hideBrandBadge: true })).toEqual({
      showBadge: false,
      canHideBadge: true,
    });
    expect(resolveBrandAttribution({ planTier: "agency", hideBrandBadge: true })).toEqual({
      showBadge: false,
      canHideBadge: true,
    });
  });
});
