"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { TapFlowAuth } from "@/lib/auth";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<TapFlowAuth>()],
});

export const { signIn, signUp, signOut, useSession, getSession } = authClient;
