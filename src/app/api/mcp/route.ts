import { getInitializedDb } from "@/db";
import { handleMcpHttpRequest, internalMcpErrorResponse } from "@/modules/mcp/server";

async function handle(req: Request): Promise<Response> {
  try {
    const db = await getInitializedDb();
    return await handleMcpHttpRequest(db, req);
  } catch {
    return internalMcpErrorResponse();
  }
}

export async function GET(req: Request): Promise<Response> {
  return handle(req);
}

export async function POST(req: Request): Promise<Response> {
  return handle(req);
}

export async function DELETE(req: Request): Promise<Response> {
  return handle(req);
}
