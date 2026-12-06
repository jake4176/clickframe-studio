/* ClickFrame Studio 3.0 — AI Growth Suite, Style DNA, SEO, Repurpose, Clip Radar & Brand Extractor */

function extractGeminiJsonText(json) {
  const candParts = json?.candidates?.[0]?.content?.parts || [];
  const textPart =
    candParts.find((p) => typeof p?.text === "string" && !p.thought && p.text.trim()) ||
    candParts.find((p) => typeof p?.text === "string" && p.text.trim());
  const raw = String(textPart?.text || "").trim();
  if (!raw) throw new Error("Empty AI response");
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  return JSON.parse(cleaned);
}

async function callGeminiJson({ apiKey, parts, schema, temperature = 0.6, maxOutputTokens = 1600, fetchFn = globalThis.fetch }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature,
      maxOutputTokens,
      thinkingConfig: { thinkingBudget: 0 },
      ...(schema ? { responseSchema: schema } : {}),
    },
  };
  const resp = await fetchFn(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const json = await resp.json();
  return extractGeminiJsonText(json);
}

/* ---------- 1. STYLE DNA / CHANNEL SUCCESS FORMULA ---------- */
export function buildFallbackStyleFormula(lang = "ko", label = "") {
  if (lang === "ko") {
    return {
      formulaName: label ? `${label} 시그니처 공식` : "고대비 시네마 림라이트 공식",
      palette: ["#0B1020", "#3B82F6", "#F59E0B", "#FFFFFF"],
      lighting: "어두운 배경 + 따뜻한 골드/시안 엣지 림라이트로 인물 윤곽 분리",
      composition: "우측 1/3 인물 클로즈업, 좌측 상단 여백에 굵은 2줄 헤드라인 배치",
      typography: "초굵은 산세리프 화이트 + 핵심 단어 1개 골드 포인트",
      emotion: "강한 집중감과 호기심을 유발하는 정면 시선",
      ctrSecret: "배경 디테일을 어둡게 눌러 모바일 168px에서도 인물과 3~4단어 문구가 0.5초 내 읽힙니다.",
      promptSnippet: "Dark obsidian backdrop, dramatic cyan and warm amber rim light separating subject, bold clean editorial headline in left negative space, shallow 35mm cinema depth",
    };
  }
  return {
    formulaName: label ? `${label} Signature DNA` : "High-Contrast Cinema Rim Formula",
    palette: ["#0B1020", "#3B82F6", "#F59E0B", "#FFFFFF"],
    lighting: "Moody obsidian backdrop with crisp cyan & warm gold rim separation",
    composition: "Subject framed in right third, bold 2-line headline in clean left negative space",
    typography: "Ultra-bold white sans-serif with one high-contrast accent word",
    emotion: "Direct eye-contact intensity with authentic curiosity gap",
    ctrSecret: "Low background noise keeps face emotion and 3-word hook instantly readable at mobile scale.",
    promptSnippet: "Dark obsidian backdrop, dramatic cyan and warm amber rim light separating subject, bold clean editorial headline in left negative space, shallow 35mm cinema depth",
  };
}

