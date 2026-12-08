import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getInitializedDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { getDashboardStudioState } from "./service";

/**
 * Authenticates the current dashboard request (bypassing Better Auth cookie cache)
 * and loads the user's accessible workspaces and active studio state once per RSC render.
 */
export const requireDashboardStudioContext = cache(async () => {
  const auth = await getAuth();
  const sessionData = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });

  if (!sessionData?.user || !sessionData.session) {
    redirect("/signin");
  }

  const db = await getInitializedDb();
  const state = await getDashboardStudioState(
    db,
    sessionData.user.id,
    sessionData.session.activeWorkspaceId
  );

  return {
    user: sessionData.user,
    session: sessionData.session,
    state,
  };
});
