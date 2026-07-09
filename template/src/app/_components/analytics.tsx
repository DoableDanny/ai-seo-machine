import Script from "next/script";
import { GoogleAnalytics } from "@next/third-parties/google";
import { GA_ID, REQUIRE_CONSENT } from "@/lib/analytics";
import ConsentBanner from "./consent-banner";

/**
 * Google Consent Mode v2: everything denied until the visitor accepts.
 * Runs before GA loads. Also defines window.gtag for the consent banner and
 * replays a previously stored "granted" choice so returning visitors are
 * tracked without re-accepting.
 */
const consentDefaults = `
window.dataLayer = window.dataLayer || [];
window.gtag = function(){ window.dataLayer.push(arguments); };
window.gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied'
});
try {
  if (localStorage.getItem('analytics-consent') === 'granted') {
    window.gtag('consent', 'update', { analytics_storage: 'granted' });
  }
} catch (e) {}
`;

export function Analytics() {
  if (!GA_ID) return null;

  if (!REQUIRE_CONSENT) {
    return <GoogleAnalytics gaId={GA_ID} />;
  }

  return (
    <>
      <Script
        id="ga-consent-defaults"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{ __html: consentDefaults }}
      />
      <GoogleAnalytics gaId={GA_ID} />
      <ConsentBanner />
    </>
  );
}