export async function callGeminiStyleFormula({ apiKey, imagePart, contextTitle = "", lang = "ko", fetchFn = globalThis.fetch }) {
  const prompt = [
    "You are an elite YouTube visual strategist who reverse-engineers high-CTR thumbnail visual formulas.",
    "Analyze the attached reference thumbnail image and extract its reusable Style DNA (without copying any real person or brand logo).",
    contextTitle ? `Reference context: "${contextTitle}".` : "",
    `Write formulaName, lighting, composition, typography, emotion, and ctrSecret naturally in language "${lang}".`,
    "Write promptSnippet in crisp English (1-2 sentences, purely photographic lighting/color/composition guidance with ZERO UI/timestamp words) so it can be directly injected into future AI image generation.",
    "Return palette as exactly 4 valid hex colors (#RRGGBB) observed in the image.",
  ].filter(Boolean).join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      formulaName: { type: "STRING" },
      palette: { type: "ARRAY", items: { type: "STRING" } },
      lighting: { type: "STRING" },
      composition: { type: "STRING" },
      typography: { type: "STRING" },
      emotion: { type: "STRING" },
      ctrSecret: { type: "STRING" },
      promptSnippet: { type: "STRING" },
    },
    required: ["formulaName", "palette", "lighting", "composition", "typography", "emotion", "ctrSecret", "promptSnippet"],
  };

  const parsed = await callGeminiJson({
    apiKey,
    parts: [
      ...(imagePart ? [{ inlineData: { mimeType: imagePart.mimeType, data: imagePart.data } }] : []),
      { text: prompt },
    ],
    schema,
    temperature: 0.35,
    maxOutputTokens: 900,
    fetchFn,
  });

  const cleanHex = (c, fb) => (/^#[0-9A-Fa-f]{6}$/.test(String(c || "").trim()) ? String(c).trim().toUpperCase() : fb);
  const defaultPal = ["#0B1020", "#3B82F6", "#F59E0B", "#FFFFFF"];
  const pal = Array.isArray(parsed.palette) ? parsed.palette.slice(0, 4) : [];
  while (pal.length < 4) pal.push(defaultPal[pal.length]);

  return {
    formulaName: String(parsed.formulaName || "Extracted Style DNA").slice(0, 60),
    palette: pal.map((c, i) => cleanHex(c, defaultPal[i])),
    lighting: String(parsed.lighting || "").slice(0, 180),
    composition: String(parsed.composition || "").slice(0, 180),
    typography: String(parsed.typography || "").slice(0, 180),
    emotion: String(parsed.emotion || "").slice(0, 140),
    ctrSecret: String(parsed.ctrSecret || "").slice(0, 240),
    promptSnippet: String(parsed.promptSnippet || "").slice(0, 320),
  };
}

/* ---------- 2. YOUTUBE SEO GENERATOR (0 CR FREE) ---------- */
export function buildFallbackSeo({ topic, videoTitle, lang = "ko" }) {
  const base = String(videoTitle || topic || "유튜브 성장 전략").trim().slice(0, 60);
  if (lang === "ko") {
    return {
      titles: [
        `${base} — 99%가 놓치는 결정적 1가지`,
        `직접 해보고 정리한 ${base} 실전 핵심 가이드`,
        `${base}, 아직도 이렇게 하세요? 지금 바꿔야 할 이유`,
        `처음 시작해도 바로 써먹는 ${base} 완벽 정리`,
        `조회수·클릭률이 확 달라진 ${base} 전격 공개`,
      ],
      description: `${base}에 대해 실전에서 바로 적용할 수 있는 핵심 노하우와 체크리스트를 정리했습니다.\n\n이번 영상에서는 가장 많이 실수하는 지점을 짚고, 클릭률과 시청 지속 시간을 동시에 끌어올리는 단계별 프로세스를 공개합니다.\n\n영상이 도움이 되셨다면 구독과 좋아요 부탁드리며, 궁금한 점은 댓글로 남겨 주세요!\n\n#${base.replace(/\s+/g, "").slice(0, 16)} #유튜브성장 #크리에이터팁`,
      chapters: [
        "[00:00] 인트로 · 핵심 결론 먼저 공개",
        "[MM:SS] 대부분이 실패하는 1가지 원인",
        "[MM:SS] 실전 적용 3단계 워크플로우",
        "[MM:SS] 실제 전후(Before/After) 비교 결과",
        "[MM:SS] 오늘 바로 적용할 체크리스트 정리",
      ],
      tags: [base, "유튜브 전략", "클릭률 높이는 법", "썸네일 제작", "유튜브 SEO", "크리에이터", "조회수 상승", "영상 기획", "채널 성장", "유튜브 알고리즘"],
      pinnedComment: `여러분은 ${base}에서 어떤 부분이 가장 고민이신가요? 댓글로 남겨 주시면 다음 영상에서 직접 다뤄 보겠습니다!`,
    };
  }
  return {
    titles: [
      `${base}: The 1 Detail 99% of Creators Miss`,
      `I Tested ${base} — Here Is What Actually Worked`,
      `Stop Doing ${base} Wrong (Fix This Today)`,
      `The Complete ${base} Playbook for 2026`,
      `How ${base} Transformed Our Results Overnight`,
    ],
    description: `In this video, we break down ${base} into a practical, repeatable system you can apply immediately.\n\nYou will see the exact mistakes holding most channels back, our step-by-step workflow, and real before-and-after results.\n\nSubscribe for weekly creator growth breakdowns and drop your questions in the comments!`,
    chapters: [
      "[00:00] Hook & Core Result Upfront",
      "[MM:SS] The #1 Mistake Killing Performance",
      "[MM:SS] Step-by-Step Pro Workflow",
      "[MM:SS] Real Before vs After Comparison",
      "[MM:SS] Action Checklist to Apply Today",
    ],
    tags: [base, "youtube growth", "ctr optimization", "thumbnail design", "youtube seo", "creator workflow", "content strategy", "video marketing"],
    pinnedComment: `What is your biggest bottleneck with ${base}? Drop it below and I'll reply with a tailored tip!`,
  };
}

