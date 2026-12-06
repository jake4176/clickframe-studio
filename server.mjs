import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadEnv, guardTestMode } from "./lib/env.mjs";
import { openStore } from "./lib/store.mjs";
import { makeAuth, cookies, newId } from "./lib/auth.mjs";
import { TIERS, PLANS, currencyFor, resolvePlanId, priceOf } from "./lib/plans.mjs";
import { provider, missingEnv, amountMatches, minor, major, refundOrder } from "./lib/payments/index.mjs";
import { loginProvider, enabledLogins, redirectUris, startLogin, finishLogin, sameState } from "./lib/oauth.mjs";
import { signMock } from "./lib/webhooks.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SITE_DIR = path.join(__dirname, "my-version");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const STYLE_DIRECTIONS = {
  cinema: "Netflix documentary poster grade, ultra-photorealistic 35mm cinema lens shallow depth of field, moody chiaroscuro studio key light, subtle dramatic amber rim light, clean negative space for bold editorial typography, zero cheap clipart or boxy borders",
  viral: "Top viral YouTube creator photography (MrBeast / Veritasium grade), ultra-sharp hyper-detailed expressive close-up, vibrant high-contrast complementary color grading (electric cyan & warm gold rim light), explosive depth and dynamic energy, scroll-stopping clarity on small mobile screens",
  tech: "Sleek flagship tech keynote review photography (MKBHD / Apple aesthetic), matte obsidian studio with precision rim lighting, glossy hardware reflections, razor-sharp crisp focus, bold modern geometric typography",
  wealth: "High-trust founder & business breakthrough photography, dramatic dark emerald and luxury gold studio atmosphere, glowing subtle upward financial chart bokeh in deep background, crisp editorial contrast",
  breaking: "Urgent breaking-news magazine cover photography, dramatic high-contrast spotlight, bold crimson & white accent tension, intense documentary realism",
  vlog: "Cinematic golden-hour lifestyle film photography, Kodak Portra 400 warm color grading, creamy lens bokeh, authentic human emotion, clean modern editorial headline",
};

const EXPRESSION_DIRECTIONS = {
  keep: "Keep the person's natural facial expression from the reference photo while upgrading studio lighting and photographic sharpness.",
  shock: "Transform the person's facial expression to genuine wide-eyed astonishment and jaw-dropped amazement while strictly preserving their exact facial identity.",
  confident: "Give the person a sharp, charismatic, confident founder smirk and direct eye contact with the camera while strictly preserving their exact facial identity.",
  intense: "Give the person an intense, deeply focused, determined cinematic gaze with dramatic side lighting while strictly preserving their exact facial identity.",
  worried: "Give the person a tense, dramatic 'what went wrong?' concerned expression with moody contrast while strictly preserving their exact facial identity.",
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

function formatMoney(amount, currency) {
  const c = String(currency || "KRW").toUpperCase();
  if (c === "KRW") return `₩${Number(amount).toLocaleString("ko-KR")}`;
  if (c === "JPY") return `¥${Number(amount).toLocaleString("ja-JP")}`;
  if (c === "EUR") return `€${Number(amount).toLocaleString("en-US")}`;
  return `$${Number(amount).toLocaleString("en-US")}`;
}

function parseYouTubeId(input) {
  const raw = String(input || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
    const v = u.searchParams.get("v");
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const parts = u.pathname.split("/").filter(Boolean);
    for (const prefix of ["shorts", "embed", "live"]) {
      const idx = parts.indexOf(prefix);
      if (idx !== -1 && parts[idx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[idx + 1])) {
        return parts[idx + 1];
      }
    }
  } catch {}
  return null;
}

function buildHooksFromTitle(title, lang) {
  const clean = String(title || "")
    .replace(/\[[^\]]*\]|\([^)]*\)|#[^\s]+/g, " ")
    .replace(/[|•·—–\-:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean.split(" ").filter(Boolean);
  const first4 = words.slice(0, 4).join(" ");
  const last4 = (words.length > 4 ? words.slice(-4) : words).join(" ");
  if (lang === "ko") {
    return [first4 || "핵심 공개", last4 || "60초 요약", `${words[0] || "충격"} 완벽 정리`];
  }
  return [first4 || "KEY REVEAL", last4 || "FULL BREAKDOWN", `${words[0] || "PRO"} SECRET`];
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function buildThumbnailPrompt({ headline, scenePrompt, style, expression, aspectRatio, hasFaceRef, editInstruction }) {
  const styleDesc = STYLE_DIRECTIONS[style] || STYLE_DIRECTIONS.cinema;
  const exprDesc = EXPRESSION_DIRECTIONS[expression] || EXPRESSION_DIRECTIONS.keep;
  const ratioDesc =
    aspectRatio === "9:16"
      ? "vertical 9:16 Shorts/Reels cover composition (keep top 15% and bottom 20% clear of key text)"
      : "widescreen 16:9 YouTube thumbnail composition (keep bottom-right corner clear for the 12:48 timestamp badge)";

  if (editInstruction) {
    return [
      `Edit the provided YouTube thumbnail image according to this instruction: "${editInstruction}".`,
      `Maintain ultra-photorealistic studio quality, crisp readable typography, and ${ratioDesc}.`,
      headline ? `Keep or render the main headline cleanly as: "${headline}".` : "",
      "Do NOT add watermarks, borders, or fake UI overlays.",
    ]
      .filter(Boolean)
      .join(" ");
  }

  return [
    `Create an ultra-high-CTR photorealistic ${ratioDesc}.`,
    `Art Direction: ${styleDesc}.`,
    scenePrompt
      ? `Scene & Story: ${scenePrompt}.`
      : "Scene & Story: Dramatic high-impact modern creator studio environment with strong visual storytelling.",
    hasFaceRef
      ? `Subject Identity & Expression: Feature the exact person from the reference image as the dominant focal subject (large, crisp, well-lit, seamless integration into the scene — NEVER trapped in a rectangular box or pasted sticker). ${exprDesc}`
      : `Subject: Feature a compelling, photorealistic focal subject matching the story with dramatic rim lighting and clean composition.`,
    headline
      ? `Typography: Render the exact text "${headline}" directly into the composition in bold, ultra-legible, high-contrast YouTube thumbnail typography (thick clean readability, balanced scale so it reads effortlessly at 168px mobile width, accurate spelling for Korean/English/Japanese/Spanish characters).`
      : "No text needed — pure visual storytelling.",
    "Rules: Full-bleed edge-to-edge photography. No rectangular inset frames, no watermarks, no YouTube UI icons or timestamps.",
  ].join("\n");
}

async function callGeminiImage({ apiKey, promptText, imageParts, aspectRatio, fetchFn = globalThis.fetch }) {
  const models = ["gemini-3.1-flash-image-preview", "gemini-2.5-flash-image"];
  const parts = [];
  for (const img of imageParts) {
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  }
  parts.push({ text: promptText });

  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      imageConfig: {
        aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9",
      },
    },
  };

  let lastErr = "Gemini API call failed";
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      const json = await resp.json();
      if (!resp.ok) {
        lastErr = json?.error?.message || `HTTP ${resp.status} from ${model}`;
        if (resp.status === 400 && /API key/i.test(lastErr)) break;
        if (resp.status === 401 || resp.status === 403) break;
        continue;
      }

      const candParts = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = candParts.find((p) => p?.inlineData?.data);
      const txtPart = candParts.find((p) => typeof p?.text === "string");

      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || "image/png";
        return {
          ok: true,
          engine: "ClickFrame Vision HD",
          imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
          note: txtPart?.text || "",
        };
      }
      lastErr = txtPart?.text || `No image returned by ${model}`;
    } catch (err) {
      lastErr = String(err?.message || err);
    }
  }

  return { ok: false, error: lastErr };
}

