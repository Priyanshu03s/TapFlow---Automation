import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signHmacToken } from "@/lib/crypto";
import { createStorageAdapter, resolveSafeAssetPath } from "@/modules/storage";
import {
  clearDevEmailOutbox,
  createEmailSender,
  getDevEmailOutbox,
  type SentEmailRecord,
} from "@/modules/email";

const { mockSend, mockResendCtor } = vi.hoisted(() => ({
  mockSend: vi.fn(),
  mockResendCtor: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = { send: mockSend };
    constructor(apiKey?: string) {
      mockResendCtor(apiKey);
    }
  },
}));

describe("Local asset storage vault (storage seam)", () => {
  const dirs: string[] = [];
  const signingSecret = "secret_32_bytes_minimum_length_xx";

  function makeTempUploadDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tapflow-store-"));
    dirs.push(dir);
    return dir;
  }

  afterEach(() => {
    vi.useRealTimers();
    for (const d of dirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it("saves assets in nested folders, issues signed download paths, and reads back verified content", async () => {
    const dir = makeTempUploadDir();
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });

    const saved = await storage.saveAsset("ws_1/courses/guide.txt", Buffer.from("Hello Paid Buyer"));
    expect(saved).toEqual({
      assetKey: "ws_1/courses/guide.txt",
      sizeBytes: Buffer.byteLength("Hello Paid Buyer"),
    });

    const signed = storage.issueSignedDownloadPath({
      assetKey: "ws_1/courses/guide.txt",
      orderId: "ord_1",
      buyerEmail: "buyer@example.com",
      ttlSeconds: 300,
    });
    expect(signed.token.startsWith("dl1.")).toBe(true);
    expect(signed.token.split(".")).toHaveLength(3);
    expect(signed.downloadPath).toBe(`/api/entitlements/${encodeURIComponent(signed.token)}`);

    const verified = await storage.verifyAndReadAsset(signed.token);
    expect(verified.assetKey).toBe("ws_1/courses/guide.txt");
    expect(verified.orderId).toBe("ord_1");
    expect(verified.buyerEmail).toBe("buyer@example.com");
    expect(verified.content.toString("utf8")).toBe("Hello Paid Buyer");

    const binarySaved = await storage.saveAsset("ws_1/raw.bin", new Uint8Array([1, 2, 3, 4]));
    expect(binarySaved.sizeBytes).toBe(4);
  });

  it("rejects path traversal, backslashes, drive prefixes, and null bytes across save and token issuance", async () => {
    const dir = makeTempUploadDir();
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });

    const badPaths = [
      "",
      ".",
      "..",
      "../../.env",
      "ws_1/../secret.txt",
      "ws_1/./guide.txt",
      "/etc/passwd",
      "ws_1/",
      "ws_1//guide.txt",
      "ws_1\\guide.txt",
      "C:\\Windows\\win.ini",
      "C:secret.txt",
      "ws_1/file\0.txt",
      "ws_1/bad space.txt",
    ];

    for (const badPath of badPaths) {
      expect(() => resolveSafeAssetPath(dir, badPath)).toThrow(/invalid/i);
      await expect(storage.saveAsset(badPath, Buffer.from("pwn"))).rejects.toThrow(/invalid/i);
      expect(() =>
        storage.issueSignedDownloadPath({
          assetKey: badPath,
          orderId: "ord_1",
          buyerEmail: "buyer@example.com",
        })
      ).toThrow(/invalid/i);
    }
  });

  it("rejects tampered, malformed, and wrong-secret download tokens with signature errors", async () => {
    const dir = makeTempUploadDir();
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });
    await storage.saveAsset("ws_1/guide.txt", Buffer.from("Paid Content"));

    const signed = storage.issueSignedDownloadPath({
      assetKey: "ws_1/guide.txt",
      orderId: "ord_1",
      buyerEmail: "buyer@example.com",
    });

    await expect(storage.verifyAndReadAsset(`${signed.token}x`)).rejects.toThrow(/signature/i);

    const parts = signed.token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        assetKey: "ws_1/guide.txt",
        orderId: "ord_1",
        buyerEmail: "attacker@example.com",
        expiresAtEpoch: signed.expiresAtEpoch,
      }),
      "utf8"
    ).toString("base64url");
    await expect(
      storage.verifyAndReadAsset(`${parts[0]}.${tamperedPayload}.${parts[2]}`)
    ).rejects.toThrow(/signature/i);

    await expect(storage.verifyAndReadAsset("malformed-token")).rejects.toThrow(/signature/i);
    await expect(storage.verifyAndReadAsset("dl2.abc.def")).rejects.toThrow(/signature/i);

    const otherSecretStorage = createStorageAdapter({
      uploadDir: dir,
      signingSecret: "different_secret_32_bytes_minimum_yy",
    });
    await expect(otherSecretStorage.verifyAndReadAsset(signed.token)).rejects.toThrow(/signature/i);
  });

  it("rejects expired download tokens and re-validates asset path containment before reading", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"));

    const dir = makeTempUploadDir();
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });
    await storage.saveAsset("ws_1/guide.txt", Buffer.from("Timed Content"));

    const signed = storage.issueSignedDownloadPath({
      assetKey: "ws_1/guide.txt",
      orderId: "ord_1",
      buyerEmail: "buyer@example.com",
      ttlSeconds: 60,
    });

    vi.advanceTimersByTime(59_000);
    const stillValid = await storage.verifyAndReadAsset(signed.token);
    expect(stillValid.content.toString("utf8")).toBe("Timed Content");

    vi.advanceTimersByTime(1_000);
    await expect(storage.verifyAndReadAsset(signed.token)).rejects.toThrow(/expired/i);

    // Even if a token carries a valid signature for a traversal path, verifyAndReadAsset blocks it.
    const futureEpoch = Math.floor(Date.now() / 1000) + 300;
    const encodedBad = Buffer.from(
      JSON.stringify({
        assetKey: "../../.env",
        orderId: "ord_1",
        buyerEmail: "buyer@example.com",
        expiresAtEpoch: futureEpoch,
      }),
      "utf8"
    ).toString("base64url");
    const badTokenSig = signHmacToken(`dl1.${encodedBad}`, signingSecret);
    await expect(
      storage.verifyAndReadAsset(`dl1.${encodedBad}.${badTokenSig}`)
    ).rejects.toThrow(/invalid/i);
  });

  it("falls back to loadEnvConfig defaults when options are omitted and defaults ttlSeconds to 300", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"));
    const dir = makeTempUploadDir();
    const prevUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = dir;

    try {
      const storage = createStorageAdapter();
      await storage.saveAsset("ws_default/file.txt", Buffer.from("Env Defaults"));
      const signed = storage.issueSignedDownloadPath({
        assetKey: "ws_default/file.txt",
        orderId: "ord_env",
        buyerEmail: "buyer@example.com",
      });
      expect(signed.expiresAtEpoch).toBe(Math.floor(Date.now() / 1000) + 300);

      const readBack = await storage.verifyAndReadAsset(signed.token);
      expect(readBack.content.toString("utf8")).toBe("Env Defaults");
    } finally {
      if (prevUploadDir === undefined) {
        delete process.env.UPLOAD_DIR;
      } else {
        process.env.UPLOAD_DIR = prevUploadDir;
      }
    }
  });

  it("rejects non-integer and non-positive ttlSeconds in issueSignedDownloadPath", async () => {
    const dir = makeTempUploadDir();
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });
    await storage.saveAsset("ws_1/guide.txt", Buffer.from("Content"));

    for (const badTtl of [0, -60, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        storage.issueSignedDownloadPath({
          assetKey: "ws_1/guide.txt",
          orderId: "ord_1",
          buyerEmail: "buyer@example.com",
          ttlSeconds: badTtl,
        })
      ).toThrow(/ttlSeconds/i);
    }
  });

  it("blocks symlink escapes outside uploadDir in both saveAsset and verifyAndReadAsset", async () => {
    const dir = makeTempUploadDir();
    const outsideDir = makeTempUploadDir();
    const outsideSecretPath = path.join(outsideDir, "secret.txt");
    fs.writeFileSync(outsideSecretPath, "TOP_SECRET_OUTSIDE");

    const symlinkPath = path.join(dir, "escape");
    const linkType = process.platform === "win32" ? "junction" : "dir";
    fs.symlinkSync(outsideDir, symlinkPath, linkType);

    const storage = createStorageAdapter({ uploadDir: dir, signingSecret });

    await expect(
      storage.saveAsset("escape/pwn.txt", Buffer.from("overwrite"))
    ).rejects.toThrow(/invalid/i);
    expect(fs.existsSync(path.join(outsideDir, "pwn.txt"))).toBe(false);

    await expect(
      storage.saveAsset("escape/nested/pwn.txt", Buffer.from("overwrite"))
    ).rejects.toThrow(/invalid/i);
    expect(fs.existsSync(path.join(outsideDir, "nested"))).toBe(false);

    const signed = storage.issueSignedDownloadPath({
      assetKey: "escape/secret.txt",
      orderId: "ord_1",
      buyerEmail: "buyer@example.com",
      ttlSeconds: 300,
    });
    await expect(storage.verifyAndReadAsset(signed.token)).rejects.toThrow(/invalid/i);
  });
});

