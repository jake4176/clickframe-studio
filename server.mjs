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
import {
  buildFallbackStyleFormula,
  callGeminiStyleFormula,
  buildFallbackSeo,
  callGeminiSeo,
  buildFallbackRepurpose,
  callGeminiRepurpose,
  buildFallbackClipRadar,
  callGeminiClipRadar,
  extractBrandFromUrl,
} from "./lib/studio3-ai.mjs";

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
  cinema: "Cinematic documentary poster grade, ultra-photorealistic 35mm cinema lens shallow depth of field, moody chiaroscuro studio key light, subtle dramatic amber rim light, clean negative space for bold editorial typography",
  viral: "Ultra-vibrant high-contrast creator photography, razor-sharp hyper-detailed expressive close-up, electric cyan and warm gold studio rim light, deep atmospheric bokeh, bold scroll-stopping clarity",
  tech: "Sleek minimalist hardware keynote studio photography, matte obsidian backdrop with precision cyan rim lighting, glossy studio reflections, razor-sharp focus, bold modern geometric typography",
  wealth: "High-trust founder and business breakthrough studio photography, dramatic dark emerald and luxury gold lighting atmosphere, soft abstract light bokeh in deep background, crisp editorial contrast",
  breaking: "Urgent editorial magazine cover photography, dramatic high-contrast spotlight, bold crimson and crisp white accent lighting, intense documentary realism",
  vlog: "Cinematic golden-hour lifestyle film photography, warm film color grading, creamy lens bokeh, authentic human emotion, clean modern editorial headline",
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

// Languages the Studio UI ships (must match my-version/app.js + i18n-extra.js and index.html <select id="cf-lang-select">)
const SUPPORTED_LANGS = ["ko", "en", "ja", "zh", "zh-TW", "es", "pt", "fr", "de", "hi", "id", "vi"];
function normalizeLang(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const low = s.toLowerCase();
  if (["zh-tw", "zh-hk", "zh-mo", "zh-hant"].includes(low)) return "zh-TW";
  if (["zh", "zh-cn", "zh-sg", "zh-hans"].includes(low)) return "zh";
  const base = low.split("-")[0];
  for (const code of SUPPORTED_LANGS) {
    const c = code.toLowerCase();
    if (c === low || c === base) return code;
  }
  return "";
}
// ?lang=xx wins; otherwise the browser's Accept-Language; English when neither matches.
function pickRequestLang(req, urlObj) {
  const q = normalizeLang(urlObj.searchParams.get("lang"));
  if (q) return { lang: q, fromQuery: true };
  const al = String(req.headers["accept-language"] || "");
  for (const part of al.split(",")) {
    const tag = part.split(";")[0].trim();
    const n = normalizeLang(tag);
    if (n) return { lang: n, fromQuery: false };
  }
  return { lang: "en", fromQuery: false };
}
const normalizePromoCode = (x) => String(x || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24);

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