function readBody(req, maxBytes = 15_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseBody(raw, contentType = "") {
  const ct = String(contentType || "").toLowerCase();
  if (ct.includes("application/json")) {
    return raw ? JSON.parse(raw) : {};
  }
  if (ct.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return Object.fromEntries(new URLSearchParams(raw));
  }
}

export async function startServer({
  dir = __dirname,
  siteDir = DEFAULT_SITE_DIR,
  dataDir = dir,
  env = { ...process.env },
  port,
  host,
  fetch: fetchFn = globalThis.fetch,
  log = console.log,
} = {}) {
  loadEnv(dir, env);
  const resolvedPort = port ?? Number(env.PORT || 4173);
  const deployed = Boolean(
    env.K_SERVICE || env.RENDER || env.VERCEL || env.FLY_APP_NAME || env.RAILWAY_ENVIRONMENT || env.NODE_ENV === "production"
  );
  const resolvedHost = host ?? (env.HOST || (deployed ? "0.0.0.0" : "127.0.0.1"));
  const resolvedDataDir = env.DATA_DIR || dataDir;
  const publicUrl = String(env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || "").trim();
  const secureCookie = deployed || /^https:\/\//i.test(publicUrl);

  const wanted = String(env.PAYMENTS || "mock")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  guardTestMode(env, wanted);

  if (wanted.includes("mock") && !env.MOCK_WEBHOOK_SECRET) {
    env.MOCK_WEBHOOK_SECRET = deployed ? crypto.randomBytes(24).toString("hex") : "clickframe-local-mock-secret";
  }

  const providers = [];
  const waiting = [];
  const notes = [];
  for (const id of wanted) {
    const miss = missingEnv(id, env);
    if (!miss.length) {
      providers.push(id);
    } else if (deployed) {
      throw new Error(`${id} needs ${miss.join(", ")} in environment variables.`);
    } else {
      waiting.push({ id, missing: miss });
      notes.push(`${id}: 테스트 키(${miss.join(", ")})를 .env에 넣으면 활성화됩니다.`);
    }
  }
  if (!providers.length) {
    if (!env.MOCK_WEBHOOK_SECRET) {
      env.MOCK_WEBHOOK_SECRET = deployed ? crypto.randomBytes(24).toString("hex") : "clickframe-local-mock-secret";
    }
    providers.push("mock");
  }

  const store = await openStore(env.DB || "json", { dir: resolvedDataDir, env, fetch: fetchFn, strict: deployed });
  if (store.note) notes.push(store.note);
  const auth = makeAuth(store, { secure: secureCookie });
  const logins = enabledLogins(env);
  const adminEmails = new Set(
    String(env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const isAdmin = (u) => Boolean(u && u.email && adminEmails.has(String(u.email).toLowerCase()));

  const envPath = path.join(dir, ".env");
  function saveGeminiKeyToEnv(newKey) {
    const clean = String(newKey || "").trim();
    if (!clean) return;
    env.GEMINI_API_KEY = clean;
    process.env.GEMINI_API_KEY = clean;
    let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8").split(/\r?\n/) : [];
    let replaced = false;
    lines = lines.map((line) => {
      if (line.trim().startsWith("GEMINI_API_KEY=")) {
        replaced = true;
        return `GEMINI_API_KEY=${clean}`;
      }
      return line;
    });
    if (!replaced) lines.push(`GEMINI_API_KEY=${clean}`);
    fs.writeFileSync(
      envPath,
      lines.filter((l, i, arr) => i < arr.length - 1 || l !== "").join("\n") + "\n",
      "utf8"
    );
  }

  const baseHeaders = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  };

  function sendJson(res, status, data, extraHeaders = {}) {
    res.writeHead(status, {
      ...baseHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    });
    res.end(JSON.stringify(data));
  }

  function sendHtml(res, status, html, extraHeaders = {}) {
    res.writeHead(status, {
      ...baseHeaders,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    });
    res.end(html);
  }

  function redirect(res, loc, extraHeaders = {}) {
    res.writeHead(303, { ...baseHeaders, Location: loc, ...extraHeaders });
    res.end();
  }

  function safeUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      email: u.email || null,
      via: u.via || "email",
      plan: u.plan || "free",
      billing: u.billing || null,
      credits: typeof u.credits === "number" ? u.credits : 3,
      usedCredits: typeof u.usedCredits === "number" ? u.usedCredits : 0,
      created: u.created,
      isAdmin: isAdmin(u),
    };
  }

  const providerMeta = () =>
    providers.map((id) => {
      const p = provider(id);
      return { id, short: p.short, label: p.label, currencies: p.currencies };
    });

  const loginMeta = () =>
    logins.map((id) => {
      const p = loginProvider(id);
      return { id, name: p.name, label: p.label, button: p.button };
    });

  function verifyCsrf(req, sess, body = {}) {
    const got = String(req.headers["x-csrf-token"] || body.csrf || "");
    const want = String(sess?.csrf || "");
    if (!got || !want) return false;
    return sameState(got, want);
  }

  async function markOrderPaid(order, ev = {}) {
    if (order.status === "refunded" || order.status === "partially_refunded") return order;
    if (order.status === "paid") return order;
    const updated = {
      ...order,
      status: "paid",
      paidAt: new Date().toISOString(),
      providerRef: ev.ref || order.providerRef || null,
      paymentRef: ev.paymentRef || order.paymentRef || ev.ref || null,
    };
    await store.put("orders", order.id, updated);

    const user = await store.get("users", order.user);
    if (user) {
      const tierInfo = TIERS[order.tier] || TIERS.pro;
      const nextCredits = Math.max(user.credits || 0, 0) + (order.credits || tierInfo.credits || 60);
      await store.put("users", user.id, {
        ...user,
        plan: order.tier || "pro",
        billing: order.billing || "annual",
        credits: nextCredits,
        upgradedAt: new Date().toISOString(),
      });
    }
    return updated;
  }

  async function applyWebhook(providerId, raw, headers = {}) {
    if (!providers.includes(providerId)) return [404, "unknown provider"];
    const p = provider(providerId);
    const ev = await p.parseWebhook(raw, headers, { env, fetch: fetchFn });
    if (!ev || !ev.ok) return [400, "invalid signature"];
    if (ev.ignore) return [200, "ignored"];

    if (ev.eventId) {
      const seen = await store.get("events", `${providerId}:${ev.eventId}`);
      if (seen) return [200, "duplicate"];
    }

    const order = ev.orderId ? await store.get("orders", ev.orderId) : null;
    if (!order || order.provider !== providerId) return [404, "order not found"];

    if (ev.livemode) {
      await store.put("orders", order.id, { ...order, status: "refused_live" });
      return [400, "live mode refused"];
    }

    if (ev.eventId) {
      await store.put("events", `${providerId}:${ev.eventId}`, {
        provider: providerId,
        orderId: order.id,
        at: new Date().toISOString(),
      });
    }

    if (order.status === "refunded" || order.status === "partially_refunded") {
      return [200, "already refunded"];
    }

    if (!amountMatches(order, ev)) {
      await store.put("orders", order.id, { ...order, status: "amount_mismatch" });
      return [400, "amount mismatch"];
    }

    if (ev.status === "paid") {
      await markOrderPaid(order, ev);
      return [200, "paid"];
    }

    return [200, "ok"];
  }

  const paidMinor = (o) => o.amountMinor ?? minor(o.amount, o.currency);
  const refundedMinor = (o) =>
    (o.refunds || [])
      .filter((r) => ["refunded", "pending", "manual"].includes(r.status))
      .reduce((sum, r) => sum + (r.amountMinor || 0), 0);

  let serverUrl = "";

  function getBaseUrl() {
    return String(publicUrl || serverUrl || `http://${resolvedHost}:${resolvedPort}`).replace(/\/+$/, "");
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", getBaseUrl());
    const pathname = urlObj.pathname;
    const method = req.method || "GET";
    const ip = String(req.socket.remoteAddress || "");

    // Same-origin protection on state-changing requests (except external webhooks)
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && !pathname.startsWith("/webhooks/")) {
      const origin = req.headers.origin;
      if (origin) {
        const fwdHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
        const allowed = new Set([
          getBaseUrl(),
          `http://${req.headers.host}`,
          `https://${req.headers.host}`,
          ...(fwdHost ? [`http://${fwdHost}`, `https://${fwdHost}`] : []),
        ]);
        if (!allowed.has(origin)) {
          return sendJson(res, 403, { ok: false, error: "Cross-origin request refused" });
        }
      }
    }

    try {
      // ---------- HEALTH & PLANS ----------
      if (pathname === "/api/health" && method === "GET") {
        const hasGemini = Boolean((env.GEMINI_API_KEY || "").trim());
        return sendJson(res, 200, {
          ok: true,
          hasGeminiKey: hasGemini,
          engine: "ClickFrame Vision HD",
          db: store.kind,
          providers,
          testMode: true,
        });
      }

      if (pathname === "/api/plans" && method === "GET") {
        return sendJson(res, 200, {
          ok: true,
          tiers: TIERS,
          plans: PLANS,
          providers: providerMeta(),
          logins: loginMeta(),
          redirectUris: redirectUris(env, getBaseUrl()),
          testMode: true,
        });
      }

      // ---------- AUTH ----------
      if (pathname === "/api/me" && method === "GET") {
        const cur = await auth.current(req);
        let orders = [];
        let linkedLogins = [];
        if (cur) {
          orders = (await store.find("orders", "user", cur.user.id)).sort((a, b) =>
            String(b.created || "").localeCompare(String(a.created || ""))
          );
          const idents = await store.find("identities", "user", cur.user.id);
          linkedLogins = [...new Set(idents.map((x) => x.provider).filter(Boolean))];
        }
        return sendJson(res, 200, {
          ok: true,
          authenticated: Boolean(cur),
          user: cur ? safeUser(cur.user) : null,
          csrf: cur ? cur.session.csrf : null,
          orders,
          linkedLogins,
          providers: providerMeta(),
          logins: loginMeta(),
          testMode: true,
        });
      }

      if (pathname === "/api/auth/signup" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        try {
          const baseUser = await auth.signUp(body.email, body.password);
          const user = {
            ...baseUser,
            plan: "free",
            billing: null,
            credits: 3,
            usedCredits: 0,
          };
          await store.put("users", user.id, user);
          const sess = await auth.startSession(user);
          const storedSess = await store.get("sessions", sha(sess.token));
          return sendJson(
            res,
            201,
            { ok: true, user: safeUser(user), csrf: storedSess.csrf },
            { "Set-Cookie": sess.cookie }
          );
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (pathname === "/api/auth/login" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        try {
          const sess = await auth.logIn(body.email, body.password, ip);
          const storedSess = await store.get("sessions", sha(sess.token));
          const orders = (await store.find("orders", "user", sess.user.id)).sort((a, b) =>
            String(b.created || "").localeCompare(String(a.created || ""))
          );
          return sendJson(
            res,
            200,
            { ok: true, user: safeUser(sess.user), csrf: storedSess.csrf, orders },
            { "Set-Cookie": sess.cookie }
          );
        } catch (err) {
          return sendJson(res, 401, { ok: false, error: err.message });
        }
      }

      if (pathname === "/api/auth/logout" && method === "POST") {
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 200, { ok: true });
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, error: "Invalid CSRF token" });
        }
        const expiredCookie = await auth.logOut(req);
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": expiredCookie });
      }

      // ---------- OAUTH (KAKAO / NAVER / GOOGLE) ----------
      const oaStart = /^\/auth\/([a-z]+)\/start$/.exec(pathname);
      if (oaStart && method === "GET") {
        const id = oaStart[1];
        if (!logins.includes(id)) return sendJson(res, 404, { ok: false, error: "Login provider not enabled" });
        const wantLink = urlObj.searchParams.get("link") === "1";
        let linkUserId = null;
        if (wantLink) {
          const cur = await auth.current(req);
          if (!cur) return redirect(res, "/?auth=login");
          linkUserId = cur.user.id;
        }
        const redirectUri = `${getBaseUrl()}/auth/${id}/callback`;
        const started = startLogin(id, { env, redirectUri });
        await store.put("oauth_states", sha(started.state), {
          provider: id,
          verifier: started.verifier,
          linkUserId,
          expires: Date.now() + 10 * 60 * 1000,
        });
        const stateCookie = `oa_state=${started.state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secureCookie ? "; Secure" : ""}`;
        return redirect(res, started.url, { "Set-Cookie": stateCookie });
      }

      const oaCb = /^\/auth\/([a-z]+)\/callback$/.exec(pathname);
      if (oaCb && method === "GET") {
        const id = oaCb[1];
        if (!logins.includes(id)) return sendHtml(res, 404, "Login provider not enabled");
        const clearOa = `oa_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie ? "; Secure" : ""}`;
        const errCode = urlObj.searchParams.get("error");
        if (errCode) {
          return redirect(res, `/?auth_error=${encodeURIComponent(errCode)}`, { "Set-Cookie": clearOa });
        }
        const code = urlObj.searchParams.get("code") || "";
        const st = urlObj.searchParams.get("state") || "";
        const cookieState = cookies(req).oa_state || "";
        if (!code || !st || !sameState(st, cookieState)) {
          return sendHtml(res, 400, "Invalid OAuth state");
        }
        const rec = await store.get("oauth_states", sha(st));
        await store.del("oauth_states", sha(st));
        if (!rec || rec.provider !== id || rec.expires < Date.now()) {
          return sendHtml(res, 400, "Expired OAuth state");
        }
        const prof = await finishLogin(id, {
          code,
          state: st,
          verifier: rec.verifier,
          redirectUri: `${getBaseUrl()}/auth/${id}/callback`,
          env,
          fetch: fetchFn,
        });
        const identKey = `${id}:${prof.subject}`;
        const existingIdent = await store.get("identities", identKey);

        // Account linking mode (?link=1)
        if (rec.linkUserId) {
          const cur = await auth.current(req);
          if (!cur || cur.user.id !== rec.linkUserId) {
            return redirect(res, "/?auth=login", { "Set-Cookie": clearOa });
          }
          if (existingIdent && existingIdent.user !== cur.user.id) {
            return redirect(res, "/?auth_error=already_linked", { "Set-Cookie": clearOa });
          }
          await store.put("identities", identKey, { user: cur.user.id, provider: id, subject: prof.subject });
          return redirect(res, `/?auth=linked&provider=${encodeURIComponent(id)}#cf-studio`, { "Set-Cookie": clearOa });
        }

        let user;
        if (existingIdent) {
          user = await store.get("users", existingIdent.user);
        } else {
          if (prof.email && (await store.find("users", "email", prof.email)).length) {
            return redirect(res, "/?auth_error=email_exists", { "Set-Cookie": clearOa });
          }
          user = {
            id: newId("u_"),
            email: prof.email,
            password: null,
            via: id,
            plan: "free",
            billing: null,
            credits: 3,
            usedCredits: 0,
            created: new Date().toISOString(),
          };
          await store.put("users", user.id, user);
          await store.put("identities", identKey, { user: user.id, provider: id, subject: prof.subject });
        }
        const sess = await auth.startSession(user);
        return redirect(res, "/?auth=success#cf-studio", { "Set-Cookie": [sess.cookie, clearOa] });
      }

      // ---------- CHECKOUT, MOCK PAY, WEBHOOKS & REFUNDS ----------
      if (pathname === "/api/checkout" && method === "POST") {
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, error: "보안 토큰(CSRF)이 유효하지 않습니다." });
        }

        const providerId = String(body.provider || providers[0] || "mock").toLowerCase();
        if (!providers.includes(providerId)) {
          return sendJson(res, 400, { ok: false, error: `지원하지 않는 결제 수단입니다: ${providerId}` });
        }

        let priced;
        try {
          const planId = resolvePlanId(body.tier || body.plan, body.billing);
          const currency = currencyFor(providerId, env, body.currency);
          priced = priceOf(planId, currency);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }

        const order = {
          id: newId("ord_"),
          user: cur.user.id,
          userEmail: cur.user.email || null,
          plan: priced.plan.id,
          tier: priced.plan.tier,
          billing: priced.plan.billing,
          planName: priced.plan.name,
          credits: priced.plan.credits,
          amount: priced.amount,
          amountMinor: minor(priced.amount, priced.currency),
          currency: priced.currency,
          provider: providerId,
          status: "pending",
          created: new Date().toISOString(),
        };
        await store.put("orders", order.id, order);

        const p = provider(providerId);
        const checkout = await p.createCheckout(order, { env, baseUrl: getBaseUrl(), fetch: fetchFn });
        order.providerRef = checkout.ref || null;
        await store.put("orders", order.id, order);

        return sendJson(res, 201, {
          ok: true,
          orderId: order.id,
          checkoutUrl: checkout.url,
          order,
        });
      }

      // Mock interactive checkout page (test mode only)
      const mockMatch = /^\/mock-pay\/([A-Za-z0-9_-]+)$/.exec(pathname);
      if (mockMatch && method === "GET") {
        const cur = await auth.current(req);
        if (!cur) return redirect(res, "/?auth=login#cf-pricing");
        const order = await store.get("orders", mockMatch[1]);
        if (!order || order.user !== cur.user.id) return sendHtml(res, 404, "주문을 찾을 수 없습니다.");
        const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ClickFrame 테스트 결제</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f7;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic",sans-serif;padding:20px}
    .card{width:min(440px,100%);background:#fff;border:1px solid #e8e8ed;border-radius:18px;padding:28px;box-shadow:0 18px 48px rgba(0,0,0,.08)}
    .badge{display:inline-block;background:rgba(0,113,227,.1);color:#0066cc;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;margin-bottom:12px}
    h1{margin:0 0 8px;font-size:24px;letter-spacing:-.02em}
    .price{font-size:30px;font-weight:700;color:#0071e3;margin:14px 0}
    .meta{background:#f5f5f7;border-radius:12px;padding:12px 14px;font-size:13px;color:#6e6e73;display:grid;gap:6px;margin-bottom:18px}
    .meta strong{color:#1d1d1f}
    .btns{display:flex;flex-direction:column;gap:8px}
    button{border:0;border-radius:999px;padding:12px 18px;font-size:15px;font-weight:600;cursor:pointer}
    .primary{background:#0071e3;color:#fff}.primary:hover{background:#0077ed}
    .ghost{background:#fff;color:#1d1d1f;border:1px solid #d2d2d7}.ghost:hover{border-color:#1d1d1f}
    .note{font-size:12px;color:#86868b;margin-top:14px;text-align:center}
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">TEST MODE · 실제 결제 없음</span>
    <h1>${esc(order.planName)}</h1>
    <div class="price">${esc(formatMoney(order.amount, order.currency))}</div>
    <div class="meta">
      <div>주문 번호: <strong>${esc(order.id)}</strong></div>
      <div>계정: <strong>${esc(cur.user.email || cur.user.id)}</strong></div>
      <div>지급 크레딧: <strong>+${esc(order.credits)}장</strong></div>
      <div>결제 수단: <strong>Mock 테스트 결제</strong></div>
    </div>
    <form method="POST" action="/mock-pay/${esc(order.id)}" class="btns">
      <input type="hidden" name="csrf" value="${esc(cur.session.csrf)}" />
      <button type="submit" name="do" value="pay" class="primary">테스트 결제 완료하기</button>
      <button type="submit" name="do" value="cancel" class="ghost">취소하고 돌아가기</button>
    </form>
    <p class="note">서명된 로컬 웹훅 검증을 거쳐 플랜과 크레딧이 즉시 반영됩니다.</p>
  </main>
</body>
</html>`;
        return sendHtml(res, 200, html);
      }

      if (mockMatch && method === "POST") {
        const cur = await auth.current(req);
        if (!cur) return redirect(res, "/?auth=login#cf-pricing");
        const order = await store.get("orders", mockMatch[1]);
        if (!order || order.user !== cur.user.id) return sendHtml(res, 404, "주문을 찾을 수 없습니다.");
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) return sendHtml(res, 403, "Invalid CSRF token");

        if (body.do === "pay") {
          const payload = JSON.stringify({
            id: "evt_" + newId(),
            order_id: order.id,
            status: "paid",
            amount: order.amount,
            currency: order.currency,
          });
          const sig = signMock(payload, env.MOCK_WEBHOOK_SECRET);
          const [code] = await applyWebhook("mock", payload, { "x-mock-signature": sig });
          if (code === 200) {
            return redirect(res, `/?checkout=success&order=${encodeURIComponent(order.id)}#cf-pricing`);
          }
          return redirect(res, `/?checkout=failed&order=${encodeURIComponent(order.id)}#cf-pricing`);
        }

        await store.put("orders", order.id, { ...order, status: "canceled" });
        return redirect(res, `/?checkout=canceled&order=${encodeURIComponent(order.id)}#cf-pricing`);
      }

      // Provider return URL (Toss, PayPal, PortOne, Stripe)
      const retMatch = /^\/pay\/return\/([a-z]+)$/.exec(pathname);
      if (retMatch && method === "GET") {
        const providerId = retMatch[1];
        const cur = await auth.current(req);
        const orderId = urlObj.searchParams.get("order") || urlObj.searchParams.get("orderId") || "";
        const order = orderId ? await store.get("orders", orderId) : null;
        if (!cur || !order || order.user !== cur.user.id || order.provider !== providerId) {
          return redirect(res, "/?checkout=failed#cf-pricing");
        }
        const p = provider(providerId);
        const resPay = await p.handleReturn(Object.fromEntries(urlObj.searchParams), order, {
          env,
          fetch: fetchFn,
        });
        if (resPay.status === "paid") {
          if (resPay.livemode) {
            await store.put("orders", order.id, { ...order, status: "refused_live" });
            return redirect(res, "/?checkout=failed#cf-pricing");
          }
          if (!amountMatches(order, resPay)) {
            await store.put("orders", order.id, { ...order, status: "amount_mismatch" });
            return redirect(res, "/?checkout=failed#cf-pricing");
          }
          await markOrderPaid(order, resPay);
        }
        return redirect(res, `/?checkout=success&order=${encodeURIComponent(order.id)}#cf-pricing`);
      }

      // Webhooks
      const whMatch = /^\/webhooks\/([a-z]+)$/.exec(pathname);
      if (whMatch && method === "POST") {
        const raw = await readBody(req, 512_000);
        const [status, msg] = await applyWebhook(whMatch[1], raw, req.headers);
        return sendJson(res, status, { ok: status === 200, message: msg });
      }

      // User Orders & Refund Request
      if (pathname === "/api/orders" && method === "GET") {
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
        const orders = (await store.find("orders", "user", cur.user.id)).sort((a, b) =>
          String(b.created || "").localeCompare(String(a.created || ""))
        );
        return sendJson(res, 200, { ok: true, orders });
      }

      const rfReqMatch = /^\/api\/orders\/([A-Za-z0-9_-]+)\/refund-request$/.exec(pathname);
      if (rfReqMatch && method === "POST") {
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, error: "보안 토큰(CSRF)이 유효하지 않습니다." });
        }
        const order = await store.get("orders", rfReqMatch[1]);
        if (!order || order.user !== cur.user.id) {
          return sendJson(res, 404, { ok: false, error: "주문을 찾을 수 없습니다." });
        }
        if (order.status !== "paid" && order.status !== "partially_refunded") {
          return sendJson(res, 400, { ok: false, error: "결제 완료된 주문만 환불을 요청할 수 있습니다." });
        }
        const updated = {
          ...order,
          refundState: "requested",
          refundReason: String(body.reason || "14일 환불 보장 요청").trim().slice(0, 300),
          refundRequestedAt: new Date().toISOString(),
        };
        await store.put("orders", order.id, updated);
        return sendJson(res, 200, { ok: true, order: updated });
      }

      // Admin Refund Execution (test mode only)
      const admRfMatch = /^\/api\/admin\/orders\/([A-Za-z0-9_-]+)\/refund$/.exec(pathname);
      if (admRfMatch && method === "POST") {
        const cur = await auth.current(req);
        if (!cur || !isAdmin(cur.user)) return sendJson(res, 404, { ok: false, error: "Not found" });
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, error: "Invalid CSRF token" });
        }
        const order = await store.get("orders", admRfMatch[1]);
        if (!order) return sendJson(res, 404, { ok: false, error: "Order not found" });
        const left = paidMinor(order) - refundedMinor(order);
        if (left <= 0 || !["paid", "partially_refunded"].includes(order.status)) {
          return sendJson(res, 400, { ok: false, error: "환불 가능한 금액이 없습니다." });
        }

        let amountMinor = left;
        if (body.amount !== undefined && body.amount !== "" && body.amount !== null) {
          const cleanAmt = String(body.amount).replace(/,/g, "").trim();
          const num = Number(cleanAmt);
          if (!Number.isFinite(num) || num <= 0) {
            return sendJson(res, 400, { ok: false, error: "환불 금액을 확인해 주세요." });
          }
          amountMinor = minor(num, order.currency);
          if (amountMinor <= 0 || amountMinor > left) {
            return sendJson(res, 400, { ok: false, error: `남은 환불 가능 금액(${major(left, order.currency)})을 초과했습니다.` });
          }
        }
        const full = amountMinor === paidMinor(order) && refundedMinor(order) === 0;
        const rfKey = `${order.id}_rf${(order.refunds || []).length + 1}_${amountMinor}`;
        try {
          const r = await refundOrder(
            order,
            { amountMinor, full, reason: String(body.reason || order.refundReason || "admin refund"), key: rfKey },
            { env, fetch: fetchFn }
          );
          const rec = {
            id: rfKey,
            ref: r.ref || null,
            status: r.status,
            amountMinor,
            amount: r.amount ?? major(amountMinor, order.currency),
            at: new Date().toISOString(),
          };
          const refunds = [...(order.refunds || []), rec];
          const doneMinor = refunds.filter((x) => x.status === "refunded").reduce((a, x) => a + x.amountMinor, 0);
          const nextStatus =
            doneMinor >= paidMinor(order)
              ? "refunded"
              : doneMinor > 0
                ? "partially_refunded"
                : order.status;
          const updated = {
            ...order,
            status: nextStatus,
            refunds,
            refundState: r.status === "refunded" ? null : r.status,
          };
          await store.put("orders", order.id, updated);

          if (nextStatus === "refunded") {
            const owner = await store.get("users", order.user);
            if (owner) {
              const otherPaid = (await store.find("orders", "user", owner.id)).find(
                (o) => o.id !== order.id && o.status === "paid"
              );
              await store.put("users", owner.id, {
                ...owner,
                plan: otherPaid ? otherPaid.tier : "free",
                billing: otherPaid ? otherPaid.billing : null,
              });
            }
          }
          return sendJson(res, 200, { ok: true, order: updated });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: `환불이 되지 않았어요: ${err.message}` });
        }
      }

      // Lead capture endpoint (persisted in DB)
      if (pathname === "/api/leads" && method === "POST") {
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          return sendJson(res, 400, { ok: false, error: "유효한 이메일을 입력해 주세요." });
        }
        const lead = {
          id: newId("lead_"),
          email,
          tier: String(body.tier || "pro"),
          billing: String(body.billing || "annual"),
          lang: String(body.lang || "ko"),
          source: String(body.source || "direct"),
          created: new Date().toISOString(),
        };
        await store.put("leads", lead.id, lead);
        return sendJson(res, 201, { ok: true, lead });
      }

      // ---------- STUDIO AI APIs ----------
      if (pathname === "/api/save-key" && method === "POST") {
        if (deployed) {
          return sendJson(res, 403, {
            ok: false,
            error: "Local setup only. Configure GEMINI_API_KEY in hosting environment variables.",
          });
        }
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        const key = String(body.geminiApiKey || "").trim();
        if (!key || key.length < 15) {
          return sendJson(res, 400, { ok: false, error: "Valid Vision AI engine key is required." });
        }
        saveGeminiKeyToEnv(key);
        return sendJson(res, 200, { ok: true, hasGeminiKey: true });
      }

      if (pathname === "/api/ai-thumbnail" && method === "POST") {
        const body = parseBody(await readBody(req), req.headers["content-type"]);
        const apiKey = String(body.apiKey || env.GEMINI_API_KEY || "").trim();
        if (!apiKey) {
          return sendJson(res, 401, {
            ok: false,
            code: "NO_API_KEY",
            error: "Studio AI engine key is not configured yet.",
          });
        }

        const cur = await auth.current(req);
        const headline = String(body.headline || "").trim();
        const scenePrompt = String(body.scenePrompt || "").trim();
        const style = String(body.style || "cinema");
        const expression = String(body.expression || "keep");
        const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
        const editInstruction = String(body.editInstruction || "").trim();
        const count = body.count === 3 ? 3 : 1;

        const rawRefs = Array.isArray(body.referenceImages) ? body.referenceImages.slice(0, 3) : [];
        const imageParts = rawRefs.map(parseDataUrl).filter(Boolean);

        let payload;
        if (count === 3 && !editInstruction) {
          const variantStyles = [
            { key: "A", style, label: "A · Selected Style" },
            { key: "B", style: style === "viral" ? "cinema" : "viral", label: "B · Viral Contrast" },
            { key: "C", style: style === "tech" ? "breaking" : "tech", label: "C · Editorial Pop" },
          ];
          const results = await Promise.all(
            variantStyles.map(async (v) => {
              const promptText = buildThumbnailPrompt({
                headline,
                scenePrompt,
                style: v.style,
                expression,
                aspectRatio,
                hasFaceRef: imageParts.length > 0,
                editInstruction: "",
              });
              const r = await callGeminiImage({ apiKey, promptText, imageParts, aspectRatio, fetchFn });
              return { variant: v.key, style: v.style, label: v.label, ...r };
            })
          );
          const anyOk = results.some((r) => r.ok);
          payload = { status: anyOk ? 200 : 502, body: { ok: anyOk, results, error: anyOk ? null : results[0]?.error } };
        } else {
          const promptText = buildThumbnailPrompt({
            headline,
            scenePrompt,
            style,
            expression,
            aspectRatio,
            hasFaceRef: imageParts.length > 0,
            editInstruction,
          });
          const single = await callGeminiImage({ apiKey, promptText, imageParts, aspectRatio, fetchFn });
          payload = {
            status: single.ok ? 200 : 502,
            body: {
              ok: single.ok,
              results: [{ variant: "A", style, label: "AI Result", ...single }],
              error: single.ok ? null : single.error,
            },
          };
        }

        if (payload.body.ok && cur) {
          const okCount = (payload.body.results || []).filter((r) => r.ok).length;
          const u = await store.get("users", cur.user.id);
          if (u) {
            const nextCredits = Math.max(0, (u.credits ?? 3) - okCount);
            await store.put("users", u.id, {
              ...u,
              credits: nextCredits,
              usedCredits: (u.usedCredits || 0) + okCount,
            });
            payload.body.credits = nextCredits;
          }
        }

        return sendJson(res, payload.status, payload.body);
      }

      if (pathname === "/api/youtube" && method === "GET") {
        const rawUrl = urlObj.searchParams.get("url") || "";
        const lang = urlObj.searchParams.get("lang") || "en";
        const id = parseYouTubeId(rawUrl);
        if (!id) return sendJson(res, 400, { error: "Invalid YouTube URL or Video ID" });

        let title = "";
        let author = "";
        try {
          const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
          const r = await fetchFn(oembedUrl, { signal: AbortSignal.timeout(6000) });
          if (r.ok) {
            const meta = await r.json();
            title = meta.title || "";
            author = meta.author_name || "";
          }
        } catch {}

        return sendJson(res, 200, {
          id,
          title: title || `YouTube Video (${id})`,
          author: author || "YouTube Channel",
          frameUrl: `/api/yt-frame?id=${encodeURIComponent(id)}`,
          hooks: buildHooksFromTitle(title || "Viral Video", lang),
        });
      }

      if (pathname === "/api/yt-frame" && method === "GET") {
        const id = parseYouTubeId(urlObj.searchParams.get("id") || "");
        if (!id) {
          res.writeHead(400, baseHeaders);
          res.end("Invalid video id");
          return;
        }
        const candidates = [
          `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
          `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        ];
        for (const imgUrl of candidates) {
          try {
            const r = await fetchFn(imgUrl, { signal: AbortSignal.timeout(6000) });
            if (r.ok) {
              const buf = Buffer.from(await r.arrayBuffer());
              if (buf.length > 4000 || imgUrl.endsWith("hqdefault.jpg")) {
                res.writeHead(200, {
                  ...baseHeaders,
                  "Content-Type": "image/jpeg",
                  "Cache-Control": "public, max-age=3600",
                });
                res.end(buf);
                return;
              }
            }
          } catch {}
        }
        res.writeHead(404, baseHeaders);
        res.end("Thumbnail unavailable");
        return;
      }

      // ---------- STATIC SITE HOSTING ----------
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const rootDir = path.resolve(siteDir);
      const full = path.resolve(path.join(rootDir, rel));
      if (
        (full !== rootDir && !full.startsWith(rootDir + path.sep)) ||
        !fs.existsSync(full) ||
        fs.statSync(full).isDirectory()
      ) {
        res.writeHead(404, baseHeaders);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { ...baseHeaders, "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(full).pipe(res);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err?.message || err) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(resolvedPort, resolvedHost, () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : resolvedPort;
  serverUrl = `http://${resolvedHost === "0.0.0.0" ? "127.0.0.1" : resolvedHost}:${actualPort}`;
  log(
    `ClickFrame AI Studio running at ${serverUrl}/ (DB=${store.kind}, payments=${providers.join(",")}, test-mode only)`
  );

  return {
    server,
    url: serverUrl,
    store,
    providers,
    waiting,
    notes,
    webhook: applyWebhook,
    async close() {
      await new Promise((r) => server.close(r));
      store?.close?.();
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
