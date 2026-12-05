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
      if (idx !== -1 && parts[idx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[idx + 1])) return parts[idx + 1];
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

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const rawUrl = String(req.query?.url || "");
  const lang = String(req.query?.lang || "en");
  const id = parseYouTubeId(rawUrl);
  if (!id) return res.status(400).json({ error: "Invalid YouTube URL or Video ID" });

  let title = "";
  let author = "";
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
    const r = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const meta = await r.json();
      title = meta.title || "";
      author = meta.author_name || "";
    }
  } catch {}

  return res.status(200).json({
    id,
    title: title || `YouTube Video (${id})`,
    author: author || "YouTube Channel",
    frameUrl: `/api/yt-frame?id=${encodeURIComponent(id)}`,
    hooks: buildHooksFromTitle(title || "Viral Video", lang)
  });
}