export async function callGeminiSeo({ apiKey, topic, videoTitle = "", author = "", mode = "both", lang = "ko", fetchFn = globalThis.fetch }) {
  const subject = [videoTitle, topic].filter(Boolean).join(" — ").trim();
  const prompt = [
    "You are a top YouTube SEO & CTR strategist.",
    `Target video topic/title: "${subject}"${author ? ` (Channel: ${author})` : ""}.`,
    `Requested focus: "${mode}" (still populate all fields cleanly).`,
    `Write EVERYTHING naturally in language "${lang}".`,
    "Rules:",
    "- titles: 5 diverse, high-CTR clickable YouTube titles (each ideally 28-48 characters so it doesn't truncate on mobile).",
    "- description: Engaging 3-paragraph SEO-rich YouTube description with 3 relevant hashtags at the bottom.",
    "- chapters: 5 logical section outline templates. NEVER invent fabricated timestamps like 01:15, 03:40, or 06:20 because you do not have the real video timeline! Start section 1 with '[00:00]' and start every subsequent section with '[MM:SS]' placeholder so the creator fills in their real timestamps.",
    "- tags: 10-12 focused search keyword tags.",
    "- pinnedComment: 1 high-engagement pinned comment prompt to spark viewer replies.",
  ].join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      titles: { type: "ARRAY", items: { type: "STRING" } },
      description: { type: "STRING" },
      chapters: { type: "ARRAY", items: { type: "STRING" } },
      tags: { type: "ARRAY", items: { type: "STRING" } },
      pinnedComment: { type: "STRING" },
    },
    required: ["titles", "description", "chapters", "tags", "pinnedComment"],
  };

  const parsed = await callGeminiJson({
    apiKey,
    parts: [{ text: prompt }],
    schema,
    temperature: 0.75,
    maxOutputTokens: 1500,
    fetchFn,
  });

  const titles = (Array.isArray(parsed.titles) ? parsed.titles : []).map((s) => String(s).slice(0, 100)).filter(Boolean).slice(0, 5);
  const description = String(parsed.description || "").slice(0, 2400);
  if (!titles.length || !description) throw new Error("Incomplete SEO output");
  const rawChapters = (Array.isArray(parsed.chapters) ? parsed.chapters : []).map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 8);
  const chapters = rawChapters.map((line, idx) => {
    const stripped = line.replace(/^\[?(?:\d{1,2}:)?\d{1,2}:\d{2}\]?\s*[-–—·:]?\s*/, "").replace(/^\[MM:SS\]\s*/i, "").trim();
    return idx === 0 ? `[00:00] ${stripped || line}` : `[MM:SS] ${stripped || line}`;
  });
  return {
    titles,
    description,
    chapters,
    tags: (Array.isArray(parsed.tags) ? parsed.tags : []).map((s) => String(s).slice(0, 40)).filter(Boolean).slice(0, 15),
    pinnedComment: String(parsed.pinnedComment || "").slice(0, 320),
  };
}

