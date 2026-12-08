import { getInitializedDb } from "@/db";
import { handleMcpHttpRequest } from "@/modules/mcp/server";

async function handle(req: Request): Promise<Response> {
  const db = await getInitializedDb();
  return handleMcpHttpRequest(db, req);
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