function formatMoney(amount, currency) {
  const c = String(currency || "KRW").toUpperCase();
  const sym = { KRW: "₩", JPY: "¥", EUR: "€", CNY: "¥", TWD: "NT$", BRL: "R$", INR: "₹", IDR: "Rp", VND: "₫", USD: "$" }[c] || "$";
  return `${sym}${Number(amount).toLocaleString("en-US")}`;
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

const STRICT_PROHIBITIONS =
  "CLEAN FULL-BLEED PHOTOGRAPH RULE (MANDATORY, ZERO TOLERANCE): Output ONLY pure edge-to-edge studio photography and the exact requested headline text. Every corner and edge of the frame must contain clean photographic background lighting and scene depth ONLY — NEVER draw any small corner icons, symbols, emblems, badges, numbers, percentages, battery indicators, clock or duration overlays, player controls, progress bars, channel avatars, watermarks, or rectangular inset frames anywhere in the image.";

function detectDefaultPersona({ headline = "", scenePrompt = "", lang = "" }) {
  const txt = `${headline} ${scenePrompt}`;
  if (/[가-힣]/.test(txt)) return "an ordinary, original fictional Korean person";
  if (/[ぁ-んァ-ン]/.test(txt)) return "an ordinary, original fictional Japanese person";
  if (/[一-龥]/.test(txt)) return "an ordinary, original fictional East Asian person";
  if (/[ऀ-ॿ]/.test(txt)) return "an ordinary, original fictional Indian person";
  const byLang = {
    ko: "an ordinary, original fictional Korean person",
    ja: "an ordinary, original fictional Japanese person",
    zh: "an ordinary, original fictional East Asian person",
    "zh-tw": "an ordinary, original fictional East Asian person",
    hi: "an ordinary, original fictional Indian person",
    id: "an ordinary, original fictional Indonesian person",
    vi: "an ordinary, original fictional Vietnamese person",
  };
  return byLang[String(lang || "").toLowerCase()] || "an ordinary, original fictional person";
}

function buildThumbnailPrompt({
  headline,
  scenePrompt,
  style,
  expression,
  aspectRatio,
  hasFaceRef,
  hasProductRef = false,
  brandKit = null,
  styleDna = null,
  identityLock = false,
  editInstruction = "",
  hasMask = false,
  lang = "",
}) {
  const styleDesc = STYLE_DIRECTIONS[style] || STYLE_DIRECTIONS.cinema;
  const exprDesc = EXPRESSION_DIRECTIONS[expression] || EXPRESSION_DIRECTIONS.keep;
  const ratioDesc =
    aspectRatio === "9:16"
      ? "vertical 9:16 full-bleed editorial portrait poster (leave generous open clean dark breathing room near the top and bottom edges)"
      : "widescreen 16:9 full-bleed editorial cover photograph (leave the lower-right area visually quiet and completely empty with pure background lighting only)";

  const brandLine =
    brandKit && (brandKit.primaryColor || brandKit.accentColor)
      ? `Brand Color Harmony (${brandKit.name || "Channel Brand"}): Subtly harmonize studio lighting rim accents and headline highlight tone with ${brandKit.primaryColor || "#3B82F6"} and ${brandKit.accentColor || "#F59E0B"} (${brandKit.tone || "modern editorial"}) without drawing any corner logo.`
      : "";
  const styleDnaLine =
    styleDna && styleDna.promptSnippet
      ? `Applied Visual Formula (${styleDna.formulaName || "Saved Style"}): ${styleDna.promptSnippet}.`
      : "";
  const productLine = hasProductRef
    ? "Featured Product / Prop Integration: Incorporate the exact attached product/object photo cleanly and photorealistically in the foreground (held naturally or placed on a crisp lit desk surface) with matching studio reflections."
    : "";

  if (editInstruction) {
    return [
      `CRITICAL EDIT EXECUTION: Apply EVERY SINGLE change requested by the user below. Do NOT only change text color while ignoring position, scale, framing, or layout changes!`,
      `User Edit Request: "${editInstruction}".`,
      hasMask
        ? "An edit-mask image with translucent cyan brush strokes is attached: focus the edit strictly inside the painted cyan region, keep unhighlighted regions unchanged, and remove all cyan paint completely in the final output."
        : "",
      productLine,
      brandLine,
      "Mandatory Layout & Z-Order Rules:",
      "1. If the user asks to move/lower/shift the person or enlarge/move text, actively re-compose and shift the subject's position and scale as instructed.",
      "2. ALL headline typography MUST sit cleanly IN FRONT OF and NEVER be hidden, covered, or occluded behind the person's head, hair, or body.",
      `3. Keep ultra-photorealistic studio quality and ${ratioDesc}.`,
      headline ? `4. Render the exact headline text cleanly with crisp legibility: "${headline}".` : "",
      STRICT_PROHIBITIONS,
    ]
      .filter(Boolean)
      .join("\n");
  }

  let subjectLine;
  if (identityLock) {
    subjectLine = `SUBJECT IDENTITY LOCK (CRITICAL FOR A/B/C COMPARISON): Depict the EXACT SAME individual shown in the attached reference image — preserve their exact facial structure, eyes, nose, jawline, skin tone, hairstyle, age, and gender so this variant is unmistakably the same person in a controlled A/B/C test. Do NOT swap in a different person! Change ONLY the art direction, lighting palette, background setting, and camera angle. ${exprDesc}`;
  } else if (hasFaceRef) {
    subjectLine = `Subject Identity & Expression: Feature the exact person from the reference image as the dominant focal subject (large, crisp, well-lit, seamless integration into the scene — NEVER trapped in a rectangular box or pasted sticker). ${exprDesc}`;
  } else {
    const persona = detectDefaultPersona({ headline, scenePrompt, lang });
    subjectLine = `Subject (Fictional Person Rule): Unless the scene explicitly specifies a different subject, depict ${persona} matching the scene — NEVER resemble any real-world celebrity, public figure, or well-known creator. ${exprDesc}`;
  }

  return [
    `Create an ultra-sharp photorealistic ${ratioDesc}.`,
    `Art Direction: ${styleDesc}.`,
    styleDnaLine,
    brandLine,
    scenePrompt
      ? `Scene & Story: ${scenePrompt}.`
      : "Scene & Story: Dramatic high-impact modern creator studio environment with strong visual storytelling.",
    subjectLine,
    productLine,
    headline
      ? `Typography & Z-Order: Render ONLY the exact headline text "${headline}" directly into the composition in bold, ultra-legible, high-contrast editorial typography (large balanced scale that stays crisp even at tiny mobile preview sizes, accurate native script spelling for Korean/English/Japanese/Chinese/Spanish/Portuguese/French/German/Hindi/Indonesian/Vietnamese). Place the headline cleanly in negative space or IN FRONT OF the subject — NEVER let the person's head, hair, or shoulders cover or clip any letter. Do NOT add any other random words, labels, or numbers anywhere else in the frame.`
      : "No text needed — pure visual storytelling with zero text or numbers anywhere.",
    STRICT_PROHIBITIONS,
  ]
    .filter(Boolean)
    .join("\n");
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

function buildFallbackViralHooks(topic, lang = "ko") {
  const clean = String(topic || "").trim().slice(0, 48) || (lang === "ko" ? "유튜브 성장 전략" : "YouTube Growth");
  const short = clean.split(/\s+/).slice(0, 3).join(" ");
  if (lang === "ko") {
    return [
      { angle: "호기심 갭", videoTitle: `${clean}, 알고 보니 99%가 놓치고 있던 단 한 가지`, thumbText: "딱 1가지 차이", ctrBoost: "호기심 자극" },
      { angle: "숫자 · 증명", videoTitle: `${clean} 30일 직접 해보고 얻은 충격적인 결과 공개`, thumbText: "30일 실전 결과", ctrBoost: "경험·증명" },
      { angle: "경고 · 반전", videoTitle: `아직도 ${clean} 이렇게 하세요? 지금 당장 멈춰야 하는 이유`, thumbText: "제발 멈추세요", ctrBoost: "손실 회피" },
      { angle: "다큐 · 스토리", videoTitle: `바닥에서 시작해 ${clean} 하나로 인생이 바뀐 기록`, thumbText: "인생 역전 기록", ctrBoost: "스토리 몰입" },
      { angle: "비교 · 대결", videoTitle: `${clean} 프로 vs 초보, 결과가 갈리는 결정적 이유`, thumbText: "프로의 차이", ctrBoost: "대비·비교" },
      { angle: "완벽 요약", videoTitle: `2026년 ${clean} 이거 하나로 끝냅니다 (핵심 압축판)`, thumbText: `${short.slice(0, 10)} 종결`, ctrBoost: "핵심 압축" },
    ];
  }
  if (lang === "ja") {
    return [
      { angle: "好奇心ギャップ", videoTitle: `${clean}で99%が見落としているたった1つの本質`, thumbText: "たった1つの差", ctrBoost: "好奇心フック" },
      { angle: "数字・実証", videoTitle: `${clean}を30日間ガチ検証した結果が衝撃すぎた`, thumbText: "30日間の真実", ctrBoost: "実測ベース" },
      { angle: "警告・逆転", videoTitle: `まだ${clean}をこうやってる？今すぐやめるべき理由`, thumbText: "今すぐやめて", ctrBoost: "損失回避" },
      { angle: "ストーリー", videoTitle: `ゼロから${clean}だけで結果を出した全記録`, thumbText: "全記録を公開", ctrBoost: "物語構成" },
      { angle: "プロ比較", videoTitle: `${clean}プロと初心者の決定的な違いを徹底比較`, thumbText: "プロの差", ctrBoost: "対比構造" },
      { angle: "完全まとめ", videoTitle: `【2026年最新】${clean}はこれ1本で完全攻略`, thumbText: "完全攻略", ctrBoost: "要点圧縮" },
    ];
  }
  return [
    { angle: "Curiosity Gap", videoTitle: `The 1 Secret About ${clean} That 99% of Creators Miss`, thumbText: "THE 1% SECRET", ctrBoost: "Curiosity" },
    { angle: "Proof & Numbers", videoTitle: `I Tested ${clean} for 30 Days — Here's What Actually Happened`, thumbText: "30-DAY PROOF", ctrBoost: "Proof-Led" },
    { angle: "Warning / Contrarian", videoTitle: `Stop Doing ${clean} Wrong (Do This Instead)`, thumbText: "STOP DOING THIS", ctrBoost: "Contrarian" },
    { angle: "Founder Story", videoTitle: `How ${clean} Completely Changed My Channel From Zero`, thumbText: "ZERO TO PRO", ctrBoost: "Narrative" },
    { angle: "Pro vs Beginner", videoTitle: `${clean}: Beginner vs Pro (The Crucial Difference)`, thumbText: "PRO VS ROOKIE", ctrBoost: "Contrast" },
    { angle: "Ultimate Guide", videoTitle: `${clean} Explained in One Video (2026 Playbook)`, thumbText: `${short.slice(0, 14).toUpperCase()}`, ctrBoost: "Playbook" },
  ];
}

async function callGeminiViralHooks({ apiKey, topic, lang, fetchFn = globalThis.fetch }) {
  const prompt = [
    `You are an elite YouTube CTR strategist.`,
    `Generate exactly 6 high-CTR YouTube video title + thumbnail text pairs for the topic: "${topic}".`,
    `Output language code: "${lang}". Write ALL fields naturally in that language.`,
    `Rules:`,
    `- "thumbText" MUST be 2-4 punchy words (under 18 characters) that complement the videoTitle without repeating it verbatim.`,
    `- "videoTitle" MUST be under 52 characters so it doesn't truncate on mobile.`,
    `- Return ONLY valid JSON array of 6 objects with keys: angle, videoTitle, thumbText, ctrBoost (a short honest psychology tag like "호기심 자극" or "Curiosity" — NEVER invent unverified percentage claims like "+38%").`,
  ].join("\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.85 },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const json = await resp.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const parsed = JSON.parse(rawText);
  if (!Array.isArray(parsed) || !parsed.length) throw new Error("Empty hooks");
  return parsed.slice(0, 6).map((x) => ({
    angle: String(x.angle || "Hook").slice(0, 28),
    videoTitle: String(x.videoTitle || topic).slice(0, 90),
    thumbText: String(x.thumbText || "").slice(0, 28),
    ctrBoost: String(x.ctrBoost || "추천 전략").replace(/[+\-]?\d+%/g, "추천 전략").slice(0, 16),
  }));
}

function isLikelyPositiveOnly(text) {
  const s = String(text || "").trim();
  if (!s) return false;
  const hasDefectWord =
    /가림|가려|겹침|겹쳐|부족|약함|약하|작음|작아|흐림|흐려|어둡|어두|복잡|가짜|아이콘|배지|숫자|잘림|잘려|어색|문제|위험|주의|개선|수정|필요|없음|떨어|낮음|낮아|occlu|cover|block|fake|icon|badge|small|blur|dark|clutter|low|weak|issue|problem|fix|missing|overlap|crop|percent|%/i.test(
      s
    );
  if (hasDefectWord) return false;
  return /좋고|좋습|우수|선명|깔끔|돋보|높음|높아|잘\s*읽|적절|균형|강렬|시선|뛰어|good|great|strong|clear|clean|sharp|readable|balanced|high contrast|stands out/i.test(
    s
  );
}

function extractGeminiJson(json) {
  const candParts = json?.candidates?.[0]?.content?.parts || [];
  const textPart =
    candParts.find((p) => typeof p?.text === "string" && !p.thought && p.text.trim()) ||
    candParts.find((p) => typeof p?.text === "string" && p.text.trim());
  const raw = String(textPart?.text || "").trim();
  if (!raw) throw new Error("Empty Vision AI response");
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  let parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) parsed = parsed[0] || {};
  if (parsed && typeof parsed === "object" && parsed.metrics && typeof parsed.metrics === "object") {
    parsed = { ...parsed, ...parsed.metrics };
  }
  return parsed;
}

async function callGeminiCtrDiagnose({ apiKey, imagePart, headline, aspectRatio, lang = "ko", fetchFn = globalThis.fetch }) {
  const prompt = [
    "You are a brutally honest, pixel-level YouTube CTR & thumbnail design auditor.",
    "Carefully INSPECT every pixel and all four corners of the attached thumbnail image before scoring — NEVER give high scores to broken layouts or stray corner UI!",
    `Expected headline text (if any): "${headline || "(none specified)"}". Aspect ratio: ${aspectRatio}.`,
    `Write all human-readable feedback ("issues", "strengths", "tip", "autofixPrompt") naturally in language "${lang}".`,
    "Check strictly:",
    "1. textOccluded (boolean): Is ANY letter or word of the text covered, blocked, cut off, or hidden behind a person's head, hair, shoulder, object, or frame edge? Be strict!",
    "2. fakeUiDetected (boolean): Inspect ALL FOUR CORNERS closely. Is there ANY unintended UI element baked inside the image — such as percentage numbers (e.g. '18%'), battery/status icons, small stray corner logos/symbols, fake timestamps (e.g. '16:49', '12:48'), play icons, progress bars, or watermarks?",
    "3. contrast (integer 0-100): Distinct honest score for tonal contrast and readability between text, subject, and background.",
    "4. color (integer 0-100): Distinct honest score for scroll-stopping color harmony and subject separation.",
    "5. mobile (integer 0-100): Distinct honest score for instant 0.5-second readability at tiny mobile thumbnail size.",
    "6. safe (integer 0-100): Distinct honest score for clearance of the bottom-right corner and clean edges (score below 50 if any stray icon, percentage, or timestamp is in a corner).",
    "7. issues (array of 0-3 short strings): ONLY real visual defects or CTR problems found in the image. Leave empty [] if there are no defects. NEVER put praise or compliments in issues!",
    "8. strengths (array of 1-2 short strings): Specific positive visual strengths of the image.",
    "9. tip (1 concise sentence): Most actionable single takeaway.",
    "10. autofixPrompt (1 direct AI image-edit instruction): Concrete edit to fix the biggest flaw (or further elevate CTR if no flaw).",
  ].join("\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const reqPayload = {
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: imagePart.mimeType, data: imagePart.data } },
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.15,
      maxOutputTokens: 900,
      thinkingConfig: { thinkingBudget: 0 },
      responseSchema: {
        type: "OBJECT",
        properties: {
          textOccluded: { type: "BOOLEAN" },
          fakeUiDetected: { type: "BOOLEAN" },
          contrast: { type: "INTEGER" },
          color: { type: "INTEGER" },
          mobile: { type: "INTEGER" },
          safe: { type: "INTEGER" },
          issues: { type: "ARRAY", items: { type: "STRING" } },
          strengths: { type: "ARRAY", items: { type: "STRING" } },
          tip: { type: "STRING" },
          autofixPrompt: { type: "STRING" },
        },
        required: [
          "textOccluded",
          "fakeUiDetected",
          "contrast",
          "color",
          "mobile",
          "safe",
          "issues",
          "strengths",
          "tip",
          "autofixPrompt",
        ],
      },
    },
  };

  let parsed = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reqPayload),
        signal: AbortSignal.timeout(22000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const cand = extractGeminiJson(json);
      const rawContrast = cand.contrast ?? cand.contrastScore;
      const rawColor = cand.color ?? cand.colorScore;
      const rawMobile = cand.mobile ?? cand.mobileScore;
      const rawSafe = cand.safe ?? cand.safeScore;
      if (
        !Number.isFinite(Number(rawContrast)) ||
        !Number.isFinite(Number(rawColor)) ||
        !Number.isFinite(Number(rawMobile)) ||
        !Number.isFinite(Number(rawSafe))
      ) {
        throw new Error("Incomplete CTR metrics from Vision AI");
      }
      parsed = {
        ...cand,
        contrast: Number(rawContrast),
        color: Number(rawColor),
        mobile: Number(rawMobile),
        safe: Number(rawSafe),
      };
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!parsed) throw lastErr || new Error("Vision AI CTR diagnosis failed");

  const clamp = (v) => Math.max(10, Math.min(100, Math.round(Number(v))));
  const textOccluded = Boolean(parsed.textOccluded);
  const fakeUiDetected = Boolean(parsed.fakeUiDetected);
  const contrast = clamp(parsed.contrast);
  const color = clamp(parsed.color);
  const mobile = textOccluded ? Math.min(clamp(parsed.mobile), 58) : clamp(parsed.mobile);
  const safe = fakeUiDetected ? Math.min(clamp(parsed.safe), 45) : clamp(parsed.safe);

  let total = Math.round(contrast * 0.28 + color * 0.2 + mobile * 0.34 + safe * 0.18);
  if (textOccluded) total = Math.min(total - 18, 66);
  if (fakeUiDetected) total = Math.min(total - 15, 68);
  total = Math.max(15, Math.min(98, total));

  const rawIssues = Array.isArray(parsed.issues)
    ? parsed.issues.map((s) => String(s).trim().slice(0, 120)).filter(Boolean)
    : [];
  const rawStrengths = Array.isArray(parsed.strengths)
    ? parsed.strengths.map((s) => String(s).trim().slice(0, 120)).filter(Boolean)
    : [];

  const issues = [];
  const strengths = [...rawStrengths];
  for (const item of rawIssues) {
    if (isLikelyPositiveOnly(item)) {
      if (strengths.length < 2) strengths.push(item);
    } else if (issues.length < 3) {
      issues.push(item);
    }
  }

  if (textOccluded && !issues.some((s) => /가림|가려|겹침|occlu|cover|block/i.test(s))) {
    issues.unshift(lang === "ko" ? "글자 일부가 인물 머리나 요소에 가려져 있습니다" : "Part of the headline text is occluded behind the subject");
  }
  if (fakeUiDetected && !issues.some((s) => /시간|길이|UI|아이콘|배터리|숫자|%|timestamp|icon|badge/i.test(s))) {
    issues.unshift(lang === "ko" ? "이미지 모서리에 불필요한 UI 아이콘·숫자 표시가 감지되었습니다" : "Unintended corner UI icon, badge, or number detected inside the image");
  }

  return {
    source: "vision-ai",
    total,
    textOccluded,
    fakeUiDetected,
    metrics: { contrast, color, mobile, safe },
    issues: issues.slice(0, 3),
    strengths: strengths.slice(0, 2),
    tip: String(parsed.tip || issues[0] || strengths[0] || "").slice(0, 220),
    autofixPrompt: String(parsed.autofixPrompt || "").slice(0, 260),
  };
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
  loadDotEnv = true,
  port,
  host,
  fetch: fetchFn = globalThis.fetch,
  log = console.log,
} = {}) {
  if (loadDotEnv) loadEnv(dir, env);
  const resolvedPort = port ?? Number(env.PORT || 4173);
  const publicUrl = String(env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || "").trim();
  const deployed = Boolean(
    env.K_SERVICE ||
      env.RENDER ||
      env.RENDER_EXTERNAL_URL ||
      env.VERCEL ||
      env.FLY_APP_NAME ||
      env.RAILWAY_ENVIRONMENT ||
      env.NODE_ENV === "production" ||
      (publicUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)\b/i.test(publicUrl))
  );
  const resolvedHost = host ?? (env.HOST || (deployed ? "0.0.0.0" : "127.0.0.1"));
  const resolvedDataDir = env.DATA_DIR || dataDir;
  const secureCookie = deployed || /^https:\/\//i.test(publicUrl);

  const hasPaypalCreds = Boolean(String(env.PAYPAL_CLIENT_ID || "").trim() && String(env.PAYPAL_CLIENT_SECRET || "").trim());
  const rawPayments = String(env.PAYMENTS || "").trim();
  const effectivePayments =
    hasPaypalCreds && (!rawPayments || rawPayments.toLowerCase() === "mock")
      ? "paypal"
      : rawPayments || "mock";
  const wanted = effectivePayments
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

  const hasSupabaseCreds = Boolean(String(env.SUPABASE_URL || "").trim() && String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim());
  const requestedDb = String(env.DB || "").trim().toLowerCase();
  const resolvedDb =
    hasSupabaseCreds && (!requestedDb || requestedDb === "sqlite" || requestedDb === "auto")
      ? "supabase"
      : requestedDb || "json";
  const store = await openStore(resolvedDb, { dir: resolvedDataDir, env, fetch: fetchFn, strict: deployed });
  if (store.note) notes.push(store.note);
  const auth = makeAuth(store, { secure: secureCookie });
  const logins = enabledLogins(env);
  const adminEmails = new Set(
    String(env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const adminSecret = String(env.ADMIN_SECRET || "").trim();
  const supportEmail = String(env.SUPPORT_EMAIL || "clickframe.help@gmail.com").trim();
  const operatorName = String(env.OPERATOR_NAME || "ClickFrame AI Studio").trim();
  const businessCeo = String(env.BUSINESS_CEO || "").trim();
  const businessRegNo = String(env.BUSINESS_REG_NO || "").trim();
  const ecommerceRegNo = String(env.ECOMMERCE_REG_NO || "").trim();
  const businessAddress = String(env.BUSINESS_ADDRESS || "").trim();
  const businessPhone = String(env.BUSINESS_PHONE || "").trim();
  const cpoName = String(env.CPO_NAME || businessCeo || "").trim();
  const cpoTitle = String(env.CPO_TITLE || "개인정보 보호책임자 (CPO)").trim();
  const hostingProvider = String(env.HOSTING_PROVIDER || "Render Services, Inc.").trim();
  const supabaseRegion = String(env.SUPABASE_REGION || "").trim();
  const regDigits = businessRegNo.replace(/\D/g, "");
  const ftcLinkHtml = regDigits.length === 10
    ? ` (<a href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${regDigits}" target="_blank" rel="noopener" style="text-decoration:underline;">사업자정보확인</a>)`
    : "";
  const footerBizHtml = [
    `<span><strong>상호</strong> ${esc(operatorName)}</span>`,
    businessCeo ? `<span><strong>대표자</strong> ${esc(businessCeo)}</span>` : "",
    businessRegNo ? `<span><strong>사업자등록번호</strong> ${esc(businessRegNo)}${ftcLinkHtml}</span>` : "",
    ecommerceRegNo ? `<span><strong>통신판매업 신고번호</strong> ${esc(ecommerceRegNo)}</span>` : "",
    businessAddress ? `<span><strong>주소</strong> ${esc(businessAddress)}</span>` : "",
    businessPhone ? `<span><strong>전화</strong> ${esc(businessPhone)}</span>` : "",
    `<span><strong>이메일</strong> <a href="mailto:${esc(supportEmail)}">${esc(supportEmail)}</a></span>`,
    `<span><strong>호스팅</strong> ${esc(hostingProvider)}</span>`,
  ]
    .filter(Boolean)
    .join(" · ");
  const VERIFIED_OAUTH_PROVIDERS = new Set(["google", "kakao", "naver"]);
  const hasAdminSecret = (req) => {
    if (adminSecret.length < 16) return false;
    const provided = String(req?.headers?.["x-admin-secret"] || "").trim();
    return Boolean(provided) && sameState(provided, adminSecret);
  };
  // In deployed mode, NEVER trust an unverified password-signup account or unverified OAuth email as admin.
  // Only verified OAuth identities (Google/Kakao) with emailVerified === true matching ADMIN_EMAILS — or X-Admin-Secret — are allowed.
  const isAdmin = (u) => {
    if (!u || !u.email) return false;
    if (!adminEmails.has(String(u.email).toLowerCase())) return false;
    if (deployed) {
      return VERIFIED_OAUTH_PROVIDERS.has(String(u.via || "").toLowerCase()) && u.emailVerified === true;
    }
    return true;
  };

  /* ---------- GROWTH: referral codes, promo codes, admin credit grants ---------- */
  const genRefCode = () => crypto.randomBytes(4).toString("hex").toUpperCase(); // 8 chars, easy to type/share
  async function ensureRefCode(user) {
    if (user && /^[A-Z0-9]{4,16}$/.test(String(user.refCode || ""))) return user;
    const next = { ...user, refCode: genRefCode() };
    await store.put("users", next.id, next);
    return next;
  }
  // Called right after a new account is created. Gives the new user +2 and the referrer +5 credits (env-tunable).
  // Gracefully degrades if app_referrals migration (002) has not been executed yet in Supabase so signup never 500s.
  async function applyReferral(newUser, rawRef) {
    try {
      const code = normalizePromoCode(rawRef);
      if (!code || code.length < 4) return { applied: false };
      const rows = await store.find("users", "refCode", code);
      const referrer = rows.find((u) => u && u.id !== newUser.id);
      if (!referrer) return { applied: false };
      if (await store.get("referrals", newUser.id)) return { applied: false };
      const newUserBonus = Math.max(0, Math.round(Number(env.REFERRAL_NEW_USER_CREDITS || 2)));
      const referrerBonus = Math.max(0, Math.round(Number(env.REFERRAL_REFERRER_CREDITS || 5)));
      const cap = Math.max(0, Math.round(Number(env.REFERRAL_MAX_PER_USER || 50)));
      const existingRefs = await store.find("referrals", "referrer", referrer.id);
      const giveReferrer = existingRefs.length < cap ? referrerBonus : 0;
      await store.put("referrals", newUser.id, {
        id: newUser.id,
        referrer: referrer.id,
        referrerCode: code,
        referred: newUser.id,
        referredEmail: newUser.email || null,
        newUserBonus,
        referrerBonus: giveReferrer,
        at: new Date().toISOString(),
      });
      if (giveReferrer > 0) {
        const freshRef = (await store.get("users", referrer.id)) || referrer;
        await store.put("users", freshRef.id, { ...freshRef, credits: Math.max(0, Number(freshRef.credits) || 0) + giveReferrer });
      }
      return { applied: true, newUserBonus, referrerBonus: giveReferrer };
    } catch {
      return { applied: false };
    }
  }
  async function referralSummary(user) {
    try {
      const rows = await store.find("referrals", "referrer", user.id);
      const earned = rows.reduce((sum, r) => sum + (Number(r.referrerBonus) || 0), 0);
      return { code: user.refCode || null, invited: rows.length, earnedCredits: earned };
    } catch {
      return { code: user.refCode || null, invited: 0, earnedCredits: 0 };
    }
  }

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

  const allowMockPayments = !deployed || env.ALLOW_DEPLOYED_MOCK_PAYMENTS === "1";
  const liveBillingActive =
    providers.includes("paypal") &&
    String(env.PAYPAL_ENV || "").toLowerCase() === "live" &&
    String(env.PAYMENTS_LIVE || "") === "1";
  const isTestMode = !liveBillingActive;
  if (liveBillingActive && (!businessCeo || !businessRegNo || !ecommerceRegNo || !businessAddress)) {
    notes.push(
      "LIVE billing is on, but BUSINESS_CEO / BUSINESS_REG_NO / ECOMMERCE_REG_NO / BUSINESS_ADDRESS are empty — /terms 제1조 and the footer will show '등록 예정'."
    );
  }

  const baseHeaders = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(deployed || secureCookie ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {}),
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
      refCode: u.refCode || null,
      created: u.created,
      isAdmin: isAdmin(u),
    };
  }

  const providerMeta = () =>
    providers
      .filter((id) => id !== "mock" || allowMockPayments)
      .map((id) => {
        const p = provider(id);
        const label =
          id === "paypal"
            ? (liveBillingActive ? "PayPal Checkout (USD)" : "PayPal Checkout (Sandbox)")
            : p.label;
        return { id, short: p.short, label, currencies: p.currencies };
      });
  const billingEnabled = () => providerMeta().length > 0;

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
    if (providerId === "mock" && !allowMockPayments) return [403, "mock webhook disabled in production"];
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

    if (ev.livemode && !liveBillingActive) {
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
  const rateBuckets = new Map();
  const guestIpFreeCap = Math.max(1, Number(env.GUEST_IP_FREE_CAP || 3));
  const maxSignupsPerIp = Math.max(1, Number(env.MAX_SIGNUPS_PER_IP || (deployed ? 3 : 20)));
  const dailyFreeAiCap = Math.max(1, Number(env.DAILY_FREE_AI_CAP || (deployed ? 50 : 10000)));
  const freeAiRateLimitPerMin = Math.max(5, Number(env.FREE_AI_RPM || 30));
  const trustProxy = env.TRUST_PROXY === "1" || env.TRUST_PROXY === "true" || (deployed && env.TRUST_PROXY !== "0");
  const trustProxyHops = Math.max(1, Number(env.TRUST_PROXY_HOPS || 1));
  const trustProxyHeader = String(
    env.TRUST_PROXY_HEADER ||
    (env.CF_PAGES === "1" ? "cf-connecting-ip" : env.FLY_APP_NAME ? "fly-client-ip" : "x-forwarded-for")
  ).trim().toLowerCase();

  function getClientIp(req) {
    const socketIp = String(req.socket?.remoteAddress || "127.0.0.1").trim().replace(/^::ffff:/i, "");
    if (!trustProxy) return socketIp;
    if (trustProxyHeader && trustProxyHeader !== "x-forwarded-for") {
      const dedicated = String(req.headers[trustProxyHeader] || "").split(",")[0].trim();
      if (dedicated) return dedicated.replace(/^::ffff:/i, "");
    }
    const xffParts = String(req.headers["x-forwarded-for"] || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (xffParts.length) {
      const idx = Math.max(0, xffParts.length - trustProxyHops);
      return xffParts[idx].replace(/^::ffff:/i, "");
    }
    return socketIp;
  }

  function checkIpRateLimit(ipKey, bucket, limitPerMin = freeAiRateLimitPerMin) {
    const now = Date.now();
    const key = `${bucket}:${ipKey}`;
    const arr = (rateBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
    if (arr.length >= limitPerMin) {
      rateBuckets.set(key, arr);
      return false;
    }
    arr.push(now);
    rateBuckets.set(key, arr);
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets) {
        if (!v.length || now - v[v.length - 1] > 120_000) rateBuckets.delete(k);
      }
    }
    return true;
  }

  function getBaseUrl() {
    return String(publicUrl || serverUrl || `http://${resolvedHost}:${resolvedPort}`).replace(/\/+$/, "");
  }

  function getRequestBaseUrl(req) {
    if (publicUrl) return publicUrl.replace(/\/+$/, "");
    const rawHost = String(req?.headers?.host || "").trim();
    if (rawHost && /^[A-Za-z0-9._:-]+$/.test(rawHost)) {
      const proto = trustProxy && String(req.headers["x-forwarded-proto"] || "").toLowerCase().includes("https")
        ? "https"
        : "http";
      return `${proto}://${rawHost}`.replace(/\/+$/, "");
    }
    return getBaseUrl();
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || "/", getBaseUrl());
    const pathname = urlObj.pathname;
    const method = req.method || "GET";
    const ip = getClientIp(req);
    const ipKey = sha(ip);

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
          providers: providerMeta().map((p) => p.id),
          billingEnabled: billingEnabled(),
          testMode: isTestMode,
        });
      }

      if (pathname === "/api/plans" && method === "GET") {
        return sendJson(res, 200, {
          ok: true,
          tiers: TIERS,
          plans: PLANS,
          providers: providerMeta(),
          billingEnabled: billingEnabled(),
          logins: loginMeta(),
          redirectUris: redirectUris(env, getBaseUrl()),
          testMode: isTestMode,
        });
      }

      if (pathname === "/api/waitlist" && method === "POST") {
        if (!checkIpRateLimit(ipKey, "waitlist", 10)) {
          return sendJson(res, 429, {
            ok: false,
            code: "RATE_LIMITED",
            error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
          });
        }
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
          return sendJson(res, 400, { ok: false, error: "올바른 이메일 주소를 입력해 주세요." });
        }
        const tier = ["starter", "pro", "team"].includes(String(body.tier || "").toLowerCase())
          ? String(body.tier).toLowerCase()
          : "pro";
        const billing = body.billing === "monthly" ? "monthly" : "annual";
        const lang = String(body.lang || "ko").slice(0, 8);
        const key = sha(email);
        const existing = await store.get("waitlist", key);
        const rec = {
          id: key,
          email,
          tier,
          billing,
          lang,
          ip: ipKey,
          created: existing?.created || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await store.put("waitlist", key, rec);
        return sendJson(res, existing ? 200 : 201, {
          ok: true,
          alreadyRegistered: Boolean(existing),
          tier,
          billing,
        });
      }

      if (pathname === "/api/admin/waitlist" && method === "GET") {
        const secretOk = hasAdminSecret(req);
        if (!secretOk) {
          const cur = await auth.current(req);
          if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
          if (!isAdmin(cur.user)) return sendJson(res, 403, { ok: false, error: "관리자 권한이 필요합니다." });
        }
        const rows = (await store.list("waitlist", 1000))
          .sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")))
          .map((r) => ({
            email: r.email || "",
            tier: r.tier || "pro",
            billing: r.billing || "annual",
            lang: r.lang || "ko",
            created: r.created || "",
            updatedAt: r.updatedAt || "",
          }));
        if (urlObj.searchParams.get("format") === "csv") {
          const csvCell = (val) => {
            let s = String(val ?? "");
            if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
            return `"${s.replace(/"/g, '""')}"`;
          };
          const header = ["email", "tier", "billing", "lang", "created", "updatedAt"].join(",");
          const bodyLines = rows.map((r) =>
            [r.email, r.tier, r.billing, r.lang, r.created, r.updatedAt].map(csvCell).join(",")
          );
          const csv = "\uFEFF" + [header, ...bodyLines].join("\r\n") + "\r\n";
          res.writeHead(200, {
            ...baseHeaders,
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="clickframe-waitlist.csv"',
            "Cache-Control": "no-store",
          });
          res.end(csv);
          return;
        }
        return sendJson(res, 200, { ok: true, count: rows.length, items: rows });
      }

      // ---------- GROWTH ENDPOINTS: PROMO CODES, REFERRALS & ADMIN CREDIT GRANTS ----------
      // POST /api/promo/redeem  { code }  — logged-in user only, one redemption per user per code
      if (pathname === "/api/promo/redeem" && method === "POST") {
        if (!checkIpRateLimit(ipKey, "promo", 12)) {
          return sendJson(res, 429, { ok: false, code: "RATE_LIMITED", error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
        }
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 401, { ok: false, code: "LOGIN_REQUIRED", error: "로그인 후 프로모 코드를 사용할 수 있습니다." });
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, code: "CSRF", error: "Invalid CSRF token" });
        }
        const code = normalizePromoCode(body.code);
        if (code.length < 3) return sendJson(res, 400, { ok: false, code: "INVALID_CODE", error: "프로모 코드를 확인해 주세요." });
        let promo = null;
        try {
          promo = await store.get("promo_codes", code);
        } catch (err) {
          if (/PGRST205|app_promo_codes/i.test(String(err?.message || err))) {
            return sendJson(res, 503, { ok: false, code: "PROMO_UNAVAILABLE", error: "프로모 코드 DB 테이블 준비 중입니다. 잠시 후 다시 시도해 주세요." });
          }
          throw err;
        }
        if (!promo || promo.active === false) {
          return sendJson(res, 404, { ok: false, code: "NOT_FOUND", error: "존재하지 않거나 종료된 프로모 코드입니다." });
        }
        if (promo.expiresAt && Date.parse(promo.expiresAt) < Date.now()) {
          return sendJson(res, 410, { ok: false, code: "EXPIRED", error: "기간이 만료된 프로모 코드입니다." });
        }
        if (typeof promo.maxUses === "number" && promo.maxUses > 0 && (promo.used || 0) >= promo.maxUses) {
          return sendJson(res, 409, { ok: false, code: "USED_UP", error: "프로모 코드 사용 한도가 모두 소진되었습니다." });
        }
        const redemptionId = sha(`${code}:${cur.user.id}`);
        if (await store.get("promo_redemptions", redemptionId)) {
          return sendJson(res, 409, { ok: false, code: "ALREADY_REDEEMED", error: "이미 사용한 프로모 코드입니다." });
        }
        const granted = Math.max(0, Math.min(100000, Math.round(Number(promo.credits) || 0)));
        if (!granted) return sendJson(res, 500, { ok: false, error: "프로모 코드 설정 오류입니다." });
        const fresh = (await store.get("users", cur.user.id)) || cur.user;
        const nextCredits = Math.max(0, Number(fresh.credits) || 0) + granted;
        await store.put("users", fresh.id, { ...fresh, credits: nextCredits });
        await store.put("promo_redemptions", redemptionId, { promo: code, user: fresh.id, email: fresh.email || null, credits: granted, at: new Date().toISOString() });
        await store.put("promo_codes", code, { ...promo, used: (promo.used || 0) + 1, updatedAt: new Date().toISOString() });
        return sendJson(res, 200, { ok: true, granted, credits: nextCredits });
      }

      // GET/POST /api/admin/promo — create (or list) influencer/launch promo codes (ADMIN_SECRET or admin account)
      if (pathname === "/api/admin/promo" && (method === "GET" || method === "POST")) {
        if (!hasAdminSecret(req)) {
          const cur = await auth.current(req);
          if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
          if (!isAdmin(cur.user)) return sendJson(res, 403, { ok: false, error: "관리자 권한이 필요합니다." });
        }
        if (method === "GET") {
          const rows = await store.list("promo_codes", 200);
          return sendJson(res, 200, { ok: true, count: rows.length, items: rows });
        }
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        let code = normalizePromoCode(body.code);
        if (!code) {
          const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
          code = "CF" + Array.from({ length: 6 }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join("");
        }
        if (code.length < 3) return sendJson(res, 400, { ok: false, error: "invalid code" });
        if (await store.get("promo_codes", code)) return sendJson(res, 409, { ok: false, error: "이미 존재하는 코드입니다." });
        const credits = Math.round(Number(body.credits) || 0);
        if (!Number.isFinite(credits) || credits < 1 || credits > 100000) {
          return sendJson(res, 400, { ok: false, error: "credits must be 1..100000" });
        }
        const rec = {
          id: code,
          code,
          credits,
          maxUses: Math.max(0, Math.round(Number(body.maxUses) || 0)),
          used: 0,
          active: true,
          note: String(body.note || "").slice(0, 120),
          expiresAt: body.expiresAt ? String(body.expiresAt) : null,
          created: new Date().toISOString(),
        };
        await store.put("promo_codes", code, rec);
        return sendJson(res, 201, { ok: true, promo: rec });
      }

      // POST /api/admin/credits/grant  { email | userId, credits, reason } — manual credit grant for outreach
      if (pathname === "/api/admin/credits/grant" && method === "POST") {
        if (!hasAdminSecret(req)) {
          const cur = await auth.current(req);
          if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
          if (!isAdmin(cur.user)) return sendJson(res, 403, { ok: false, error: "관리자 권한이 필요합니다." });
        }
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        const credits = Math.round(Number(body.credits) || 0);
        if (!Number.isFinite(credits) || credits < 1 || credits > 100000) {
          return sendJson(res, 400, { ok: false, error: "credits must be 1..100000" });
        }
        let user = null;
        if (body.userId) user = await store.get("users", String(body.userId));
        else if (body.email) {
          const found = await store.find("users", "email", String(body.email).trim().toLowerCase());
          user = found[0] || null;
        }
        if (!user) return sendJson(res, 404, { ok: false, error: "user not found" });
        const nextCredits = Math.max(0, Number(user.credits) || 0) + credits;
        await store.put("users", user.id, { ...user, credits: nextCredits });
        const grant = {
          id: newId("cg_"),
          userId: user.id,
          email: user.email || null,
          credits,
          reason: String(body.reason || "admin grant").slice(0, 160),
          at: new Date().toISOString(),
        };
        await store.put("credit_grants", grant.id, grant);
        return sendJson(res, 200, { ok: true, userId: user.id, email: user.email || null, credits: nextCredits, granted: credits });
      }

      // ---------- AUTH & SERVER-SIDE LIBRARY HELPERS ----------
      const libraryDir = path.join(resolvedDataDir, "data", "library");

      async function getGuestCredits(req) {
        let gid = cookies(req).cf_gid || "";
        let isNew = false;
        if (!/^[A-Za-z0-9_-]{12,48}$/.test(gid)) {
          gid = newId("g_");
          isNew = true;
        }
        let rec = await store.get("guest_credits", gid);
        if (!rec) {
          rec = { id: gid, credits: 3, usedCredits: 0, created: new Date().toISOString() };
          await store.put("guest_credits", gid, rec);
        }
        let ipRec = await store.get("guest_ip_usage", ipKey);
        if (!ipRec) {
          ipRec = { id: ipKey, usedCredits: 0, created: new Date().toISOString() };
        }
        const ipRemaining = Math.max(0, guestIpFreeCap - (ipRec.usedCredits || 0));
        const effectiveCredits = Math.min(rec.credits, ipRemaining);
        const cookie = isNew
          ? `cf_gid=${gid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secureCookie ? "; Secure" : ""}`
          : null;
        return { gid, rec, ipKey, ipRec, ipRemaining, effectiveCredits, cookie };
      }

      async function resolveOwner(req, curOpt) {
        const cur = curOpt !== undefined ? curOpt : await auth.current(req);
        if (cur) {
          return { owner: `user:${cur.user.id}`, cur, guestState: null, extraHeaders: {} };
        }
        const guestState = await getGuestCredits(req);
        const extraHeaders = guestState.cookie ? { "Set-Cookie": guestState.cookie } : {};
        return { owner: `guest:${guestState.gid}`, cur: null, guestState, extraHeaders };
      }

      function extForMime(mimeType) {
        if (/jpeg|jpg/i.test(mimeType)) return "jpg";
        if (/webp/i.test(mimeType)) return "webp";
        return "png";
      }

      function toPublicLibraryItem(rec) {
        return {
          id: rec.id,
          imageUrl: `/api/library/${encodeURIComponent(rec.id)}/image`,
          headline: rec.headline || "",
          scenePrompt: rec.scenePrompt || "",
          style: rec.style || "cinema",
          expression: rec.expression || "keep",
          ratio: rec.ratio || "16:9",
          badge: rec.badge || "ClickFrame Vision HD",
          videoTitle: rec.videoTitle || "",
          collectionId: rec.collectionId || null,
          ctrScore: typeof rec.ctrScore === "number" ? rec.ctrScore : null,
          ctrData: rec.ctrData || null,
          created: rec.created || new Date().toISOString(),
        };
      }

      async function saveLibraryItem({
        owner,
        imageDataUrl,
        headline = "",
        scenePrompt = "",
        style = "cinema",
        expression = "keep",
        ratio = "16:9",
        badge = "ClickFrame Vision HD",
        videoTitle = "",
        collectionId = null,
      }) {
        const parsed = parseDataUrl(imageDataUrl);
        if (!parsed) return null;
        const id = newId("lib_");
        const ext = extForMime(parsed.mimeType);
        const fileName = `${id}.${ext}`;
        fs.mkdirSync(libraryDir, { recursive: true });
        fs.writeFileSync(path.join(libraryDir, fileName), Buffer.from(parsed.data, "base64"));
        const isRemoteDb = !["json", "sqlite"].includes(store.kind);
        const rec = {
          id,
          owner,
          fileName,
          mimeType: parsed.mimeType,
          ...(isRemoteDb && parsed.data.length <= 2_800_000 ? { inlineData: parsed.data } : {}),
          headline: String(headline || "").slice(0, 80),
          scenePrompt: String(scenePrompt || "").slice(0, 320),
          style: String(style || "cinema").slice(0, 32),
          expression: String(expression || "keep").slice(0, 32),
          ratio: ratio === "9:16" ? "9:16" : "16:9",
          badge: String(badge || "ClickFrame Vision HD").slice(0, 48),
          videoTitle: String(videoTitle || "").slice(0, 120),
          collectionId: collectionId ? String(collectionId).slice(0, 48) : null,
          ctrScore: null,
          ctrData: null,
          created: new Date().toISOString(),
        };
        await store.put("library", id, rec);

        // Keep latest 40 items per owner to bound disk usage
        try {
          const all = (await store.find("library", "owner", owner)).sort((a, b) =>
            String(b.created || "").localeCompare(String(a.created || ""))
          );
          for (const stale of all.slice(40)) {
            await store.del("library", stale.id);
            const stalePath = path.join(libraryDir, path.basename(stale.fileName || ""));
            if (stale.fileName && fs.existsSync(stalePath)) {
              try { fs.unlinkSync(stalePath); } catch {}
            }
          }
        } catch {}

        return toPublicLibraryItem(rec);
      }

      async function resolveImageRef(ref, owner) {
        const direct = parseDataUrl(ref);
        if (direct) return direct;
        const m = /^\/api\/library\/(lib_[A-Za-z0-9_-]{6,48})\/image(?:\?.*)?$/.exec(String(ref || "").trim());
        if (!m) return null;
        const rec = await store.get("library", m[1]);
        if (!rec || rec.owner !== owner || !rec.fileName) return null;
        const fullPath = path.join(libraryDir, path.basename(rec.fileName));
        if (fs.existsSync(fullPath)) {
          return {
            mimeType: rec.mimeType || "image/png",
            data: fs.readFileSync(fullPath).toString("base64"),
          };
        }
        if (rec.inlineData) {
          return { mimeType: rec.mimeType || "image/png", data: rec.inlineData };
        }
        return null;
      }

      async function migrateGuestLibrary(req, userId) {
        const gid = cookies(req).cf_gid || "";
        if (!/^[A-Za-z0-9_-]{12,48}$/.test(gid)) return;
        for (const table of ["library", "collections", "brand_kits", "style_dna"]) {
          const items = await store.find(table, "owner", `guest:${gid}`);
          for (const it of items) {
            await store.put(table, it.id, { ...it, owner: `user:${userId}` });
          }
        }
      }

      async function fetchYouTubeContext(rawUrl) {
        const id = parseYouTubeId(rawUrl);
        if (!id) return null;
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
        return { id, title, author, frameUrl: `/api/yt-frame?id=${encodeURIComponent(id)}` };
      }

      async function fetchYouTubeThumbPart(id) {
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
                return { mimeType: "image/jpeg", data: buf.toString("base64") };
              }
            }
          } catch {}
        }
        return null;
      }

      if (pathname === "/api/me" && method === "GET") {
        const cur = await auth.current(req);
        let orders = [];
        let linkedLogins = [];
        let guestCredits = 3;
        let extraHeaders = {};
        let referral = null;
        if (cur) {
          orders = (await store.find("orders", "user", cur.user.id)).sort((a, b) =>
            String(b.created || "").localeCompare(String(a.created || ""))
          );
          const idents = await store.find("identities", "user", cur.user.id);
          linkedLogins = [...new Set(idents.map((x) => x.provider).filter(Boolean))];
          cur.user = await ensureRefCode(cur.user);
          referral = await referralSummary(cur.user);
        } else {
          const g = await getGuestCredits(req);
          guestCredits = g.effectiveCredits;
          if (g.cookie) extraHeaders["Set-Cookie"] = g.cookie;
        }
        return sendJson(
          res,
          200,
          {
            ok: true,
            authenticated: Boolean(cur),
            user: cur ? safeUser(cur.user) : null,
            guestCredits,
            csrf: cur ? cur.session.csrf : null,
            orders,
            linkedLogins,
            referral,
            providers: providerMeta(),
            billingEnabled: billingEnabled(),
            logins: loginMeta(),
            testMode: isTestMode,
          },
          extraHeaders
        );
      }

      if (pathname === "/api/auth/signup" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const reqEmail = String(body.email || "").trim().toLowerCase();
        if (deployed && reqEmail && adminEmails.has(reqEmail)) {
          return sendJson(res, 403, {
            ok: false,
            code: "ADMIN_OAUTH_ONLY",
            error: "관리자 이메일은 검증된 소셜 로그인(Google·카카오)으로만 가입할 수 있습니다.",
          });
        }
        const ipRec = (await store.get("guest_ip_usage", ipKey)) || { id: ipKey, usedCredits: 0, signups: 0, created: new Date().toISOString() };
        if ((ipRec.signups || 0) >= maxSignupsPerIp) {
          return sendJson(res, 429, {
            ok: false,
            code: "SIGNUP_LIMIT_REACHED",
            error: "이 네트워크에서 허용된 가입 횟수를 초과했습니다. 기존 계정으로 로그인해 주세요.",
          });
        }
        try {
          const baseUser = await auth.signUp(body.email, body.password);
          const remainingFreeCredits = Math.max(0, guestIpFreeCap - (ipRec.usedCredits || 0));
          const user = {
            ...baseUser,
            plan: "free",
            billing: null,
            credits: remainingFreeCredits,
            usedCredits: 0,
            refCode: genRefCode(),
          };
          const refResult = await applyReferral(user, body.ref);
          if (refResult.applied && refResult.newUserBonus > 0) user.credits += refResult.newUserBonus;
          await store.put("users", user.id, user);
          await store.put("guest_ip_usage", ipKey, {
            ...ipRec,
            signups: (ipRec.signups || 0) + 1,
            lastSignupAt: new Date().toISOString(),
          });
          await migrateGuestLibrary(req, user.id);
          const sess = await auth.startSession(user);
          const storedSess = await store.get("sessions", sha(sess.token));
          return sendJson(
            res,
            201,
            { ok: true, user: safeUser(user), csrf: storedSess.csrf, referralBonus: refResult.applied ? refResult.newUserBonus : 0 },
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
          await migrateGuestLibrary(req, sess.user.id);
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

      if (pathname === "/api/auth/delete-account" && method === "POST") {
        const cur = await auth.current(req);
        if (!cur) return sendJson(res, 401, { ok: false, error: "로그인이 필요합니다." });
        const body = parseBody(await readBody(req, 16_000), req.headers["content-type"]);
        if (!verifyCsrf(req, cur.session, body)) {
          return sendJson(res, 403, { ok: false, error: "보안 토큰(CSRF)이 유효하지 않습니다." });
        }
        const uid = cur.user.id;
        const ownerKey = `user:${uid}`;
        // Delete user's library items (+ local files), collections, brand kits, style DNA, OAuth identities & sessions
        const libRows = await store.find("library", "owner", ownerKey);
        for (const rec of libRows) {
          await store.del("library", rec.id);
          if (rec.fileName) {
            const p = path.join(libraryDir, path.basename(rec.fileName));
            if (fs.existsSync(p)) {
              try { fs.unlinkSync(p); } catch {}
            }
          }
        }
        for (const table of ["collections", "brand_kits", "style_dna"]) {
          const rows = await store.find(table, "owner", ownerKey);
          for (const row of rows) await store.del(table, row.id);
        }
        const idents = await store.find("identities", "user", uid);
        for (const idRec of idents) await store.del("identities", idRec.id);
        const sessRows = await store.find("sessions", "user", uid);
        for (const sRec of sessRows) await store.del("sessions", sRec.id);
        // Note: order records (if any) are retained separately per statutory e-commerce retention (5 years)
        await store.del("users", uid);
        const expiredCookie = await auth.logOut(req);
        return sendJson(res, 200, { ok: true, deleted: true }, { "Set-Cookie": expiredCookie });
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
          ref: normalizePromoCode(urlObj.searchParams.get("ref")) || null,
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
          if (user && prof.verified && user.email && user.emailVerified !== true) {
            user = { ...user, emailVerified: true };
            await store.put("users", user.id, user);
          }
        } else {
          if (prof.email && (await store.find("users", "email", prof.email)).length) {
            return redirect(res, "/?auth_error=email_exists", { "Set-Cookie": clearOa });
          }
          const ipRec = (await store.get("guest_ip_usage", ipKey)) || { id: ipKey, usedCredits: 0, signups: 0, created: new Date().toISOString() };
          if ((ipRec.signups || 0) >= maxSignupsPerIp) {
            return redirect(res, "/?auth_error=signup_limit", { "Set-Cookie": clearOa });
          }
          const remainingFreeCredits = Math.max(0, guestIpFreeCap - (ipRec.usedCredits || 0));
          user = {
            id: newId("u_"),
            email: prof.email,
            emailVerified: Boolean(prof.verified),
            password: null,
            via: id,
            plan: "free",
            billing: null,
            credits: remainingFreeCredits,
            usedCredits: 0,
            refCode: genRefCode(),
            created: new Date().toISOString(),
          };
          await store.put("users", user.id, user);
          await store.put("guest_ip_usage", ipKey, {
            ...ipRec,
            signups: (ipRec.signups || 0) + 1,
            lastSignupAt: new Date().toISOString(),
          });
          await store.put("identities", identKey, { user: user.id, provider: id, subject: prof.subject });
          const oaRef = await applyReferral(user, rec.ref || "");
          if (oaRef.applied && oaRef.newUserBonus > 0) {
            user.credits += oaRef.newUserBonus;
            await store.put("users", user.id, user);
          }
        }
        await migrateGuestLibrary(req, user.id);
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
        if (providerId === "mock" && !allowMockPayments) {
          return sendJson(res, 403, {
            ok: false,
            code: "BILLING_NOT_LIVE",
            error: "실결제 연동 준비 중입니다. 공개 사이트에서는 테스트 결제로 유료 크레딧을 지급하지 않습니다.",
          });
        }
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

      // Mock interactive checkout page (local test mode only; disabled on deployed public sites)
      const mockMatch = /^\/mock-pay\/([A-Za-z0-9_-]+)$/.exec(pathname);
      if (mockMatch && method === "GET") {
        if (!allowMockPayments) return sendHtml(res, 403, "테스트 결제는 공개 배포 환경에서 비활성화되어 있습니다.");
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
        if (!allowMockPayments) return sendHtml(res, 403, "테스트 결제는 공개 배포 환경에서 비활성화되어 있습니다.");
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
          if (resPay.livemode && !liveBillingActive) {
            await store.put("orders", order.id, { ...order, status: "refused_live" });
            return redirect(res, "/?checkout=failed#cf-pricing");
          }
          if (!amountMatches(order, resPay)) {
            await store.put("orders", order.id, { ...order, status: "amount_mismatch" });
            return redirect(res, "/?checkout=failed#cf-pricing");
          }
          await markOrderPaid(order, resPay);
          return redirect(res, `/?checkout=success&order=${encodeURIComponent(order.id)}#cf-pricing`);
        }
        return redirect(res, `/?checkout=failed&order=${encodeURIComponent(order.id)}#cf-pricing`);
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
        const rawCount = Number(body.count);
        const count = [1, 2, 3, 4].includes(rawCount) ? rawCount : 1;
        const neededCredits = editInstruction ? 1 : count;
        const brandKit = body.brandKit && typeof body.brandKit === "object" ? body.brandKit : null;
        const styleDna = body.styleDna && typeof body.styleDna === "object" ? body.styleDna : null;
        const collectionId = typeof body.collectionId === "string" && /^col_[A-Za-z0-9_-]{6,48}$/.test(body.collectionId) ? body.collectionId : null;

        // Enforce server-side credits for BOTH logged-in users and guests
        let guestState = null;
        let freshUser = null;
        let availableCredits = 0;
        let extraHeaders = {};
        if (cur) {
          freshUser = (await store.get("users", cur.user.id)) || cur.user;
          availableCredits = typeof freshUser.credits === "number" ? freshUser.credits : 0;
        } else {
          guestState = await getGuestCredits(req);
          availableCredits = guestState.effectiveCredits;
          if (guestState.cookie) extraHeaders["Set-Cookie"] = guestState.cookie;
        }

        const isFreeTierRequest = !cur || (freshUser?.plan || "free") === "free";
        const todayKey = new Date().toISOString().slice(0, 10);
        if (isFreeTierRequest) {
          const dailyRec = (await store.get("daily_free_ai", todayKey)) || { id: todayKey, used: 0 };
          if ((dailyRec.used || 0) + neededCredits > dailyFreeAiCap) {
            return sendJson(
              res,
              503,
              {
                ok: false,
                code: "DAILY_FREE_LIMIT",
                error: "오늘의 무료 AI 체험 한도가 모두 소진되었습니다. 내일 다시 이용해 주세요.",
              },
              extraHeaders
            );
          }
        }

        if (availableCredits < neededCredits) {
          const ipExhausted = !cur && guestState && guestState.ipRemaining < neededCredits;
          return sendJson(
            res,
            402,
            {
              ok: false,
              code: "OUT_OF_CREDITS",
              credits: availableCredits,
              needed: neededCredits,
              error: ipExhausted
                ? `이 네트워크의 무료 체험 한도(${guestIpFreeCap}회)를 모두 사용했습니다.`
                : `크레딧이 부족합니다 (남은 크레딧: ${availableCredits} cr, 필요: ${neededCredits} cr).`,
            },
            extraHeaders
          );
        }

        const rawRefs = Array.isArray(body.referenceImages) ? body.referenceImages.slice(0, 3) : [];
        const ownerKey = cur ? `user:${cur.user.id}` : `guest:${guestState.gid}`;
        const imageParts = (await Promise.all(rawRefs.map((ref) => resolveImageRef(ref, ownerKey)))).filter(Boolean);
        const productPart = body.productImage ? await resolveImageRef(body.productImage, ownerKey) : null;
        if (productPart) imageParts.push(productPart);
        const maskPart = body.maskImage ? parseDataUrl(body.maskImage) : null;
        if (maskPart && editInstruction) imageParts.push(maskPart);

        let payload;
        if (count >= 2 && !editInstruction) {
          // 2-stage Identity-Locked multi-variant (2 / 3 / 4 variants):
          // Stage 1 generates Variant A, then Stage 2 locks B..D onto the EXACT same person from A (plus user face/product refs)
          const variantDefs = [
            { key: "A", style, label: "A · Selected Style" },
            { key: "B", style: style === "viral" ? "cinema" : "viral", label: "B · Viral Contrast" },
            { key: "C", style: style === "tech" ? "breaking" : "tech", label: "C · Editorial Pop" },
            { key: "D", style: style === "wealth" ? "vlog" : "wealth", label: "D · Gold Spotlight" },
          ].slice(0, count);

          const styleA = variantDefs[0];
          const promptA = buildThumbnailPrompt({
            headline,
            scenePrompt,
            style: styleA.style,
            expression,
            aspectRatio,
            hasFaceRef: rawRefs.length > 0,
            hasProductRef: Boolean(productPart),
            brandKit,
            styleDna,
            identityLock: false,
            editInstruction: "",
            hasMask: false,
            lang: body.lang || "",
          });
          const rawA = await callGeminiImage({ apiKey, promptText: promptA, imageParts, aspectRatio, fetchFn });
          const resA = { variant: styleA.key, style: styleA.style, label: styleA.label, ...rawA };

          const anchorPart = rawA.ok && rawA.imageDataUrl ? parseDataUrl(rawA.imageDataUrl) : null;
          const lockedRefs = [];
          if (rawRefs.length > 0 && imageParts[0]) lockedRefs.push(imageParts[0]);
          if (anchorPart) lockedRefs.push(anchorPart);
          if (productPart) lockedRefs.push(productPart);
          if (!lockedRefs.length) lockedRefs.push(...imageParts);

          const rest = await Promise.all(
            variantDefs.slice(1).map(async (v) => {
              const promptText = buildThumbnailPrompt({
                headline,
                scenePrompt,
                style: v.style,
                expression,
                aspectRatio,
                hasFaceRef: lockedRefs.length > 0,
                hasProductRef: Boolean(productPart),
                brandKit,
                styleDna,
                identityLock: Boolean(anchorPart || rawRefs.length > 0),
                editInstruction: "",
                hasMask: false,
                lang: body.lang || "",
              });
              const r = await callGeminiImage({ apiKey, promptText, imageParts: lockedRefs, aspectRatio, fetchFn });
              return { variant: v.key, style: v.style, label: v.label, ...r };
            })
          );

          const results = [resA, ...rest];
          const anyOk = results.some((r) => r.ok);
          payload = { status: anyOk ? 200 : 502, body: { ok: anyOk, results, error: anyOk ? null : results[0]?.error } };
        } else {
          const promptText = buildThumbnailPrompt({
            headline,
            scenePrompt,
            style,
            expression,
            aspectRatio,
            hasFaceRef: rawRefs.length > 0,
            hasProductRef: Boolean(productPart),
            brandKit,
            styleDna,
            identityLock: false,
            editInstruction,
            hasMask: Boolean(maskPart && editInstruction),
            lang: body.lang || "",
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

        if (payload.body.ok) {
          // Persist every generated thumbnail to server-side library so refresh NEVER loses paid/free outputs
          for (const item of payload.body.results || []) {
            if (item.ok && item.imageDataUrl) {
              try {
                const saved = await saveLibraryItem({
                  owner: ownerKey,
                  imageDataUrl: item.imageDataUrl,
                  headline: headline || scenePrompt.slice(0, 36) || "ClickFrame AI Cover",
                  scenePrompt,
                  style: item.style || style,
                  expression,
                  ratio: aspectRatio,
                  badge: item.label || item.engine || "ClickFrame Vision HD",
                  collectionId,
                });
                if (saved) {
                  item.id = saved.id;
                  item.imageUrl = saved.imageUrl;
                  item.created = saved.created;
                }
              } catch {}
            }
          }

          const okCount = (payload.body.results || []).filter((r) => r.ok).length;
          if (isFreeTierRequest && okCount > 0) {
            const dailyRec = (await store.get("daily_free_ai", todayKey)) || { id: todayKey, used: 0 };
            await store.put("daily_free_ai", todayKey, {
              ...dailyRec,
              used: (dailyRec.used || 0) + okCount,
              updatedAt: new Date().toISOString(),
            });
          }
          if (cur) {
            const u = await store.get("users", cur.user.id);
            if (u) {
              const nextCredits = Math.max(0, (u.credits ?? 0) - okCount);
              await store.put("users", u.id, {
                ...u,
                credits: nextCredits,
                usedCredits: (u.usedCredits || 0) + okCount,
              });
              if ((u.plan || "free") === "free" && okCount > 0) {
                const ipRec = (await store.get("guest_ip_usage", ipKey)) || { id: ipKey, usedCredits: 0, signups: 0, created: new Date().toISOString() };
                await store.put("guest_ip_usage", ipKey, {
                  ...ipRec,
                  usedCredits: (ipRec.usedCredits || 0) + okCount,
                  lastUsedAt: new Date().toISOString(),
                });
              }
              payload.body.credits = nextCredits;
              payload.body.cost = okCount;
            }
          } else if (guestState) {
            const nextGuestCredits = Math.max(0, guestState.rec.credits - okCount);
            await store.put("guest_credits", guestState.gid, {
              ...guestState.rec,
              credits: nextGuestCredits,
              usedCredits: (guestState.rec.usedCredits || 0) + okCount,
            });
            const nextIpUsed = (guestState.ipRec.usedCredits || 0) + okCount;
            await store.put("guest_ip_usage", guestState.ipKey, {
              ...guestState.ipRec,
              usedCredits: nextIpUsed,
              lastUsedAt: new Date().toISOString(),
            });
            const nextIpRem = Math.max(0, guestIpFreeCap - nextIpUsed);
            payload.body.credits = Math.min(nextGuestCredits, nextIpRem);
            payload.body.cost = okCount;
          }
        }

        return sendJson(res, payload.status, payload.body, extraHeaders);
      }

      // ---------- SERVER-SIDE LIBRARY APIs ----------
      if (pathname === "/api/library" && method === "GET") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const rows = (await store.find("library", "owner", owner)).sort((a, b) =>
          String(b.created || "").localeCompare(String(a.created || ""))
        );
        const items = [];
        for (const rec of rows) {
          const fullPath = rec.fileName ? path.join(libraryDir, path.basename(rec.fileName)) : "";
          if (fullPath && fs.existsSync(fullPath)) {
            items.push(toPublicLibraryItem(rec));
          }
        }
        return sendJson(res, 200, { ok: true, items }, extraHeaders);
      }

      if (pathname === "/api/library" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 12_000_000), req.headers["content-type"]);
        const saved = await saveLibraryItem({
          owner,
          imageDataUrl: body.imageDataUrl,
          headline: body.headline || "",
          scenePrompt: body.scenePrompt || "",
          style: body.style || "cinema",
          expression: body.expression || "keep",
          ratio: body.ratio === "9:16" ? "9:16" : "16:9",
          badge: body.badge || "My Draft Test",
          videoTitle: body.videoTitle || "",
        });
        if (!saved) return sendJson(res, 400, { ok: false, error: "Valid imageDataUrl is required." }, extraHeaders);
        return sendJson(res, 201, { ok: true, item: saved }, extraHeaders);
      }

      if (pathname === "/api/library" && method === "DELETE") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const rows = await store.find("library", "owner", owner);
        for (const rec of rows) {
          await store.del("library", rec.id);
          if (rec.fileName) {
            const p = path.join(libraryDir, path.basename(rec.fileName));
            if (fs.existsSync(p)) {
              try { fs.unlinkSync(p); } catch {}
            }
          }
        }
        return sendJson(res, 200, { ok: true, cleared: rows.length }, extraHeaders);
      }

      const libImgMatch = /^\/api\/library\/(lib_[A-Za-z0-9_-]{6,48})\/image$/.exec(pathname);
      if (libImgMatch && method === "GET") {
        const { owner } = await resolveOwner(req);
        const rec = await store.get("library", libImgMatch[1]);
        if (!rec || rec.owner !== owner || !rec.fileName) {
          res.writeHead(404, baseHeaders);
          res.end("Not Found");
          return;
        }
        const fullPath = path.join(libraryDir, path.basename(rec.fileName));
        const hasDisk = fs.existsSync(fullPath);
        if (!hasDisk && !rec.inlineData) {
          res.writeHead(404, baseHeaders);
          res.end("Not Found");
          return;
        }
        const dl = urlObj.searchParams.get("download") === "1";
        const headers = {
          ...baseHeaders,
          "Content-Type": rec.mimeType || "image/png",
          "Cache-Control": "private, max-age=3600",
        };
        if (dl) {
          headers["Content-Disposition"] = `attachment; filename="clickframe-${rec.id}.${extForMime(rec.mimeType)}"`;
        }
        res.writeHead(200, headers);
        if (hasDisk) {
          fs.createReadStream(fullPath).pipe(res);
        } else {
          res.end(Buffer.from(rec.inlineData, "base64"));
        }
        return;
      }

      const libDelMatch = /^\/api\/library\/(lib_[A-Za-z0-9_-]{6,48})$/.exec(pathname);
      if (libDelMatch && method === "PATCH") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const rec = await store.get("library", libDelMatch[1]);
        if (!rec || rec.owner !== owner) {
          return sendJson(res, 404, { ok: false, error: "Item not found" }, extraHeaders);
        }
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        const nextCol =
          body.collectionId === null || body.collectionId === ""
            ? null
            : typeof body.collectionId === "string" && /^col_[A-Za-z0-9_-]{6,48}$/.test(body.collectionId)
              ? body.collectionId
              : rec.collectionId || null;
        const updated = {
          ...rec,
          collectionId: nextCol,
          ...(typeof body.headline === "string" ? { headline: body.headline.trim().slice(0, 80) } : {}),
        };
        await store.put("library", rec.id, updated);
        return sendJson(res, 200, { ok: true, item: toPublicLibraryItem(updated) }, extraHeaders);
      }

      if (libDelMatch && method === "DELETE") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const rec = await store.get("library", libDelMatch[1]);
        if (!rec || rec.owner !== owner) {
          return sendJson(res, 404, { ok: false, error: "Item not found" }, extraHeaders);
        }
        await store.del("library", rec.id);
        if (rec.fileName) {
          const p = path.join(libraryDir, path.basename(rec.fileName));
          if (fs.existsSync(p)) {
            try { fs.unlinkSync(p); } catch {}
          }
        }
        return sendJson(res, 200, { ok: true, id: rec.id }, extraHeaders);
      }

      // ---------- STUDIO 3.0: COLLECTIONS, BRAND KITS, STYLE DNA & GROWTH SUITE ----------
      if (pathname === "/api/collections" && method === "GET") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const items = (await store.find("collections", "owner", owner)).sort((a, b) =>
          String(b.created || "").localeCompare(String(a.created || ""))
        );
        return sendJson(res, 200, { ok: true, items }, extraHeaders);
      }
      if (pathname === "/api/collections" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        const name = String(body.name || "").trim().slice(0, 48);
        if (!name) return sendJson(res, 400, { ok: false, error: "컬렉션 이름을 입력해 주세요." }, extraHeaders);
        const col = {
          id: newId("col_"),
          owner,
          name,
          color: /^#[0-9a-fA-F]{6}$/.test(String(body.color || "")) ? String(body.color) : "#3B82F6",
          note: String(body.note || "").trim().slice(0, 120),
          created: new Date().toISOString(),
        };
        await store.put("collections", col.id, col);
        return sendJson(res, 201, { ok: true, item: col }, extraHeaders);
      }
      const colMatch = /^\/api\/collections\/(col_[A-Za-z0-9_-]{6,48})$/.exec(pathname);
      if (colMatch && method === "DELETE") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const col = await store.get("collections", colMatch[1]);
        if (!col || col.owner !== owner) return sendJson(res, 404, { ok: false, error: "Collection not found" }, extraHeaders);
        await store.del("collections", col.id);
        // Deleting a collection NEVER deletes thumbnails — just detaches collectionId
        const libRows = await store.find("library", "owner", owner);
        for (const rec of libRows) {
          if (rec.collectionId === col.id) {
            await store.put("library", rec.id, { ...rec, collectionId: null });
          }
        }
        return sendJson(res, 200, { ok: true, id: col.id }, extraHeaders);
      }

      if (pathname === "/api/brand-kits" && method === "GET") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const items = (await store.find("brand_kits", "owner", owner)).sort((a, b) =>
          String(b.created || "").localeCompare(String(a.created || ""))
        );
        return sendJson(res, 200, { ok: true, items }, extraHeaders);
      }
      if (pathname === "/api/brand-kits" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const name = String(body.name || "").trim().slice(0, 48);
        if (!name) return sendJson(res, 400, { ok: false, error: "브랜드 이름을 입력해 주세요." }, extraHeaders);
        const kit = {
          id: newId("brk_"),
          owner,
          name,
          domain: String(body.domain || "").trim().slice(0, 80),
          url: String(body.url || "").trim().slice(0, 200),
          primaryColor: /^#[0-9a-fA-F]{6}$/.test(String(body.primaryColor || "")) ? String(body.primaryColor).toUpperCase() : "#3B82F6",
          accentColor: /^#[0-9a-fA-F]{6}$/.test(String(body.accentColor || "")) ? String(body.accentColor).toUpperCase() : "#F59E0B",
          tagline: String(body.tagline || "").trim().slice(0, 140),
          tone: String(body.tone || "모던 프로페셔널").trim().slice(0, 80),
          created: new Date().toISOString(),
        };
        await store.put("brand_kits", kit.id, kit);
        return sendJson(res, 201, { ok: true, item: kit }, extraHeaders);
      }
      const brkMatch = /^\/api\/brand-kits\/(brk_[A-Za-z0-9_-]{6,48})$/.exec(pathname);
      if (brkMatch && method === "DELETE") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const kit = await store.get("brand_kits", brkMatch[1]);
        if (!kit || kit.owner !== owner) return sendJson(res, 404, { ok: false, error: "Brand kit not found" }, extraHeaders);
        await store.del("brand_kits", kit.id);
        return sendJson(res, 200, { ok: true, id: kit.id }, extraHeaders);
      }

      // Rate-limit free AI helper & URL fetch endpoints per IP to prevent API spam
      if (
        method === "POST" &&
        ["/api/ctr-diagnose", "/api/viral-hooks", "/api/style-formula", "/api/seo-generate", "/api/repurpose", "/api/clip-radar", "/api/brand-extract"].includes(pathname)
      ) {
        if (!checkIpRateLimit(ipKey, "free_ai")) {
          return sendJson(res, 429, {
            ok: false,
            code: "RATE_LIMITED",
            error: "요청이 너무 많습니다. 잠시 후(1분 뒤) 다시 시도해 주세요.",
          });
        }
      }

      if (pathname === "/api/brand-extract" && method === "POST") {
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        try {
          const brand = await extractBrandFromUrl(body.url, fetchFn);
          return sendJson(res, 200, { ok: true, brand });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message });
        }
      }

      if (pathname === "/api/styles" && method === "GET") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const items = (await store.find("style_dna", "owner", owner)).sort((a, b) =>
          String(b.created || "").localeCompare(String(a.created || ""))
        );
        return sendJson(res, 200, { ok: true, items }, extraHeaders);
      }
      if (pathname === "/api/styles" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const formulaName = String(body.formulaName || body.name || "").trim().slice(0, 64);
        if (!formulaName) return sendJson(res, 400, { ok: false, error: "스타일 이름을 입력해 주세요." }, extraHeaders);
        const styleRec = {
          id: newId("sty_"),
          owner,
          formulaName,
          palette: Array.isArray(body.palette) ? body.palette.slice(0, 4) : ["#0B1020", "#3B82F6", "#F59E0B", "#FFFFFF"],
          lighting: String(body.lighting || "").slice(0, 180),
          composition: String(body.composition || "").slice(0, 180),
          typography: String(body.typography || "").slice(0, 180),
          emotion: String(body.emotion || "").slice(0, 140),
          ctrSecret: String(body.ctrSecret || "").slice(0, 240),
          promptSnippet: String(body.promptSnippet || "").slice(0, 320),
          sourceLabel: String(body.sourceLabel || "").slice(0, 80),
          created: new Date().toISOString(),
        };
        await store.put("style_dna", styleRec.id, styleRec);
        return sendJson(res, 201, { ok: true, item: styleRec }, extraHeaders);
      }
      const styMatch = /^\/api\/styles\/(sty_[A-Za-z0-9_-]{6,48})$/.exec(pathname);
      if (styMatch && method === "DELETE") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const rec = await store.get("style_dna", styMatch[1]);
        if (!rec || rec.owner !== owner) return sendJson(res, 404, { ok: false, error: "Style not found" }, extraHeaders);
        await store.del("style_dna", rec.id);
        return sendJson(res, 200, { ok: true, id: rec.id }, extraHeaders);
      }

      if (pathname === "/api/style-formula" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 12_000_000), req.headers["content-type"]);
        const lang = String(body.lang || "ko").trim();
        let imagePart = parseDataUrl(body.imageDataUrl || "") || (await resolveImageRef(body.imageDataUrl || "", owner));
        let contextTitle = String(body.label || "").trim();
        let previewUrl = "";

        if (!imagePart && body.youtubeUrl) {
          const yt = await fetchYouTubeContext(body.youtubeUrl);
          if (!yt) return sendJson(res, 400, { ok: false, error: "유효한 유튜브 영상 링크 또는 이미지를 입력해 주세요." }, extraHeaders);
          contextTitle = yt.title || yt.author || contextTitle;
          previewUrl = yt.frameUrl;
          imagePart = await fetchYouTubeThumbPart(yt.id);
        }
        if (!imagePart && !contextTitle) {
          return sendJson(res, 400, { ok: false, error: "유튜브 영상 링크나 참고 썸네일 이미지를 입력해 주세요." }, extraHeaders);
        }

        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        let formula = null;
        let source = "instant";
        if (apiKey && imagePart) {
          try {
            formula = await callGeminiStyleFormula({ apiKey, imagePart, contextTitle, lang, fetchFn });
            source = "vision-ai";
          } catch {}
        }
        if (!formula) formula = buildFallbackStyleFormula(lang, contextTitle);
        return sendJson(res, 200, { ok: true, source, previewUrl, contextTitle, formula }, extraHeaders);
      }

      if (pathname === "/api/seo-generate" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const lang = String(body.lang || "ko").trim();
        const mode = String(body.mode || "both").trim();
        let topic = String(body.topic || "").trim();
        let videoTitle = "";
        let author = "";
        if (body.youtubeUrl) {
          const yt = await fetchYouTubeContext(body.youtubeUrl);
          if (yt) {
            videoTitle = yt.title || "";
            author = yt.author || "";
          }
        }
        if (!topic && !videoTitle) {
          return sendJson(res, 400, { ok: false, error: "유튜브 URL 또는 영상 주제를 입력해 주세요." });
        }
        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        let seo = null;
        let source = "instant";
        if (apiKey) {
          try {
            seo = await callGeminiSeo({ apiKey, topic, videoTitle, author, mode, lang, fetchFn });
            source = "ai";
          } catch {}
        }
        if (!seo) seo = buildFallbackSeo({ topic, videoTitle, lang });
        return sendJson(res, 200, { ok: true, source, videoTitle: videoTitle || topic, seo });
      }

      if (pathname === "/api/repurpose" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const lang = String(body.lang || "ko").trim();
        const format = String(body.format || "blog").trim();
        let topic = String(body.topic || "").trim();
        const notes = String(body.notes || "").trim();
        let videoTitle = "";
        if (body.youtubeUrl) {
          const yt = await fetchYouTubeContext(body.youtubeUrl);
          if (yt) videoTitle = yt.title || "";
        }
        if (!topic && !videoTitle) {
          return sendJson(res, 400, { ok: false, error: "유튜브 URL 또는 영상 주제를 입력해 주세요." });
        }
        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        let result = null;
        let source = "instant";
        if (apiKey) {
          try {
            result = await callGeminiRepurpose({ apiKey, topic, videoTitle, notes, format, lang, fetchFn });
            source = "ai";
          } catch {}
        }
        if (!result) result = buildFallbackRepurpose({ topic: videoTitle || topic, format, lang });
        return sendJson(res, 200, { ok: true, source, videoTitle: videoTitle || topic, result });
      }

      if (pathname === "/api/clip-radar" && method === "POST") {
        const body = parseBody(await readBody(req, 64_000), req.headers["content-type"]);
        const lang = String(body.lang || "ko").trim();
        let topic = String(body.topic || "").trim();
        const notes = String(body.notes || "").trim();
        let videoTitle = "";
        if (body.youtubeUrl) {
          const yt = await fetchYouTubeContext(body.youtubeUrl);
          if (yt) videoTitle = yt.title || "";
        }
        if (!topic && !videoTitle) {
          return sendJson(res, 400, { ok: false, error: "유튜브 URL 또는 영상 주제를 입력해 주세요." });
        }
        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        let clips = null;
        let source = "instant";
        if (apiKey) {
          try {
            clips = await callGeminiClipRadar({ apiKey, topic, videoTitle, notes, lang, fetchFn });
            source = "ai";
          } catch {}
        }
        if (!clips) clips = buildFallbackClipRadar({ topic: videoTitle || topic, lang });
        return sendJson(res, 200, { ok: true, source, videoTitle: videoTitle || topic, clips });
      }

      // Real Multimodal Vision AI CTR Diagnosis
      if (pathname === "/api/ctr-diagnose" && method === "POST") {
        const { owner, extraHeaders } = await resolveOwner(req);
        const body = parseBody(await readBody(req, 12_000_000), req.headers["content-type"]);
        const imagePart =
          parseDataUrl(body.imageDataUrl || "") ||
          (await resolveImageRef(body.imageDataUrl || (body.libraryId ? `/api/library/${body.libraryId}/image` : ""), owner));
        if (!imagePart) return sendJson(res, 400, { ok: false, error: "Valid thumbnail image is required." }, extraHeaders);
        const headline = String(body.headline || "").trim();
        const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
        const lang = String(body.lang || "ko").trim();
        const libraryId = typeof body.libraryId === "string" && /^lib_[A-Za-z0-9_-]{6,48}$/.test(body.libraryId) ? body.libraryId : null;
        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        if (!apiKey) {
          return sendJson(res, 200, { ok: false, fallback: true, error: "Vision AI key not configured" }, extraHeaders);
        }
        try {
          const diag = await callGeminiCtrDiagnose({ apiKey, imagePart, headline, aspectRatio, lang, fetchFn });
          if (libraryId) {
            const rec = await store.get("library", libraryId);
            if (rec && rec.owner === owner) {
              await store.put("library", libraryId, { ...rec, ctrScore: diag.total, ctrData: diag });
            }
          }
          return sendJson(res, 200, { ok: true, ...diag }, extraHeaders);
        } catch (err) {
          return sendJson(res, 200, { ok: false, fallback: true, error: String(err?.message || err) }, extraHeaders);
        }
      }

      if (pathname === "/api/viral-hooks" && method === "POST") {
        const body = parseBody(await readBody(req, 32_000), req.headers["content-type"]);
        const topic = String(body.topic || "").trim();
        const lang = String(body.lang || "ko").trim();
        if (!topic) return sendJson(res, 400, { ok: false, error: "영상 주제를 입력해 주세요." });
        const apiKey = String(env.GEMINI_API_KEY || "").trim();
        let hooks = null;
        let source = "instant";
        if (apiKey) {
          try {
            hooks = await callGeminiViralHooks({ apiKey, topic, lang, fetchFn });
            source = "ai";
          } catch {}
        }
        if (!hooks) hooks = buildFallbackViralHooks(topic, lang);
        return sendJson(res, 200, { ok: true, source, hooks });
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

      // ---------- DYNAMIC SEO ENDPOINTS (ALWAYS MATCH LIVE DOMAIN) ----------
      if (pathname === "/sitemap.xml" && method === "GET") {
        const base = getRequestBaseUrl(req);
        const today = new Date().toISOString().slice(0, 10);
        const langAlts = SUPPORTED_LANGS.map(
          (l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(base)}/?lang=${l}"/>`
        ).join("\n");
        const xml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
          `  <url><loc>${esc(base)}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority>`,
          langAlts,
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(base)}/"/>`,
          "  </url>",
          `  <url><loc>${esc(base)}/privacy</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.3</priority></url>`,
          `  <url><loc>${esc(base)}/terms</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.3</priority></url>`,
          "</urlset>",
          "",
        ].join("\n");
        res.writeHead(200, {
          ...baseHeaders,
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        });
        res.end(xml);
        return;
      }

      if (pathname === "/robots.txt" && method === "GET") {
        const base = getRequestBaseUrl(req);
        res.writeHead(200, {
          ...baseHeaders,
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        });
        res.end(
          `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\nDisallow: /webhooks/\nSitemap: ${base}/sitemap.xml\n`
        );
        return;
      }

      // ---------- STATIC SITE HOSTING ----------
      const cleanRoutes = { "/": "index.html", "/privacy": "privacy.html", "/terms": "terms.html" };
      const rel = cleanRoutes[pathname] || pathname.replace(/^\/+/, "");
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
      if (ext === ".html") {
        const base = getRequestBaseUrl(req);
        const billingTermsKo = liveBillingActive
          ? "유료 크레딧 팩은 PayPal을 통해 USD(미국 달러)로 1회 결제되며 자동 갱신(정기 결제)되지 않습니다. 결제 완료 즉시 구매한 수량만큼의 크레딧이 계정에 전량 지급되며(만료 기간 없음), 결제일로부터 14일 이내 미사용 크레딧에 대해 환불을 요청하실 수 있습니다. 화면에 표시되는 원화(₩) 등 타 통화 금액은 고정 참고 환율 기준 근사치이며 실제 청구는 USD 기준으로 이루어집니다."
          : "현재 베타 단계에서는 실결제가 비활성화되어 있으며 출시 알림 신청만 접수합니다. 실결제 오픈 시 자동 갱신 없는 1회 결제 크레딧 팩(결제 즉시 전량 지급) 및 14일 환불 정책이 적용됩니다.";
        const billingTermsEn = liveBillingActive
          ? "Paid credit packs are one-time USD purchases via PayPal with no auto-renewal. All purchased credits are added immediately upon payment capture and never expire, with a 14-day refund guarantee on unused credits. Non-USD amounts shown in the UI are approximate reference conversions."
          : "Live billing is currently disabled while in launch waitlist mode. Once opened, paid plans operate as one-time credit packs with no auto-renewal and a 14-day refund guarantee.";
        let html = fs
          .readFileSync(full, "utf8")
          .replace(/(<link\s+rel="canonical"\s+href=")\.\/(")/i, `$1${esc(base)}/$2`)
          .replace(/(<meta\s+property="og:url"\s+content=")\.\/(")/i, `$1${esc(base)}/$2`)
          .replace(/(content=")\.\/(sample-ai\.jpg|og-cover\.jpg)(")/gi, `$1${esc(base)}/$2$3`)
          .replace(/__SITE_BASE__/g, esc(base))
          .replace(/__SUPPORT_EMAIL__/g, esc(supportEmail))
          .replace(/__OPERATOR_NAME__/g, esc(operatorName))
          .replace(/__BUSINESS_CEO__/g, esc(businessCeo || "대표자 정보 등록 예정 (이메일 문의)"))
          .replace(/__BUSINESS_REG_NO__/g, esc(businessRegNo || "등록 예정 (이메일 문의)") + ftcLinkHtml)
          .replace(/__ECOMMERCE_REG_NO__/g, esc(ecommerceRegNo || "신고·등록 예정 (이메일 문의)"))
          .replace(/__BUSINESS_ADDRESS__/g, esc(businessAddress || "대한민국 (상세 주소 등록 예정 · 이메일 문의)"))
          .replace(/__BUSINESS_ADDRESS_EN__/g, esc(businessAddress || "Republic of Korea (detailed address to be updated; contact via email)"))
          .replace(/__BUSINESS_PHONE__/g, esc(businessPhone || "이메일 고객센터 운영"))
          .replace(/__CPO_NAME__/g, esc(cpoName || "운영 책임자 (이메일 문의)"))
          .replace(/__CPO_TITLE__/g, esc(cpoTitle))
          .replace(/__HOSTING_PROVIDER__/g, esc(hostingProvider))
          .replace(/__SUPABASE_REGION_KO__/g, esc(supabaseRegion || "프로젝트 설정 클라우드 리전 (미국 등 해외 포함 가능)"))
          .replace(/__SUPABASE_REGION_EN__/g, esc(supabaseRegion || "configured cloud region (may include US/global)"))
          .replace(/__FOOTER_BIZ_HTML__/g, footerBizHtml)
          .replace(/__BILLING_TERMS_KO__/g, esc(billingTermsKo))
          .replace(/__BILLING_TERMS_EN__/g, esc(billingTermsEn));
        // SEO: per-request <html lang>, hreflang alternates and self-canonical for ?lang=xx (12 languages)
        if (rel === "index.html") {
          const langInfo = pickRequestLang(req, urlObj);
          const hreflangHtml = [
            ...SUPPORTED_LANGS.map(
              (l) => `  <link rel="alternate" hreflang="${l}" href="${esc(base)}/?lang=${l}" />`
            ),
            `  <link rel="alternate" hreflang="x-default" href="${esc(base)}/" />`,
          ].join("\n");
          html = html
            .replace(/<html lang="[^"]*"/i, `<html lang="${langInfo.lang}"`)
            .replace("<!--CF_HREFLANG-->", hreflangHtml);
          if (langInfo.fromQuery) {
            const selfUrl = `${esc(base)}/?lang=${encodeURIComponent(langInfo.lang)}`;
            html = html
              .replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/i, `$1${selfUrl}$2`)
              .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, `$1${selfUrl}$2`);
          }
        }
        res.writeHead(200, {
          ...baseHeaders,
          "Content-Type": MIME[ext],
          "Cache-Control": "no-cache",
          ...(rel === "index.html" ? { Vary: "Accept-Language" } : {}),
        });
        res.end(html);
        return;
      }
      const cacheControl =
        ext === ".css" || ext === ".js"
          ? "public, max-age=300, must-revalidate"
          : [".jpg", ".jpeg", ".png", ".svg", ".webp"].includes(ext)
            ? "public, max-age=86400"
            : "public, max-age=300";
      res.writeHead(200, {
        ...baseHeaders,
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": cacheControl,
      });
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