/* ---------- 3. VIDEO REPURPOSING STUDIO (5 FORMATS, 0 CR FREE) ---------- */
export function buildFallbackRepurpose({ topic, format = "blog", lang = "ko" }) {
  const t = String(topic || "유튜브 성장 전략").trim().slice(0, 70);
  const ko = lang === "ko";
  if (format === "newsletter") {
    return {
      format,
      headline: ko ? `[뉴스레터] ${t} — 이번 주 핵심 인사이트 3가지` : `[Newsletter] ${t} — 3 Actionable Takeaways`,
      summary: ko ? "구독자가 1분 안에 읽고 바로 클릭하게 만드는 오픈율 최적화 이메일 초안입니다." : "High-open-rate creator newsletter ready to send.",
      content: ko
        ? `안녕하세요, 크리에이터님!\n\n이번 주 가장 많은 질문을 받은 주제인 "${t}"의 핵심만 1분 분량으로 압축해 보내드립니다.\n\n1) 첫 0.5초에 시선을 잡는 한 가지 대비 요소\n2) 제목과 썸네일 문구를 겹치지 않게 설계하는 시너지 법칙\n3) 업로드 전 피드 비교로 클릭률 손실을 막는 루틴\n\n👉 전체 영상과 실제 비교 사례는 본문 링크에서 바로 확인해 보세요.\n\n감사합니다.`
        : `Hey Creator,\n\nHere are the 3 fastest wins from our latest breakdown on "${t}":\n\n1) Lead with one visual contrast focal point.\n2) Pair a punchy 3-word cover hook with a curiosity-gap video title.\n3) Feed-test against top niche videos before publishing.\n\nWatch the full video via the link below!`,
      highlights: ko ? ["오픈율 상승 제목 포함", "3-Bullet 핵심 요약", "클릭 유도 CTA 배치"] : ["Curiosity subject line", "3-bullet scannable takeaway", "Direct watch CTA"],
    };
  }
  if (format === "social") {
    return {
      format,
      headline: ko ? `Threads · X · 인스타 멀티채널 포스트 (${t})` : `Threads · X · LinkedIn Social Pack (${t})`,
      summary: ko ? "플랫폼별 톤에 맞춰 바로 복사해 올릴 수 있는 소셜 스레드 패키지입니다." : "Platform-ready posts tailored for Threads, X, and Instagram.",
      content: ko
        ? `[Threads / X 오프닝]\n"${t}" 때문에 몇 시간씩 고민하고 계신가요?\n직접 테스트해 보니 결과의 80%는 딱 3가지에서 갈렸습니다.\n\n1. 복잡한 설명을 버리고 핵심 문구 4단어 이하로 압축\n2. 인물 표정과 배경 명암 대비를 먼저 고정\n3. 올리기 전에 실제 경쟁 피드 옆에 나란히 세워 보기\n\n[Instagram 캡션]\n오늘 업로드한 영상 핵심 요약 저장해 두세요 📌\n프로필 링크에서 전체 영상 확인 가능!\n#크리에이터 #유튜브팁 #콘텐츠전략`
        : `[X / Threads Post]\nMost creators overthink "${t}".\nAfter testing dozens of variations, 80% of results came from 3 rules:\n\n1. Cut thumbnail copy to 2-4 words max.\n2. Separate subject and background with strong lighting contrast.\n3. Feed-test next to real competitors before hitting publish.\n\nSave this checklist for your next upload.`,
      highlights: ko ? ["Threads/X 훅 오프닝", "번호 리스트 가독성", "인스타 저장 유도 CTA"] : ["Scroll-stopping opener", "Clean numbered list", "Save & share CTA"],
    };
  }
  if (format === "infographic") {
    return {
      format,
      headline: ko ? `카드뉴스 · 인포그래픽 5장 구성안: ${t}` : `5-Slide Carousel / Infographic Blueprint: ${t}`,
      summary: ko ? "인스타그램 카드뉴스·블로그 요약 이미지용 슬라이드별 카피와 시각 연출 가이드입니다." : "Slide-by-slide visual hierarchy for carousels and infographics.",
      content: ko
        ? `슬라이드 1 (표지): "${t}" — 실패하는 90% vs 성공하는 10%\n슬라이드 2 (문제): 시청자는 0.5초 안에 스크롤을 넘깁니다\n슬라이드 3 (핵심 공식): 대비(Contrast) + 표정(Emotion) + 4단어 훅\n슬라이드 4 (실전 비교): Before(복잡한 화면) → After(시선 집중 구도)\n슬라이드 5 (CTA): 저장해 두고 다음 영상 업로드 전 1분 체크!`
        : `Slide 1 (Cover): "${t}" — Why 90% Get Ignored\nSlide 2 (Problem): Viewers decide in under 0.5 seconds\nSlide 3 (Formula): Contrast + Emotion + 3-Word Hook\nSlide 4 (Proof): Before vs After Feed Battle\nSlide 5 (CTA): Bookmark this checklist before your next upload.`,
      highlights: ko ? ["5장 완결 스토리라인", "슬라이드별 핵심 카피", "저장·공유 유도 마감"] : ["5-slide narrative arc", "Punchy headline per slide", "High-save closing CTA"],
    };
  }
  if (format === "shorts_script") {
    return {
      format,
      headline: ko ? `60초 쇼츠·릴스 바이럴 대본: ${t}` : `60s Shorts / Reels Hook Script: ${t}`,
      summary: ko ? "초반 3초 이탈을 막는 훅과 자막·화면 전환 큐까지 포함한 숏폼 대본입니다." : "Retention-engineered 60s vertical script with visual cues.",
      content: ko
        ? `[0~3초 · 충격 훅] "아직도 ${t} 이렇게 하고 계신가요? 이것 하나만 바꿔도 클릭률이 완전히 달라집니다."\n[3~18초 · 문제 제기] 대부분 열심히 만들고도 첫 화면에서 시선을 잡지 못해 조회수를 절반 이상 놓칩니다.\n[18~45초 · 핵심 해결 3단계] 첫째, 문구는 4단어 이내로 줄이세요. 둘째, 배경과 인물 대비를 키우세요. 셋째, 업로드 전에 실제 피드에서 비교하세요.\n[45~60초 · 루프 & CTA] 전체 실전 사례는 고정 댓글 본편 영상에서 바로 확인해 보세요!`
        : `[0-3s HOOK] "Stop scrolling — this 1 tweak to ${t} doubled our clicks overnight."\n[3-18s PROBLEM] Most videos fail before second one because the visual focal point blends into the feed.\n[18-45s 3-STEP FIX] Cut text to 3 words, boost rim lighting, and battle-test in dark & light feeds.\n[45-60s CTA] Watch the full breakdown linked below!`,
      highlights: ko ? ["0~3초 이탈 방지 훅", "타임코드별 자막 큐", "본편 유도 고정댓글 CTA"] : ["3-second pattern interrupt", "Timed beat structure", "Full-video bridge CTA"],
    };
  }
  return {
    format: "blog",
    headline: ko ? `${t}: 초보자도 바로 성과를 내는 완벽 실전 가이드` : `${t}: The Practical Step-by-Step Guide`,
    summary: ko ? "네이버 블로그·티스토리·워드프레스에 바로 발행할 수 있는 SEO 구조화 글입니다." : "Search-optimized article structured with H2 headings and key takeaways.",
    content: ko
      ? `## 왜 지금 "${t}"가 중요한가?\n콘텐츠가 넘쳐나는 환경에서 시청자의 선택은 단 0.5초 만에 결정됩니다. 본문에서는 실전에서 바로 적용할 수 있는 핵심 원칙을 단계별로 정리합니다.\n\n## 핵심 실행 전략 3가지\n1. **명확한 시선 유도**: 한 화면에 하나의 주인공과 하나의 감정만 남깁니다.\n2. **제목과 썸네일의 역할 분리**: 썸네일은 호기심을, 제목은 구체적 혜택을 전달합니다.\n3. **데이터 기반 사전 검증**: 업로드 전 모바일 축소 화면과 경쟁 피드에서 먼저 점검합니다.\n\n## 마무리 체크리스트\n오늘 정리한 3가지 원칙만 적용해도 초기 클릭 반응이 눈에 띄게 달라집니다. 다음 업로드부터 바로 테스트해 보세요!`
      : `## Why "${t}" Matters Now\nViewers make split-second decisions in crowded feeds. Here is the exact repeatable system to stand out.\n\n## 3 Core Pillars\n1. **Single Focal Hierarchy**: Keep one clear subject and unmistakable emotion.\n2. **Title + Cover Synergy**: Let the thumbnail spark curiosity while the title delivers context.\n3. **Pre-Publish Feed Testing**: Inspect at mobile size next to top niche videos.\n\n## Quick Action Checklist\nApply these 3 checks before your next upload and measure your CTR lift.`,
    highlights: ko ? ["H2 소제목 SEO 구조", "핵심 3원칙 리스트", "바로 발행 가능한 마무리"] : ["SEO H2 structure", "Actionable 3-pillar framework", "Publish-ready conclusion"],
  };
}

