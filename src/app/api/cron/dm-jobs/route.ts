import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { processDueDmJobs } from "@/modules/automations/engine";

const CronBodySchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

function verifyCronSecret(headers: Headers, expectedSecret: string): boolean {
  const customHeader = headers.get("x-tapflow-cron-secret")?.trim() ?? "";
  const authHeader = headers.get("authorization")?.trim() ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const candidate = customHeader || bearerToken;
  if (!candidate || !expectedSecret.trim()) {
    return false;
  }

  const candidateDigest = crypto.createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expectedSecret.trim(), "utf8").digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

export async function POST(req: Request) {
  try {
    const env = loadEnvConfig();
    if (!verifyCronSecret(req.headers, env.authSecret)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const rawText = await req.text();
    let parsedBody: z.infer<typeof CronBodySchema> = {};
    if (rawText.trim().length > 0) {
      let json: unknown;
      try {
        json = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
      }
      parsedBody = CronBodySchema.parse(json);
    }

    const db = await getInitializedDb();
    const result = await processDueDmJobs(db, {
      workspaceId: parsedBody.workspaceId,
      limit: parsedBody.limit,
      enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { ok: false, error: error.issues[0]?.message ?? "Invalid cron options" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: "Unable to process due DM jobs" },
      { status: 500 }
    );
  }
}