describe("Idempotent Resend email module (email seam)", () => {
  beforeEach(() => {
    mockSend.mockReset();
    mockResendCtor.mockReset();
    clearDevEmailOutbox();
  });

  it("records XML-escaped receipts and abandoned cart reminders in dev_sink when apiKey is blank", async () => {
    const devSink: SentEmailRecord[] = [];
    const sender = createEmailSender({
      apiKey: "",
      fromEmail: "TapFlow <onboarding@resend.dev>",
      devSink,
    });

    const receipt = await sender.sendOrderReceipt({
      orderId: "ord_123",
      toEmail: "buyer@example.com",
      offerTitle: 'Meal Guide <script>alert("xss")</script>',
      amountFormatted: "₹499",
      accessUrl: "http://localhost:3000/orders/ord_123",
      invoiceNumber: "TF-2026-0001",
    });

    expect(receipt).toEqual({
      ok: true,
      mode: "dev_sink",
      id: expect.any(String),
      idempotencyKey: "order-receipt/ord_123",
    });
    expect(mockResendCtor).not.toHaveBeenCalled();
    expect(devSink).toHaveLength(1);
    expect(devSink[0]?.html).toContain("TapFlow");
    expect(devSink[0]?.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(devSink[0]?.html).not.toContain("<script>");
    expect(devSink[0]?.html).toContain("TF-2026-0001");

    // Repeating identical send on same sender returns original id idempotently without duplicate entry.
    const retryReceipt = await sender.sendOrderReceipt({
      orderId: "ord_123",
      toEmail: "buyer@example.com",
      offerTitle: 'Meal Guide <script>alert("xss")</script>',
      amountFormatted: "₹499",
      accessUrl: "http://localhost:3000/orders/ord_123",
      invoiceNumber: "TF-2026-0001",
    });
    expect(retryReceipt).toEqual(receipt);
    expect(devSink).toHaveLength(1);

    const reminder = await sender.sendAbandonedCartReminder({
      orderId: "ord_456",
      toEmail: "buyer@example.com",
      offerTitle: "Strength & Conditioning",
      checkoutUrl: "http://localhost:3000/@ananya?resume=ord_456",
    });
    expect(reminder).toEqual({
      ok: true,
      mode: "dev_sink",
      id: expect.any(String),
      idempotencyKey: "abandoned-cart/ord_456",
    });
    expect(devSink).toHaveLength(2);
    expect(devSink[1]?.html).toContain("Strength &amp; Conditioning");
  });

  it("calls Resend emails.send with idempotencyKey and handles explicit { data, error } responses safely", async () => {
    const sender = createEmailSender({
      apiKey: "re_test_key_123",
      fromEmail: "TapFlow <receipts@tapflow.bio>",
    });

    mockSend.mockResolvedValueOnce({
      data: { id: "email_resend_001" },
      error: null,
    });

    const okResult = await sender.sendOrderReceipt({
      orderId: "ord_789",
      toEmail: "delivered@resend.dev",
      offerTitle: "Creator Kit",
      amountFormatted: "₹1,499",
      accessUrl: "https://tapflow.bio/orders/ord_789",
    });

    expect(mockResendCtor).toHaveBeenCalledWith("re_test_key_123");
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "TapFlow <receipts@tapflow.bio>",
        to: ["delivered@resend.dev"],
        subject: expect.stringContaining("Creator Kit"),
        html: expect.stringContaining("TapFlow"),
      }),
      { idempotencyKey: "order-receipt/ord_789" }
    );
    expect(okResult).toEqual({
      ok: true,
      mode: "resend",
      id: "email_resend_001",
      idempotencyKey: "order-receipt/ord_789",
    });

    mockSend.mockResolvedValueOnce({
      data: null,
      error: { message: "Invalid from address", name: "invalid_from_address" },
    });

    const apiErrorResult = await sender.sendAbandonedCartReminder({
      orderId: "ord_999",
      toEmail: "delivered@resend.dev",
      offerTitle: "Creator Kit",
      checkoutUrl: "https://tapflow.bio/@ananya",
    });

    expect(mockSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: "TapFlow <receipts@tapflow.bio>",
        to: ["delivered@resend.dev"],
      }),
      { idempotencyKey: "abandoned-cart/ord_999" }
    );
    expect(apiErrorResult).toEqual({
      ok: false,
      mode: "resend",
      error: "Invalid from address",
      idempotencyKey: "abandoned-cart/ord_999",
    });

    mockSend.mockRejectedValueOnce(new Error("Network timeout"));
    const networkErrorResult = await sender.sendOrderReceipt({
      orderId: "ord_net_fail",
      toEmail: "delivered@resend.dev",
      offerTitle: "Creator Kit",
      amountFormatted: "₹1,499",
      accessUrl: "https://tapflow.bio/orders/ord_net_fail",
    });
    expect(networkErrorResult).toEqual({
      ok: false,
      mode: "resend",
      error: "Network timeout",
      idempotencyKey: "order-receipt/ord_net_fail",
    });
  });

  it("uses module dev outbox when apiKey is unset, neutralizes javascript: hrefs, and validates orderId", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;

    try {
      const sender = createEmailSender();
      const res = await sender.sendOrderReceipt({
        orderId: "ord_outbox_1",
        toEmail: "buyer@example.com",
        offerTitle: "Starter Guide",
        amountFormatted: "₹299",
        accessUrl: "javascript:alert(1)",
      });
      expect(res.ok).toBe(true);
      expect(res.mode).toBe("dev_sink");

      const outbox = getDevEmailOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0]?.html).not.toContain('href="javascript:');
      expect(outbox[0]?.html).toContain('href="#"');

      const invalidOrder = await sender.sendOrderReceipt({
        orderId: "   ",
        toEmail: "buyer@example.com",
        offerTitle: "Starter Guide",
        amountFormatted: "₹299",
        accessUrl: "https://tapflow.bio/orders/1",
      });
      expect(invalidOrder).toEqual({
        ok: false,
        mode: "dev_sink",
        error: "Order ID and recipient email are required",
        idempotencyKey: "order-receipt/",
      });
    } finally {
      if (prevKey !== undefined) {
        process.env.RESEND_API_KEY = prevKey;
      }
    }
  });

  it("shares dev_sink idempotency across sender instances, rejects mismatched payloads, and resets on clearDevEmailOutbox", async () => {
    const sharedSink: SentEmailRecord[] = [];
    const senderA = createEmailSender({ apiKey: "", devSink: sharedSink });
    const senderB = createEmailSender({ apiKey: "", devSink: sharedSink });

    const first = await senderA.sendOrderReceipt({
      orderId: "ord_shared_1",
      toEmail: "buyer@example.com",
      offerTitle: "Creator Kit",
      amountFormatted: "₹999",
      accessUrl: "https://tapflow.bio/orders/ord_shared_1",
    });
    expect(first.ok).toBe(true);
    expect(sharedSink).toHaveLength(1);

    const retryFromB = await senderB.sendOrderReceipt({
      orderId: "ord_shared_1",
      toEmail: "buyer@example.com",
      offerTitle: "Creator Kit",
      amountFormatted: "₹999",
      accessUrl: "https://tapflow.bio/orders/ord_shared_1",
    });
    expect(retryFromB).toEqual(first);
    expect(sharedSink).toHaveLength(1);

    const conflictFromB = await senderB.sendOrderReceipt({
      orderId: "ord_shared_1",
      toEmail: "other-buyer@example.com",
      offerTitle: "Creator Kit",
      amountFormatted: "₹999",
      accessUrl: "https://tapflow.bio/orders/ord_shared_1",
    });
    expect(conflictFromB).toEqual({
      ok: false,
      mode: "dev_sink",
      idempotencyKey: "order-receipt/ord_shared_1",
      error: "Idempotency key already used with a different email payload",
    });
    expect(sharedSink).toHaveLength(1);
    expect(sharedSink[0]?.to).toBe("buyer@example.com");

    const prevKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const modA = createEmailSender();
      const modB = createEmailSender();

      const modFirst = await modA.sendAbandonedCartReminder({
        orderId: "ord_mod_1",
        toEmail: "buyer@example.com",
        offerTitle: "Guide",
        checkoutUrl: "https://tapflow.bio/@ananya",
      });
      const modRetry = await modB.sendAbandonedCartReminder({
        orderId: "ord_mod_1",
        toEmail: "buyer@example.com",
        offerTitle: "Guide",
        checkoutUrl: "https://tapflow.bio/@ananya",
      });
      expect(modRetry).toEqual(modFirst);
      expect(getDevEmailOutbox()).toHaveLength(1);

      clearDevEmailOutbox();
      expect(getDevEmailOutbox()).toHaveLength(0);

      const afterClear = await modB.sendAbandonedCartReminder({
        orderId: "ord_mod_1",
        toEmail: "different@example.com",
        offerTitle: "Guide",
        checkoutUrl: "https://tapflow.bio/@ananya",
      });
      expect(afterClear.ok).toBe(true);
      expect(getDevEmailOutbox()).toHaveLength(1);
    } finally {
      if (prevKey !== undefined) {
        process.env.RESEND_API_KEY = prevKey;
      }
    }
  });

  it("rejects CR/LF characters in orderId before constructing idempotencyKey and sanitizes subject CR/LF", async () => {
    const devSink: SentEmailRecord[] = [];
    const devSender = createEmailSender({ apiKey: "", devSink });
    const resendSender = createEmailSender({
      apiKey: "re_test_key_123",
      fromEmail: "TapFlow <receipts@tapflow.bio>",
    });

    const badReceipt = await devSender.sendOrderReceipt({
      orderId: "ord_1\r\nX-Injected: evil",
      toEmail: "buyer@example.com",
      offerTitle: "Starter Guide",
      amountFormatted: "₹499",
      accessUrl: "https://tapflow.bio/orders/1",
    });
    expect(badReceipt.ok).toBe(false);
    expect(devSink).toHaveLength(0);

    const badReminder = await resendSender.sendAbandonedCartReminder({
      orderId: "ord_2\nBad-Header: 1",
      toEmail: "delivered@resend.dev",
      offerTitle: "Starter Guide",
      checkoutUrl: "https://tapflow.bio/@ananya",
    });
    expect(badReminder.ok).toBe(false);
    expect(mockSend).not.toHaveBeenCalled();

    mockSend.mockResolvedValueOnce({ data: { id: "email_clean_1" }, error: null });
    const cleanSend = await resendSender.sendOrderReceipt({
      orderId: "ord_clean_1",
      toEmail: "delivered@resend.dev",
      offerTitle: "Meal\r\nGuide",
      amountFormatted: "₹499",
      accessUrl: "https://tapflow.bio/orders/ord_clean_1",
    });
    expect(cleanSend.ok).toBe(true);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Receipt for Meal Guide (₹499)",
      }),
      { idempotencyKey: "order-receipt/ord_clean_1" }
    );
  });
});
