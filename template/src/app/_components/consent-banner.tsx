"use client";

import { useSyncExternalStore } from "react";

const CONSENT_KEY = "analytics-consent";
const CONSENT_EVENT = "analytics-consent-change";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CONSENT_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CONSENT_EVENT, callback);
  };
}

function getSnapshot(): string | null {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return "denied";
  }
}

// Sentinel during SSR/hydration so the banner never flashes into
// server-rendered HTML; useSyncExternalStore re-renders with the real
// value right after mount.
function getServerSnapshot(): string {
  return "ssr";
}

function storeChoice(choice: "granted" | "denied") {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // storage unavailable — treat as session-only choice
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

export default function ConsentBanner() {
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // "ssr" = still hydrating; "granted"/"denied" = already chosen.
  if (consent !== null) return null;

  const accept = () => {
    storeChoice("granted");
    window.gtag?.("consent", "update", { analytics_storage: "granted" });
  };

  const decline = () => {
    storeChoice("denied");
  };

  return (
    <div className="fixed bottom-0 inset-x-0 z-50 border-t border-neutral-200 bg-neutral-50 dark:bg-slate-800 dark:border-slate-700">
      <div className="container mx-auto px-5 py-4 flex flex-col sm:flex-row items-center gap-3 sm:gap-6">
        <p className="text-sm flex-1 text-center sm:text-left">
          We use cookies for anonymous analytics to understand which articles
          help readers most. No ads, no selling data.
        </p>
        <div className="flex gap-3">
          <button
            onClick={decline}
            className="text-sm font-bold px-4 py-2 hover:underline"
          >
            Decline
          </button>
          <button
            onClick={accept}
            className="text-sm font-bold px-5 py-2 bg-black text-white border border-black hover:bg-white hover:text-black duration-200 transition-colors dark:bg-white dark:text-black dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
