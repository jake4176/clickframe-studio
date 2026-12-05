const STYLE_DIRECTIONS = {
  cinema: "Netflix documentary poster grade, ultra-photorealistic 35mm cinema lens shallow depth of field, moody chiaroscuro studio key light, subtle dramatic amber rim light, clean negative space for bold editorial typography, zero cheap clipart or boxy borders",
  viral: "Top viral YouTube creator photography, ultra-sharp hyper-detailed expressive close-up, vibrant high-contrast complementary color grading (electric cyan & warm gold rim light), explosive depth and dynamic energy, scroll-stopping clarity on small mobile screens",
  tech: "Sleek flagship tech keynote review photography, matte obsidian studio with precision rim lighting, glossy hardware reflections, razor-sharp crisp focus, bold modern geometric typography",
  wealth: "High-trust founder & business breakthrough photography, dramatic dark emerald and luxury gold studio atmosphere, glowing subtle upward financial chart bokeh in deep background, crisp editorial contrast",
  breaking: "Urgent breaking-news magazine cover photography, dramatic high-contrast spotlight, bold crimson & white accent tension, intense documentary realism",
  vlog: "Cinematic golden-hour lifestyle film photography, warm film color grading, creamy lens bokeh, authentic human emotion, clean modern editorial headline"
};

const EXPRESSION_DIRECTIONS = {
  keep: "Keep the person's natural facial expression from the reference photo while upgrading studio lighting and photographic sharpness.",
  shock: "Transform the person's facial expression to genuine wide-eyed astonishment and jaw-dropped amazement while strictly preserving their exact facial identity.",
  confident: "Give the person a sharp, charismatic, confident founder smirk and direct eye contact with the camera while strictly preserving their exact facial identity.",
  intense: "Give the person an intense, deeply focused, determined cinematic gaze with dramatic side lighting while strictly preserving their exact facial identity.",
  worried: "Give the person a tense, dramatic concerned expression with moody contrast while strictly preserving their exact facial identity."
};

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function buildThumbnailPrompt({ headline, scenePrompt, style, expression, aspectRatio, hasFaceRef, editInstruction }) {
  const styleDesc = STYLE_DIRECTIONS[style] || STYLE_DIRECTIONS.cinema;
  const exprDesc = EXPRESSION_DIRECTIONS[expression] || EXPRESSION_DIRECTIONS.keep;
  const ratioDesc = aspectRatio === "9:16"
    ? "vertical 9:16 Shorts/Reels cover composition (keep top 15% and bottom 20% clear of key text)"
    : "widescreen 16:9 YouTube thumbnail composition (keep bottom-right corner clear for the 12:48 timestamp badge)";

  if (editInstruction) {
    return [
      `Edit the provided YouTube thumbnail image according to this instruction: "${editInstruction}".`,
      `Maintain ultra-photorealistic studio quality, crisp readable typography, and ${ratioDesc}.`,
      headline ? `Keep or render the main headline cleanly as: "${headline}".` : "",
      "Do NOT add watermarks, borders, or fake UI overlays."
    ].filter(Boolean).join(" ");
  }

  return [
    `Create an ultra-high-CTR photorealistic ${ratioDesc}.`,
    `Art Direction: ${styleDesc}.`,
    scenePrompt ? `Scene & Story: ${scenePrompt}.` : "Scene & Story: Dramatic high-impact modern creator studio environment with strong visual storytelling.",
    hasFaceRef
      ? `Subject Identity & Expression: Feature the exact person from the reference image as the dominant focal subject (large, crisp, well-lit, seamless integration into the scene — NEVER trapped in a rectangular box or pasted sticker). ${exprDesc}`
      : "Subject: Feature a compelling, photorealistic focal subject matching the story with dramatic rim lighting and clean composition.",
    headline
      ? `Typography: Render the exact text "${headline}" directly into the composition in bold, ultra-legible, high-contrast YouTube thumbnail typography (balanced scale so it reads effortlessly at 168px mobile width, accurate spelling for Korean/English/Japanese/Spanish characters).`
      : "No text needed — pure visual storytelling.",
    "Rules: Full-bleed edge-to-edge photography. No rectangular inset frames, no watermarks, no YouTube UI icons or timestamps."
  ].join("\n");
}

async function generateVisionCover({ apiKey, promptText, imageParts, aspectRatio }) {
  const models = ["gemini-3.1-flash-image-preview", "gemini-2.5-flash-image"];
  const parts = [];
  for (const img of imageParts) {
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  }
  parts.push({ text: promptText });

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      imageConfig: { aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9" }
    }
  };

  let lastErr = "Vision AI engine temporarily unavailable.";
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(55000)
      });
      const json = await resp.json();
      if (!resp.ok) {
        lastErr = "Vision AI engine returned an error. Please retry shortly.";
        if (resp.status === 400 || resp.status === 401 || resp.status === 403) break;
        continue;
      }
      const candParts = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = candParts.find((p) => p?.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || "image/png";
        return {
          ok: true,
          engine: "ClickFrame Vision HD",
          imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`
        };
      }
    } catch {
      lastErr = "Vision AI request timed out. Please try again.";
    }
  }
  return { ok: false, error: lastErr };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return res.status(401).json({
        ok: false,
        code: "NO_API_KEY",
        error: "Studio AI engine key is not configured on this deployment."
      });
    }

    const headline = String(body.headline || "").trim();
    const scenePrompt = String(body.scenePrompt || "").trim();
    const style = String(body.style || "cinema");
    const expression = String(body.expression || "keep");
    const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
    const editInstruction = String(body.editInstruction || "").trim();
    const count = body.count === 3 ? 3 : 1;
    const rawRefs = Array.isArray(body.referenceImages) ? body.referenceImages.slice(0, 3) : [];
    const imageParts = rawRefs.map(parseDataUrl).filter(Boolean);

    if (count === 3 && !editInstruction) {
      const variantStyles = [
        { key: "A", style, label: "A · Selected Style" },
        { key: "B", style: style === "viral" ? "cinema" : "viral", label: "B · Viral Contrast" },
        { key: "C", style: style === "tech" ? "breaking" : "tech", label: "C · Editorial Pop" }
      ];
      const results = await Promise.all(
        variantStyles.map(async (v) => {
          const promptText = buildThumbnailPrompt({
            headline, scenePrompt, style: v.style, expression, aspectRatio,
            hasFaceRef: imageParts.length > 0, editInstruction: ""
          });
          const r = await generateVisionCover({ apiKey, promptText, imageParts, aspectRatio });
          return { variant: v.key, style: v.style, label: v.label, ...r };
        })
      );
      const anyOk = results.some((r) => r.ok);
      return res.status(anyOk ? 200 : 502).json({ ok: anyOk, results, error: anyOk ? null : results[0]?.error });
    }

    const promptText = buildThumbnailPrompt({
      headline, scenePrompt, style, expression, aspectRatio,
      hasFaceRef: imageParts.length > 0, editInstruction
    });
    const single = await generateVisionCover({ apiKey, promptText, imageParts, aspectRatio });
    return res.status(single.ok ? 200 : 502).json({
      ok: single.ok,
      results: [{ variant: "A", style, label: "AI Result", ...single }],
      error: single.ok ? null : single.error
    });
  } catch {
    return res.status(500).json({ ok: false, error: "Unexpected server error." });
  }
}
