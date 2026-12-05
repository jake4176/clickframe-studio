export default function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Method not allowed" });
  const hasKey = Boolean((process.env.GEMINI_API_KEY || "").trim());
  return res.status(200).json({
    ok: true,
    hasGeminiKey: hasKey,
    engine: "ClickFrame Vision HD"
  });
}
