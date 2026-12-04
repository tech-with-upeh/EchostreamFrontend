import { Redirect } from "expo-router";
import React from "react";

import { useAuthStore } from "@/store/auth.store";

/**
 * Entry route.
 *
 * `RootLayout` keeps the native splash visible until fonts are loaded and the
 * stored session has been restored, so by the time this renders we already know
 * whether the user is signed in. Redirect immediately instead of rendering the
 * welcome screen first — otherwise every launch flashes it before `AuthRedirect`
 * moves an authenticated user to the dashboard.
 */
export default function Index() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return <Redirect href={isAuthenticated ? "/(dashboard)" : "/splash"} />;
}