export async function callGeminiRepurpose({ apiKey, topic, videoTitle = "", notes = "", format = "blog", lang = "ko", fetchFn = globalThis.fetch }) {
  const formatGuide = {
    blog: "SEO-structured blog article with H2 headings (##), clear paragraphs, and actionable checklist",
    newsletter: "High-open-rate creator email newsletter with subject line, warm intro, 3 crisp takeaways, and CTA",
    social: "Multi-platform social pack containing a Threads/X post, a LinkedIn insight post, and an Instagram caption with hashtags",
    infographic: "5-slide visual carousel / infographic copy plan (Slide 1 to Slide 5 with title, subcopy, and visual cue)",
    shorts_script: "60-second YouTube Shorts / Reels script with timestamps [0-3s], [3-18s], [18-45s], [45-60s] and visual/caption cues",
  }[format] || "SEO-structured blog article";

  const subject = [videoTitle, topic].filter(Boolean).join(" — ").trim();
  const prompt = [
    "You are an expert multi-channel content strategist who repurposes YouTube videos into high-performing assets.",
    `Source Video/Topic: "${subject}".`,
    notes ? `Additional Notes/Context: "${notes.slice(0, 800)}".` : "",
    `Target Format: ${format} (${formatGuide}).`,
    `Write EVERYTHING naturally in language "${lang}".`,
    "Make the output rich, specific, directly publishable, and cleanly formatted with line breaks (no generic filler).",
  ].filter(Boolean).join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      headline: { type: "STRING" },
      summary: { type: "STRING" },
      content: { type: "STRING" },
      highlights: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["headline", "summary", "content", "highlights"],
  };

  const parsed = await callGeminiJson({
    apiKey,
    parts: [{ text: prompt }],
    schema,
    temperature: 0.72,
    maxOutputTokens: 1800,
    fetchFn,
  });

  const content = String(parsed.content || "").trim().slice(0, 5000);
  if (content.length < 20) throw new Error("Incomplete repurpose output");
  return {
    format,
    headline: String(parsed.headline || subject).slice(0, 140),
    summary: String(parsed.summary || "").slice(0, 240),
    content,
    highlights: (Array.isArray(parsed.highlights) ? parsed.highlights : []).map((s) => String(s).slice(0, 60)).filter(Boolean).slice(0, 4),
  };
}

