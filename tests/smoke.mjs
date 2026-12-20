import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../server.mjs";
import { signMock } from "../lib/webhooks.mjs";
import { openStore, hasSqlite } from "../lib/store.mjs";
import { guardTestMode } from "../lib/env.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
// Keep every smoke test 100% hermetic from developer .env files (e.g., local PayPal or Gemini keys)
const runServer = (opts) => startServer({ loadDotEnv: false, ...opts });

let passed = 0;
const ok = (msg) => {
  passed++;
  console.log(`  ok  ${msg}`);
};

function makeClient(base) {
  const jar = new Map();
  async function req(p, { method = "GET", json, form, headers = {} } = {}) {
    const h = { ...headers };
    if (jar.size) {
      h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    let body;
    if (json !== undefined) {
      h["content-type"] = "application/json";
      body = JSON.stringify(json);
    } else if (form !== undefined) {
      h["content-type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(form).toString();
    }
    const r = await fetch(base + p, { method, headers: h, body, redirect: "manual" });
    for (const c of r.headers.getSetCookie()) {
      const [kv] = c.split(";");
      const idx = kv.indexOf("=");
      const k = kv.slice(0, idx);
      const v = kv.slice(idx + 1);
      if (!v || /Max-Age=0/i.test(c)) jar.delete(k);
      else jar.set(k, v);
    }
    const text = await r.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: r.status, headers: r.headers, loc: r.headers.get("location"), text, data };
  }
  return { req, jar };
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-test-"));
const s = await runServer({
  dir: ROOT,
  dataDir: tmpDir,
  env: {
    DB: "json",
    PAYMENTS: "mock",
    CURRENCY: "KRW",
    MOCK_WEBHOOK_SECRET: "test-mock-secret",
    ADMIN_EMAILS: "admin@clickframe.test",
  },
  port: 0,
  log: () => {},
});

try {
  const A = makeClient(s.url);
  const B = makeClient(s.url);
  const ADM = makeClient(s.url);

  // 1. Health, plans & security headers
  let r = await A.req("/api/health");
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.testMode, true);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  ok("health endpoint and security headers");

  r = await A.req("/api/plans");
  assert.equal(r.status, 200);
  assert.ok(r.data.plans.some((p) => p.id === "pro_annual" && p.price.KRW === 314600 && p.price.USD === 228));
  ok("server-authoritative pricing catalog (/api/plans)");

  // 2. Auth: signup validation, session cookie, login, logout CSRF
  r = await A.req("/api/auth/signup", { method: "POST", json: { email: "bad-email", password: "longpassword123" } });
  assert.equal(r.status, 400);
  r = await A.req("/api/auth/signup", { method: "POST", json: { email: "creator@example.com", password: "short" } });
  assert.equal(r.status, 400);
  ok("signup rejects invalid email and short password (<10 chars)");

  r = await A.req("/api/auth/signup", {
    method: "POST",
    json: { email: "creator@example.com", password: "correct horse battery" },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.plan, "free");
  assert.equal(r.data.user.credits, 3);
  assert.equal(r.data.user.password, undefined);
  assert.ok(A.jar.get("sid"));
  let csrfA = r.data.csrf;
  ok("signup creates free account with 3 credits, HttpOnly session cookie, no password leak");

  r = await B.req("/api/auth/signup", {
    method: "POST",
    json: { email: "creator@example.com", password: "another long password" },
  });
  assert.equal(r.status, 400);
  ok("duplicate email signup refused");

  r = await A.req("/api/auth/logout", { method: "POST", json: {} });
  assert.equal(r.status, 403);
  r = await A.req("/api/auth/logout", { method: "POST", headers: { "x-csrf-token": csrfA }, json: {} });
  assert.equal(r.status, 200);
  assert.ok(!A.jar.get("sid"));
  r = await A.req("/api/me");
  assert.equal(r.data.authenticated, false);
  ok("logout requires CSRF and clears session");

  r = await A.req("/api/auth/login", {
    method: "POST",
    json: { email: "creator@example.com", password: "wrong password" },
  });
  assert.equal(r.status, 401);
  r = await A.req("/api/auth/login", {
    method: "POST",
    json: { email: "creator@example.com", password: "correct horse battery" },
  });
  assert.equal(r.status, 200);
  csrfA = r.data.csrf;
  ok("login refuses wrong password and issues new session on valid credentials");

  // 3. Cross-origin guard
  r = await A.req("/api/checkout", {
    method: "POST",
    headers: { origin: "https://evil.example", "x-csrf-token": csrfA },
    json: { tier: "pro", billing: "annual" },
  });
  assert.equal(r.status, 403);
  ok("cross-site POST with foreign Origin refused");

  // 4. Checkout, client amount tampering ignored, mock payment & webhook verification
  r = await B.req("/api/checkout", { method: "POST", json: { tier: "pro", billing: "annual" } });
  assert.equal(r.status, 401);
  r = await A.req("/api/checkout", { method: "POST", json: { tier: "pro", billing: "annual" } });
  assert.equal(r.status, 403);
  ok("checkout requires authentication and CSRF token");

  r = await A.req("/api/checkout", {
    method: "POST",
    headers: { "x-csrf-token": csrfA },
    json: { tier: "pro", billing: "annual", provider: "mock", currency: "KRW", amount: 1, price: 0 },
  });
  assert.equal(r.status, 201);
  const orderId = r.data.orderId;
  assert.equal(r.data.order.amount, 314600);
  assert.equal(r.data.order.currency, "KRW");
  assert.equal(r.data.order.status, "pending");
  ok("checkout ignores client-supplied amount and uses server-side plan price");

  await B.req("/api/auth/signup", {
    method: "POST",
    json: { email: "other@example.com", password: "other user password" },
  });
  r = await B.req(`/mock-pay/${orderId}`);
  assert.equal(r.status, 404);
  r = await A.req(`/mock-pay/${orderId}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /TEST MODE/);
  ok("mock checkout page accessible only to order owner");

  r = await A.req(`/mock-pay/${orderId}`, { method: "POST", form: { do: "pay" } });
  assert.equal(r.status, 403);
  r = await A.req(`/mock-pay/${orderId}`, { method: "POST", form: { csrf: csrfA, do: "pay" } });
  assert.equal(r.status, 303);
  assert.match(r.loc, /checkout=success/);
  r = await A.req("/api/me");
  assert.equal(r.data.user.plan, "pro");
  assert.equal(r.data.user.credits, 1803);
  assert.equal(r.data.orders[0].status, "paid");
  ok("mock payment completes via signed webhook, upgrades user to Pro 12x Bulk Pack and adds 1,800 credits");

  // 5. Webhook security: forged signature, wrong amount, duplicate event
  r = await A.req("/api/checkout", {
    method: "POST",
    headers: { "x-csrf-token": csrfA },
    json: { tier: "starter", billing: "monthly", provider: "mock", currency: "USD" },
  });
  const ord2 = r.data.orderId;
  const badPayload = JSON.stringify({ id: "evt_bad_amt", order_id: ord2, status: "paid", amount: 1, currency: "USD" });
  r = await A.req("/webhooks/mock", {
    method: "POST",
    headers: { "x-mock-signature": "t=1,v1=forged" },
    json: JSON.parse(badPayload),
  });
  assert.equal(r.status, 400);
  const [stWrong] = await s.webhook("mock", badPayload, {
    "x-mock-signature": signMock(badPayload, "test-mock-secret"),
  });
  assert.equal(stWrong, 400);
  assert.equal((await s.store.get("orders", ord2)).status, "amount_mismatch");

  const goodPayload = JSON.stringify({ id: "evt_dup_1", order_id: ord2, status: "paid", amount: 19, currency: "USD" });
  const goodSig = signMock(goodPayload, "test-mock-secret");
  const [stOk1] = await s.webhook("mock", goodPayload, { "x-mock-signature": goodSig });
  assert.equal(stOk1, 200);
  const [stDup, msgDup] = await s.webhook("mock", goodPayload, { "x-mock-signature": goodSig });
  assert.equal(stDup, 200);
  assert.equal(msgDup, "duplicate");
  ok("webhook refuses forged signatures & wrong amounts, deduplicates repeated events");

  // 6. Live key guard
  assert.throws(() => guardTestMode({ STRIPE_SECRET_KEY: ["sk", "live", "123456"].join("_") }, ["stripe"]), /LIVE/);
  assert.throws(() => guardTestMode({ TOSS_SECRET_KEY: ["live", "sk", "123456"].join("_") }, ["toss"]), /LIVE/);
  ok("live payment keys are blocked by test-mode guard");

  // 7. Refunds (buyer request + admin execution)
  r = await B.req(`/api/orders/${orderId}/refund-request`, {
    method: "POST",
    headers: { "x-csrf-token": (await B.req("/api/me")).data.csrf },
    json: { reason: "steal" },
  });
  assert.equal(r.status, 404);
  r = await A.req(`/api/orders/${orderId}/refund-request`, {
    method: "POST",
    headers: { "x-csrf-token": csrfA },
    json: { reason: "14일 환불 요청 테스트" },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.order.refundState, "requested");
  ok("owner can request refund with CSRF; other users get 404");

  r = await A.req(`/api/admin/orders/${orderId}/refund`, {
    method: "POST",
    headers: { "x-csrf-token": csrfA },
    json: {},
  });
  assert.equal(r.status, 404);

  const admSign = await ADM.req("/api/auth/signup", {
    method: "POST",
    json: { email: "admin@clickframe.test", password: "admin strong password" },
  });
  const csrfAdm = admSign.data.csrf;
  r = await ADM.req(`/api/admin/orders/${orderId}/refund`, {
    method: "POST",
    headers: { "x-csrf-token": csrfAdm },
    json: {},
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.order.status, "refunded");

  // Late paid webhook must never undo a refund
  const latePayload = JSON.stringify({
    id: "evt_late_paid",
    order_id: orderId,
    status: "paid",
    amount: 314600,
    currency: "KRW",
  });
  await s.webhook("mock", latePayload, { "x-mock-signature": signMock(latePayload, "test-mock-secret") });
  assert.equal((await s.store.get("orders", orderId)).status, "refunded");
  ok("admin refund completes in test mode and late paid webhook never undoes refund");

  // 8. SQLite store cleanup on Windows
  const sqlDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-sql-"));
  let sqlStore;
  try {
    if (await hasSqlite()) {
      sqlStore = await openStore("sqlite", { dir: sqlDir });
      await sqlStore.put("users", "u_sql", { id: "u_sql", email: "sql@example.com" });
      assert.equal((await sqlStore.get("users", "u_sql")).email, "sql@example.com");
    }
  } finally {
    sqlStore?.close?.();
    fs.rmSync(sqlDir, { recursive: true, force: true });
  }
  ok("SQLite store reads/writes and closes cleanly on Windows");

  // 9. Static path traversal & YouTube invalid URL guard
  r = await A.req("/../server.mjs");
  assert.equal(r.status, 404);
  r = await A.req("/api/youtube?url=not-a-valid-url");
  assert.equal(r.status, 400);
  ok("static path traversal blocked and invalid YouTube URL returns 400");

  // 10. Social login: Kakao & Google OAuth 2.0 (PKCE S256, state validation, email conflict & account linking)
  const oaTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-oauth-"));
  const oaCalls = [];
  const fakeOAuthFetch = async (url, init = {}) => {
    const u = String(url);
    oaCalls.push({ url: u, body: init.body ? String(init.body) : "" });
    const J = (o, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(o) });
    if (u === "https://kauth.kakao.com/oauth/token") return J({ access_token: "kakao_tok" });
    if (u === "https://kapi.kakao.com/v2/user/me") {
      return J({ id: 9001, kakao_account: { email: "kakao_user@example.com", is_email_verified: true, is_email_valid: true } });
    }
    if (u === "https://oauth2.googleapis.com/token") return J({ access_token: "google_tok" });
    if (u === "https://openidconnect.googleapis.com/v1/userinfo") {
      return J({ sub: "g_sub_123", email: "existing@example.com", email_verified: true });
    }
    return J({}, 404);
  };
  const sOa = await runServer({
    dir: ROOT,
    dataDir: oaTmp,
    env: {
      DB: "json",
      PAYMENTS: "mock",
      KAKAO_CLIENT_ID: "kakao-rest-id",
      KAKAO_CLIENT_SECRET: "kakao-sec-val",
      GOOGLE_CLIENT_ID: "google-cid.apps",
      GOOGLE_CLIENT_SECRET: "google-sec-val",
    },
    port: 0,
    fetch: fakeOAuthFetch,
    log: () => {},
  });
  try {
    const K = makeClient(sOa.url);
    const G = makeClient(sOa.url);
    const M = makeClient(sOa.url);

    // Plans endpoint exposes enabled logins & redirect URIs
    let ro = await K.req("/api/plans");
    assert.deepEqual(ro.data.logins.map((x) => x.id), ["kakao", "google"]);
    assert.equal(ro.data.redirectUris.kakao, `${sOa.url}/auth/kakao/callback`);
    assert.equal(ro.data.redirectUris.google, `${sOa.url}/auth/google/callback`);

    // Kakao start -> authorize URL + oa_state cookie
    ro = await K.req("/auth/kakao/start");
    assert.equal(ro.status, 303);
    const kAuth = new URL(ro.loc);
    assert.equal(kAuth.origin + kAuth.pathname, "https://kauth.kakao.com/oauth/authorize");
    assert.equal(kAuth.searchParams.get("client_id"), "kakao-rest-id");
    assert.equal(kAuth.searchParams.get("redirect_uri"), `${sOa.url}/auth/kakao/callback`);
    const kState = kAuth.searchParams.get("state");
    assert.equal(K.jar.get("oa_state"), kState);

    // Wrong state refused
    ro = await K.req("/auth/kakao/callback?code=c1&state=wrong");
    assert.equal(ro.status, 400);

    // Valid Kakao callback creates user & starts session
    ro = await K.req(`/auth/kakao/callback?code=c1&state=${encodeURIComponent(kState)}`);
    assert.equal(ro.status, 303);
    assert.match(ro.loc, /auth=success/);
    ro = await K.req("/api/me");
    assert.equal(ro.data.authenticated, true);
    assert.equal(ro.data.user.email, "kakao_user@example.com");
    assert.deepEqual(ro.data.linkedLogins, ["kakao"]);

    // State cannot be reused
    K.jar.set("oa_state", kState);
    ro = await K.req(`/auth/kakao/callback?code=c1&state=${encodeURIComponent(kState)}`);
    assert.equal(ro.status, 400);
    ok("Kakao OAuth2: authorize, state cookie, one-time state, verified email signup");

    // Google OAuth2 with PKCE S256 + existing email conflict protection + ?link=1 linking
    await M.req("/api/auth/signup", {
      method: "POST",
      json: { email: "existing@example.com", password: "existing user password" },
    });
    ro = await G.req("/auth/google/start");
    const gAuth = new URL(ro.loc);
    assert.equal(gAuth.origin + gAuth.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(gAuth.searchParams.get("code_challenge_method"), "S256");
    assert.ok(gAuth.searchParams.get("code_challenge"));
    ro = await G.req(`/auth/google/callback?code=g1&state=${encodeURIComponent(gAuth.searchParams.get("state"))}`);
    assert.equal(ro.status, 303);
    assert.match(ro.loc, /auth_error=email_exists/);
    assert.ok(!G.jar.get("sid"));
    const gTokCall = oaCalls.filter((c) => c.url === "https://oauth2.googleapis.com/token").pop();
    assert.ok(new URLSearchParams(gTokCall.body).get("code_verifier"));

    // Existing logged-in user links Google via ?link=1
    ro = await M.req("/auth/google/start?link=1");
    const gLinkAuth = new URL(ro.loc);
    ro = await M.req(`/auth/google/callback?code=g2&state=${encodeURIComponent(gLinkAuth.searchParams.get("state"))}`);
    assert.equal(ro.status, 303);
    assert.match(ro.loc, /auth=linked/);
    ro = await M.req("/api/me");
    assert.deepEqual(ro.data.linkedLogins, ["google"]);
    ok("Google OAuth2: PKCE S256, existing email conflict protection, and ?link=1 account linking");
  } finally {
    await sOa.close();
    fs.rmSync(oaTmp, { recursive: true, force: true });
  }

  // 11. Deployed-mode hardening (/api/save-key blocked & RENDER_EXTERNAL_URL honored)
  const depTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-dep-"));
  const sDep = await runServer({
    dir: ROOT,
    dataDir: depTmp,
    env: {
      DB: "json",
      PAYMENTS: "mock",
      RENDER: "true",
      RENDER_EXTERNAL_URL: "https://clickframe-demo.onrender.com",
      KAKAO_CLIENT_ID: "k_id",
      KAKAO_CLIENT_SECRET: "k_sec",
    },
    port: 0,
    host: "127.0.0.1",
    log: () => {},
  });
  try {
    const D = makeClient(sDep.url);
    let rd = await D.req("/api/save-key", { method: "POST", json: { geminiApiKey: "should-be-blocked-key" } });
    assert.equal(rd.status, 403);
    rd = await D.req("/api/plans");
    assert.equal(rd.data.redirectUris.kakao, "https://clickframe-demo.onrender.com/auth/kakao/callback");
    assert.equal(rd.data.redirectUris.google, "https://clickframe-demo.onrender.com/auth/google/callback");
    ok("deployed mode blocks /api/save-key (403) and uses RENDER_EXTERNAL_URL for OAuth callbacks");
  } finally {
    await sDep.close();
    fs.rmSync(depTmp, { recursive: true, force: true });
  }

  // 12. Viral hooks endpoint returns 6 structured title + thumbnail hook pairs
  r = await A.req("/api/viral-hooks", { method: "POST", json: { topic: "AI 썸네일 클릭률 2배 올리기", lang: "ko" } });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.hooks.length, 6);
  assert.ok(r.data.hooks[0].videoTitle && r.data.hooks[0].thumbText);
  r = await A.req("/api/viral-hooks", { method: "POST", json: { topic: "" } });
  assert.equal(r.status, 400);
  ok("viral-hooks endpoint generates 6 title+hook pairs and validates empty topic");

  // 13. Credits enforcement, Server-Side Library persistence, Clean Prompts, A/B/C Lock, & Vision AI CTR
  const aiTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-ai-"));
  const aiCalls = [];
  let ctrAttempt = 0;
  const tinyPngB64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const fakeAiFetch = async (url, init = {}) => {
    const u = String(url);
    const bodyObj = init.body ? JSON.parse(String(init.body)) : {};
    aiCalls.push({ url: u, body: bodyObj });
    const J = (o, status = 200) => ({ ok: status < 400, status, json: async () => o, text: async () => JSON.stringify(o) });
    if (u.includes("gemini-2.5-flash:generateContent")) {
      ctrAttempt++;
      // Simulate malformed/incomplete 1st response to prove retry works (never returns fake 72/72/72!)
      if (ctrAttempt === 1) {
        return J({ candidates: [{ content: { parts: [{ text: "{}" }] } }] });
      }
      return J({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    textOccluded: true,
                    fakeUiDetected: true,
                    contrast: 85,
                    color: 82,
                    mobile: 80,
                    safe: 75,
                    issues: ["글자 일부가 머리에 가려짐", "텍스트 가독성이 좋고 선명합니다"],
                    strengths: ["배경 대비가 뚜렷함"],
                    tip: "인물을 아래로 내리고 모서리 아이콘을 제거하세요.",
                    autofixPrompt: "인물을 아래로 내려 글자가 가리지 않게 하고 모서리 불필요한 표시를 완전히 제거해 줘",
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    return J({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: "image/png", data: tinyPngB64 } }],
          },
        },
      ],
    });
  };
  const sAi = await runServer({
    dir: ROOT,
    dataDir: aiTmp,
    env: { DB: "json", PAYMENTS: "mock", GEMINI_API_KEY: "test-fake-gemini-key-1234567890" },
    port: 0,
    fetch: fakeAiFetch,
    log: () => {},
  });
  try {
    const G = makeClient(sAi.url);
    let rg = await G.req("/api/me");
    assert.equal(rg.data.guestCredits, 3);
    assert.ok(G.jar.get("cf_gid"));

    // 1st single generation -> 3 -> 2 credits + saved to server-side library!
    rg = await G.req("/api/ai-thumbnail", {
      method: "POST",
      json: { headline: "테스트 문구", scenePrompt: "스튜디오", count: 1 },
    });
    assert.equal(rg.status, 200);
    assert.equal(rg.data.credits, 2);
    assert.equal(rg.data.cost, 1);
    const savedId1 = rg.data.results[0].id;
    const savedUrl1 = rg.data.results[0].imageUrl;
    assert.match(savedId1, /^lib_/);
    assert.equal(savedUrl1, `/api/library/${savedId1}/image`);

    // Prompt must NEVER prime image model with "18%", "16:49", "MrBeast", or "timestamp overlay"
    // And Korean headline without face photo should default to a fictional Korean persona
    const firstPrompt = aiCalls[0].body.contents[0].parts.find((p) => p.text).text;
    assert.match(firstPrompt, /CLEAN FULL-BLEED PHOTOGRAPH RULE/);
    assert.match(firstPrompt, /Fictional Person Rule/);
    assert.match(firstPrompt, /fictional Korean person/i);
    assert.doesNotMatch(firstPrompt, /18%|16:49|12:48|MrBeast|timestamp overlay/i);

    // Server library persists across reload (new GET /api/library with same cf_gid cookie)
    let rLib = await G.req("/api/library");
    assert.equal(rLib.status, 200);
    assert.equal(rLib.data.items.length, 1);
    assert.equal(rLib.data.items[0].id, savedId1);
    const imgRes = await G.req(savedUrl1);
    assert.equal(imgRes.status, 200);

    // Trying 3-variant with only 2 credits left -> 402 OUT_OF_CREDITS (zero Gemini call!)
    const callsBefore402 = aiCalls.length;
    rg = await G.req("/api/ai-thumbnail", {
      method: "POST",
      json: { headline: "테스트", scenePrompt: "스튜디오", count: 3 },
    });
    assert.equal(rg.status, 402);
    assert.equal(rg.data.code, "OUT_OF_CREDITS");
    assert.equal(aiCalls.length, callsBefore402);

    // Exhaust remaining 2 guest credits -> edit using relative /api/library/:id/image reference!
    rg = await G.req("/api/ai-thumbnail", { method: "POST", json: { headline: "2", count: 1 } });
    assert.equal(rg.data.credits, 1);
    rg = await G.req("/api/ai-thumbnail", {
      method: "POST",
      json: { headline: "3", editInstruction: "인물을 아래로 내리고 글자를 크게", referenceImages: [savedUrl1] },
    });
    assert.equal(rg.status, 200);
    assert.equal(rg.data.credits, 0);
    const editCallParts = aiCalls[aiCalls.length - 1].body.contents[0].parts;
    assert.ok(editCallParts.some((p) => p.inlineData?.data === tinyPngB64), "Server must resolve /api/library/:id/image reference");
    assert.match(editCallParts.find((p) => p.text).text, /CRITICAL EDIT EXECUTION/);
    rg = await G.req("/api/ai-thumbnail", { method: "POST", json: { headline: "4", count: 1 } });
    assert.equal(rg.status, 402);
    ok("guest credit deduction (3 -> 2 -> 1 -> 0), clean prompts, server library persistence, and relative-ref edits work");

    // Guest signs up -> guest library (3 items) seamlessly migrates to user account + delete/clear works!
    await G.req("/api/auth/signup", { method: "POST", json: { email: "migrated@example.com", password: "strong password 123" } });
    rLib = await G.req("/api/library");
    assert.equal(rLib.data.items.length, 3);
    let rDel = await G.req(`/api/library/${savedId1}`, { method: "DELETE" });
    assert.equal(rDel.status, 200);
    rLib = await G.req("/api/library");
    assert.equal(rLib.data.items.length, 2);
    rDel = await G.req("/api/library", { method: "DELETE" });
    assert.equal(rDel.status, 200);
    rLib = await G.req("/api/library");
    assert.equal(rLib.data.items.length, 0);
    ok("server library migrates guest items on signup and supports single delete & clear all");

    // Logged-in user 2-stage A/B/C Identity Lock -> B & C receive Variant A image + SUBJECT IDENTITY LOCK, deducts 3 credits
    // Note: since guest already spent 3 credits from 127.0.0.1, signup grants 0 free credits (anti-farming); grant 3 test credits for A/B/C test
    const U = makeClient(sAi.url);
    const rSignU = await U.req("/api/auth/signup", { method: "POST", json: { email: "abc@example.com", password: "strong password 123" } });
    assert.equal(rSignU.data.user.credits, 0, "Signup after guest IP exhaustion must NOT grant fresh free credits");
    const uRec = await sAi.store.get("users", rSignU.data.user.id);
    await sAi.store.put("users", uRec.id, { ...uRec, plan: "starter", credits: 3 });
    const startIdx = aiCalls.length;
    let ru = await U.req("/api/ai-thumbnail", {
      method: "POST",
      json: { headline: "동일 인물 테스트", scenePrompt: "개발자 스튜디오", count: 3 },
    });
    assert.equal(ru.status, 200);
    assert.equal(ru.data.results.length, 3);
    assert.equal(ru.data.credits, 0);
    assert.equal(ru.data.cost, 3);
    const callB = aiCalls[startIdx + 1].body.contents[0].parts;
    const callC = aiCalls[startIdx + 2].body.contents[0].parts;
    assert.ok(callB.some((p) => p.inlineData?.data === tinyPngB64), "Variant B must receive Variant A identity reference");
    assert.ok(callC.some((p) => p.inlineData?.data === tinyPngB64), "Variant C must receive Variant A identity reference");
    assert.match(callB.find((p) => p.text).text, /SUBJECT IDENTITY LOCK/);
    ok("2-stage A/B/C identity lock passes Variant A into B & C and deducts 3 credits");

    // Vision AI CTR diagnosis retries incomplete 1st call, moves praise into strengths, penalizes flaws, & persists to library
    const abcLibId = ru.data.results[0].id;
    let rc = await U.req("/api/ctr-diagnose", {
      method: "POST",
      json: { imageDataUrl: ru.data.results[0].imageUrl, libraryId: abcLibId, headline: "테스트", lang: "ko" },
    });
    assert.equal(rc.status, 200);
    assert.equal(rc.data.ok, true);
    assert.equal(rc.data.source, "vision-ai");
    assert.equal(ctrAttempt, 2, "Should retry once when 1st Vision AI response is incomplete");
    assert.equal(rc.data.textOccluded, true);
    assert.equal(rc.data.fakeUiDetected, true);
    assert.ok(rc.data.total <= 66, `Expected occluded+fakeUI score <= 66, got ${rc.data.total}`);
    assert.ok(!rc.data.issues.some((s) => s.includes("가독성이 좋고")), "Praise must NOT stay in issues");
    assert.ok(rc.data.strengths.some((s) => s.includes("가독성이 좋고")), "Praise should be reclassified into strengths");
    const lastCtrCall = aiCalls[aiCalls.length - 1].body;
    assert.equal(lastCtrCall.generationConfig.thinkingConfig.thinkingBudget, 0);
    assert.ok(lastCtrCall.generationConfig.responseSchema);
    const rLibAfterCtr = await U.req("/api/library");
    const scoredItem = rLibAfterCtr.data.items.find((x) => x.id === abcLibId);
    assert.equal(scoredItem.ctrScore, rc.data.total);
    ok("Vision AI CTR retries incomplete output, separates strengths from warnings, and persists score to library");

    // 14. Studio 3.0 APIs: Collections, Brand Kits (SSRF-safe), Style DNA, SEO, Repurpose (5 formats), Clip Radar, & 4-variant Brand+Product prompt
    let rCol = await U.req("/api/collections", { method: "POST", json: { name: "12월 창업 시리즈", color: "#3B82F6" } });
    assert.equal(rCol.status, 201);
    const colId = rCol.data.item.id;
    let rPatch = await U.req(`/api/library/${abcLibId}`, { method: "PATCH", json: { collectionId: colId } });
    assert.equal(rPatch.status, 200);
    assert.equal(rPatch.data.item.collectionId, colId);
    let rColDel = await U.req(`/api/collections/${colId}`, { method: "DELETE" });
    assert.equal(rColDel.status, 200);
    const rLibAfterColDel = await U.req("/api/library");
    const keptThumb = rLibAfterColDel.data.items.find((x) => x.id === abcLibId);
    assert.ok(keptThumb, "Deleting a collection must NEVER delete thumbnails");
    assert.equal(keptThumb.collectionId, null);
    ok("Studio 3.0 collections CRUD assigns thumbnails and preserves them on collection delete");

    // SSRF guard on brand-extract + Brand Kit & Style DNA CRUD
    let rSsrf = await U.req("/api/brand-extract", { method: "POST", json: { url: "http://127.0.0.1:4173/admin" } });
    assert.equal(rSsrf.status, 400);
    let rBrk = await U.req("/api/brand-kits", {
      method: "POST",
      json: { name: "Connect AI", primaryColor: "#3B82F6", accentColor: "#F59E0B", tone: "모던 테크" },
    });
    assert.equal(rBrk.status, 201);
    let rSty = await U.req("/api/styles", {
      method: "POST",
      json: { formulaName: "미드나잇 림라이트", palette: ["#0B1020", "#3B82F6", "#F59E0B", "#FFFFFF"], promptSnippet: "Dark obsidian rim light" },
    });
    assert.equal(rSty.status, 201);
    let rForm = await U.req("/api/style-formula", {
      method: "POST",
      json: { imageDataUrl: `data:image/png;base64,${tinyPngB64}`, label: "테스트" },
    });
    assert.equal(rForm.status, 200);
    assert.equal(rForm.data.ok, true);
    assert.equal(rForm.data.formula.palette.length, 4);
    ok("Studio 3.0 Brand Kits (with SSRF guard) and Style DNA CRUD + extractor work");

    // Growth Suite (무료): SEO (no fabricated timestamps!), Repurpose (5 formats), Clip Radar
    let rSeo = await U.req("/api/seo-generate", { method: "POST", json: { topic: "AI 썸네일 클릭률 올리기", lang: "ko" } });
    assert.equal(rSeo.status, 200);
    assert.equal(rSeo.data.ok, true);
    assert.ok(rSeo.data.seo.titles.length >= 3 && rSeo.data.seo.tags.length >= 5);
    assert.ok(rSeo.data.seo.chapters[0].startsWith("[00:00]"));
    assert.ok(rSeo.data.seo.chapters.slice(1).every((c) => c.startsWith("[MM:SS]")), "Chapters must use [MM:SS] placeholders, never fabricated timestamps");
    for (const fmt of ["blog", "newsletter", "social", "infographic", "shorts_script"]) {
      const rRp = await U.req("/api/repurpose", { method: "POST", json: { topic: "AI 썸네일 전략", format: fmt, lang: "ko" } });
      assert.equal(rRp.status, 200);
      assert.equal(rRp.data.ok, true);
      assert.ok(rRp.data.result.content.length > 20);
    }
    let rClips = await U.req("/api/clip-radar", { method: "POST", json: { topic: "1인 창업 성장기", lang: "ko" } });
    assert.equal(rClips.status, 200);
    assert.equal(rClips.data.ok, true);
    assert.equal(rClips.data.clips.length, 4);
    ok("Studio 3.0 Growth Suite (SEO, 5-format Repurpose, 4-clip Radar) works at 0 credits");

    // 4-variant generation with Product photo + Brand Kit + Style DNA prompt injection (needs 4 cr -> upgrade via mock checkout)
    const U4 = makeClient(sAi.url);
    let r4 = await U4.req("/api/auth/signup", { method: "POST", json: { email: "pro4@example.com", password: "strong password 123" } });
    const csrf4 = r4.data.csrf;
    const u4Rec = await sAi.store.get("users", r4.data.user.id);
    await sAi.store.put("users", u4Rec.id, { ...u4Rec, credits: 10 });
    const idxBefore4 = aiCalls.length;
    r4 = await U4.req("/api/ai-thumbnail", {
      method: "POST",
      json: {
        headline: "4안 프로 테스트",
        scenePrompt: "테크 스튜디오",
        count: 4,
        productImage: `data:image/png;base64,${tinyPngB64}`,
        brandKit: rBrk.data.item,
        styleDna: rSty.data.item,
      },
    });
    assert.equal(r4.status, 200);
    assert.equal(r4.data.results.length, 4);
    assert.equal(r4.data.cost, 4);
    assert.equal(r4.data.credits, 6);
    const p4 = aiCalls[idxBefore4].body.contents[0].parts.find((p) => p.text).text;
    assert.match(p4, /Featured Product \/ Prop Integration/);
    assert.match(p4, /Brand Color Harmony/);
    assert.match(p4, /Applied Visual Formula/);
    assert.ok(csrf4);
    ok("Studio 3.0 4-variant generation injects Product + Brand Kit + Style DNA and deducts 4 credits");

    // 15. Full server restart persistence test (library metadata + image files survive complete process restart!)
    const savedBeforeRestart = (await U4.req("/api/library")).data.items;
    assert.equal(savedBeforeRestart.length, 4);
    const u4SidCookie = U4.jar.get("sid");
    await sAi.close();

    const sAiRestarted = await runServer({
      dir: ROOT,
      dataDir: aiTmp,
      env: { DB: "json", PAYMENTS: "mock", GEMINI_API_KEY: "test-fake-gemini-key-1234567890" },
      port: 0,
      fetch: fakeAiFetch,
      log: () => {},
    });
    try {
      const U4After = makeClient(sAiRestarted.url);
      U4After.jar.set("sid", u4SidCookie);
      const libAfterRestart = await U4After.req("/api/library");
      assert.equal(libAfterRestart.status, 200);
      assert.equal(libAfterRestart.data.items.length, 4);
      const imgAfterRestart = await U4After.req(libAfterRestart.data.items[0].imageUrl);
      assert.equal(imgAfterRestart.status, 200);
      ok("server library & images survive a complete server shutdown and restart");

      // 16. Anti-spoofing IP quota protection:
      // Without TRUST_PROXY, client-supplied X-Forwarded-For MUST be ignored (cannot bypass IP cap by spoofing header!)
      const WipedGuest = makeClient(sAiRestarted.url);
      let rWiped = await WipedGuest.req("/api/me");
      assert.equal(rWiped.data.guestCredits, 0, "Wiping cookies from same IP must NOT restore 3 free guest credits");
      const rSpoofDirect = await makeClient(sAiRestarted.url).req("/api/me", {
        headers: { "x-forwarded-for": "203.0.113.88" },
      });
      assert.equal(rSpoofDirect.data.guestCredits, 0, "Spoofed X-Forwarded-For without TRUST_PROXY must be ignored");
      const callsBeforeWiped = aiCalls.length;
      rWiped = await WipedGuest.req("/api/ai-thumbnail", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.99" },
        json: { headline: "abuse test", count: 1 },
      });
      assert.equal(rWiped.status, 402);
      assert.equal(rWiped.data.code, "OUT_OF_CREDITS");
      assert.equal(aiCalls.length, callsBeforeWiped, "Blocked IP must NOT trigger Gemini call even with spoofed XFF");
      ok("direct server ignores spoofed X-Forwarded-For and blocks cookie-wipe abuse (0 Gemini calls)");
    } finally {
      await sAiRestarted.close();
    }

    // Behind a trusted proxy (TRUST_PROXY=1), server uses RIGHTMOST proxy-appended hop (ignores client-prepended spoof!)
    const pxTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-px-"));
    const sPx = await runServer({
      dir: ROOT,
      dataDir: pxTmp,
      env: { DB: "json", PAYMENTS: "mock", GEMINI_API_KEY: "test-fake-gemini-key-1234567890", TRUST_PROXY: "1", FREE_AI_RPM: "5" },
      port: 0,
      fetch: fakeAiFetch,
      log: () => {},
    });
    try {
      const Attacker = makeClient(sPx.url);
      // Exhaust 3 credits from real proxy IP 203.0.113.55 while prepending fake leftmost IPs
      for (let i = 0; i < 3; i++) {
        const rgp = await Attacker.req("/api/ai-thumbnail", {
          method: "POST",
          headers: { "x-forwarded-for": `10.0.0.${i + 1}, 203.0.113.55` },
          json: { headline: `px ${i}`, count: 1 },
        });
        assert.equal(rgp.status, 200);
      }
      // Fresh cookie + different fake leftmost IP + forged CF-Connecting-IP, SAME rightmost proxy IP -> MUST be 0 credits!
      const AttackerWiped = makeClient(sPx.url);
      const rBlockedPx = await AttackerWiped.req("/api/me", {
        headers: {
          "x-forwarded-for": "1.2.3.4, 203.0.113.55",
          "cf-connecting-ip": "198.51.100.222",
          "true-client-ip": "198.51.100.223",
          "fly-client-ip": "198.51.100.224",
        },
      });
      assert.equal(rBlockedPx.data.guestCredits, 0, "Spoofing leftmost XFF or non-configured proxy headers must NOT reset quota");
      // Different rightmost proxy IP -> gets clean 3 credits
      const LegitOther = makeClient(sPx.url);
      const rLegitPx = await LegitOther.req("/api/me", {
        headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.77" },
      });
      assert.equal(rLegitPx.data.guestCredits, 3);

      // Rate-limit test on free AI endpoint behind trusted proxy (FREE_AI_RPM=5)
      const Spammer = makeClient(sPx.url);
      for (let i = 0; i < 5; i++) {
        const rs = await Spammer.req("/api/seo-generate", {
          method: "POST",
          headers: { "x-forwarded-for": `9.9.9.${i}, 198.51.100.42` },
          json: { topic: "rate limit test", lang: "en" },
        });
        assert.equal(rs.status, 200);
      }
      const rBlocked = await Spammer.req("/api/seo-generate", {
        method: "POST",
        headers: { "x-forwarded-for": "8.8.8.8, 198.51.100.42", "cf-connecting-ip": "203.0.113.99" },
        json: { topic: "rate limit test", lang: "en" },
      });
      assert.equal(rBlocked.status, 429);
      assert.equal(rBlocked.data.code, "RATE_LIMITED");
      ok("TRUST_PROXY=1 uses configured proxy header only (blocks leftmost XFF & forged CF/Fly headers) & enforces 429");
    } finally {
      await sPx.close();
      fs.rmSync(pxTmp, { recursive: true, force: true });
    }

    // 17. Deployed production lockdown: mock payments disabled, IP-shared signup credits, daily free AI cap, dynamic sitemap/OG & CSP/HSTS/Cache
    const prodTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-prod-"));
    const prodUrl = "https://clickframe-studio.onrender.com";
    const sProd = await runServer({
      dir: ROOT,
      dataDir: prodTmp,
      env: {
        DB: "json",
        PAYMENTS: "mock",
        RENDER_EXTERNAL_URL: prodUrl,
        GEMINI_API_KEY: "test-fake-gemini-key-1234567890",
        GUEST_IP_FREE_CAP: "3",
        MAX_SIGNUPS_PER_IP: "2",
        DAILY_FREE_AI_CAP: "4",
        ADMIN_EMAILS: "owner@example.com",
        ADMIN_SECRET: "super-secret-admin-key-2026-test",
        SUPPORT_EMAIL: "support@clickframe-test.example",
      },
      port: 0,
      fetch: fakeAiFetch,
      log: () => {},
    });
    try {
      // Dynamic sitemap, robots, absolute og:image (rewritten at request time with ZERO hardcoded onrender.com in static index.html), CSP, HSTS, and static cache headers
      const rawIndexHtml = fs.readFileSync(path.join(ROOT, "my-version", "index.html"), "utf8");
      assert.ok(!rawIndexHtml.includes("onrender.com"), "Static index.html must not hardcode onrender.com");
      const rHome = await fetch(sProd.url + "/");
      const homeHtml = await rHome.text();
      assert.ok(homeHtml.includes(`${prodUrl}/og-cover.jpg`), "og:image must be dynamically rewritten to absolute URL");
      assert.ok(homeHtml.includes(`rel="alternate" hreflang="ko" href="${prodUrl}/?lang=ko"`), "hreflang alternates must be injected per live host");
      assert.ok(homeHtml.includes(`${prodUrl}/logo-1024.png`), "JSON-LD Organization logo must use the live host");
      assert.ok(homeHtml.includes('src="./lang-init.js"'), "first-paint language bootstrap must be present");
      assert.ok(homeHtml.includes(`rel="canonical" href="${prodUrl}/"`), "canonical must be dynamically rewritten to absolute URL");
      assert.ok(rHome.headers.get("content-security-policy")?.includes("script-src 'self'"));
      assert.ok(rHome.headers.get("strict-transport-security")?.includes("max-age="));
      assert.equal(rHome.headers.get("cache-control"), "no-cache");

      // Waitlist endpoint works cleanly when live billing is not yet enabled
      const rWlBad = await makeClient(sProd.url).req("/api/waitlist", { method: "POST", json: { email: "not-an-email" } });
      assert.equal(rWlBad.status, 400);
      const rWlOk = await makeClient(sProd.url).req("/api/waitlist", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.30" },
        json: { email: "creator@example.com", tier: "pro", billing: "annual", lang: "ko" },
      });
      assert.equal(rWlOk.status, 201);
      assert.equal(rWlOk.data.alreadyRegistered, false);
      const rWlDup = await makeClient(sProd.url).req("/api/waitlist", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.30" },
        json: { email: "creator@example.com", tier: "pro", billing: "annual", lang: "ko" },
      });
      assert.equal(rWlDup.status, 200);
      assert.equal(rWlDup.data.alreadyRegistered, true);

      // Admin waitlist export security in deployed mode:
      // 1) Unauthenticated -> 401; wrong X-Admin-Secret -> 401
      const rWlUnauth = await makeClient(sProd.url).req("/api/admin/waitlist");
      assert.equal(rWlUnauth.status, 401);
      const rWlWrongSecret = await makeClient(sProd.url).req("/api/admin/waitlist", {
        headers: { "x-admin-secret": "wrong-secret-000000" },
      });
      assert.equal(rWlWrongSecret.status, 401);

      // 2) Password signup squatting with ADMIN_EMAILS in deployed mode -> BLOCKED 403 ADMIN_OAUTH_ONLY!
      const Squatter = makeClient(sProd.url);
      const rSquat = await Squatter.req("/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.90" },
        json: { email: "owner@example.com", password: "strongpassword123" },
      });
      assert.equal(rSquat.status, 403);
      assert.equal(rSquat.data.code, "ADMIN_OAUTH_ONLY");

      // 3) Valid X-Admin-Secret header -> 200 JSON + CSV export
      const rWlSecret = await makeClient(sProd.url).req("/api/admin/waitlist", {
        headers: { "x-admin-secret": "super-secret-admin-key-2026-test" },
      });
      assert.equal(rWlSecret.status, 200);
      assert.equal(rWlSecret.data.count, 1);
      assert.equal(rWlSecret.data.items[0].email, "creator@example.com");

      const rWlCsv = await makeClient(sProd.url).req("/api/admin/waitlist?format=csv", {
        headers: { "x-admin-secret": "super-secret-admin-key-2026-test" },
      });
      assert.equal(rWlCsv.status, 200);
      assert.ok(String(rWlCsv.text).includes("email,tier,billing,lang,created,updatedAt"));
      assert.ok(String(rWlCsv.text).includes('"creator@example.com"'));

      // 4) Unverified OAuth user with ADMIN_EMAILS must STILL be refused (emailVerified !== true -> 403),
      //    while verified OAuth admin (emailVerified === true) succeeds (200)
      const unvUser = { id: "u_unv_adm", email: "owner@example.com", via: "kakao", emailVerified: false, plan: "free", credits: 0 };
      await sProd.store.put("users", unvUser.id, unvUser);
      await sProd.store.put("sessions", crypto.createHash("sha256").update("tok_unv").digest("hex"), {
        user: unvUser.id, csrf: "c1", expires: Date.now() + 60_000,
      });
      const rUnvAdmin = await fetch(sProd.url + "/api/admin/waitlist", { headers: { Cookie: "sid=tok_unv" } });
      assert.equal(rUnvAdmin.status, 403, "Unverified OAuth email must NOT gain admin privileges");

      const verUser = { id: "u_ver_adm", email: "owner@example.com", via: "google", emailVerified: true, plan: "free", credits: 0 };
      await sProd.store.put("users", verUser.id, verUser);
      await sProd.store.put("sessions", crypto.createHash("sha256").update("tok_ver").digest("hex"), {
        user: verUser.id, csrf: "c2", expires: Date.now() + 60_000,
      });
      const rVerAdmin = await fetch(sProd.url + "/api/admin/waitlist", { headers: { Cookie: "sid=tok_ver" } });
      assert.equal(rVerAdmin.status, 200, "Verified OAuth admin must access /api/admin/waitlist");

      // 5) /privacy and /terms pages return HTTP 200 with real injected contact email (no raw placeholder)
      const rPriv = await fetch(sProd.url + "/privacy");
      assert.equal(rPriv.status, 200);
      const privHtml = await rPriv.text();
      assert.ok(privHtml.includes("Privacy Policy"));
      assert.ok(privHtml.includes("mailto:support@clickframe-test.example"));
      assert.ok(!privHtml.includes("owner@example.com"), "Admin email must never leak onto /privacy");
      assert.ok(!privHtml.includes("__SUPPORT_EMAIL__"));
      const rTerms = await fetch(sProd.url + "/terms");
      assert.equal(rTerms.status, 200);
      const termsHtml = await rTerms.text();
      assert.ok(termsHtml.includes("Terms of Service"));
      assert.ok(termsHtml.includes("mailto:support@clickframe-test.example"));

      const rCss = await fetch(sProd.url + "/style.css");
      assert.ok(rCss.headers.get("cache-control")?.includes("max-age=300"));

      const rSm = await fetch(sProd.url + "/sitemap.xml");
      const smText = await rSm.text();
      assert.ok(smText.includes(`<loc>${prodUrl}/</loc>`), "sitemap.xml must match live host");
      assert.ok(!smText.includes("clickframe.app"), "sitemap.xml must never point to clickframe.app");

      // Mock billing completely disabled in deployed mode
      const rPlans = await makeClient(sProd.url).req("/api/plans");
      assert.equal(rPlans.data.billingEnabled, false);
      assert.equal(rPlans.data.providers.length, 0, "Public deployed site must not advertise mock payment provider");

      // Guest uses 3 free credits on IP 198.51.100.10, then tries to farm free credits via new signups
      const FarmerGuest = makeClient(sProd.url);
      for (let i = 0; i < 3; i++) {
        const gRes = await FarmerGuest.req("/api/ai-thumbnail", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.10" },
          json: { headline: `farm ${i}`, count: 1 },
        });
        assert.equal(gRes.status, 200);
      }

      const Farmer1 = makeClient(sProd.url);
      const rS1 = await Farmer1.req("/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.10" },
        json: { email: "farmer1@example.com", password: "strongpassword123" },
      });
      assert.equal(rS1.status, 201);
      assert.equal(rS1.data.user.credits, 0, "Signing up from an IP that exhausted free credits must grant 0 credits");
      const rWlNonAdmin = await Farmer1.req("/api/admin/waitlist", { headers: { "x-forwarded-for": "198.51.100.10" } });
      assert.equal(rWlNonAdmin.status, 403);

      // Trying to checkout with mock provider in deployed mode must be refused (403)
      const rMockChk = await Farmer1.req("/api/checkout", {
        method: "POST",
        headers: { "x-csrf-token": rS1.data.csrf, "x-forwarded-for": "198.51.100.10" },
        json: { tier: "team", billing: "annual", provider: "mock" },
      });
      assert.equal(rMockChk.status, 403);
      assert.equal(rMockChk.data.code, "BILLING_NOT_LIVE");

      const rMockPage = await Farmer1.req("/mock-pay/ord_fake", { headers: { "x-forwarded-for": "198.51.100.10" } });
      assert.equal(rMockPage.status, 403);
      const [whCode] = await sProd.webhook("mock", "{}", {});
      assert.equal(whCode, 403);

      // Trying to farm more accounts on same IP -> 2nd gets 0 credits, 3rd gets 429 SIGNUP_LIMIT_REACHED
      const Farmer2 = makeClient(sProd.url);
      const rS2 = await Farmer2.req("/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.10" },
        json: { email: "farmer2@example.com", password: "strongpassword123" },
      });
      assert.equal(rS2.status, 201);
      assert.equal(rS2.data.user.credits, 0);

      const Farmer3 = makeClient(sProd.url);
      const rS3 = await Farmer3.req("/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.10" },
        json: { email: "farmer3@example.com", password: "strongpassword123" },
      });
      assert.equal(rS3.status, 429);
      assert.equal(rS3.data.code, "SIGNUP_LIMIT_REACHED");

      // Global daily free AI circuit breaker (DAILY_FREE_AI_CAP=4; 3 already used above)
      const FreshUser = makeClient(sProd.url);
      const r4th = await FreshUser.req("/api/ai-thumbnail", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.20" },
        json: { headline: "4th daily free", count: 1 },
      });
      assert.equal(r4th.status, 200);
      const callsBeforeCap = aiCalls.length;
      const r5th = await FreshUser.req("/api/ai-thumbnail", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.20" },
        json: { headline: "5th blocked", count: 1 },
      });
      assert.equal(r5th.status, 503);
      assert.equal(r5th.data.code, "DAILY_FREE_LIMIT");
      assert.equal(aiCalls.length, callsBeforeCap, "Daily free cap must block BEFORE calling Gemini");
      ok("deployed mode blocks mock payments (403), stops IP signup credit farming (0 cr + 429), enforces daily free AI cap (503) & fixes sitemap/CSP/HSTS");
    } finally {
      await sProd.close();
      fs.rmSync(prodTmp, { recursive: true, force: true });
    }

    // 18. PayPal Live & Sandbox checkout + capture return + credit upgrade (with mocked PayPal REST API)
    const ppTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-pp-"));
    const ppCalls = [];
    const fakePayPalFetch = async (url, init = {}) => {
      const u = String(url);
      ppCalls.push({ url: u, method: init.method || "GET", body: init.body });
      if (u.endsWith("/v1/oauth2/token")) {
        return new Response(JSON.stringify({ access_token: "pp_tok_123" }), { status: 200 });
      }
      if (u.endsWith("/v2/checkout/orders") && init.method === "POST") {
        const reqBody = JSON.parse(init.body);
        assert.ok(reqBody.payment_source.paypal.experience_context.cancel_url.includes("/?checkout=canceled#cf-pricing"));
        assert.equal(reqBody.payment_source.paypal.experience_context.landing_page, "NO_PREFERENCE");
        return new Response(
          JSON.stringify({
            id: "PP_ORD_999",
            links: [{ rel: "payer-action", href: "https://www.paypal.com/checkoutnow?token=PP_ORD_999" }],
          }),
          { status: 201 }
        );
      }
      if (u.includes("/v2/checkout/orders/PP_ORD_999/capture")) {
        const orderBody = JSON.parse(ppCalls.find((c) => c.url.endsWith("/v2/checkout/orders")).body);
        const ordId = orderBody.purchase_units[0].custom_id;
        return new Response(
          JSON.stringify({
            id: "PP_ORD_999",
            status: "COMPLETED",
            purchase_units: [
              {
                custom_id: ordId,
                payments: {
                  captures: [{ id: "CAP_777", status: "COMPLETED", amount: { value: "228.00", currency_code: "USD" } }],
                },
              },
            ],
          }),
          { status: 201 }
        );
      }
      return new Response("not found", { status: 404 });
    };
    const sPp = await runServer({
      dir: ROOT,
      dataDir: ppTmp,
      env: {
        DB: "json",
        RENDER_EXTERNAL_URL: "https://clickframe-studio.onrender.com",
        PAYPAL_ENV: "live",
        PAYMENTS_LIVE: "1",
        PAYPAL_CLIENT_ID: "pp_client_live_test",
        PAYPAL_CLIENT_SECRET: "pp_secret_live_test",
      },
      port: 0,
      fetch: fakePayPalFetch,
      log: () => {},
    });
    try {
      const rH = await makeClient(sPp.url).req("/api/health");
      assert.equal(rH.data.billingEnabled, true);
      assert.equal(rH.data.testMode, false, "Explicit PAYPAL_ENV=live + PAYMENTS_LIVE=1 enables live billing");
      assert.deepEqual(rH.data.providers, ["paypal"]);

      const Buyer = makeClient(sPp.url);
      const rSup = await Buyer.req("/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.80" },
        json: { email: "ppbuyer@example.com", password: "strongpassword123" },
      });
      const rChk = await Buyer.req("/api/checkout", {
        method: "POST",
        headers: { "x-csrf-token": rSup.data.csrf, "x-forwarded-for": "198.51.100.80" },
        json: { tier: "pro", billing: "annual", provider: "paypal" },
      });
      assert.equal(rChk.status, 201);
      assert.equal(rChk.data.order.currency, "USD");
      assert.equal(rChk.data.order.amount, 228);
      assert.ok(rChk.data.checkoutUrl.includes("paypal.com/checkoutnow?token=PP_ORD_999"));
      assert.ok(ppCalls[0].url.startsWith("https://api-m.paypal.com/"), "Live PayPal must target api-m.paypal.com");

      // Simulate PayPal return callback -> captures order, upgrades user to Pro + 150 credits!
      const rRet = await Buyer.req(`/pay/return/paypal?order=${encodeURIComponent(rChk.data.orderId)}&token=PP_ORD_999`, {
        headers: { "x-forwarded-for": "198.51.100.80" },
      });
      assert.equal(rRet.status, 303);
      assert.ok(rRet.headers.get("location")?.includes("checkout=success"));

      const rMeAfter = await Buyer.req("/api/me", { headers: { "x-forwarded-for": "198.51.100.80" } });
      assert.equal(rMeAfter.data.user.plan, "pro");
      assert.equal(rMeAfter.data.user.credits, 1803, "Pro 12x Bulk ($228) must immediately grant all 1,800 credits");

      // /terms in live PayPal mode must accurately describe live one-time PayPal credit packs (not 'disabled')
      const rLiveTerms = await fetch(sPp.url + "/terms");
      const liveTermsHtml = await rLiveTerms.text();
      assert.ok(liveTermsHtml.includes("PayPal") && liveTermsHtml.includes("1회 결제"));
      assert.ok(liveTermsHtml.includes("부분 환불") && liveTermsHtml.includes("상업적"));
      assert.ok(liveTermsHtml.includes("미성년자") && liveTermsHtml.includes("30일 전"));
      assert.ok(!liveTermsHtml.includes("실결제가 비활성화되어 있으며"));

      // /privacy must include PayPal live data, Kakao domestic processor, honest Google API terms, cross-border transfers, 5yr retention, CPO, remedy agencies & revision history
      const rLivePrivacy = await fetch(sPp.url + "/privacy");
      const livePrivacyHtml = await rLivePrivacy.text();
      assert.ok(livePrivacyHtml.includes("PayPal") && livePrivacyHtml.includes("국외 이전"));
      assert.ok(livePrivacyHtml.includes("주식회사 카카오") && livePrivacyHtml.includes("ai.google.dev/gemini-api/terms"));
      assert.ok(livePrivacyHtml.includes("Google LLC") && livePrivacyHtml.includes("Render Services"));
      assert.ok(livePrivacyHtml.includes("5년") && livePrivacyHtml.includes("1833-6972") && livePrivacyHtml.includes("118"));
      assert.ok(livePrivacyHtml.includes("변경 이력") && !livePrivacyHtml.includes("scrypt"));
      assert.ok(!livePrivacyHtml.includes("Data Controller:</strong> ClickFrame AI Studio (대한민국"), "English GDPR section must not leak Korean placeholder");

      // Main page footer must include business/hosting info & contact, and NEVER 'Clean-Room AI App' or '$15 / mo'
      const rHome = await fetch(sPp.url + "/");
      const homeHtml = await rHome.text();
      assert.ok(homeHtml.includes("Render Services, Inc.") && homeHtml.includes("clickframe.help@gmail.com"));
      assert.ok(!homeHtml.includes("Clean-Room AI App"), "Internal 'Clean-Room AI App' text must be removed");
      assert.ok(!homeHtml.includes("$15 / mo"), "Legacy subscription fallback text must be removed");
      assert.ok(homeHtml.includes("cf-auth-consent") && homeHtml.includes("cf-checkout-consent") && homeHtml.includes("cf-delete-account-btn"));
      assert.ok(homeHtml.includes('data-density="simple"') && homeHtml.includes("cf-density-toggle") && homeHtml.includes("cf-pay-trust-bar"));
      assert.ok(homeHtml.includes("./showcase-before.jpg") && homeHtml.includes("./showcase-a.jpg") && homeHtml.includes("./showcase-b.jpg") && homeHtml.includes("./showcase-c.jpg"));
      for (const scImg of ["/showcase-before.jpg", "/showcase-a.jpg", "/showcase-b.jpg", "/showcase-c.jpg"]) {
        const rSc = await fetch(sPp.url + scImg);
        assert.equal(rSc.status, 200);
      }

      // Self-service account deletion (POST /api/auth/delete-account): requires auth (401), CSRF (403), then deletes user & clears session
      const AnonDel = makeClient(sPp.url);
      const rDelUnauth = await AnonDel.req("/api/auth/delete-account", { method: "POST", json: { confirm: true } });
      assert.equal(rDelUnauth.status, 401);
      const rDelNoCsrf = await Buyer.req("/api/auth/delete-account", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.80" },
        json: { confirm: true },
      });
      assert.equal(rDelNoCsrf.status, 403);
      const rDelOk = await Buyer.req("/api/auth/delete-account", {
        method: "POST",
        headers: { "x-csrf-token": rMeAfter.data.csrf, "x-forwarded-for": "198.51.100.80" },
        json: { confirm: true },
      });
      assert.equal(rDelOk.status, 200);
      assert.equal(rDelOk.data.deleted, true);
      const rMeDeleted = await Buyer.req("/api/me", { headers: { "x-forwarded-for": "198.51.100.80" } });
      assert.equal(rMeDeleted.data.authenticated, false);
      const rLoginDeleted = await Buyer.req("/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.80" },
        json: { email: "ppbuyer@example.com", password: "strongpassword123" },
      });
      assert.equal(rLoginDeleted.status, 401, "Deleted account must no longer be able to log in");
      ok("PayPal live checkout, statutory /terms & /privacy, clean footer, consent UI & self-service account deletion work end-to-end");

      // 19. Growth & SEO upgrade: Accept-Language, ?lang=xx canonical, JSON-LD, promo codes, referrals (+2/+5) & admin credit grant
      const rEn = await fetch(sPp.url + "/", { headers: { "Accept-Language": "en-US,en;q=0.9" } });
      assert.match(rEn.headers.get("vary") || "", /Accept-Language/i);
      const enHtml = await rEn.text();
      assert.match(enHtml, /<html lang="en"/);
      assert.equal((enHtml.match(/rel="alternate" hreflang=/g) || []).length, 13);
      assert.match(enHtml, /application\/ld\+json/);
      const rJa = await fetch(sPp.url + "/?lang=ja", { headers: { "Accept-Language": "en-US" } });
      const jaHtml = await rJa.text();
      assert.match(jaHtml, /<html lang="ja"/);
      assert.ok(jaHtml.includes('rel="canonical" href="https://clickframe-studio.onrender.com/?lang=ja"'));
      const rRobots = await (await fetch(sPp.url + "/robots.txt")).text();
      assert.ok(rRobots.includes("Disallow: /api/") && rRobots.includes("Disallow: /auth/"));

      const grTmp = fs.mkdtempSync(path.join(os.tmpdir(), "cf-gr-"));
      const sGr = await runServer({
        dir: ROOT,
        dataDir: grTmp,
        env: { DB: "json", ADMIN_SECRET: "super-secret-admin-key-123456", TRUST_PROXY: "1" },
        port: 0,
        log: () => {},
      });
      try {
        const RefA = makeClient(sGr.url);
        const rA = await RefA.req("/api/auth/signup", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.10" },
          json: { email: "referrer@example.com", password: "strongpassword123" },
        });
        assert.equal(rA.status, 201);
        const refCode = rA.data.user.refCode;
        assert.match(refCode, /^[A-Z0-9]{8}$/);

        // Admin creates promo code LAUNCH10 (maxUses: 1, credits: 10)
        const rMkPromo = await RefA.req("/api/admin/promo", {
          method: "POST",
          headers: { "x-admin-secret": "super-secret-admin-key-123456", "x-forwarded-for": "203.0.113.10" },
          json: { code: "launch-10", credits: 10, maxUses: 1, note: "launch test" },
        });
        assert.equal(rMkPromo.status, 201);
        assert.equal(rMkPromo.data.promo.code, "LAUNCH-10");

        // Referred friend signs up from another IP with refCode -> gets 3 + 2 = 5 credits, referrer gets +5 (3 + 5 = 8)
        const RefB = makeClient(sGr.url);
        const rB = await RefB.req("/api/auth/signup", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.20" },
          json: { email: "friend@example.com", password: "strongpassword123", ref: refCode.toLowerCase() },
        });
        assert.equal(rB.status, 201);
        assert.equal(rB.data.user.credits, 5, "Referred user gets 3 free + 2 referral bonus credits");
        assert.equal(rB.data.referralBonus, 2);

        const rMeA = await RefA.req("/api/me", { headers: { "x-forwarded-for": "203.0.113.10" } });
        assert.equal(rMeA.data.user.credits, 8, "Referrer gets +5 bonus credits");
        assert.equal(rMeA.data.referral.invited, 1);
        assert.equal(rMeA.data.referral.earnedCredits, 5);

        // Friend redeems promo code LAUNCH-10 -> 5 + 10 = 15 credits; second attempt returns 409
        const rRedeem1 = await RefB.req("/api/promo/redeem", {
          method: "POST",
          headers: { "x-csrf-token": rB.data.csrf, "x-forwarded-for": "203.0.113.20" },
          json: { code: " launch-10 " },
        });
        assert.equal(rRedeem1.status, 200);
        assert.equal(rRedeem1.data.credits, 15);
        const rRedeem2 = await RefB.req("/api/promo/redeem", {
          method: "POST",
          headers: { "x-csrf-token": rB.data.csrf, "x-forwarded-for": "203.0.113.20" },
          json: { code: "LAUNCH-10" },
        });
        assert.equal(rRedeem2.status, 409);

        // Referrer trying to redeem exhausted maxUses=1 promo code gets 409 USED_UP
        const rRedeemExhausted = await RefA.req("/api/promo/redeem", {
          method: "POST",
          headers: { "x-csrf-token": rMeA.data.csrf, "x-forwarded-for": "203.0.113.10" },
          json: { code: "LAUNCH-10" },
        });
        assert.equal(rRedeemExhausted.status, 409);
        assert.equal(rRedeemExhausted.data.code, "USED_UP");

        // Manual admin credit grant works
        const rGrant = await RefA.req("/api/admin/credits/grant", {
          method: "POST",
          headers: { "x-admin-secret": "super-secret-admin-key-123456", "x-forwarded-for": "203.0.113.10" },
          json: { email: "friend@example.com", credits: 7, reason: "creator outreach" },
        });
        assert.equal(rGrant.status, 200);
        assert.equal(rGrant.data.credits, 22);
        ok("SEO (Accept-Language, hreflang, JSON-LD, robots) + promo redeem + referral (+2/+5) + admin credit grant work end-to-end");
      } finally {
        await sGr.close();
        fs.rmSync(grTmp, { recursive: true, force: true });
      }
    } finally {
      await sPp.close();
      fs.rmSync(ppTmp, { recursive: true, force: true });
    }
  } finally {
    try { await sAi.close(); } catch {}
    fs.rmSync(aiTmp, { recursive: true, force: true });
  }

  console.log(`\n${passed} passed`);
} finally {
  await s.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
