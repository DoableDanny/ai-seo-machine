import { sendGAEvent } from "@next/third-parties/google";

/** GA4 measurement ID. Unset = analytics fully disabled (no script, no cookies). */
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID ?? "";

/**
 * When true (the default), GA loads with Consent Mode v2 defaults set to
 * "denied" and a consent banner; tracking only starts after the visitor
 * accepts. Set NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT="false" to skip the
 * banner and load GA for everyone.
 */
export const REQUIRE_CONSENT =
  process.env.NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT !== "false";

/** Fire a GA4 event. Safe to call anywhere — no-ops when GA is off. */
export function trackEvent(
  name: string,
  params: Record<string, string | number | boolean> = {},
): void {
  if (!GA_ID || typeof window === "undefined") return;
  sendGAEvent("event", name, params);
}