/* ---------- 4. AI VIRAL CLIP RADAR (SHORTS / REELS, 0 CR FREE) ---------- */
export function buildFallbackClipRadar({ topic, lang = "ko" }) {
  const t = String(topic || "유튜브 성장").trim().slice(0, 50);
  const ko = lang === "ko";
  return ko
    ? [
        {
          title: `클립 #1 · 반전 오프닝 훅`,
          hookLine: `"${t}, 사실 대부분이 정반대로 알고 있습니다."`,
          duration: "0:38",
          viralScore: 95,
          captionStyle: "중앙 대형 화이트 + 핵심어 노란색 하이라이트",
          thumbHeadline: "정반대였다",
          visualCue: "클로즈업 정면 샷 + 1.5초 지점 줌인 전환",
        },
        {
          title: `클립 #2 · 3단계 핵심 압축`,
          hookLine: `"시간 없으면 이 3가지만 기억하세요."`,
          duration: "0:49",
          viralScore: 91,
          captionStyle: "상단 번호 배지(1/2/3) + 리듬 컷 자막",
          thumbHeadline: "딱 3가지",
          visualCue: "빠른 화면 분할 + 핵심 수치 팝업 강조",
        },
        {
          title: `클립 #3 · Before vs After 증거`,
          hookLine: `"딱 하나 바꿨을 뿐인데 결과가 이렇게 달라졌습니다."`,
          duration: "0:42",
          viralScore: 93,
          captionStyle: "좌우 비교 라벨 + 결과 수치 그린 강조",
          thumbHeadline: "10배 차이",
          visualCue: "전후 화면 슬라이드 비교 + 놀라는 리액션 컷",
        },
        {
          title: `클립 #4 · 시청자 질문 해결`,
          hookLine: `"제일 많이 물어보신 질문, 30초 만에 끝내드립니다."`,
          duration: "0:32",
          viralScore: 88,
          captionStyle: "댓글 말풍선 오버레이 + 깔끔한 고딕 자막",
          thumbHeadline: "30초 종결",
          visualCue: "상단 질문 카드 띄운 뒤 직관적 시연 컷",
        },
      ]
    : [
        {
          title: "Clip #1 · Contrarian Pattern Interrupt",
          hookLine: `"Everything you heard about ${t} is backwards."`,
          duration: "0:38",
          viralScore: 95,
          captionStyle: "Bold centered kinetic captions with gold keyword pop",
          thumbHeadline: "DO THIS INSTEAD",
          visualCue: "Tight eye-level close-up with punch-in cut at 1.5s",
        },
        {
          title: "Clip #2 · 3-Step Rapid Playbook",
          hookLine: `"Save this — 3 moves that change ${t} immediately."`,
          duration: "0:49",
          viralScore: 91,
          captionStyle: "Numbered step badge + crisp rhythm subtitles",
          thumbHeadline: "3 FAST MOVES",
          visualCue: "Quick jump cuts synced to numbered on-screen milestones",
        },
        {
          title: "Clip #3 · Before vs After Proof",
          hookLine: `"One single change turned this around overnight."`,
          duration: "0:42",
          viralScore: 93,
          captionStyle: "Split comparison labels + emerald metric callout",
          thumbHeadline: "10X SHIFT",
          visualCue: "Side-by-side proof reveal with expressive reaction shot",
        },
        {
          title: "Clip #4 · 30-Second FAQ Answer",
          hookLine: `"Everyone asks this — here is the 30-second truth."`,
          duration: "0:32",
          viralScore: 88,
          captionStyle: "Comment bubble overlay + high-contrast lower third",
          thumbHeadline: "30-SEC TRUTH",
          visualCue: "Pinned question bubble into direct demonstration",
        },
      ];
}

