/* ============================================================================
 * CLICKFRAME STUDIO 3.0 — CREATOR GROWTH OS MODULES
 * Blueprints (18), AI Image Editor + Before/After Slider, Channel Makeover,
 * Channel Style DNA Extractor, YouTube SEO (0 cr), Video Repurpose (5 formats),
 * AI Shorts Clip Radar, Collections, Brand Kits, Variant Picker & Settings
 * ============================================================================ */
(() => {
  const C = window.CF_CORE;
  if (!C) return;
  const { state, $, escapeHtml, showToast } = C;

  state.variantCount = 1;
  state.productImage = null;
  state.collections = [];
  state.activeCollectionId = "all";
  state.brandKits = [];
  state.savedStyles = [];
  state.selectedBrandKit = null;
  state.selectedStyleDna = null;

  /* ---------- 18 CURATED VISUAL BLUEPRINTS ---------- */
  const BP_CATEGORIES = [
    { id: "all", ko: "전체 (18)", en: "All (18)" },
    { id: "tech", ko: "테크·AI", en: "Tech & AI" },
    { id: "business", ko: "창업·수익", en: "Business" },
    { id: "doc", ko: "다큐·스토리", en: "Doc & Story" },
    { id: "viral", ko: "바이럴·리액션", en: "Viral" },
    { id: "vlog", ko: "브이로그·여행", en: "Vlog & Travel" },
  ];

  const BLUEPRINTS_18 = [
    { id: "bp1", cat: "doc", title: "미드나잇 창업자 다큐", titleEn: "Midnight Founder Doc", tag: "고대비 림라이트", tagEn: "High-Contrast Rim", style: "cinema", expr: "intense", headline: "8년 만에 완성한 AI", headlineEn: "BUILT IN 8 YEARS", scene: "어두운 밤 하이테크 개발실, 모니터 불빛과 따뜻한 골드 림라이트가 비추는 창업자 클로즈업, 35mm 다큐 포스터 구도", sceneEn: "Midnight developer studio lit by glowing monitors and warm gold rim light, shallow 35mm documentary close-up", bg1: "#0f172a", bg2: "#1e1b4b", acc: "#f59e0b" },
    { id: "bp2", cat: "tech", title: "플래그십 기기 언박싱 키노트", titleEn: "Flagship Tech Keynote", tag: "제품 포커스", tagEn: "Product Focus", style: "tech", expr: "confident", headline: "제조사가 숨긴 기능", headlineEn: "HIDDEN UPGRADE", scene: "매트 블랙 미니멀 스튜디오, 차가운 시안 림라이트, 손에 최신 디바이스를 들고 정면을 응시하는 선명한 클로즈업", sceneEn: "Matte obsidian tech studio, crisp cyan rim light, holding flagship hardware with direct eye contact", bg1: "#090d16", bg2: "#164e63", acc: "#38bdf8" },
    { id: "bp3", cat: "viral", title: "시안·골드 보색 충격 리액션", titleEn: "Cyan-Gold Shock Reaction", tag: "보색 대비", tagEn: "Color Contrast", style: "viral", expr: "shock", headline: "조회수 10배 비결", headlineEn: "10X RESULTS", scene: "강렬한 일렉트릭 시안과 따뜻한 골드 보색 스튜디오 조명, 깊은 보케 배경, 놀란 표정의 초근접 인물 샷", sceneEn: "Electric cyan and warm gold complementary studio lighting, deep bokeh, expressive wide-eyed close-up", bg1: "#082f49", bg2: "#451a03", acc: "#fbbf24" },
    { id: "bp4", cat: "business", title: "월 매출 돌파 골드 에디토리얼", titleEn: "Gold Revenue Editorial", tag: "골드 포인트", tagEn: "Gold Accent", style: "wealth", expr: "confident", headline: "혼자 월 1000만원", headlineEn: "$10K SOLO APP", scene: "딥 에메랄드와 럭셔리 골드 조명 오피스, 부드러운 빛망울 배경, 자신감 있는 미소의 1인 창업가", sceneEn: "Deep emerald and warm gold studio office lighting, soft background bokeh, confident solo founder portrait", bg1: "#022c22", bg2: "#14532d", acc: "#facc15" },
    { id: "bp5", cat: "tech", title: "AI vs 인간 정면 대결 분할", titleEn: "AI vs Human Split Frame", tag: "좌우 대결 구도", tagEn: "Split Duel", style: "viral", expr: "intense", headline: "AI가 이겼다", headlineEn: "AI WON THIS", scene: "좌우 푸른 네온과 붉은 오렌지 조명이 대조되는 드라마틱 스튜디오, 중앙을 바라보는 강렬한 눈빛 클로즈업", sceneEn: "Split cool blue and fiery amber studio key lighting, intense centered gaze with dramatic contrast", bg1: "#172554", bg2: "#450a0a", acc: "#fb7185" },
    { id: "bp6", cat: "doc", title: "단독 속보 매거진 커버", titleEn: "Breaking Magazine Cover", tag: "매거진 속보", tagEn: "Editorial Cover", style: "breaking", expr: "worried", headline: "지금 당장 멈추세요", headlineEn: "STOP DOING THIS", scene: "강렬한 핀 스포트라이트와 크림슨 레드 포인트 조명, 진지하고 긴장감 넘치는 다큐멘터리 표지 톤", sceneEn: "Hard spotlight with subtle crimson edge glow, serious tense documentary magazine cover lighting", bg1: "#18181b", bg2: "#450a0a", acc: "#ef4444" },
    { id: "bp7", cat: "vlog", title: "골든아워 감성 필름 브이로그", titleEn: "Golden-Hour Film Vlog", tag: "자연광 필름", tagEn: "Warm Film", style: "vlog", expr: "keep", headline: "혼자 떠난 7일", headlineEn: "7 DAYS SOLO", scene: "해 질 녘 따뜻한 황금빛 자연광, 35mm 필름 질감의 크리미한 보케 배경, 진정성 있는 미소", sceneEn: "Warm golden-hour natural sunset glow, creamy 35mm film bokeh backdrop, authentic relaxed smile", bg1: "#431407", bg2: "#1c1917", acc: "#fb923c" },
    { id: "bp8", cat: "business", title: "실패 극복 반전 스토리", titleEn: "Comeback Turning Point", tag: "감정 클로즈업", tagEn: "Emotional Close-up", style: "cinema", expr: "worried", headline: "전부 잃고 깨달았다", headlineEn: "LOST IT ALL", scene: "비 오는 밤 창가 옆 블루 톤 조명과 따뜻한 실내 램프 대비, 깊이 있는 표정의 인물 포트레이트", sceneEn: "Rainy night window cool blue light contrasted with warm indoor lamp, reflective close-up portrait", bg1: "#0c1524", bg2: "#1e293b", acc: "#60a5fa" },
    { id: "bp9", cat: "tech", title: "데스크 셋업 프로 워크스페이스", titleEn: "Pro Desk Setup Tour", tag: "데스크 광각", tagEn: "Wide Workspace", style: "tech", expr: "confident", headline: "생산성 5배 셋업", headlineEn: "5X DESK SETUP", scene: "정돈된 미니멀 다크 데스크, 울트라와이드 모니터와 은은한 간접 조명, 고화질 광각 스튜디오 샷", sceneEn: "Minimal dark creator desk setup, ultrawide monitor with clean bias lighting, crisp wide studio angle", bg1: "#111827", bg2: "#1f2937", acc: "#22d3ee" },
    { id: "bp10", cat: "viral", title: "극적인 비포·애프터 증명", titleEn: "Before vs After Shift", tag: "전후 대비 구도", tagEn: "Before/After", style: "viral", expr: "shock", headline: "딱 1개 바꿨더니", headlineEn: "ONE BIG SHIFT", scene: "왼쪽 어둡고 칙칙한 톤에서 오른쪽 눈부신 스튜디오 라이트로 극적 전환되는 배경, 놀라는 크리에이터", sceneEn: "Moody left backdrop transitioning to crisp vivid right studio lighting, amazed creator close-up", bg1: "#1e1b4b", bg2: "#064e3b", acc: "#34d399" },
    { id: "bp11", cat: "business", title: "투자·경제 핵심 브리핑", titleEn: "Market Briefing Portrait", tag: "비즈니스 브리핑", tagEn: "Executive Brief", style: "wealth", expr: "intense", headline: "2026년 돈의 흐름", headlineEn: "2026 MONEY SHIFT", scene: "고급 야경 빌딩 스카이라인 아웃포커싱, 깔끔한 수트 차림과 골드 림라이트, 신뢰감 높은 구도", sceneEn: "Soft night city skyline bokeh, sharp tailored jacket with warm gold rim light, authoritative framing", bg1: "#0f172a", bg2: "#1e3a8a", acc: "#eab308" },
    { id: "bp12", cat: "doc", title: "심층 인터뷰 스튜디오", titleEn: "Deep-Dive Interview", tag: "인터뷰 조명", tagEn: "Studio Interview", style: "cinema", expr: "keep", headline: "아무도 몰랐던 진실", headlineEn: "UNTOLD TRUTH", scene: "방송용 콘덴서 마이크와 따뜻한 텅스텐 백라이트, 깊이 있는 명암 대비의 영화적 인터뷰 샷", sceneEn: "Broadcast condenser mic with warm tungsten backlight, rich chiaroscuro cinema interview frame", bg1: "#18181b", bg2: "#292524", acc: "#f59e0b" },
    { id: "bp13", cat: "tech", title: "코딩·자동화 10분 종결", titleEn: "10-Min Automation Build", tag: "코드 네온", tagEn: "Code Neon", style: "tech", expr: "confident", headline: "10분 만에 자동화", headlineEn: "10-MIN AUTOMATION", scene: "다크 모드 코드 에디터 빛이 얼굴에 은은히 반사되는 하이테크 작업실, 깔끔한 시안 포인트", sceneEn: "Dark code editor glow reflecting softly in a sleek studio, subtle cyan rim highlights", bg1: "#090d16", bg2: "#1e1b4b", acc: "#818cf8" },
    { id: "bp14", cat: "viral", title: "99%가 모르는 숨겨진 팁", titleEn: "The 1% Hidden Tip", tag: "네온 림라이트", tagEn: "Neon Rim", style: "viral", expr: "confident", headline: "99%가 모르는 비밀", headlineEn: "THE 1% SECRET", scene: "어두운 배경 속 강렬한 퍼플·시안 네온 림라이트, 비밀을 알려주는 듯한 카리스마 있는 클로즈업", sceneEn: "Dark studio with vivid violet and cyan edge rim light, charismatic confident close-up gaze", bg1: "#2e1065", bg2: "#0f172a", acc: "#c084fc" },
    { id: "bp15", cat: "vlog", title: "도심 카페 1인 작업 루틴", titleEn: "5AM Cafe Work Routine", tag: "모닝 자연광", tagEn: "Morning Light", style: "vlog", expr: "keep", headline: "새벽 5시 루틴", headlineEn: "5AM ROUTINE", scene: "아침 햇살이 쏟아지는 모던 카페 창가, 노트북과 커피, 따뜻하고 선명한 필름 색감", sceneEn: "Crisp morning sunlight by a modern cafe window, laptop and coffee, warm natural film grade", bg1: "#451a03", bg2: "#1f2937", acc: "#fcd34d" },
    { id: "bp16", cat: "vlog", title: "숨은 여행지 시네마틱 가이드", titleEn: "Hidden Travel Guide", tag: "파노라마 자연광", tagEn: "Scenic Panorama", style: "vlog", expr: "shock", headline: "여긴 꼭 가야 합니다", headlineEn: "MUST-SEE PLACE", scene: "장엄한 산과 바다가 펼쳐진 황금빛 파노라마 배경, 선명한 자연광 속 감탄하는 여행자 클로즈업", sceneEn: "Sweeping golden mountain and ocean horizon, crisp natural sunlight on an amazed traveler close-up", bg1: "#064e3b", bg2: "#0c4a6e", acc: "#2dd4bf" },
    { id: "bp17", cat: "business", title: "초보 vs 프로 결정적 차이", titleEn: "Beginner vs Pro Contrast", tag: "강조 스포트라이트", tagEn: "Spotlight Focus", style: "breaking", expr: "intense", headline: "프로는 다르게 한다", headlineEn: "PRO VS ROOKIE", scene: "극적인 고대비 스튜디오 키라이트, 날카로운 눈빛과 선명한 여백 구성의 에디토리얼 커버", sceneEn: "High-contrast studio key light, sharp focused gaze with clean negative space for bold headline", bg1: "#111827", bg2: "#312e81", acc: "#60a5fa" },
    { id: "bp18", cat: "doc", title: "30일 챌린지 완주 기록", titleEn: "30-Day Challenge Log", tag: "다큐 35mm", tagEn: "35mm Doc", style: "cinema", expr: "confident", headline: "30일 직접 해봤다", headlineEn: "30-DAY TEST", scene: "땀과 성취감이 느껴지는 따뜻한 시네마 조명, 드라마틱한 얕은 심도와 강렬한 대비", sceneEn: "Warm cinematic achievement lighting, dramatic shallow depth of field and crisp editorial contrast", bg1: "#1c1917", bg2: "#3f1d0b", acc: "#fb923c" },
  ];

  let bpCat = "all";
  let bpQuery = "";

  function makeBlueprintSvg(bp, isKo = true) {
    const tagTxt = isKo ? bp.tag : (bp.tagEn || bp.tag);
    const hlTxt = isKo ? bp.headline : (bp.headlineEn || bp.headline);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <defs>
        <linearGradient id="bg_${bp.id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bp.bg1}"/>
          <stop offset="100%" stop-color="${bp.bg2}"/>
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill="url(#bg_${bp.id})"/>
      <circle cx="495" cy="190" r="130" fill="${bp.acc}" opacity="0.20"/>
      <circle cx="495" cy="160" r="56" fill="#e2e8f0" opacity="0.22"/>
      <path d="M405 340 C405 260 585 260 585 340 Z" fill="#e2e8f0" opacity="0.16"/>
      <rect x="34" y="42" width="136" height="28" rx="14" fill="${bp.acc}" opacity="0.24"/>
      <text x="102" y="61" fill="${bp.acc}" font-family="sans-serif" font-size="13" font-weight="800" text-anchor="middle">${tagTxt}</text>
      <text x="36" y="178" fill="#ffffff" font-family="sans-serif" font-size="40" font-weight="900">${hlTxt}</text>
      <rect x="36" y="206" width="170" height="6" rx="3" fill="${bp.acc}"/>
      <text x="36" y="322" fill="#94a3b8" font-family="sans-serif" font-size="14" font-weight="700">CLICKFRAME BLUEPRINT · ${bp.style.toUpperCase()}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function renderBlueprints() {
    const catBox = $("cf-bp-cats");
    const grid = $("cf-bp-grid");
    if (!catBox || !grid) return;
    const isKo = state.lang === "ko";

    catBox.innerHTML = BP_CATEGORIES.map((c) => `
      <button type="button" class="cf-bp-cat ${bpCat === c.id ? "active" : ""}" data-bp-cat="${c.id}">${escapeHtml(isKo ? c.ko : c.en)}</button>
    `).join("");
    catBox.querySelectorAll("[data-bp-cat]").forEach((b) => {
      b.addEventListener("click", () => { bpCat = b.dataset.bpCat; renderBlueprints(); });
    });

    const q = bpQuery.trim().toLowerCase();
    const list = BLUEPRINTS_18.filter((bp) => {
      if (bpCat !== "all" && bp.cat !== bpCat) return false;
      if (!q) return true;
      return `${bp.title} ${bp.titleEn} ${bp.headline} ${bp.headlineEn} ${bp.scene} ${bp.sceneEn} ${bp.style}`.toLowerCase().includes(q);
    });

    if (!list.length) {
      grid.innerHTML = `<div class="cf-empty-box">${isKo ? "검색 조건에 맞는 블루프린트가 없습니다." : "No blueprints match your search."}</div>`;
      return;
    }

    grid.innerHTML = list.map((bp) => {
      const catObj = BP_CATEGORIES.find((x) => x.id === bp.cat);
      const catLabel = catObj ? (isKo ? catObj.ko : catObj.en) : bp.cat;
      const bpTitle = isKo ? bp.title : (bp.titleEn || bp.title);
      const bpScene = isKo ? bp.scene : (bp.sceneEn || bp.scene);
      const bpTag = isKo ? bp.tag : (bp.tagEn || bp.tag);
      return `
      <article class="cf-bp-card">
        <div class="cf-bp-thumb">
          <img src="${makeBlueprintSvg(bp, isKo)}" alt="${escapeHtml(bpTitle)}" />
          <span class="cf-bp-cat-badge">${escapeHtml(catLabel)}</span>
        </div>
        <div class="cf-bp-body">
          <strong>${escapeHtml(bpTitle)}</strong>
          <p>${escapeHtml(bpScene)}</p>
          <div class="cf-bp-footer">
            <span class="cf-bp-tag">${escapeHtml(bpTag)}</span>
            <button type="button" class="cf-mini-btn cf-mini-gold" data-apply-bp="${bp.id}">${isKo ? "✦ 스튜디오에 적용 · 무료" : "✦ Apply to Studio · Free"}</button>
          </div>
        </div>
      </article>
    `;
    }).join("");

    grid.querySelectorAll("[data-apply-bp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bp = BLUEPRINTS_18.find((x) => x.id === btn.dataset.applyBp);
        if (!bp) return;
        const ko = state.lang === "ko";
        $("cf-headline").value = ko ? bp.headline : (bp.headlineEn || bp.headline);
        $("cf-scene").value = ko ? bp.scene : (bp.sceneEn || bp.scene);
        state.style = bp.style;
        state.expression = bp.expr;
        C.syncHeadlineWordTip();
        C.renderStyleChips();
        C.renderExprChips();
        C.setWorkspaceMode("create");
        showToast(ko ? `"${bp.title}" 블루프린트를 스튜디오에 적용했습니다! (무료)` : `Applied "${bp.titleEn || bp.title}" blueprint to Studio! (Free)`);
      });
    });
  }

  /* ---------- LIVE PRE-GENERATION YOUTUBE FEED BATTLE & 168px LEGIBILITY SIMULATOR (0 CREDITS) ---------- */
  const STARTER_VISUALS = {
    founder: { bg1: "#0c1425", bg2: "#1e1b4b", acc: "#f59e0b", tagKo: "시네마 다큐 · 실시간 미리보기", tagEn: "Cinema Doc · Live Preview" },
    tech: { bg1: "#090d16", bg2: "#164e63", acc: "#38bdf8", tagKo: "플래그십 테크 · 실시간 미리보기", tagEn: "Tech Keynote · Live Preview" },
    shock: { bg1: "#082f49", bg2: "#451a03", acc: "#fbbf24", tagKo: "바이럴 고대비 · 실시간 미리보기", tagEn: "Viral Shock · Live Preview" },
  };
  const STYLE_TO_VIS = {
    cinema: STARTER_VISUALS.founder,
    tech: STARTER_VISUALS.tech,
    viral: STARTER_VISUALS.shock,
    wealth: { bg1: "#14110b", bg2: "#422006", acc: "#facc15", tagKo: "수익·창업 골드 · 실시간 미리보기", tagEn: "Wealth Gold · Live Preview" },
    breaking: { bg1: "#1c0a0a", bg2: "#7f1d1d", acc: "#f97316", tagKo: "단독 속보 · 실시간 미리보기", tagEn: "Breaking Cover · Live Preview" },
    vlog: { bg1: "#1a1423", bg2: "#3b234a", acc: "#fb7185", tagKo: "감성 필름 · 실시간 미리보기", tagEn: "Film Vlog · Live Preview" },
  };

  const STARTER_IMAGES = {
    founder: "./showcase-a.jpg",
    shock: "./showcase-b.jpg",
    tech: "./showcase-c.jpg",
  };
  const STARTER_DEFAULT_HEADLINES = new Set([
    "8년 만에 완성한 AI",
    "BUILT IN 8 YEARS",
    "챗GPT 버렸습니다",
    "I DITCHED CHATGPT",
    "조회수 3배 공식",
    "3X VIEWS FORMULA",
  ]);

  let lastStarterKey = "founder";
  let starterPreviewMode = "feed";

  function buildRivalCardSvg(isKo) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <defs><linearGradient id="rvbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#334155"/></linearGradient></defs>
      <rect width="640" height="360" fill="url(#rvbg)"/>
      <rect x="44" y="64" width="240" height="160" rx="14" fill="#475569" opacity="0.65"/>
      <circle cx="480" cy="150" r="68" fill="#64748b" opacity="0.5"/>
      <rect x="380" y="246" width="210" height="62" rx="10" fill="#0f177a" opacity="0.45"/>
      <text x="58" y="286" fill="#cbd5e1" font-family="sans-serif" font-size="28" font-weight="700">${isKo ? "경쟁 채널 영상" : "COMPETING VIDEO"}</text>
    </svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function showStarterPreview(key, pick) {
    const box = $("cf-starter-preview");
    const img = $("cf-sp-img");
    const img168 = $("cf-sp-img-168");
    const rivalImg = $("cf-sp-rival-img");
    const meta = $("cf-sp-meta");
    const ytTitle = $("cf-sp-yt-title");
    const st168 = $("cf-sp-168-status");
    if (!box || !img) return;
    if (key) lastStarterKey = key;
    document.querySelectorAll(".cf-proof-card[data-starter]").forEach((card) => {
      card.classList.toggle("active", card.dataset.starter === lastStarterKey);
    });
    const isKo = state.lang === "ko";
    const vis = STYLE_TO_VIS[state.style] || STARTER_VISUALS[lastStarterKey] || STARTER_VISUALS.founder;
    const typedVal = ($("cf-headline")?.value || "").trim();
    const rawHl = (pick && pick.headline !== undefined ? pick.headline : typedVal)
      || (isKo ? "8년 만에 완성한 AI" : "BUILT IN 8 YEARS");
    const useRealShowcasePhoto = Boolean(pick) || !typedVal || STARTER_DEFAULT_HEADLINES.has(typedVal);
    const words = rawHl.split(/\s+/).filter(Boolean).length;
    const chars = rawHl.length;
    let previewSrc = STARTER_IMAGES[lastStarterKey] || "./showcase-a.jpg";
    if (!useRealShowcasePhoto) {
      const safeHl = rawHl.replace(/[<>&"']/g, "");
      const fontSize = chars > 18 ? 34 : chars > 13 ? 40 : 48;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
        <defs>
          <linearGradient id="spg_live" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${vis.bg1}"/>
            <stop offset="100%" stop-color="${vis.bg2}"/>
          </linearGradient>
        </defs>
        <rect width="640" height="360" fill="url(#spg_live)"/>
        <circle cx="496" cy="182" r="142" fill="${vis.acc}" opacity="0.24"/>
        <circle cx="496" cy="148" r="56" fill="#e2e8f0" opacity="0.28"/>
        <path d="M402 346 C402 256 590 256 590 346 Z" fill="#e2e8f0" opacity="0.2"/>
        <rect x="34" y="34" width="160" height="28" rx="14" fill="${vis.acc}" opacity="0.25"/>
        <text x="114" y="53" fill="${vis.acc}" font-family="sans-serif" font-size="13" font-weight="800" text-anchor="middle">${isKo ? "실시간 피드 프리뷰" : "LIVE FEED PREVIEW"}</text>
        <text x="34" y="186" fill="#ffffff" font-family="sans-serif" font-size="${fontSize}" font-weight="900">${safeHl}</text>
        <rect x="34" y="214" width="168" height="6" rx="3" fill="${vis.acc}"/>
        <text x="34" y="318" fill="#cbd5e1" font-family="sans-serif" font-size="14" font-weight="600">${isKo ? "생성 전 구도·12:48 안전구역·168px 가독성 사전 점검" : "Pre-gen layout, 12:48 safe-zone & 168px legibility check"}</text>
      </svg>`;
      previewSrc = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }
    img.src = previewSrc;
    if (img168) img168.src = previewSrc;
    if (rivalImg) rivalImg.src = buildRivalCardSvg(isKo);
    if (ytTitle) ytTitle.textContent = rawHl;
    if (meta) meta.textContent = isKo ? vis.tagKo : vis.tagEn;
    if (st168) {
      const okLen = words <= 4 && chars <= 22;
      st168.textContent = okLen
        ? (isKo ? `✓ 168px 가독성 양호 (${words}단어 · ${chars}자)` : `✓ 168px Legibility Clear (${words}w · ${chars}c)`)
        : (isKo ? `⚠ 모바일 축소 시 4단어 이내 권장 (${words}단어 · ${chars}자)` : `⚠ Shorter text recommended at 168px (${words}w · ${chars}c)`);
      st168.className = okLen ? "cf-sp-168-ok" : "cf-sp-168-warn";
    }
    box.hidden = false;
    syncVariantPicker(false);
  }

  function updateLiveFeedPreview() {
    showStarterPreview(lastStarterKey, null);
  }

  function initStarterPreviewTabs() {
    document.querySelectorAll(".cf-sp-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        starterPreviewMode = btn.dataset.spMode || "feed";
        document.querySelectorAll(".cf-sp-tab").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        const feedV = $("cf-sp-feed-view");
        const mobV = $("cf-sp-168-view");
        if (feedV) feedV.hidden = starterPreviewMode !== "feed";
        if (mobV) mobV.hidden = starterPreviewMode !== "mobile168";
      });
    });

    $("cf-sp-try-5feeds")?.addEventListener("click", () => {
      const src = STARTER_IMAGES[lastStarterKey] || "./showcase-a.jpg";
      const liveImg = $("cf-feed-live-img");
      const emptyHint = $("cf-feed-empty-hint");
      if (liveImg) {
        liveImg.src = src;
        liveImg.hidden = false;
      }
      if (emptyHint) emptyHint.hidden = true;
      const vt = $("cf-video-title-input");
      if (vt && !vt.value.trim()) {
        vt.value = state.lang === "ko"
          ? "1인 개발자가 8년 동안 만든 AI 서비스 출시 브이로그"
          : "How I Built and Launched My Solo AI Product";
      }
      C.syncFeedVideoTitle();
      C.syncOutputPresence?.(true);
      document.querySelector('.cf-tab[data-view="feed-dark"]')?.click();
      showToast(state.lang === "ko"
        ? "5종 유튜브 피드(다크·라이트·검색·사이드바·모바일)에서 상단 탭을 눌러 비교해 보세요! (0크레딧)"
        : "Switch across all 5 YouTube feed tabs above to test visibility (0 credits)!");
    });
  }

  /* ---------- COMPOSER UPGRADES: VARIANT COUNT (1/2/3/4) + PRODUCT PHOTO + UNIFIED CREDIT GATING ---------- */
  function syncVariantPicker(isLoading = false) {
    const avail = C.getAvailableCredits();
    const isKo = state.lang === "ko";
    const g1 = $("cf-gen-1");
    document.querySelectorAll(".cf-var-btn").forEach((b) => {
      const cnt = Number(b.dataset.varCount || 1);
      b.classList.toggle("active", cnt === state.variantCount);
      b.innerHTML = isKo ? `${cnt}안 <em>${cnt}cr</em>` : `${cnt} <em>${cnt}cr</em>`;
    });
    if (g1) {
      const n = state.variantCount || 1;
      g1.textContent = n === 1
        ? (isKo ? "✦ 실사 AI 썸네일 생성 (1 크레딧)" : "✦ Generate Real AI Cover (1 cr)")
        : (isKo ? `✦ 동일 인물 ${n}안 실사 생성 (${n} 크레딧)` : `✦ Generate ${n} Consistent Variants (${n} cr)`);
      g1.disabled = isLoading || avail < n;
      g1.title = avail < n ? (isKo ? `크레딧이 부족합니다 (남은 ${avail} cr / 필요 ${n} cr)` : `Not enough credits (${avail} cr left / needs ${n} cr)`) : "";
    }

    const spGen = $("cf-sp-gen-now");
    if (spGen) {
      spGen.disabled = isLoading || avail < 1;
      spGen.textContent = avail < 1
        ? (isKo ? "✦ 실사 AI 생성 (크레딧 부족 · 0 cr)" : "✦ Generate AI Cover (0 cr left)")
        : (isKo ? "✦ 이 구성으로 실사 AI 생성하기 (1 크레딧)" : "✦ Generate Real AI Cover from This Starter (1 cr)");
    }

    // Unify 0-credit disabled state across AI Image Editor & Channel Makeover too!
    const edRun = $("cf-ed-run");
    const edTopup = $("cf-ed-topup-cta");
    if (edRun) {
      edRun.disabled = isLoading || avail < 1;
      edRun.textContent = avail < 1
        ? (isKo ? "🪄 AI 정밀 편집 적용 (크레딧 부족 · 0 cr)" : "🪄 Apply AI Precision Edit (0 cr left)")
        : (isKo ? "🪄 AI 정밀 편집 적용 (1 크레딧)" : "🪄 Apply AI Precision Edit (1 cr)");
      edRun.title = avail < 1 ? (isKo ? "크레딧이 부족합니다 (남은 0 cr / 필요 1 cr)" : "Out of credits (needs 1 cr)") : "";
    }
    if (edTopup) edTopup.hidden = avail >= 1;

    const mkGen = $("cf-mk-gen-btn");
    const mkTopup = $("cf-mk-topup-cta");
    if (mkGen) {
      mkGen.disabled = isLoading || avail < 1;
      mkGen.textContent = avail < 1
        ? (isKo ? "⚡ 개선안 실사 생성 (크레딧 부족 · 0 cr)" : "⚡ Generate Upgraded Cover (0 cr left)")
        : (isKo ? "⚡ 개선안 실사 생성 (1 크레딧)" : "⚡ Generate Upgraded Cover (1 cr)");
      mkGen.title = avail < 1 ? (isKo ? "크레딧이 부족합니다 (남은 0 cr / 필요 1 cr)" : "Out of credits (needs 1 cr)") : "";
    }
    if (mkTopup) mkTopup.hidden = avail >= 1;
  }

  function initComposerUpgrades() {
    document.querySelectorAll(".cf-var-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.variantCount = Number(b.dataset.varCount || 1);
        syncVariantPicker();
      });
    });

    $("cf-product-input")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      state.productImage = await C.compressFileToDataUrl(file);
      const pv = $("cf-product-preview");
      if (pv) {
        pv.hidden = false;
        pv.innerHTML = `<img src="${state.productImage}" alt="Product" /><span>제품 첨부됨</span><button type="button" id="cf-product-clear" aria-label="제거">×</button>`;
        $("cf-product-clear")?.addEventListener("click", () => {
          state.productImage = null;
          pv.hidden = true;
          pv.innerHTML = "";
        });
      }
      showToast("제품·소품 참고 사진을 첨부했습니다!");
      e.target.value = "";
    });

    $("cf-sp-gen-now")?.addEventListener("click", () => {
      C.runAiGeneration?.({ count: 1 });
    });

    $("cf-active-brand-select")?.addEventListener("change", (e) => {
      const id = e.target.value;
      state.selectedBrandKit = state.brandKits.find((b) => b.id === id) || null;
      if (state.selectedBrandKit) showToast(`"${state.selectedBrandKit.name}" 브랜드 컬러를 생성에 적용합니다.`);
    });

    $("cf-active-style-select")?.addEventListener("change", (e) => {
      const id = e.target.value;
      state.selectedStyleDna = state.savedStyles.find((s) => s.id === id) || null;
      if (state.selectedStyleDna) showToast(`"${state.selectedStyleDna.formulaName}" 성공 공식을 생성에 적용합니다.`);
    });
  }

  /* ---------- HELPER: BEFORE/AFTER SLIDER WIRE ---------- */
  function wireCompareSlider(wrapId, clipId, sliderId) {
    const wrap = $(wrapId);
    const clip = $(clipId);
    const slider = $(sliderId);
    if (!wrap || !clip || !slider) return;
    const apply = (val) => {
      const pct = Math.max(0, Math.min(100, Number(val)));
      clip.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      wrap.style.setProperty("--ba-pos", `${pct}%`);
    };
    slider.addEventListener("input", () => apply(slider.value));
    apply(slider.value || 50);
  }

  /* ---------- DEDICATED AI IMAGE EDITOR ---------- */
  let edBeforeUrl = null;
  let edAfterUrl = null;
  let edAfterItem = null;

  function updateEditorStage() {
    const empty = $("cf-ed-empty");
    const wrap = $("cf-ed-compare-wrap");
    const acts = $("cf-ed-actions");
    if (!edBeforeUrl) {
      if (empty) empty.hidden = false;
      if (wrap) wrap.hidden = true;
      if (acts) acts.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (wrap) wrap.hidden = false;
    if (acts) acts.hidden = false;
    $("cf-ed-before-img").src = edBeforeUrl;
    $("cf-ed-after-img").src = edAfterUrl || edBeforeUrl;
    wrap.classList.toggle("is-single", !edAfterUrl);
  }

  function initImageEditor() {
    wireCompareSlider("cf-ed-compare-wrap", "cf-ed-before-clip", "cf-ed-slider");

    $("cf-ed-use-active")?.addEventListener("click", () => {
      if (!state.activeImage?.imageDataUrl) {
        showToast("스튜디오에 먼저 썸네일을 생성하거나 이미지를 업로드해 주세요.");
        return;
      }
      edBeforeUrl = state.activeImage.imageDataUrl;
      edAfterUrl = null;
      edAfterItem = null;
      updateEditorStage();
      showToast("현재 스튜디오 썸네일을 편집실에 불러왔습니다!");
    });

    $("cf-ed-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      edBeforeUrl = await C.compressFileToDataUrl(file);
      edAfterUrl = null;
      edAfterItem = null;
      updateEditorStage();
      showToast("편집할 이미지를 불러왔습니다! 원클릭 칩을 눌러 보세요.");
      e.target.value = "";
    });

    $("cf-ed-yt-load")?.addEventListener("click", async () => {
      const raw = ($("cf-ed-yt-url")?.value || "").trim();
      if (!raw) return;
      const btn = $("cf-ed-yt-load");
      btn.disabled = true;
      try {
        const meta = await C.fetchYouTubeMetaSmart(raw);
        if (!meta?.id) { showToast("유효한 유튜브 URL을 입력해 주세요."); return; }
        edBeforeUrl = meta.isDirectImg ? meta.frameUrl : await C.imageUrlToDataUrl(meta.frameUrl);
        edAfterUrl = null;
        edAfterItem = null;
        updateEditorStage();
        showToast("유튜브 썸네일을 편집실에 불러왔습니다!");
      } catch {
        showToast("유튜브 썸네일을 불러오지 못했습니다.");
      } finally {
        btn.disabled = false;
      }
    });

    document.querySelectorAll("[data-ed-prompt]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const ta = $("cf-ed-prompt");
        if (ta) { ta.value = chip.dataset.edPrompt || ""; ta.focus(); }
      });
    });

    $("cf-ed-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!edBeforeUrl) { showToast("먼저 편집할 이미지를 불러와 주세요."); return; }
      const inst = ($("cf-ed-prompt")?.value || "").trim();
      if (!inst) { showToast("원하는 수정 내용을 입력하거나 원클릭 프리셋을 선택해 주세요."); return; }
      const btn = $("cf-ed-run");
      btn.disabled = true;
      const origTxt = btn.textContent;
      btn.textContent = "🪄 AI 정밀 편집 중...";
      try {
        const r = await fetch("/api/ai-thumbnail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            headline: ($("cf-headline")?.value || "").trim(),
            style: state.style,
            aspectRatio: state.aspectRatio,
            referenceImages: [edAfterUrl || edBeforeUrl],
            brandKit: state.selectedBrandKit || undefined,
            editInstruction: inst,
            count: 1,
          }),
        });
        const d = await r.json();
        if (r.status === 402 || d.code === "OUT_OF_CREDITS") {
          if (typeof d.credits === "number") {
            if (state.user) state.user.credits = d.credits;
            else state.guestCredits = d.credits;
            C.renderAuthUI();
            syncVariantPicker();
          }
          showToast(d.error || "크레딧이 부족합니다.");
          C.openCheckoutModal("pro");
          return;
        }
        if (!r.ok || !d.ok || !d.results?.[0]?.ok) {
          showToast(d.error || "AI 편집에 실패했습니다.");
          return;
        }
        const res0 = d.results[0];
        edAfterUrl = res0.imageUrl || res0.imageDataUrl;
        edAfterItem = { ...res0, imageDataUrl: edAfterUrl, ratio: state.aspectRatio, headline: ($("cf-headline")?.value || "").trim() || "AI Edited Cover" };
        state.history.unshift(edAfterItem);
        if (typeof d.credits === "number") {
          if (state.user) state.user.credits = d.credits;
          else state.guestCredits = d.credits;
          C.renderAuthUI();
          syncVariantPicker();
        }
        C.renderHistory();
        C.renderLibrary();
        updateEditorStage();
        showToast("✅ AI 정밀 편집 완료! 슬라이더를 드래그해 전후를 비교해 보세요.");
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = origTxt;
        syncVariantPicker(false);
      }
    });

    $("cf-ed-send-studio")?.addEventListener("click", () => {
      if (edAfterItem) {
        C.setActiveOutput(edAfterItem);
        C.setWorkspaceMode("create");
      } else if (edBeforeUrl) {
        C.setActiveOutput({ imageDataUrl: edBeforeUrl, ratio: "16:9", headline: "Editor Image", badge: "Image Editor" });
        C.setWorkspaceMode("create");
      }
    });

    $("cf-ed-topup-cta")?.addEventListener("click", () => C.openCheckoutModal("pro"));
    $("cf-mk-topup-cta")?.addEventListener("click", () => C.openCheckoutModal("pro"));

    $("cf-ed-download")?.addEventListener("click", (e) => {
      e.preventDefault();
      const target = edAfterUrl || edBeforeUrl;
      if (target) C.downloadImageAsPng(target, `clickframe-edit-${Date.now()}.png`);
    });
  }

  /* ---------- BEFORE / AFTER CHANNEL MAKEOVER ---------- */
  let mkState = { beforeUrl: "", afterUrl: "", beforeScore: null, afterScore: null, item: null, title: "" };

  function initChannelMakeover() {
    wireCompareSlider("cf-mk-ba-wrap", "cf-mk-before-clip", "cf-mk-slider");

    $("cf-mk-load-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const raw = ($("cf-mk-url")?.value || "").trim();
      if (!raw) return;
      const btn = $("cf-mk-load-btn");
      btn.disabled = true;
      btn.textContent = "🔍 현재 썸네일 진단 중...";
      try {
        const meta = await C.fetchYouTubeMetaSmart(raw);
        if (!meta?.id) { showToast("유효한 유튜브 영상 링크를 입력해 주세요."); return; }
        const beforeData = meta.isDirectImg ? meta.frameUrl : await C.imageUrlToDataUrl(meta.frameUrl);
        mkState = { beforeUrl: beforeData, afterUrl: "", beforeScore: null, afterScore: null, item: null, title: meta.title || "" };

        $("cf-mk-workspace").hidden = false;
        $("cf-mk-video-title").textContent = meta.title || "YouTube Video";
        $("cf-mk-video-author").textContent = meta.author || "YouTube Channel";
        $("cf-mk-before-img").src = beforeData;
        $("cf-mk-after-img").src = beforeData;
        $("cf-mk-ba-wrap").classList.add("is-single");
        $("cf-mk-before-score").textContent = "분석 중...";
        $("cf-mk-after-score").textContent = "--";
        $("cf-mk-delta").hidden = true;
        $("cf-mk-after-actions").hidden = true;
        $("cf-mk-headline").value = (meta.hooks && meta.hooks[0]) || "";

        // Free Vision AI CTR diagnosis on current live thumbnail
        const dr = await fetch("/api/ctr-diagnose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl: beforeData, headline: meta.title || "", aspectRatio: "16:9", lang: state.lang }),
        });
        const dd = await dr.json();
        if (dd?.ok) {
          mkState.beforeScore = dd.total;
          $("cf-mk-before-score").textContent = `${dd.total}점`;
          $("cf-mk-diag-tip").textContent = `Vision AI 진단: ${dd.tip || (dd.issues?.[0] || "명암 대비와 훅 문구를 강화하면 클릭률을 높일 수 있습니다.")}`;
          $("cf-mk-direction").value = dd.autofixPrompt || "배경 명암 대비를 높이고 인물 표정과 굵은 고대비 한글 문구를 전면 배치해 모바일 클릭률을 극대화해 줘";
        } else {
          $("cf-mk-before-score").textContent = "완료";
          $("cf-mk-direction").value = "더 선명한 시네마 조명, 강한 표정 클로즈업, 굵고 읽기 쉬운 고대비 헤드라인으로 리메이크해 줘";
        }
        showToast("현재 유튜브 썸네일 진단을 완료했습니다! (무료)");
      } catch {
        showToast("유튜브 썸네일을 불러오지 못했습니다.");
      } finally {
        btn.disabled = false;
        btn.textContent = "🔍 현재 썸네일 진단 (무료)";
      }
    });

    $("cf-mk-gen-btn")?.addEventListener("click", async () => {
      if (!mkState.beforeUrl) return;
      const btn = $("cf-mk-gen-btn");
      btn.disabled = true;
      btn.textContent = "⚡ CTR 개선안 생성 중...";
      try {
        const hl = ($("cf-mk-headline")?.value || "").trim();
        const dir = ($("cf-mk-direction")?.value || "").trim();
        const r = await fetch("/api/ai-thumbnail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            headline: hl,
            scenePrompt: dir,
            style: state.style,
            expression: "intense",
            aspectRatio: "16:9",
            referenceImages: [mkState.beforeUrl],
            brandKit: state.selectedBrandKit || undefined,
            editInstruction: `Dramatically upgrade this YouTube thumbnail for maximum CTR while preserving the core topic and person: ${dir}`,
            count: 1,
          }),
        });
        const d = await r.json();
        if (r.status === 402 || d.code === "OUT_OF_CREDITS") {
          if (typeof d.credits === "number") {
            if (state.user) state.user.credits = d.credits;
            else state.guestCredits = d.credits;
            C.renderAuthUI();
            syncVariantPicker();
          }
          showToast(d.error || "크레딧이 부족합니다.");
          C.openCheckoutModal("pro");
          return;
        }
        if (!r.ok || !d.ok || !d.results?.[0]?.ok) {
          showToast(d.error || "개선안 생성에 실패했습니다.");
          return;
        }
        const res0 = d.results[0];
        mkState.afterUrl = res0.imageUrl || res0.imageDataUrl;
        mkState.item = { ...res0, imageDataUrl: mkState.afterUrl, ratio: "16:9", headline: hl || mkState.title, videoTitle: mkState.title };
        state.history.unshift(mkState.item);
        if (typeof d.credits === "number") {
          if (state.user) state.user.credits = d.credits;
          else state.guestCredits = d.credits;
          C.renderAuthUI();
          syncVariantPicker();
        }
        C.renderHistory();
        C.renderLibrary();

        $("cf-mk-after-img").src = mkState.afterUrl;
        $("cf-mk-ba-wrap").classList.remove("is-single");
        $("cf-mk-after-actions").hidden = false;
        $("cf-mk-after-score").textContent = "진단 중...";

        // Score the new improved cover!
        const dr2 = await fetch("/api/ctr-diagnose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl: mkState.afterUrl, libraryId: res0.id, headline: hl, aspectRatio: "16:9", lang: state.lang }),
        });
        const dd2 = await dr2.json();
        if (dd2?.ok) {
          mkState.afterScore = dd2.total;
          mkState.item.ctrScore = dd2.total;
          mkState.item.ctrData = dd2;
          $("cf-mk-after-score").textContent = `${dd2.total}점`;
          if (typeof mkState.beforeScore === "number") {
            const diff = dd2.total - mkState.beforeScore;
            const dEl = $("cf-mk-delta");
            dEl.hidden = false;
            dEl.textContent = diff >= 0 ? `+${diff}점 상승` : `${diff}점`;
          }
        }
        showToast("✅ 비포·애프터 채널 개선안 완성! 슬라이더로 비교해 보세요.");
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ CTR 개선안 실사 생성 (1 크레딧)";
        syncVariantPicker(false);
      }
    });

    $("cf-mk-open-feed")?.addEventListener("click", () => {
      if (!mkState.item) return;
      C.setActiveOutput(mkState.item, { skipCtr: Boolean(mkState.item.ctrData) });
      C.setWorkspaceMode("feed");
    });
    $("cf-mk-download")?.addEventListener("click", (e) => {
      e.preventDefault();
      if (mkState.afterUrl) C.downloadImageAsPng(mkState.afterUrl, `clickframe-makeover-${Date.now()}.png`);
    });
  }

  /* ---------- CHANNEL SUCCESS FORMULA / STYLE DNA EXTRACTOR (0 CR FREE) ---------- */
  let lastFormula = null;

  function renderFormulaResult(data) {
    const box = $("cf-formula-result");
    if (!box || !data?.formula) return;
    lastFormula = { ...data.formula, sourceLabel: data.contextTitle || "" };
    const f = data.formula;
    box.hidden = false;
    box.innerHTML = `
      <div class="cf-formula-card">
        <div>
          <span class="cf-eyebrow">${data.source === "vision-ai" ? "VISION AI 스타일 해부 완료 · 무료" : "인스턴트 공식 분석 · 무료"}</span>
          <h4 style="margin:6px 0 8px;font-size:18px">${escapeHtml(f.formulaName)}</h4>
          ${data.previewUrl ? `<img src="${escapeHtml(data.previewUrl)}" alt="Reference" style="width:100%;border-radius:10px;aspect-ratio:16/9;object-fit:cover;margin-bottom:8px" />` : ""}
          <div class="cf-formula-swatches">
            ${(f.palette || []).map((hex) => `<span class="cf-swatch-chip"><span class="cf-swatch-dot" style="background:${escapeHtml(hex)}"></span>${escapeHtml(hex)}</span>`).join("")}
          </div>
          <div class="cf-ed-bottom-bar">
            <button type="button" id="cf-formula-save-btn" class="cf-btn cf-btn-glow cf-btn-sm">💾 스타일 라이브러리에 저장 (무료)</button>
            <button type="button" id="cf-formula-apply-btn" class="cf-mini-btn cf-mini-gold">✦ 스튜디오에 즉시 적용</button>
          </div>
        </div>
        <div class="cf-formula-facts">
          <div><strong>💡 조명 공식:</strong>${escapeHtml(f.lighting)}</div>
          <div><strong>📐 구도 비율:</strong>${escapeHtml(f.composition)}</div>
          <div><strong>🔤 타이포그래피:</strong>${escapeHtml(f.typography)}</div>
          <div><strong>🎭 감정 연출:</strong>${escapeHtml(f.emotion)}</div>
          <div><strong>🔥 CTR 핵심 비결:</strong>${escapeHtml(f.ctrSecret)}</div>
          <div class="cf-seo-pre" style="margin-top:4px;font-size:12px"><strong>Prompt DNA:</strong> ${escapeHtml(f.promptSnippet)}</div>
        </div>
      </div>
    `;

    $("cf-formula-save-btn")?.addEventListener("click", async () => {
      if (!lastFormula) return;
      const r = await fetch("/api/styles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lastFormula),
      });
      const d = await r.json();
      if (r.ok && d.ok) {
        await refreshAssets();
        showToast(`"${lastFormula.formulaName}" 스타일 공식을 라이브러리에 저장했습니다!`);
      }
    });

    $("cf-formula-apply-btn")?.addEventListener("click", () => {
      if (!lastFormula) return;
      state.selectedStyleDna = lastFormula;
      if (!$("cf-scene").value.trim()) $("cf-scene").value = lastFormula.lighting || lastFormula.promptSnippet;
      C.setWorkspaceMode("create");
      showToast(`"${lastFormula.formulaName}" 공식을 AI 스튜디오에 바로 적용했습니다!`);
    });
  }

  function initFormulaExtractor() {
    async function runFormula(payload) {
      const btn = $("cf-formula-submit");
      if (btn) { btn.disabled = true; btn.textContent = "🧬 Vision AI 해부 중..."; }
      try {
        const r = await fetch("/api/style-formula", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, lang: state.lang }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) { showToast(d.error || "스타일 분석에 실패했습니다."); return; }
        renderFormulaResult(d);
        showToast("채널 성공 공식 해부 완료! (무료)");
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "🧬 성공 공식 해부 (무료)"; }
      }
    }

    $("cf-formula-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const url = ($("cf-formula-url")?.value || "").trim();
      if (!url) { showToast("유튜브 영상 URL을 입력하거나 이미지를 선택해 주세요."); return; }
      runFormula({ youtubeUrl: url });
    });

    $("cf-formula-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      const dataUrl = await C.compressFileToDataUrl(file);
      runFormula({ imageDataUrl: dataUrl, label: file.name.replace(/\.[^.]+$/, "") });
      e.target.value = "";
    });
  }

  /* ---------- YOUTUBE SEO GENERATOR (0 CR FREE) ---------- */
  let seoMode = "both";
  function copyText(txt, label = "복사했습니다!") {
    navigator.clipboard?.writeText(txt).then(() => showToast(label)).catch(() => showToast(label));
  }

  function initSeoGenerator() {
    document.querySelectorAll("[data-seo-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        seoMode = b.dataset.seoMode || "both";
        document.querySelectorAll("[data-seo-mode]").forEach((x) => x.classList.toggle("active", x === b));
      });
    });

    $("cf-seo-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const youtubeUrl = ($("cf-seo-url")?.value || "").trim();
      const topic = ($("cf-seo-topic")?.value || "").trim();
      if (!youtubeUrl && !topic) { showToast("유튜브 URL 또는 영상 주제를 입력해 주세요."); return; }
      const btn = $("cf-seo-submit");
      btn.disabled = true;
      btn.textContent = "📈 SEO 패키지 생성 중...";
      try {
        const r = await fetch("/api/seo-generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ youtubeUrl, topic, mode: seoMode, lang: state.lang }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok || !d.seo) { showToast(d.error || "SEO 생성 실패"); return; }
        const s = d.seo;
        const out = $("cf-seo-output");
        out.hidden = false;
        out.innerHTML = `
          <div class="cf-seo-block cf-seo-block-full">
            <div class="cf-card-head cf-card-head-between">
              <span>🎯 고클릭 유튜브 제목 후보 5선</span>
              <span class="cf-rail-tag cf-rail-tag-free">무료</span>
            </div>
            ${(s.titles || []).map((t, i) => `
              <div class="cf-seo-title-row">
                <span><strong>#${i + 1}</strong> ${escapeHtml(t)} <em style="opacity:.6;font-style:normal;font-size:11px">(${t.length}자)</em></span>
                <div style="display:flex;gap:6px;flex-shrink:0">
                  <button type="button" class="cf-mini-btn cf-mini-gold" data-use-seo-title="${i}">피드 제목 적용</button>
                  <button type="button" class="cf-mini-btn" data-copy-seo-title="${i}">복사</button>
                </div>
              </div>
            `).join("")}
          </div>
          <div class="cf-seo-block">
            <div class="cf-card-head cf-card-head-between">
              <span>📝 SEO 최적화 영상 설명문</span>
              <button type="button" class="cf-mini-btn" id="cf-copy-seo-desc">설명 복사</button>
            </div>
            <pre class="cf-seo-pre">${escapeHtml(s.description || "")}</pre>
          </div>
          <div class="cf-seo-block">
            <div class="cf-card-head cf-card-head-between">
              <span>⏱ 추천 영상 구성 · 챕터 템플릿 (예시)</span>
              <button type="button" class="cf-mini-btn" id="cf-copy-seo-chap">구성 복사</button>
            </div>
            <p class="cf-fictional-note" style="margin:0">실제 영상 길이에 맞게 [MM:SS] 부분을 본인 영상 타임코드로 수정해 사용하세요.</p>
            <pre class="cf-seo-pre">${escapeHtml((s.chapters || []).join("\n"))}</pre>
            <div class="cf-seo-pre" style="font-size:12.5px"><strong>📌 추천 고정 댓글:</strong>\n${escapeHtml(s.pinnedComment || "")}</div>
          </div>
          <div class="cf-seo-block cf-seo-block-full">
            <div class="cf-card-head cf-card-head-between">
              <span>🏷️ 검색 키워드 태그 (${(s.tags || []).length}개)</span>
              <button type="button" class="cf-mini-btn" id="cf-copy-seo-tags">태그 전체 복사</button>
            </div>
            <div class="cf-tag-cloud">${(s.tags || []).map((tg) => `<span class="cf-tag-pill">#${escapeHtml(tg)}</span>`).join("")}</div>
          </div>
        `;
        out.querySelectorAll("[data-copy-seo-title]").forEach((b) => {
          b.addEventListener("click", () => copyText(s.titles[Number(b.dataset.copySeoTitle)], "제목을 복사했습니다!"));
        });
        out.querySelectorAll("[data-use-seo-title]").forEach((b) => {
          b.addEventListener("click", () => {
            const title = s.titles[Number(b.dataset.useSeoTitle)];
            const inp = $("cf-video-title-input");
            if (inp) { inp.value = title; C.syncFeedVideoTitle(); }
            C.setWorkspaceMode("feed");
            showToast("유튜브 피드 배틀 제목에 바로 적용했습니다!");
          });
        });
        $("cf-copy-seo-desc")?.addEventListener("click", () => copyText(s.description || "", "설명문을 복사했습니다!"));
        $("cf-copy-seo-chap")?.addEventListener("click", () => copyText((s.chapters || []).join("\n"), "챕터를 복사했습니다!"));
        $("cf-copy-seo-tags")?.addEventListener("click", () => copyText((s.tags || []).join(", "), "검색 태그를 복사했습니다!"));
        showToast("유튜브 SEO 패키지 생성 완료! (무료)");
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = "📈 SEO 패키지 생성 (무료)";
      }
    });
  }

  /* ---------- VIDEO REPURPOSING STUDIO (5 FORMATS, 0 CR FREE) ---------- */
  let rpFormat = "blog";
  function initRepurposeStudio() {
    document.querySelectorAll("[data-rp-format]").forEach((b) => {
      b.addEventListener("click", () => {
        rpFormat = b.dataset.rpFormat || "blog";
        document.querySelectorAll("[data-rp-format]").forEach((x) => x.classList.toggle("active", x === b));
      });
    });

    $("cf-rp-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const youtubeUrl = ($("cf-rp-url")?.value || "").trim();
      const topic = ($("cf-rp-topic")?.value || "").trim();
      const notes = ($("cf-rp-notes")?.value || "").trim();
      if (!youtubeUrl && !topic) { showToast("유튜브 URL 또는 영상 주제를 입력해 주세요."); return; }
      const btn = $("cf-rp-submit");
      btn.disabled = true;
      btn.textContent = "♻️ 멀티채널 콘텐츠 작성 중...";
      try {
        const r = await fetch("/api/repurpose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ youtubeUrl, topic, notes, format: rpFormat, lang: state.lang }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok || !d.result) { showToast(d.error || "콘텐츠 변환 실패"); return; }
        const res = d.result;
        const out = $("cf-rp-output");
        out.hidden = false;
        out.innerHTML = `
          <div class="cf-card-head cf-card-head-between" style="margin-bottom:8px">
            <strong style="font-size:16px">${escapeHtml(res.headline)}</strong>
            <button type="button" class="cf-mini-btn cf-mini-gold" id="cf-rp-copy-all">📋 전체 복사</button>
          </div>
          <p class="cf-fictional-note" style="margin-bottom:10px">${escapeHtml(res.summary || "")}</p>
          <div class="cf-tag-cloud" style="margin-bottom:10px">
            ${(res.highlights || []).map((h) => `<span class="cf-ctr-strength-pill">✓ ${escapeHtml(h)}</span>`).join("")}
          </div>
          <pre class="cf-seo-pre">${escapeHtml(res.content || "")}</pre>
        `;
        $("cf-rp-copy-all")?.addEventListener("click", () => copyText(`${res.headline}\n\n${res.content}`, "변환된 콘텐츠 전체를 복사했습니다!"));
        showToast("콘텐츠 원소스 멀티유즈 완료! (무료)");
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = "♻️ 선택한 포맷으로 즉시 변환 (무료)";
      }
    });
  }

  /* ---------- AI VIRAL CLIP RADAR (0 CR FREE) ---------- */
  function initClipRadar() {
    $("cf-clips-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const youtubeUrl = ($("cf-clips-url")?.value || "").trim();
      const topic = ($("cf-clips-topic")?.value || "").trim();
      if (!youtubeUrl && !topic) { showToast("유튜브 URL 또는 영상 주제를 입력해 주세요."); return; }
      const btn = $("cf-clips-submit");
      const grid = $("cf-clips-grid");
      btn.disabled = true;
      btn.textContent = "✂️ 바이럴 구간 분석 중...";
      grid.innerHTML = `<div class="cf-empty-box">✂️ 9:16 쇼츠·릴스 바이럴 구간 4개를 설계하는 중입니다...</div>`;
      try {
        const r = await fetch("/api/clip-radar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ youtubeUrl, topic, lang: state.lang }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok || !Array.isArray(d.clips)) {
          grid.innerHTML = `<div class="cf-empty-box">${escapeHtml(d.error || "분석 실패")}</div>`;
          return;
        }
        grid.innerHTML = d.clips.map((c, i) => `
          <article class="cf-clip-card">
            <div class="cf-clip-top">
              <strong>${escapeHtml(c.title)} · ${escapeHtml(c.duration)}</strong>
              <span class="cf-clip-score">바이럴 ${c.viralScore}점</span>
            </div>
            <p class="cf-clip-hook">${escapeHtml(c.hookLine)}</p>
            <div class="cf-clip-meta">
              <div><strong>자막 스타일:</strong> ${escapeHtml(c.captionStyle)}</div>
              <div><strong>화면 연출:</strong> ${escapeHtml(c.visualCue)}</div>
              <div><strong>추천 9:16 커버 문구:</strong> "${escapeHtml(c.thumbHeadline)}"</div>
            </div>
            <div class="cf-ed-bottom-bar" style="margin-top:4px">
              <button type="button" class="cf-mini-btn cf-mini-gold" data-clip-cover="${i}">✦ 9:16 쇼츠 커버 만들기</button>
              <button type="button" class="cf-mini-btn" data-clip-copy="${i}">훅 복사</button>
            </div>
          </article>
        `).join("");

        grid.querySelectorAll("[data-clip-cover]").forEach((b) => {
          b.addEventListener("click", () => {
            const clip = d.clips[Number(b.dataset.clipCover)];
            if (!clip) return;
            $("cf-headline").value = clip.thumbHeadline;
            $("cf-scene").value = `${clip.visualCue} — 세로 9:16 숏폼 고대비 클로즈업 커버`;
            state.aspectRatio = "9:16";
            document.querySelectorAll(".cf-seg-btn").forEach((s) => s.classList.toggle("active", s.dataset.ratio === "9:16"));
            C.syncHeadlineWordTip();
            C.setWorkspaceMode("create");
            showToast("9:16 쇼츠 커버 설정을 스튜디오에 바로 입력했습니다!");
          });
        });
        grid.querySelectorAll("[data-clip-copy]").forEach((b) => {
          b.addEventListener("click", () => {
            const clip = d.clips[Number(b.dataset.clipCopy)];
            if (clip) copyText(`${clip.title}\n훅: ${clip.hookLine}\n연출: ${clip.visualCue}`, "클립 기획을 복사했습니다!");
          });
        });
        showToast("바이럴 쇼츠 클립 4개 발굴 완료! (무료)");
      } catch (err) {
        grid.innerHTML = `<div class="cf-empty-box">${escapeHtml(String(err?.message || err))}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = "✂️ 바이럴 클립 4개 발굴 (무료)";
      }
    });
  }

  /* ---------- COLLECTIONS, BRAND KITS & STYLE DNA PERSISTENCE ---------- */
  function renderCollections() {
    const strip = $("cf-collection-strip");
    if (!strip) return;
    const isKo = state.lang === "ko";
    const allCount = state.history.length;
    const pills = [
      `<button type="button" class="cf-col-pill ${state.activeCollectionId === "all" ? "active" : ""}" data-col-filter="all">${isKo ? "전체" : "All"} (${allCount})</button>`,
      ...state.collections.map((col) => {
        const cnt = state.history.filter((x) => x.collectionId === col.id).length;
        return `
          <span class="cf-col-pill ${state.activeCollectionId === col.id ? "active" : ""}" data-col-filter="${escapeHtml(col.id)}">
            <span class="cf-col-dot" style="background:${escapeHtml(col.color || "#3B82F6")}"></span>
            <span>${escapeHtml(col.name)} (${cnt})</span>
            <button type="button" class="cf-col-del" data-col-del="${escapeHtml(col.id)}" title="컬렉션 삭제 (썸네일은 유지됨)">×</button>
          </span>
        `;
      }),
    ];
    strip.innerHTML = pills.join("");
    strip.querySelectorAll("[data-col-filter]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-col-del]")) return;
        state.activeCollectionId = el.dataset.colFilter;
        renderCollections();
        C.renderLibrary();
      });
    });
    strip.querySelectorAll("[data-col-del]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.colDel;
        await fetch(`/api/collections/${encodeURIComponent(id)}`, { method: "DELETE" });
        state.collections = state.collections.filter((c) => c.id !== id);
        state.history.forEach((h) => { if (h.collectionId === id) h.collectionId = null; });
        if (state.activeCollectionId === id) state.activeCollectionId = "all";
        renderCollections();
        C.renderLibrary();
        syncHomeStats();
        showToast("컬렉션을 삭제했습니다 (썸네일 이미지는 안전하게 유지됩니다).");
      });
    });
  }

  function renderBrandKits() {
    const isKo = state.lang === "ko";
    const cnt = $("cf-brand-count");
    if (cnt) cnt.textContent = String(state.brandKits.length);
    const sel = $("cf-active-brand-select");
    if (sel) {
      const curId = state.selectedBrandKit?.id || "";
      sel.innerHTML = `<option value="">${isKo ? "적용 안 함" : "None"}</option>` + state.brandKits.map((b) =>
        `<option value="${escapeHtml(b.id)}" ${curId === b.id ? "selected" : ""}>${escapeHtml(b.name)}</option>`
      ).join("");
    }
    const list = $("cf-brand-kits-list");
    if (!list) return;
    if (!state.brandKits.length) {
      list.innerHTML = `<div class="cf-empty-box">${isKo ? "아직 저장된 브랜드 키트가 없습니다. 위에서 웹사이트 주소를 자동 추출하거나 브랜드 컬러를 저장해 보세요!" : "No saved brand kits yet. Auto-extract from a website URL or save your brand colors above!"}</div>`;
      return;
    }
    list.innerHTML = state.brandKits.map((b) => `
      <article class="cf-brand-card">
        <div class="cf-card-head cf-card-head-between">
          <strong>${escapeHtml(b.name)}</strong>
          <button type="button" class="cf-mini-btn" data-del-brand="${escapeHtml(b.id)}">×</button>
        </div>
        <div class="cf-formula-swatches" style="margin:2px 0">
          <span class="cf-swatch-chip"><span class="cf-swatch-dot" style="background:${escapeHtml(b.primaryColor)}"></span>${escapeHtml(b.primaryColor)}</span>
          <span class="cf-swatch-chip"><span class="cf-swatch-dot" style="background:${escapeHtml(b.accentColor)}"></span>${escapeHtml(b.accentColor)}</span>
        </div>
        <p class="cf-fictional-note">${escapeHtml(b.tagline || b.tone || "")}</p>
        <button type="button" class="cf-mini-btn cf-mini-gold" data-use-brand="${escapeHtml(b.id)}">✦ 스튜디오에 적용</button>
      </article>
    `).join("");

    list.querySelectorAll("[data-use-brand]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kit = state.brandKits.find((x) => x.id === btn.dataset.useBrand);
        if (!kit) return;
        state.selectedBrandKit = kit;
        if ($("cf-active-brand-select")) $("cf-active-brand-select").value = kit.id;
        C.setWorkspaceMode("create");
        showToast(`"${kit.name}" 브랜드 키트를 스튜디오에 적용했습니다!`);
      });
    });
    list.querySelectorAll("[data-del-brand]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delBrand;
        await fetch(`/api/brand-kits/${encodeURIComponent(id)}`, { method: "DELETE" });
        state.brandKits = state.brandKits.filter((x) => x.id !== id);
        if (state.selectedBrandKit?.id === id) state.selectedBrandKit = null;
        renderBrandKits();
        syncHomeStats();
      });
    });
  }

  function renderSavedStyles() {
    const isKo = state.lang === "ko";
    const cnt = $("cf-style-count");
    if (cnt) cnt.textContent = String(state.savedStyles.length);
    const sel = $("cf-active-style-select");
    if (sel) {
      const curId = state.selectedStyleDna?.id || "";
      sel.innerHTML = `<option value="">${isKo ? "기본 아트 디렉션" : "Default Art Direction"}</option>` + state.savedStyles.map((s) =>
        `<option value="${escapeHtml(s.id)}" ${curId === s.id ? "selected" : ""}>${escapeHtml(s.formulaName)}</option>`
      ).join("");
    }
    const list = $("cf-saved-styles-list");
    if (!list) return;
    if (!state.savedStyles.length) {
      list.innerHTML = `<div class="cf-empty-box">${isKo ? "아직 저장된 스타일 공식이 없습니다. '채널 성공 공식' 메뉴에서 유튜브 썸네일을 무료 분석해 저장해 보세요!" : "No saved style formulas yet. Use Style DNA Extractor to analyze any reference thumbnail for free!"}</div>`;
      return;
    }
    list.innerHTML = state.savedStyles.map((s) => `
      <article class="cf-brand-card">
        <div class="cf-card-head cf-card-head-between">
          <strong>${escapeHtml(s.formulaName)}</strong>
          <button type="button" class="cf-mini-btn" data-del-style="${escapeHtml(s.id)}">×</button>
        </div>
        <div class="cf-formula-swatches" style="margin:2px 0">
          ${(s.palette || []).map((hex) => `<span class="cf-swatch-chip"><span class="cf-swatch-dot" style="background:${escapeHtml(hex)}"></span>${escapeHtml(hex)}</span>`).join("")}
        </div>
        <p class="cf-fictional-note">${escapeHtml(s.ctrSecret || s.lighting || "")}</p>
        <button type="button" class="cf-mini-btn cf-mini-gold" data-use-style="${escapeHtml(s.id)}">✦ 스튜디오에 적용</button>
      </article>
    `).join("");

    list.querySelectorAll("[data-use-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sty = state.savedStyles.find((x) => x.id === btn.dataset.useStyle);
        if (!sty) return;
        state.selectedStyleDna = sty;
        if ($("cf-active-style-select")) $("cf-active-style-select").value = sty.id;
        C.setWorkspaceMode("create");
        showToast(`"${sty.formulaName}" 스타일 공식을 스튜디오에 적용했습니다!`);
      });
    });
    list.querySelectorAll("[data-del-style]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delStyle;
        await fetch(`/api/styles/${encodeURIComponent(id)}`, { method: "DELETE" });
        state.savedStyles = state.savedStyles.filter((x) => x.id !== id);
        if (state.selectedStyleDna?.id === id) state.selectedStyleDna = null;
        renderSavedStyles();
        syncHomeStats();
      });
    });
  }

  async function refreshAssets() {
    try {
      const [cR, bR, sR] = await Promise.all([
        fetch("/api/collections").then((r) => r.json()).catch(() => null),
        fetch("/api/brand-kits").then((r) => r.json()).catch(() => null),
        fetch("/api/styles").then((r) => r.json()).catch(() => null),
      ]);
      if (cR?.ok && Array.isArray(cR.items)) state.collections = cR.items;
      if (bR?.ok && Array.isArray(bR.items)) state.brandKits = bR.items;
      if (sR?.ok && Array.isArray(sR.items)) state.savedStyles = sR.items;
      renderCollections();
      renderBrandKits();
      renderSavedStyles();
      C.renderLibrary();
      syncHomeStats();
    } catch {}
  }

  function syncHomeStats() {
    const isKo = state.lang === "ko";
    const hc = $("cf-home-credits");
    const hl = $("cf-home-lib");
    const ha = $("cf-home-assets");
    if (hc) hc.textContent = `${C.getAvailableCredits()} cr`;
    if (hl) hl.textContent = isKo ? `${state.history.length}장` : `${state.history.length}`;
    if (ha) ha.textContent = isKo ? `${state.collections.length + state.brandKits.length + state.savedStyles.length}개` : `${state.collections.length + state.brandKits.length + state.savedStyles.length}`;
    syncVariantPicker();
  }

  function applyStudio3Language() {
    renderBlueprints();
    renderCollections();
    renderBrandKits();
    renderSavedStyles();
    syncHomeStats();
    syncVariantPicker(false);
    updateLiveFeedPreview();
  }

  function syncSettingsUI() {
    const saved = (() => { try { return localStorage.getItem("cf_theme_pref") || document.documentElement.dataset.theme || "dark"; } catch { return "dark"; } })();
    document.querySelectorAll("[data-set-theme]").forEach((b) => {
      b.classList.toggle("active", b.dataset.setTheme === saved);
    });
  }

  function initAssetsAndSettings() {
    // Vault subtabs
    document.querySelectorAll(".cf-vtab").forEach((t) => {
      t.addEventListener("click", () => {
        const key = t.dataset.vtab;
        document.querySelectorAll(".cf-vtab").forEach((x) => x.classList.toggle("active", x === t));
        $("cf-vtab-faces").hidden = key !== "faces";
        $("cf-vtab-brands").hidden = key !== "brands";
        $("cf-vtab-styles").hidden = key !== "styles";
      });
    });

    // Collections form
    $("cf-new-collection-toggle")?.addEventListener("click", () => {
      const f = $("cf-collection-form");
      if (f) { f.hidden = !f.hidden; if (!f.hidden) $("cf-collection-name")?.focus(); }
    });
    $("cf-collection-cancel")?.addEventListener("click", () => { $("cf-collection-form").hidden = true; });
    $("cf-collection-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = ($("cf-collection-name")?.value || "").trim();
      const color = $("cf-collection-color")?.value || "#3B82F6";
      if (!name) return;
      const r = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color }),
      });
      const d = await r.json();
      if (r.ok && d.ok && d.item) {
        state.collections.unshift(d.item);
        $("cf-collection-name").value = "";
        $("cf-collection-form").hidden = true;
        renderCollections();
        C.renderLibrary();
        syncHomeStats();
        showToast(`"${d.item.name}" 컬렉션을 만들었습니다! (무료)`);
      }
    });

    // Brand Kit auto-extract + save
    $("cf-brand-extract-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = ($("cf-brand-url-input")?.value || "").trim();
      if (!url) return;
      const btn = $("cf-brand-extract-btn");
      btn.disabled = true;
      btn.textContent = "추출 중...";
      try {
        const r = await fetch("/api/brand-extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok || !d.brand) { showToast(d.error || "브랜드 추출 실패"); return; }
        $("cf-brand-name").value = d.brand.name || "";
        $("cf-brand-primary").value = d.brand.primaryColor || "#3B82F6";
        $("cf-brand-accent").value = d.brand.accentColor || "#F59E0B";
        $("cf-brand-tone").value = d.brand.tone || "";
        showToast(`"${d.brand.name}" 브랜드 정보를 추출했습니다! 저장을 눌러 보관하세요.`);
      } catch (err) {
        showToast(String(err?.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = "⚡ 자동 추출";
      }
    });

    $("cf-brand-save-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = ($("cf-brand-name")?.value || "").trim();
      if (!name) return;
      const r = await fetch("/api/brand-kits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          url: ($("cf-brand-url-input")?.value || "").trim(),
          primaryColor: $("cf-brand-primary")?.value || "#3B82F6",
          accentColor: $("cf-brand-accent")?.value || "#F59E0B",
          tone: ($("cf-brand-tone")?.value || "").trim(),
        }),
      });
      const d = await r.json();
      if (r.ok && d.ok && d.item) {
        state.brandKits.unshift(d.item);
        $("cf-brand-name").value = "";
        renderBrandKits();
        syncHomeStats();
        showToast(`"${d.item.name}" 브랜드 키트를 저장했습니다! (무료)`);
      }
    });

    // Quick goto buttons (Home Launchpad, Vault CTA, etc.)
    document.querySelectorAll("[data-goto-mode]").forEach((btn) => {
      btn.addEventListener("click", () => C.setWorkspaceMode(btn.dataset.gotoMode));
    });

    // Settings theme cards (Dark / Light / System)
    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pref = btn.dataset.setTheme || "dark";
        try { localStorage.setItem("cf_theme_pref", pref); } catch {}
        if (pref === "system") {
          const sysDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
          C.applyTheme(sysDark ? "dark" : "light");
        } else {
          C.applyTheme(pref);
        }
        syncSettingsUI();
        showToast("화면 테마를 적용했습니다.");
      });
    });

    $("cf-settings-open-account")?.addEventListener("click", () => {
      if (state.user) {
        C.renderAccountModal();
        $("cf-account-modal").hidden = false;
      } else {
        $("cf-nav-login")?.click();
      }
    });

    // Blueprint search input
    $("cf-bp-search")?.addEventListener("input", (e) => {
      bpQuery = e.target.value || "";
      renderBlueprints();
    });
  }

  window.CF3 = {
    refreshAssets,
    renderCollections,
    renderBrandKits,
    renderSavedStyles,
    syncHomeStats,
    syncSettingsUI,
    syncVariantPicker,
    showStarterPreview,
    updateLiveFeedPreview,
    applyStudio3Language,
  };

  initStarterPreviewTabs();
  applyStudio3Language();
  initComposerUpgrades();
  initImageEditor();
  initChannelMakeover();
  initFormulaExtractor();
  initSeoGenerator();
  initRepurposeStudio();
  initClipRadar();
  initAssetsAndSettings();
  refreshAssets();
})();
