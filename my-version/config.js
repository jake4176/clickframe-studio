/*
 * ClickFrame Zero-Cost Launch Config
 * ----------------------------------
 * 1. Deploy /my-version to Cloudflare Pages, Vercel, or Netlify ($0/mo).
 * 2. Paste your real Stripe / Lemon Squeezy / Polar Payment Links below
 *    to start accepting global payments with ZERO backend server.
 * 3. Before adding payment links, checkout runs in "Paid-Intent Smoke Test" mode
 *    (captures buyer email + plan + billing + UTM + language).
 */
window.CLICKFRAME_CONFIG = {
  // Optional: Paste real hosted checkout URLs (Polar, Lemon Squeezy, or Stripe Payment Links)
  paymentLinks: {
    starterMonthly: "",
    starterAnnual: "",
    proMonthly: "",
    proAnnual: "",
    teamMonthly: "",
    teamAnnual: ""
  },

  // Optional: Zero-cost webhook endpoint (e.g., Formspree https://formspree.io/f/xxxx or Cloudflare Worker)
  // Receives JSON POST on high-intent checkout / email lock-in
  leadWebhookUrl: "",

  // Optional: Google Analytics 4 (e.g., "G-XXXXXXXXXX") or Plausible domain
  ga4MeasurementId: "",

  // Public site URL used for canonical & share links (auto-falls back to current origin)
  siteUrl: ""
};