export async function callGeminiClipRadar({ apiKey, topic, videoTitle = "", notes = "", lang = "ko", fetchFn = globalThis.fetch }) {
  const subject = [videoTitle, topic].filter(Boolean).join(" — ").trim();
  const prompt = [
    "You are an elite YouTube Shorts / Reels / TikTok viral clip producer.",
    `Source Video/Topic: "${subject}".`,
    notes ? `Extra Notes/Transcript: "${notes.slice(0, 900)}".` : "",
    `Write ALL fields naturally in language "${lang}".`,
    "Design exactly 4 high-retention vertical 9:16 viral clip blueprints from this video.",
    "Rules:",
    "- viralScore: distinct honest integer 78-98.",
    "- thumbHeadline: ultra-punchy 2-3 word text (under 14 chars) ready for a 9:16 Shorts cover.",
    "- hookLine: exact spoken opening sentence for the first 3 seconds.",
    "- duration: realistic short duration like '0:36' or '0:48'.",
  ].filter(Boolean).join("\n");

  const schema = {
    type: "OBJECT",
    properties: {
      clips: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            hookLine: { type: "STRING" },
            duration: { type: "STRING" },
            viralScore: { type: "INTEGER" },
            captionStyle: { type: "STRING" },
            thumbHeadline: { type: "STRING" },
            visualCue: { type: "STRING" },
          },
          required: ["title", "hookLine", "duration", "viralScore", "captionStyle", "thumbHeadline", "visualCue"],
        },
      },
    },
    required: ["clips"],
  };

  const parsed = await callGeminiJson({
    apiKey,
    parts: [{ text: prompt }],
    schema,
    temperature: 0.78,
    maxOutputTokens: 1400,
    fetchFn,
  });

  const clips = Array.isArray(parsed.clips) ? parsed.clips : [];
  if (!clips.length) throw new Error("Empty clips");
  return clips.slice(0, 4).map((c, idx) => ({
    title: String(c.title || `Clip #${idx + 1}`).slice(0, 70),
    hookLine: String(c.hookLine || "").slice(0, 180),
    duration: String(c.duration || "0:42").slice(0, 12),
    viralScore: Math.max(60, Math.min(99, Math.round(Number(c.viralScore) || 89))),
    captionStyle: String(c.captionStyle || "").slice(0, 120),
    thumbHeadline: String(c.thumbHeadline || "").slice(0, 24),
    visualCue: String(c.visualCue || "").slice(0, 160),
  }));
}

