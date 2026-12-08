import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("HTTP Security Headers (next.config.ts)", () => {
  it("defines async headers() for /(.*), /api/(.*), and /dashboard/:path* with hardened CSP and no-store rules", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(3);

    const globalRule = rules.find((r) => r.source === "/(.*)");
    expect(globalRule).toBeDefined();
    const headerMap = new Map(globalRule!.headers.map((h) => [h.key, h.value]));
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("X-Frame-Options")).toBe("DENY");
    expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()"
    );
    expect(headerMap.get("X-DNS-Prefetch-Control")).toBe("off");
    expect(headerMap.get("Content-Security-Policy")).toBe(
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    );

    const apiRule = rules.find((r) => r.source === "/api/(.*)");
    expect(apiRule).toBeDefined();
    expect(new Map(apiRule!.headers.map((h) => [h.key, h.value])).get("Cache-Control")).toBe(
      "no-store, max-age=0"
    );

    const dashboardRule = rules.find((r) => r.source === "/dashboard/:path*");
    expect(dashboardRule).toBeDefined();
    expect(new Map(dashboardRule!.headers.map((h) => [h.key, h.value])).get("Cache-Control")).toBe(
      "no-store, max-age=0"
    );
  });
});
