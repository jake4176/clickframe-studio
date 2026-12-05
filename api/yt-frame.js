function parseYouTubeId(input) {
  const raw = String(input || "").trim();
  return /^[A-Za-z0-9_-]{11}$/.test(raw) ? raw : null;
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end("Method not allowed");
  const id = parseYouTubeId(req.query?.id || "");
  if (!id) return res.status(400).end("Invalid video id");

  const candidates = [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  ];
  for (const imgUrl of candidates) {
    try {
      const r = await fetch(imgUrl, { signal: AbortSignal.timeout(6000) });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 4000 || imgUrl.endsWith("hqdefault.jpg")) {
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "public, max-age=3600");
          return res.status(200).send(buf);
        }
      }
    } catch {}
  }
  return res.status(404).end("Thumbnail unavailable");
}