/* ---------- 5. SAFE BRAND KIT EXTRACTOR FROM URL ---------- */
function isBlockedHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "0.0.0.0" || h === "::1" || h.startsWith("[")) return true;
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

export async function extractBrandFromUrl(rawUrl, fetchFn = globalThis.fetch) {
  let clean = String(rawUrl || "").trim();
  if (!clean) throw new Error("웹사이트 또는 채널 주소를 입력해 주세요.");
  if (!/^https?:\/\//i.test(clean)) clean = `https://${clean}`;
  let u;
  try {
    u = new URL(clean);
  } catch {
    throw new Error("올바른 URL 형식이 아닙니다.");
  }
  if (!["http:", "https:"].includes(u.protocol) || isBlockedHost(u.hostname)) {
    throw new Error("공개된 http/https 웹사이트 주소만 분석할 수 있습니다.");
  }

  const domain = u.hostname.replace(/^www\./i, "");
  let name = domain.split(".")[0].replace(/[-_]+/g, " ");
  name = name.charAt(0).toUpperCase() + name.slice(1);
  let tagline = "";
  let primaryColor = "#3B82F6";
  let accentColor = "#F59E0B";

  try {
    const resp = await fetchFn(u.toString(), {
      headers: { "User-Agent": "ClickFrameBrandBot/1.0" },
      signal: AbortSignal.timeout(6500),
    });
    if (resp.ok) {
      const html = (await resp.text()).slice(0, 120_000);
      const ogTitle = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1]
        || html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
        || html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
      if (ogTitle) {
        name = ogTitle.replace(/\s*[|\-–—·].*$/, "").trim().slice(0, 40) || name;
      }
      const ogDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1]
        || html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1];
      if (ogDesc) tagline = ogDesc.trim().slice(0, 120);

      const themeCol = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-fA-F]{6})["']/i)?.[1];
      const hexMatches = [...html.matchAll(/#([0-9a-fA-F]{6})\b/g)]
        .map((m) => `#${m[1].toUpperCase()}`)
        .filter((h) => !["#FFFFFF", "#000000", "#F5F5F5", "#EEEEEE", "#111111", "#222222", "#333333"].includes(h));
      const uniqueHex = [...new Set(hexMatches)];
      if (themeCol) primaryColor = themeCol.toUpperCase();
      else if (uniqueHex[0]) primaryColor = uniqueHex[0];
      if (uniqueHex.find((c) => c !== primaryColor)) {
        accentColor = uniqueHex.find((c) => c !== primaryColor);
      }
    }
  } catch {}

  return {
    name: name.slice(0, 42),
    domain,
    url: u.toString(),
    primaryColor,
    accentColor,
    tagline: tagline || `${name} 공식 크리에이터 브랜드 아이덴티티`,
    tone: "모던 프로페셔널 · 고대비 에디토리얼",
  };
}
