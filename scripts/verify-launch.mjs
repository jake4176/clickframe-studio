#!/usr/bin/env node
// Pre-launch / post-deploy checker for ClickFrame AI Studio.
// Usage: node scripts/verify-launch.mjs [https://clickframe-studio.onrender.com]
// Zero dependencies (Node 22+). Exit code 0 = every check passed.
const BASE = (process.argv[2] || "https://clickframe-studio.onrender.com").replace(/\/+$/, "");
let pass = 0, fail = 0, warn = 0;
const ok = (name, cond, extra = "") => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${extra ? " — " + extra : ""}`); }
};
const info = (name, msg) => { warn++; console.log(`  warn ${name} — ${msg}`); };

async function get(path, headers = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(BASE + path, { headers, redirect: "manual" });
    const body = await r.text();
    return { status: r.status, headers: r.headers, body, ms: Date.now() - t0 };
  } catch (err) {
    return { status: 0, headers: new Headers(), body: "", ms: Date.now() - t0, error: String(err?.message || err) };
  }
}

console.log(`ClickFrame launch check → ${BASE}\n`);

// 1. Cold start probe
const health = await get("/api/health");
ok("GET /api/health 200", health.status === 200, `${health.status} ${health.error || ""}`);
if (health.ms > 5000) info("cold start", `health took ${health.ms} ms — the free Render instance may be sleeping; a keep-alive ping keeps it warm`);
let h = {};
try { h = JSON.parse(health.body); } catch {}
if (h && h.ok) {
  console.log(`       db=${h.db} providers=${(h.providers || []).join(",")} testMode=${h.testMode}`);
  ok("hasGeminiKey", h.hasGeminiKey === true);
  if (h.testMode === true) info("billing", "testMode=true — PayPal live checkout is not active");
}

// 2. Legal pages + business info
const terms = await get("/terms");
ok("GET /terms 200", terms.status === 200);
const hasPlaceholder = /등록 예정|to be updated/.test(terms.body);
ok("/terms has real business info (no '등록 예정' / 'to be updated')", !hasPlaceholder, "set BUSINESS_CEO, BUSINESS_REG_NO, ECOMMERCE_REG_NO, BUSINESS_ADDRESS on Render");
const privacy = await get("/privacy");
ok("GET /privacy 200", privacy.status === 200);
ok("/privacy CPO name filled", !/대표자: 　?$|\(이메일 문의\)/.test(privacy.body) && !/운영 책임자 \(이메일 문의\)/.test(privacy.body), "set CPO_NAME / BUSINESS_PHONE / BUSINESS_ADDRESS");

// 3. Home page SEO
const home = await get("/", { "Accept-Language": "en-US,en;q=0.9" });
ok("GET / 200", home.status === 200);
ok("Vary: Accept-Language", /accept-language/i.test(home.headers.get("vary") || ""), home.headers.get("vary") || "missing");
ok("<html lang> follows Accept-Language (en-US → en)", /<html lang="en"/.test(home.body));
ok("first-paint lang bootstrap (lang-init.js)", home.body.includes('src="./lang-init.js"'));
ok("home footer shows 사업자등록번호", /사업자등록번호/.test(home.body), "footer business info env vars are empty");
const title = ((home.body.match(/<title>([^<]+)<\/title>/i) || [])[1] || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
ok(`<title> present (${title.length} chars)`, title.length > 10 && title.length <= 70, title);
const desc = ((home.body.match(/<meta name="description" content="([^"]+)"/i) || [])[1] || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
ok(`meta description (${desc.length} chars)`, desc.length >= 70 && desc.length <= 160, desc);
ok("og:image absolute og-cover.jpg", /property="og:image" content="https?:\/\/[^"]+\/og-cover\.jpg"/.test(home.body));
ok("og:image:width/height", /og:image:width" content="1200"/.test(home.body) && /og:image:height" content="630"/.test(home.body));
ok("og:site_name + twitter:title", home.body.includes('property="og:site_name"') && home.body.includes('name="twitter:title"'));
ok("hreflang 12 languages + x-default", (home.body.match(/rel="alternate" hreflang=/g) || []).length === 13);
const ldRaw = (home.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "";
let ld = null;
try { ld = JSON.parse(ldRaw); } catch {}
ok("JSON-LD parses", Boolean(ld));
if (ld) {
  const types = (ld["@graph"] || []).map((x) => x["@type"]);
  ok("JSON-LD has Organization/WebSite/SoftwareApplication/FAQPage", ["Organization", "WebSite", "SoftwareApplication", "FAQPage"].every((t) => types.includes(t)), types.join(","));
  ok("JSON-LD URLs use live host", !/__SITE_BASE__/.test(ldRaw) && ldRaw.includes(BASE));
}
const ja = await get("/?lang=ja", { "Accept-Language": "en-US" });
ok("?lang=ja → <html lang=\"ja\"> + self canonical", /<html lang="ja"/.test(ja.body) && ja.body.includes(`rel="canonical" href="${BASE}/?lang=ja"`));

// 4. Crawl / share / PWA assets
const robots = await get("/robots.txt");
ok("robots.txt disallows /api/", robots.status === 200 && robots.body.includes("Disallow: /api/") && robots.body.includes("Sitemap:"));
const sitemap = await get("/sitemap.xml");
ok("sitemap.xml has lastmod + hreflang alternates", sitemap.status === 200 && sitemap.body.includes("<lastmod>") && sitemap.body.includes("xhtml:link"));
for (const asset of ["/og-cover.jpg", "/logo-1024.png", "/apple-touch-icon.png", "/favicon-32.png", "/icon-192.png", "/icon-512.png", "/favicon.svg", "/site.webmanifest", "/lang-init.js", "/showcase-before.jpg", "/showcase-a.jpg", "/showcase-b.jpg", "/showcase-c.jpg"]) {
  const r = await get(asset);
  ok(`asset ${asset} 200`, r.status === 200 && r.body.length > 30, `${r.status}`);
}

console.log(`\nResult: ${pass} ok, ${fail} failed, ${warn} warnings`);
process.exit(fail ? 1 : 0);
