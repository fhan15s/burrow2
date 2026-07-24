import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { buildFolderGraph, layoutGraph, ORB_R } from "./folderMap.js";
import JournalCalendar from "./JournalCalendar.jsx";

// ═══════════════════════════════════════════════════════════
// THE BURROW — Fresh build
// ═══════════════════════════════════════════════════════════

const API = `http://${window.location.hostname}:3001`;
const AI_CALL_COUNT_KEY = "burrow_ai_calls";
const AI_PROVIDER_KEY = "aiProvider";
const RABBIT_NOTES_KEY = "burrow_rabbit_notes";
let _id = 0;
const uid = () => `n${++_id}${Date.now().toString(36)}`;

const readAiCallCount = () => {
  try {
    return Number(localStorage.getItem(AI_CALL_COUNT_KEY) || 0);
  } catch {
    return 0;
  }
};

const readAiProvider = () => {
  try {
    return localStorage.getItem(AI_PROVIDER_KEY) === "openrouter" ? "openrouter" : "claude";
  } catch {
    return "claude";
  }
};

const readRabbitNotes = () => {
  try {
    return JSON.parse(localStorage.getItem(RABBIT_NOTES_KEY) || "{}");
  } catch {
    return {};
  }
};

const readJsonResponse = async (response) => {
  const data = await response.json();
  if (!response.ok || data?.error) {
    throw new Error(data?.error || `Request failed: ${response.status}`);
  }
  return data;
};

const api = {
  get: (path) => fetch(`${API}${path}`).then(readJsonResponse),
  post: (path, body) => fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(readJsonResponse),
  put: (path, body) => fetch(`${API}${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(readJsonResponse),
  patch: (path, body) => fetch(`${API}${path}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(readJsonResponse),
  delete: (path) => fetch(`${API}${path}`, { method: "DELETE" }).then(readJsonResponse),
};

const streamPost = async (path, body, onChunk) => {
  const response = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) throw new Error(`Stream failed: ${response.status}`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  const processEvent = (raw) => {
    const lines = raw.split("\n").filter(line => line.startsWith("data:"));
    for (const line of lines) {
      const data = line.slice(5).trim();
      if (!data) continue;
      const event = JSON.parse(data);
      if (event.error) throw new Error(event.error);
      if (event.done) return;
      if (event.fallbackUsed) {
        onChunk?.("", fullText, event);
      }
      if (event.text) {
        fullText += event.text;
        onChunk?.(event.text, fullText, event);
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";
    parts.forEach(processEvent);
  }
  buffer += decoder.decode();
  if (buffer.trim()) processEvent(buffer);
  if (!fullText.trim()) {
    throw new Error("The selected AI provider returned no visible text. This can happen if the request is interrupted or credits are exhausted.");
  }
  return fullText;
};

// ── Themes ──
const THEME_STORAGE_KEY = "burrow_theme";

const THEMES = {
  dark: {
    bodyBg:          "#050806",
    bg:              "#050806",
    sidebar:         "#08110B",
    panel:           "#07100A",
    sidebarImg:      null, // set after texture consts are defined
    panelImg:        null,
    beamImg:         null,
    stoneImg:        null,
    sidebarBackdrop: "",
    sidebarShadow:   "inset -1px 0 0 rgba(184,255,156,0.12), 7px 0 32px rgba(0,0,0,0.62), inset 0 0 80px rgba(0,0,0,0.36)",
    panelBackdrop:   "",
    panelShadow:     "inset 0 0 120px rgba(0,0,0,0.62), inset 0 0 230px rgba(5,10,6,0.58)",
    card:            "rgba(213, 226, 194, 0.16)",
    cardHover:       "rgba(226, 237, 206, 0.22)",
    border:          "rgba(181, 205, 176, 0.28)",
    borderSoft:      "rgba(181, 205, 176, 0.15)",
    text:            "#F3EFD7",
    textMute:        "#C9D6BE",
    textFaint:       "#8FA186",
    textLight:       "#F6F1DA",
    textLightMute:   "#C9D6BE",
    gold:            "#B5CDB0",
    moss:            "#7F9F6A",
    mossDark:        "#4E6E47",
    brown:           "#25A55A",
    purple:          "#6BAF91",
    purpleHi:        "#B8FF9C",
    brownHi:         "#8FD66D",
    disabled:        "#354239",
    danger:          "#DFA39A",
    paperEdge:       "rgba(213, 226, 194, 0.32)",
    parchment:       "#E4E4CC",
    ink:             "#F3EFD7",
    ember:           "#B8FF9C",
    soot:            "#020604",
    stone:           "#0B120D",
    stoneHi:         "#2D3C30",
    vine:            "#15331E",
    rule:            "linear-gradient(90deg, transparent, rgba(127,159,106,0.55) 16%, rgba(184,255,156,0.42) 50%, rgba(127,159,106,0.55) 84%, transparent)",
    showAtmosphere:  true,
    // Sidebar header / nav hardcoded overrides
    titleText:       "#eef1e9",
    titleAccent:     "#c9a84c",
    headerLabel:     "rgba(124,150,120,0.62)",
    navActiveBg:     "rgba(201,168,76,0.08)",
    navActiveBorder: "#c9a84c",
    navActiveText:   "#eef1e9",
    navInactiveText: "rgba(124,150,120,0.75)",
    navSep:          "rgba(124,150,120,0.10)",
    sectionLabel:    "rgba(124,150,120,0.35)",
    statText:        "rgba(124,150,120,0.5)",
    statFaint:       "rgba(124,150,120,0.28)",
    footerBorder:    "rgba(124,150,120,0.10)",
    inputBg:         "linear-gradient(158deg, rgba(61,74,62,0.20), rgba(61,74,62,0.07))",
    inputBorder:     "rgba(124,150,120,0.16)",
    inputShadow:     "0 18px 44px -26px rgba(0,0,0,0.7), inset 0 0 70px rgba(61,74,62,0.12)",
    inputText:       "#eef1e9",
    inputHint:       "rgba(124,150,120,0.5)",
    inputDivider:    "rgba(124,150,120,0.10)",
    // Folder orb map (hex so callers can append alpha)
    mapHole:         "#B8FF9C",
    mapQuestion:     "#c9a84c",
    mapThought:      "#6BAF91",
    mapEdge:         "#7F9F6A",
  },
  aero: {
    // Exact values from The Burrow Inbox - Frutiger Aero.html
    bodyBg:          "linear-gradient(180deg,#c4ecfb 0%,#8fd3f4 30%,#9fdcdf 52%,#b6e596 74%,#7cc243 100%)",
    bg:              "transparent",
    sidebar:         "linear-gradient(180deg, rgba(255,255,255,.72), rgba(214,240,255,.55))",
    panel:           "linear-gradient(180deg, rgba(255,255,255,.52), rgba(214,240,255,.34))",
    sidebarImg:      undefined,
    panelImg:        undefined,
    beamImg:         "linear-gradient(180deg, rgba(255,255,255,.5), rgba(255,255,255,.12))",
    stoneImg:        "linear-gradient(180deg, rgba(255,255,255,.4), rgba(214,240,255,.25))",
    sidebarBackdrop: "blur(18px) saturate(140%)",
    sidebarShadow:   "inset 0 1px 0 rgba(255,255,255,.95), inset 0 -20px 40px -20px rgba(120,190,240,.4), 0 24px 50px -26px rgba(12,80,120,.5)",
    panelBackdrop:   "blur(10px) saturate(125%)",
    panelShadow:     "inset 0 1px 0 rgba(255,255,255,.8), 0 24px 50px -28px rgba(12,80,120,.5)",
    card:            "linear-gradient(180deg, rgba(255,255,255,.7), rgba(214,240,255,.48))",
    cardHover:       "linear-gradient(180deg, rgba(255,255,255,.82), rgba(214,240,255,.6))",
    border:          "rgba(255,255,255,.85)",
    borderSoft:      "rgba(255,255,255,.6)",
    text:            "#083a58",
    textMute:        "rgba(8,58,88,0.85)",
    textFaint:       "rgba(8,58,88,0.85)",
    textLight:       "#083a58",
    textLightMute:   "rgba(8,58,88,0.85)",
    gold:            "#0f6fae",
    moss:            "#0f6fae",
    mossDark:        "#0e6aa6",
    brown:           "#5fb3ef",
    purple:          "#5fb3ef",
    purpleHi:        "#7cd2ff",
    brownHi:         "#7cd2ff",
    disabled:        "rgba(95,179,239,0.35)",
    danger:          "#c0392b",
    paperEdge:       "rgba(255,255,255,.85)",
    parchment:       "rgba(255,255,255,.9)",
    ink:             "#083a58",
    ember:           "#0f6fae",
    soot:            "rgba(214,240,255,.5)",
    stone:           "rgba(255,255,255,.4)",
    stoneHi:         "rgba(255,255,255,.6)",
    vine:            "rgba(31,143,214,.15)",
    rule:            "linear-gradient(90deg, #5fb3ef, rgba(95,179,239,0))",
    showAtmosphere:  false,
    // Sidebar header / nav — exact values from Frutiger Aero HTML
    titleText:       "#083a58",
    titleAccent:     "#0f6fae",
    headerLabel:     "rgba(8,58,88,0.85)",
    navActiveBg:     "linear-gradient(180deg, rgba(255,255,255,.92), rgba(155,212,255,.7))",
    navActiveBorder: "#1f8fd6",
    navActiveText:   "#083a58",
    navInactiveText: "rgba(8,58,88,0.85)",
    navSep:          "rgba(255,255,255,.5)",
    sectionLabel:    "rgba(8,58,88,0.85)",
    statText:        "rgba(8,58,88,0.85)",
    statFaint:       "rgba(8,58,88,0.85)",
    footerBorder:    "rgba(255,255,255,.5)",
    inputBg:         "linear-gradient(180deg, rgba(255,255,255,.66), rgba(214,240,255,.46))",
    inputBorder:     "rgba(255,255,255,.85)",
    inputShadow:     "inset 0 1px 0 rgba(255,255,255,.95), 0 18px 44px -26px rgba(12,80,120,.45)",
    inputText:       "#083a58",
    inputHint:       "rgba(8,58,88,0.85)",
    inputDivider:    "rgba(255,255,255,.6)",
    // Folder orb map — functional colours only; aero aesthetic pass pending
    mapHole:         "#1f8fd6",
    mapQuestion:     "#f0a840",
    mapThought:      "#5fb3ef",
    mapEdge:         "#1f8fd6",
  },
  leather: {
    bodyBg:          "#2a190f",
    bg:              "#2a190f",
    sidebar:         "linear-gradient(180deg, #4a2d18, #2f1c10 72%, #1b1009)",
    panel:           "linear-gradient(180deg, #3a2415 0%, #24150d 100%)",
    sidebarImg:      null,
    panelImg:        null,
    beamImg:         null,
    stoneImg:        null,
    sidebarBackdrop: "",
    sidebarShadow:   "inset -1px 0 0 rgba(232,205,150,0.20), 8px 0 34px rgba(0,0,0,0.58), inset 0 0 70px rgba(80,42,18,0.38)",
    panelBackdrop:   "",
    panelShadow:     "inset 0 0 120px rgba(0,0,0,0.54), inset 0 0 210px rgba(72,38,18,0.36)",
    card:            "linear-gradient(180deg, #f6ecd2, #ead9b5)",
    cardHover:       "linear-gradient(180deg, #fff4d9, #f0dfbd)",
    border:          "rgba(205,185,140,0.34)",
    borderSoft:      "rgba(205,185,140,0.18)",
    text:            "#f2dfb9",
    textMute:        "#cdae75",
    textFaint:       "#9d7b4d",
    textLight:       "#fff1ca",
    textLightMute:   "#d7bd86",
    gold:            "#c9a14e",
    moss:            "#b8893c",
    mossDark:        "#7b4e2a",
    brown:           "#9b5f32",
    purple:          "#b87945",
    purpleHi:        "#e7c878",
    brownHi:         "#d9a45e",
    disabled:        "#4a3422",
    danger:          "#d49a84",
    paperEdge:       "rgba(232,205,150,0.38)",
    parchment:       "#f2e4c3",
    ink:             "#352415",
    ember:           "#e7c878",
    soot:            "#160d08",
    stone:           "#24150d",
    stoneHi:         "#5b3921",
    vine:            "rgba(126,78,42,0.34)",
    rule:            "linear-gradient(90deg, transparent, rgba(138,106,47,0.68) 12%, rgba(232,205,150,0.60) 50%, rgba(138,106,47,0.68) 88%, transparent)",
    showAtmosphere:  false,
    titleText:       "#f4dfae",
    titleAccent:     "#e7c878",
    headerLabel:     "rgba(205,170,110,0.70)",
    navActiveBg:     "linear-gradient(180deg, #ecd17c 0%, #c79a48 58%, #9c7430 100%)",
    navActiveBorder: "#7a5a26",
    navActiveText:   "#352415",
    navInactiveText: "rgba(220,187,131,0.72)",
    navSep:          "rgba(205,170,110,0.14)",
    sectionLabel:    "rgba(205,170,110,0.42)",
    statText:        "rgba(220,187,131,0.62)",
    statFaint:       "rgba(205,170,110,0.42)",
    footerBorder:    "rgba(205,170,110,0.16)",
    inputBg:         "linear-gradient(90deg, transparent 0 46px, rgba(156,58,42,0.26) 46px 47px, transparent 47px), repeating-linear-gradient(0deg, transparent 0 33px, rgba(120,90,50,0.16) 33px 34px), radial-gradient(120% 90% at 20% 0%, rgba(255,250,235,0.78), transparent 60%), linear-gradient(180deg, #f8efd8, #ead9b5)",
    inputBorder:     "rgba(205,185,140,0.86)",
    inputShadow:     "inset 0 1px 0 rgba(255,252,240,0.72), inset 0 0 46px rgba(150,110,60,0.14), 0 16px 36px -22px rgba(0,0,0,0.72)",
    inputText:       "#352415",
    inputHint:       "rgba(70,52,34,0.54)",
    inputDivider:    "rgba(120,90,50,0.25)",
    // Folder orb map — functional colours only; leather aesthetic pass pending
    mapHole:         "#e7c878",
    mapQuestion:     "#c9a14e",
    mapThought:      "#b87945",
    mapEdge:         "#c9a14e",
  },
};

// ponytail: module-level T shim; gets overridden per-render inside App via useMemo
let T = THEMES.dark;

// ── Visual textures (CSS-only) ──
const WOOD_GRAIN = `
  radial-gradient(circle at 14% 8%, rgba(184,255,156,0.08), transparent 24%),
  radial-gradient(circle at 86% 22%, rgba(127,159,106,0.11), transparent 26%),
  repeating-linear-gradient(0deg,
    rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px,
    transparent 1px, transparent 72px
  ),
  repeating-linear-gradient(90deg,
    rgba(255,255,255,0.022) 0px, rgba(255,255,255,0.022) 1px,
    transparent 1px, transparent 88px
  )
`;
const STONE_MOSS = `
  radial-gradient(circle at 50% 28%, rgba(184,255,156,0.10), transparent 30%),
  radial-gradient(circle at 18% 76%, rgba(127,159,106,0.12), transparent 28%),
  linear-gradient(180deg, rgba(6,12,8,0.94), rgba(10,18,12,0.96)),
  ${WOOD_GRAIN}
`;
const SIDEBAR_WOOD = `
  linear-gradient(180deg, rgba(6,12,8,0.86), rgba(2,6,4,0.92)),
  radial-gradient(circle at 20% 16%, rgba(184,255,156,0.10), transparent 24%),
  url(/textures/wood-dark.png)
`;
const PANEL_WOOD = `
  radial-gradient(circle at 54% 18%, rgba(184,255,156,0.08), transparent 28%),
  radial-gradient(circle at 20% 78%, rgba(127,159,106,0.10), transparent 24%),
  linear-gradient(90deg, transparent calc(100% - 178px), rgba(5,10,7,0.88) calc(100% - 178px), rgba(3,7,5,0.94) 100%),
  ${STONE_MOSS}
`;
const BEAM_WOOD = `
  linear-gradient(180deg, rgba(14,26,16,0.93), rgba(6,12,8,0.97)),
  radial-gradient(circle at 50% 0%, rgba(184,255,156,0.14), transparent 38%),
  radial-gradient(circle at 20% 50%, rgba(180,160,80,0.05), transparent 44%)
`;
const PARCHMENT_BG = `
  linear-gradient(145deg, rgba(226,237,206,0.22), rgba(181,205,176,0.12)),
  radial-gradient(circle at 18% 0%, rgba(181,205,176,0.08), transparent 28%),
  radial-gradient(circle at 88% 100%, rgba(184,255,156,0.08), transparent 28%)
`;
const PARCHMENT_SHADOW = "inset 0 1px 0 rgba(181,205,176,0.12), inset 0 -18px 28px rgba(0,0,0,0.22), 0 18px 38px rgba(0,0,0,0.46), 0 0 0 1px rgba(184,255,156,0.08)";
const GOLD_GLOW = "0 0 16px rgba(184,255,156,0.32), 0 0 38px rgba(37,165,90,0.18)";
const GOLD_TEXT = "0 0 10px rgba(184,255,156,0.42), 0 0 24px rgba(37,165,90,0.22)";

// Wire up texture constants into dark theme after they are defined
THEMES.dark.sidebarImg = SIDEBAR_WOOD;
THEMES.dark.panelImg   = PANEL_WOOD;
THEMES.dark.beamImg    = BEAM_WOOD;
THEMES.dark.stoneImg   = STONE_MOSS;

THEMES.leather.sidebarImg = `
  linear-gradient(90deg, rgba(232,205,150,0.08), transparent 14%, transparent 86%, rgba(0,0,0,0.35)),
  repeating-linear-gradient(0deg, rgba(255,245,210,0.026) 0 1px, transparent 1px 54px),
  radial-gradient(circle at 18% 12%, rgba(201,161,78,0.12), transparent 26%),
  radial-gradient(circle at 82% 86%, rgba(120,62,28,0.26), transparent 34%),
  linear-gradient(180deg, rgba(78,44,22,0.92), rgba(35,20,12,0.96)),
  url(/textures/wood-dark.png)
`;
THEMES.leather.panelImg = `
  radial-gradient(circle at 16% 10%, rgba(232,205,150,0.14), transparent 24%),
  radial-gradient(circle at 90% 86%, rgba(126,78,42,0.22), transparent 30%),
  repeating-linear-gradient(90deg, rgba(255,245,210,0.020) 0 1px, transparent 1px 74px),
  repeating-linear-gradient(0deg, rgba(255,245,210,0.014) 0 1px, transparent 1px 48px),
  linear-gradient(180deg, rgba(55,33,19,0.95), rgba(28,16,10,0.98))
`;
THEMES.leather.beamImg = `
  linear-gradient(180deg, rgba(73,43,23,0.96), rgba(35,20,12,0.98)),
  radial-gradient(circle at 50% 0%, rgba(232,205,150,0.16), transparent 42%)
`;
THEMES.leather.stoneImg = `
  radial-gradient(circle at 28% 20%, rgba(201,161,78,0.12), transparent 28%),
  linear-gradient(180deg, rgba(53,31,18,0.94), rgba(28,16,10,0.98))
`;

const FOLDER_COLORS = [
  "#7F9F6A","#6BAF91","#B5CDB0","#4E6E47","#8DA38D",
  "#25A55A","#66DD8B","#80977C","#A5BBA4","#53614F",
];

const folderColor = (id, folders) => {
  const idx = folders.findIndex(f => f.id === id);
  return FOLDER_COLORS[idx % FOLDER_COLORS.length];
};

const fmtDate = ts => {
  if (!ts) return "";
  const d = new Date(ts);
  const days = (Date.now() - ts) / 86400000;
  if (days < 1) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (days < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
};

const fmtFull = ts => ts ? new Date(ts).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" }) : "";

// ── Constellation certainty states (fixed, no slider) ──
const CERTAINTY_META = {
  uncertain: { label: "uncertain", color: "#e06c5f" },
  leaning:   { label: "leaning",   color: "#e0a24c" },
  confident: { label: "confident", color: "#b9c94f" },
  settled:   { label: "settled",   color: "#5fc96a" },
};
const CERTAINTY_ORDER = ["uncertain", "leaning", "confident", "settled"];
// Current position = last history entry (settling appends, never overwrites).
const constCurrent = (node) => node?.history?.[node.history.length - 1] || null;

// ── Constellation map (visual language from the Rabbit Holes reference file):
// star canvas behind the graph, depth-scaled orbs with mouse parallax, threads
// re-anchored per frame, hover preview card. Node fill stays the certainty colour.
const CONST_STARS = { // [warm, cool] star tints per theme
  dark:    [[216, 240, 200], [180, 205, 160]],
  aero:    [[255, 255, 255], [150, 210, 250]],
  leather: [[240, 214, 150], [210, 170, 110]],
};
const constHash = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// Shared orb-field motion: star canvas, mouse parallax on nodes, threads
// re-anchored per frame, hover card that follows the cursor. Used by both
// ConstellationMap and FolderMap — pos entries are { x:%, y:%, d:depth },
// els.current = { node: {id: el}, line: [{el, a, b}] }.
function useOrbField(wrapRef, starRef, cardRef, els, pos, theme) {
  const mouse = useRef({ x: 0, y: 0 });
  const stars = useRef(null);
  useEffect(() => {
    const wrap = wrapRef.current, canvas = starRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    const [warm, cool] = CONST_STARS[theme] || CONST_STARS.dark;
    let w, h, raf;
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap.clientWidth; h = wrap.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!stars.current) stars.current = Array.from({ length: 120 }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: 0.4 + Math.random() * 1.1,
        vx: (Math.random() - 0.5) * 0.11, vy: (Math.random() - 0.5) * 0.07,
        tw: Math.random() > 0.7, ph: Math.random() * Math.PI * 2,
        per: 2200 + Math.random() * 1400,
        base: Math.random() > 0.5 ? 0.6 : 0.3,
        warm: Math.random() > 0.42,
        depth: 0.4 + Math.random() * 0.6,
      }));
    };
    size();
    const onResize = () => size();
    const onMove = e => {
      const r = wrap.getBoundingClientRect();
      mouse.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
      const card = cardRef.current;
      if (card) {
        card.style.left = `${Math.max(8, Math.min(e.clientX - r.left + 16, r.width - card.offsetWidth - 8))}px`;
        card.style.top = `${Math.max(8, Math.min(e.clientY - r.top + 14, r.height - card.offsetHeight - 8))}px`;
      }
    };
    const onLeave = () => { mouse.current = { x: 0, y: 0 }; };
    window.addEventListener("resize", onResize);
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    let last = performance.now();
    const cur = { x: 0, y: 0 };
    const loop = now => {
      const dt = Math.min(48, now - last); last = now;
      cur.x += (mouse.current.x - cur.x) * 0.08;
      cur.y += (mouse.current.y - cur.y) * 0.08;
      ctx.clearRect(0, 0, w, h);
      for (const s of stars.current) {
        s.x += s.vx; s.y += s.vy;
        if (s.x < -3) s.x = w + 3; if (s.x > w + 3) s.x = -3;
        if (s.y < -3) s.y = h + 3; if (s.y > h + 3) s.y = -3;
        let a = s.base;
        if (s.tw) { s.ph += (dt / s.per) * Math.PI * 2; a = 0.18 + 0.6 * (0.5 + 0.5 * Math.sin(s.ph)); }
        const [r, g, b] = s.warm ? warm : cool;
        ctx.beginPath();
        ctx.arc(s.x - cur.x * 10 * s.depth, s.y - cur.y * 7 * s.depth, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
        ctx.fill();
      }
      // parallax: closer (higher d) shifts more against the cursor
      const ox = d => -cur.x * 18 * d, oy = d => -cur.y * 13 * d;
      for (const id in els.current.node) {
        const el = els.current.node[id], p = pos[id];
        if (el && p) el.style.transform = `translate(${ox(p.d)}px, ${oy(p.d)}px)`;
      }
      for (const l of els.current.line) {
        if (!l) continue;
        const pa = pos[l.a], pb = pos[l.b];
        if (!l.el || !pa || !pb) continue;
        l.el.setAttribute("x1", (pa.x / 100) * w + ox(pa.d));
        l.el.setAttribute("y1", (pa.y / 100) * h + oy(pa.d));
        l.el.setAttribute("x2", (pb.x / 100) * w + ox(pb.d));
        l.el.setAttribute("y2", (pb.y / 100) * h + oy(pb.d));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
    };
  }, [wrapRef, starRef, cardRef, els, pos, theme]);
}

function ConstellationMap({ nodes, onOpen, theme }) {
  // module-level T is a stale dark shim (App shadows it locally) — derive here
  const Tt = THEMES[theme] ?? THEMES.dark;
  const wrapRef = useRef(null), starRef = useRef(null), cardRef = useRef(null);
  const els = useRef({ node: {}, line: [] });
  const lastHover = useRef(null);
  const [hover, setHover] = useState(null);
  if (hover) lastHover.current = hover; // keep content during fade-out

  const { pos, edges } = useMemo(() => {
    // ponytail: deterministic topic clustering, no physics — position carries
    // no ideological meaning, it's for browsability only. Depth is a hash of
    // the id: stable across renders, purely a parallax/scale cue.
    const groups = {};
    nodes.forEach(n => { const k = n.topic || "misc"; (groups[k] = groups[k] || []).push(n); });
    const keys = Object.keys(groups).sort();
    const pos = {};
    keys.forEach((k, gi) => {
      const ga = (gi / Math.max(keys.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const gr = keys.length > 1 ? 34 + (gi % 3) * 4 : 0;
      const cx = 50 + Math.cos(ga) * gr;
      const cy = 50 + Math.sin(ga) * gr * 0.82;
      groups[k].forEach((n, ni) => {
        const na = (ni / Math.max(groups[k].length, 1)) * Math.PI * 2;
        const nr = groups[k].length > 1 ? 4.5 + Math.min(groups[k].length, 6) * 0.6 : 0;
        pos[n.id] = {
          x: Math.min(96, Math.max(4, cx + Math.cos(na) * nr)),
          y: Math.min(95, Math.max(5, cy + Math.sin(na) * nr)),
          d: 0.35 + ((constHash(n.id) % 1000) / 1000) * 0.65, // 1 = closest
        };
      });
    });
    // Threads between nodes of the same topic: chain the ring, close it past 2.
    const edges = [];
    keys.forEach(k => {
      const g = groups[k];
      for (let i = 0; i < g.length - 1; i++) edges.push([g[i].id, g[i + 1].id]);
      if (g.length > 2) edges.push([g[g.length - 1].id, g[0].id]);
    });
    return { pos, edges };
  }, [nodes]);

  useOrbField(wrapRef, starRef, cardRef, els, pos, theme);

  const shown = hover || lastHover.current;
  const shownCur = shown ? constCurrent(shown) : null;
  const shownCm = shownCur ? CERTAINTY_META[shownCur.certainty] : null;

  return (
    <div ref={wrapRef} className="aero-map-panel" style={{ position:"relative", height:560, border:`1px solid ${Tt.borderSoft}`, borderRadius:12, overflow:"hidden", background:"radial-gradient(circle at 50% 45%, rgba(184,255,156,0.10), transparent 32%), linear-gradient(180deg, rgba(5,12,7,0.58), rgba(2,6,4,0.74))", boxShadow:"inset 0 0 60px rgba(0,0,0,0.55), 0 12px 30px rgba(0,0,0,0.35)" }}>
      <canvas ref={starRef} style={{ position:"absolute", inset:0, pointerEvents:"none" }}/>
      <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", pointerEvents:"none" }}>
        {edges.map(([a, b], i) => (
          <line key={`${a}-${b}`} ref={el => { els.current.line[i] = el ? { el, a, b } : null; }} className="const-link" x1={`${pos[a].x}%`} y1={`${pos[a].y}%`} x2={`${pos[b].x}%`} y2={`${pos[b].y}%`} style={{ animationDelay:`${-((i * 1.9) % 5.6).toFixed(2)}s`, opacity: 0.35 + 0.65 * Math.min(pos[a].d, pos[b].d) }}/>
        ))}
      </svg>
      {nodes.map((n, idx) => {
        const p = pos[n.id];
        const current = constCurrent(n);
        const cm = current ? CERTAINTY_META[current.certainty] : null;
        const size = (12 + Math.min(n.history?.length || 0, 6) * 3) * (0.7 + 0.6 * p.d);
        const glow = (6 + size / 2) * (0.6 + 0.8 * p.d);
        return (
          <div key={n.id} ref={el => { els.current.node[n.id] = el; }} style={{ position:"absolute", left:`${p.x}%`, top:`${p.y}%`, width:0, height:0, zIndex: 2 + Math.round(p.d * 10), willChange:"transform" }}>
            <button className="const-node" onClick={() => onOpen(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(null)} style={{ position:"absolute", left:0, top:0, transform:"translate(-50%, -50%)", width:size, height:size, borderRadius:"50%", padding:0, cursor:"pointer", background: cm ? cm.color : "rgba(181,205,176,0.25)", border:`1px solid ${cm ? cm.color : Tt.border}`, boxShadow: cm ? `0 0 ${glow.toFixed(1)}px ${cm.color}${p.d > 0.7 ? "88" : p.d > 0.5 ? "66" : "44"}` : "none", opacity: (current ? 0.95 : 0.5) * (0.5 + 0.5 * p.d), animation:`constDrift ${(8 + (idx % 5) * 1.3).toFixed(1)}s ease-in-out ${-((idx * 1.7) % 8).toFixed(1)}s infinite ${idx % 2 ? "reverse" : "normal"}, constThrob ${(4.4 + (idx % 4) * 0.8).toFixed(1)}s ease-in-out ${-((idx * 1.1) % 4.4).toFixed(1)}s infinite` }}/>
          </div>
        );
      })}
      <div className="const-fog" style={{ position:"absolute", inset:0, pointerEvents:"none", zIndex:14 }}/>
      <div className="const-ambient" style={{ position:"absolute", inset:0, pointerEvents:"none", zIndex:14 }}/>
      {nodes.length === 0 && <p style={{ position:"absolute", left:"50%", top:"50%", transform:"translate(-50%, -50%)", zIndex:15, fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:Tt.textLightMute }}>No stars yet. Ask a question.</p>}
      <div style={{ position:"absolute", left:14, bottom:12, zIndex:15, display:"flex", gap:12, alignItems:"center" }}>
        {CERTAINTY_ORDER.map(c => (
          <span key={c} style={{ display:"flex", alignItems:"center", gap:5, fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:Tt.textMute }}>
            <span style={{ width:8, height:8, borderRadius:"50%", background:CERTAINTY_META[c].color, display:"inline-block" }}/>{c}
          </span>
        ))}
      </div>
      <div ref={cardRef} className="const-hover-card" style={{ position:"absolute", left:20, top:20, zIndex:16, width:232, padding:"12px 14px", borderRadius:10, pointerEvents:"none", opacity: hover ? 1 : 0, transition:"opacity .18s ease" }}>
        {shown && <>
          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:9, letterSpacing:"0.22em", textTransform:"uppercase", color:Tt.textFaint, marginBottom:6 }}>{shown.topic || "misc"}</div>
          <div style={{ fontFamily:"'Newsreader',serif", fontSize:15, lineHeight:1.35, color:Tt.text, marginBottom:8 }}>{shown.question}</div>
          {shownCur && <p style={{ margin:"0 0 8px", fontFamily:"'Fraunces',serif", fontSize:12.5, lineHeight:1.5, color:Tt.textMute, display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{shownCur.position}</p>}
          <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:9.5, letterSpacing:"0.14em", textTransform:"uppercase", color: shownCm ? shownCm.color : Tt.textFaint }}>
            <span style={{ display:"inline-block", width:7, height:7, borderRadius:"50%", background: shownCm ? shownCm.color : "rgba(181,205,176,0.4)", marginRight:6, verticalAlign:"middle", boxShadow: shownCm ? `0 0 6px ${shownCm.color}` : "none" }}/>
            {shownCm ? shownCm.label : "unanswered"}
          </span>
        </>}
      </div>
    </div>
  );
}

// ── Folder orb map ──
// Replaces the folder rabbit-hole list: every rabbit hole in the folder is a
// large orb, its parked questions small gold orbs, referenced thoughts /
// transcripts the smallest tier, all clustered by the pre-converged force
// layout (src/folderMap.js). A question that spawned a child hole gets its
// own thread to that hole. Same visual language + motion as ConstellationMap.
const FOLDER_MAP_KIND = {
  hole:     { label: "Rabbit hole" },
  question: { label: "Parked question" },
  thought:  { label: "Captured thought" },
};

function FolderMap({ folderId, rabbitHoles, thoughts, onOpenHole, theme, highlightIds }) {
  const Tt = THEMES[theme] ?? THEMES.dark;
  const wrapRef = useRef(null), starRef = useRef(null), cardRef = useRef(null);
  const els = useRef({ node: {}, line: [] });
  const lastHover = useRef(null);
  const [hover, setHover] = useState(null);
  if (hover) lastHover.current = hover; // keep card content during fade-out

  const { nodes, edges, pos, adj, spawnedQ } = useMemo(() => {
    const { nodes, edges } = buildFolderGraph(folderId, rabbitHoles, thoughts);
    const unit = layoutGraph(nodes, edges, folderId);
    const adj = {};
    for (const e of edges) {
      (adj[e.a] = adj[e.a] || new Set()).add(e.b);
      (adj[e.b] = adj[e.b] || new Set()).add(e.a);
    }
    const spawnedQ = new Set(edges.filter(e => e.kind === "spawn").map(e => e.a));
    // % coords + parallax depth: holes nearest, satellites track their hole
    const pos = {};
    const depth = {};
    for (const n of nodes) if (n.kind === "hole") depth[n.id] = 0.72 + ((constHash(n.id) % 100) / 360);
    for (const n of nodes) {
      const d = n.kind === "hole" ? depth[n.id] : (depth[n.holeId] || 0.8) - 0.28;
      pos[n.id] = { x: unit[n.id].x * 100, y: unit[n.id].y * 100, d };
    }
    return { nodes, edges, pos, adj, spawnedQ };
  }, [folderId, rabbitHoles, thoughts]);

  useOrbField(wrapRef, starRef, cardRef, els, pos, theme);

  const near = hover ? new Set([hover.id, ...(adj[hover.id] || [])]) : null;
  const orbColor = { hole: Tt.mapHole, question: Tt.mapQuestion, thought: Tt.mapThought };
  const shown = hover || lastHover.current;

  return (
    <div ref={wrapRef} className="aero-map-panel" style={{ position:"relative", height:"min(66vh, 620px)", border:`1px solid ${Tt.borderSoft}`, borderRadius:12, overflow:"hidden", background:"radial-gradient(circle at 50% 45%, rgba(184,255,156,0.10), transparent 32%), linear-gradient(180deg, rgba(5,12,7,0.58), rgba(2,6,4,0.74))", boxShadow:"inset 0 0 60px rgba(0,0,0,0.55), 0 12px 30px rgba(0,0,0,0.35)" }}>
      <canvas ref={starRef} style={{ position:"absolute", inset:0, pointerEvents:"none" }}/>
      <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", pointerEvents:"none" }}>
        {edges.map((e, i) => {
          const lit = near && near.has(e.a) && near.has(e.b);
          const dim = near && !lit;
          return (
            <line key={`${e.a}-${e.b}`} ref={el => { els.current.line[i] = el ? { el, a: e.a, b: e.b } : null; }}
              x1={`${pos[e.a].x}%`} y1={`${pos[e.a].y}%`} x2={`${pos[e.b].x}%`} y2={`${pos[e.b].y}%`}
              stroke={Tt.mapEdge} strokeLinecap="round"
              strokeWidth={lit ? 2 : e.kind === "spawn" ? 1.5 : 1}
              strokeOpacity={lit ? 0.9 : dim ? 0.06 : e.kind === "spawn" ? 0.55 : 0.22}
              style={{ filter: lit ? `drop-shadow(0 0 5px ${Tt.mapEdge})` : "none", transition:"stroke-opacity .35s" }}/>
          );
        })}
      </svg>
      {nodes.map((n, idx) => {
        const p = pos[n.id];
        const c = orbColor[n.kind];
        const r = ORB_R[n.kind] * (0.78 + 0.35 * p.d);
        const dimmed = near && !near.has(n.id);
        const highlighted = highlightIds?.has(n.id);
        return (
          <div key={n.id} ref={el => { els.current.node[n.id] = el; }} style={{ position:"absolute", left:`${p.x}%`, top:`${p.y}%`, width:0, height:0, zIndex: 2 + Math.round(p.d * 10), willChange:"transform" }}>
            <button className="const-node"
              onClick={n.kind === "hole" ? () => onOpenHole(n.data) : undefined}
              onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(null)}
              style={{
                position:"absolute", left:0, top:0, transform:"translate(-50%, -50%)",
                width:r*2, height:r*2, borderRadius:"50%", padding:0,
                cursor: n.kind === "hole" ? "pointer" : "default",
                border: highlighted ? `2px solid ${Tt.gold}` : `1px solid ${c}`,
                background: n.kind === "hole"
                  ? `radial-gradient(circle at 38% 32%, ${c}F0 0%, ${c}66 44%, ${c}22 72%, transparent 100%)`
                  : `radial-gradient(circle at 40% 35%, ${c}, ${c}66 75%)`,
                boxShadow: highlighted
                  ? `0 0 ${(r * 1.6).toFixed(0)}px ${Tt.gold}AA, 0 0 ${(r * 0.9).toFixed(0)}px ${c}55, inset 0 0 ${(r * 0.6).toFixed(0)}px ${c}33`
                  : `0 0 ${(r * 0.9).toFixed(0)}px ${c}55, inset 0 0 ${(r * 0.6).toFixed(0)}px ${c}33`,
                opacity: dimmed ? 0.3 : n.kind === "question" && n.done && !spawnedQ.has(n.id) ? 0.6 : 1,
                filter: near && near.has(n.id) ? "brightness(1.3) saturate(1.15)" : dimmed ? "brightness(0.8)" : "none",
                transition:"opacity .35s, filter .35s",
                animation:`constDrift ${(8 + (idx % 5) * 1.3).toFixed(1)}s ease-in-out ${-((idx * 1.7) % 8).toFixed(1)}s infinite ${idx % 2 ? "reverse" : "normal"}, constThrob ${(4.4 + (idx % 4) * 0.8).toFixed(1)}s ease-in-out ${-((idx * 1.1) % 4.4).toFixed(1)}s infinite`,
              }}/>
            {n.kind === "hole" && (
              <div style={{ position:"absolute", left:0, top:r + 11, transform:"translateX(-50%)", whiteSpace:"nowrap", maxWidth:220, overflow:"hidden", textOverflow:"ellipsis", fontFamily:"'Newsreader',serif", fontSize:14, color:Tt.text, textShadow: theme === "aero" ? "0 1px 4px rgba(255,255,255,0.8)" : "0 1px 6px rgba(0,0,0,0.85)", pointerEvents:"none", opacity: dimmed ? 0.28 : 0.92, transition:"opacity .35s" }}>{n.title}</div>
            )}
          </div>
        );
      })}
      <div className="const-fog" style={{ position:"absolute", inset:0, pointerEvents:"none", zIndex:14 }}/>
      <div className="const-ambient" style={{ position:"absolute", inset:0, pointerEvents:"none", zIndex:14 }}/>
      {nodes.length === 0 && <p style={{ position:"absolute", left:"50%", top:"50%", transform:"translate(-50%, -50%)", zIndex:15, fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:Tt.textLightMute }}>No burrows in this folder yet.</p>}
      <div style={{ position:"absolute", left:14, bottom:12, zIndex:15, display:"flex", gap:14, alignItems:"center" }}>
        {Object.entries(FOLDER_MAP_KIND).map(([k, meta]) => (
          <span key={k} style={{ display:"flex", alignItems:"center", gap:5, fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:Tt.textMute }}>
            <span style={{ width: k === "hole" ? 10 : k === "question" ? 7 : 5, height: k === "hole" ? 10 : k === "question" ? 7 : 5, borderRadius:"50%", background:orbColor[k], boxShadow:`0 0 6px ${orbColor[k]}88`, display:"inline-block" }}/>{meta.label.toLowerCase()}
          </span>
        ))}
      </div>
      <div ref={cardRef} className="const-hover-card" style={{ position:"absolute", left:20, top:20, zIndex:16, width:248, padding:"12px 14px", borderRadius:10, pointerEvents:"none", opacity: hover ? 1 : 0, transition:"opacity .18s ease" }}>
        {shown && <>
          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:9, letterSpacing:"0.22em", textTransform:"uppercase", color:Tt.textFaint, marginBottom:6 }}>
            {FOLDER_MAP_KIND[shown.kind].label}{shown.kind === "question" && spawnedQ.has(shown.id) ? " · spawned a burrow" : ""}
          </div>
          <div style={{ fontFamily:"'Newsreader',serif", fontSize:15, lineHeight:1.35, color:Tt.text, marginBottom: shown.summary ? 8 : 0 }}>{shown.title}</div>
          {shown.summary && <p style={{ margin:0, fontFamily:"'Fraunces',serif", fontSize:12.5, lineHeight:1.5, color:Tt.textMute, display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{shown.summary}</p>}
          {shown.kind === "hole" && <div style={{ marginTop:8, fontFamily:"'JetBrains Mono',monospace", fontSize:9.5, letterSpacing:"0.12em", color:Tt.textFaint }}>click to fall in ↘</div>}
        </>}
      </div>
    </div>
  );
}

const FAVOURITES_TEMPLATE = [
  { category: "Taste", label: "Food" },
  { category: "Taste", label: "Drink" },
  { category: "Taste", label: "Cuisine" },
  { category: "Senses", label: "Colour" },
  { category: "Senses", label: "Smell" },
  { category: "Senses", label: "Sound" },
  { category: "Culture", label: "Film" },
  { category: "Culture", label: "Book" },
  { category: "Culture", label: "Album" },
  { category: "Culture", label: "Artist" },
  { category: "Culture", label: "TV Show" },
  { category: "Culture", label: "Song" },
  { category: "Place", label: "City" },
  { category: "Place", label: "Country" },
  { category: "Place", label: "Place I've been" },
  { category: "Place", label: "Place I want to go" },
  { category: "Self", label: "Season" },
  { category: "Self", label: "Time of day" },
  { category: "Self", label: "Way to spend a Sunday" },
  { category: "Self", label: "Thing I do when sad" },
];

// ── Starfield ──
function Starfield() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let raf;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const COUNT = 150;
    const stars = Array.from({ length: COUNT }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 0.5 + Math.random() * 1.0,
      // drift angle and speed, max 0.12px/frame
      vx: (Math.random() - 0.5) * 0.12,
      vy: (Math.random() - 0.5) * 0.08,
      // twinkle state
      twinkle: Math.random() > 0.72,
      twinklePhase: Math.random() * Math.PI * 2,
      twinklePeriod: 2000 + Math.random() * 1000, // ms
      baseAlpha: Math.random() > 0.5 ? 0.6 : 0.3,
      warm: Math.random() > 0.4, // warm off-white vs gold
    }));

    let lastTime = performance.now();
    const draw = (now) => {
      const dt = now - lastTime;
      lastTime = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const s of stars) {
        s.x += s.vx;
        s.y += s.vy;
        // wrap around edges
        if (s.x < -2) s.x = canvas.width + 2;
        if (s.x > canvas.width + 2) s.x = -2;
        if (s.y < -2) s.y = canvas.height + 2;
        if (s.y > canvas.height + 2) s.y = -2;

        let alpha = s.baseAlpha;
        if (s.twinkle) {
          s.twinklePhase += (dt / s.twinklePeriod) * Math.PI * 2;
          // pulse between 0.2 and 0.8
          alpha = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(s.twinklePhase));
        }

        const [r, g, b] = s.warm ? [255, 240, 200] : [200, 180, 140];
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} style={{ position:"fixed", inset:0, zIndex:2, pointerEvents:"none", mixBlendMode:"screen" }}/>;
}

// ── Candlelight atmosphere ──
const Grain = () => (
  <svg style={{ position:"fixed", inset:0, width:"100%", height:"100%", pointerEvents:"none", zIndex:0 }}>
    <radialGradient id="candleL" cx="6%" cy="84%" r="30%"><stop offset="0%" stopColor="rgba(37,165,90,0.12)"/><stop offset="35%" stopColor="rgba(127,159,106,0.05)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="candleR" cx="94%" cy="78%" r="26%"><stop offset="0%" stopColor="rgba(184,255,156,0.10)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="candleTop" cx="58%" cy="6%" r="34%"><stop offset="0%" stopColor="rgba(181,205,176,0.07)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="vig" cx="50%" cy="50%" r="68%"><stop offset="0%" stopColor="transparent"/><stop offset="68%" stopColor="rgba(3,8,5,0.34)"/><stop offset="100%" stopColor="rgba(1,4,2,0.9)"/></radialGradient>
    <filter id="softNoise">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="table" tableValues="0 0.055"/></feComponentTransfer>
    </filter>
    <rect width="100%" height="100%" fill="url(#candleL)"/>
    <rect width="100%" height="100%" fill="url(#candleR)"/>
    <rect width="100%" height="100%" fill="url(#candleTop)"/>
    <rect width="100%" height="100%" filter="url(#softNoise)" opacity="0.65"/>
    <rect width="100%" height="100%" fill="url(#vig)"/>
  </svg>
);

// ── Thought card ──
function ThoughtCard({ thought, onClick, isSelected, folders, index, isNew, themeTokens = T, theme = "dark", rabbitHole, onRabbitHoleClick }) {
  const folder = folders.find(f => f.id === thought.folder_id);
  const typeLabel = thought.type === "dialogue" ? "DIALOGUE" : thought.type === "source" ? "SOURCE" : thought.type === "transcript" ? "TRANSCRIPT" : "THOUGHT";

  const entryAnimation = isNew
    ? "brrwCardRise 550ms cubic-bezier(.2,.7,.2,1) both"
    : index !== undefined ? `brrwCardRise 550ms cubic-bezier(.2,.7,.2,1) ${index * 60}ms both` : undefined;

  return (
    <div onClick={onClick} className={`thought-card${isSelected ? " thought-card-selected" : ""}`} style={{
      position:"relative",
      padding: "22px 26px 24px",
      borderRadius: 6,
      cursor: "pointer",
      marginBottom: 0,
      transition: "transform 450ms cubic-bezier(.2,.7,.2,1), box-shadow 450ms ease, border-color 450ms ease, background 450ms ease",
      animation: entryAnimation,
    }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:13 }}>
        <div style={{ display:"flex", alignItems:"center", gap:9 }}>
          <span style={{ width:5, height:5, background:"#c9a84c", transform:"rotate(45deg)", display:"inline-block", opacity:0.75, boxShadow:"0 0 8px rgba(201,168,76,0.5)", flexShrink:0 }}/>
          <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"2.6px", color:themeTokens.textMute }}>{typeLabel}</span>
        </div>
        <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"1px", color:themeTokens.textMute }}>
          {fmtDate(thought.created_at)}
        </span>
      </div>
      {thought.title && (
        <div style={{ fontFamily:"'Newsreader',serif", fontSize:20, fontWeight:400, color:themeTokens.text, marginBottom:4, lineHeight:1.5 }}>
          {thought.title}
        </div>
      )}
      <div style={{ fontFamily:"'Newsreader',serif", fontSize:20, fontWeight:400, lineHeight:1.5, letterSpacing:"0.2px", color:themeTokens.text, display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden" }}>
        {thought.type === "transcript" ? (thought.processing ? "Analysing transcript…" : thought.summary || thought.content) : (thought.content || thought.source)}
      </div>
      {folder && (
        <div style={{ marginTop:8, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:themeTokens.textMute }}>
          {folder.name}
        </div>
      )}
      {rabbitHole && (
        <div
          onClick={e => { e.stopPropagation(); onRabbitHoleClick?.(); }}
          title={`Open rabbit hole: ${rabbitHole.title}`}
          className="rabbit-hole-chip"
          style={{
            display:"inline-flex", alignItems:"center", gap:5, marginTop:10,
            fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.04em",
            padding: theme === "leather" ? "3px 10px 4px" : "3px 10px",
            borderRadius: theme === "leather" ? "3px 3px 9px 9px" : 999,
            cursor:"pointer",
            background: themeTokens.navActiveBg,
            border:`1px solid ${themeTokens.navActiveBorder}`,
            color: themeTokens.navActiveText,
            backdropFilter: theme === "aero" ? "blur(8px) saturate(160%)" : undefined,
            boxShadow: theme === "leather" ? "inset 0 1px 0 rgba(255,252,240,0.4), 0 2px 5px rgba(0,0,0,0.35)" : theme === "aero" ? "inset 0 1px 0 rgba(255,255,255,0.75)" : "0 0 10px rgba(201,168,76,0.22)",
          }}
        >🐇 {rabbitHole.title}</div>
      )}
    </div>
  );
}

// ── Main App ──
export default function App() {
  // Data
  const [folders, setFolders] = useState([]);
  const [thoughts, setThoughts] = useState([]);
  const [favourites, setFavourites] = useState([]);
  const [rabbitHoles, setRabbitHoles] = useState([]);
  const [shelf, setShelf] = useState([]);
  const [constellation, setConstellation] = useState([]);

  // View state
  const [view, setView] = useState("inbox"); // inbox | folder | new | dialogue | constellation | favourites | analyse | rabbithole | shelf | library | journal
  const [activeFolder, setActiveFolder] = useState(null);
  const [selectedThought, setSelectedThought] = useState(null);
  const [rabbitHolePickerFor, setRabbitHolePickerFor] = useState(null);
  const [editingThought, setEditingThought] = useState(null); // { id, text }
  const [activeDialogue, setActiveDialogue] = useState(null);
  const [activeRabbitHole, setActiveRabbitHole] = useState(null);
  const [holeJournalLinkDate, setHoleJournalLinkDate] = useState(null); // date of journal entry this hole was spawned from, if any

  useEffect(() => {
    // No reset-to-null branch needed: the backlink only renders while
    // activeRabbitHole is set, and each new hole id re-fetches its own value.
    if (!activeRabbitHole) return;
    let cancelled = false;
    api.get(`/rabbit-holes/${activeRabbitHole.id}/journal-link`).then(({ date }) => {
      if (!cancelled) setHoleJournalLinkDate(date);
    });
    return () => { cancelled = true; };
  }, [activeRabbitHole?.id]);

  // Folder search chat — session-only (React state, never persisted)
  const [folderSearchOpen, setFolderSearchOpen] = useState(false);
  const [folderSearchMessages, setFolderSearchMessages] = useState([]); // [{ role, content }]
  const [folderSearchInput, setFolderSearchInput] = useState("");
  const [folderSearchLoading, setFolderSearchLoading] = useState(false);
  const [folderSearchHighlights, setFolderSearchHighlights] = useState(() => new Set()); // map node ids, accumulated across turns
  const folderSearchFolderRef = useRef(null); // folder the current chat session belongs to

  // Theme
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem(THEME_STORAGE_KEY) || "dark"; } catch { return "dark"; }
  });
  const T = THEMES[theme] ?? THEMES.dark;
  const setThemeAndPersist = (t) => { setTheme(t); try { localStorage.setItem(THEME_STORAGE_KEY, t); } catch { /* localStorage unavailable */ } };

  // Apply body background directly — CSS-in-JS body rules don't reliably restyle <body>
  useEffect(() => { document.body.style.background = T.bodyBg; }, [T.bodyBg]);

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [showQuickHole, setShowQuickHole] = useState(false);
  const [loading, setLoading] = useState(false);
  const [aiCallCount, setAiCallCount] = useState(readAiCallCount);
  const [aiProvider, setAiProvider] = useState(readAiProvider);
  const [aiFallbackNotice, setAiFallbackNotice] = useState("");
  const aiProviderLabel = aiProvider === "openrouter" ? "Free OpenRouter" : "Claude";
  const [openTranscriptOriginals, setOpenTranscriptOriginals] = useState({});

  // New thought form
  const [nodeType, setNodeType] = useState("thought");
  const [thoughtInput, setThoughtInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [sourceInput, setSourceInput] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [targetFolder, setTargetFolder] = useState(null);

  // Dialogue
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [dialogueMode, setDialogueMode] = useState("ai"); // ai | socratic
  const [socraticQuestions, setSocraticQuestions] = useState([]);
  const [editingStance, setEditingStance] = useState(false);
  const [stanceEdit, setStanceEdit] = useState("");
  const chatScrollRef = useRef(null);
  const chatInputRef = useRef(null);

  // Rabbit holes
  const [suggestedHoles, setSuggestedHoles] = useState([]);
  const [holesLoading, setHolesLoading] = useState(false);
  const [newHoleTitle, setNewHoleTitle] = useState("");
  const [newHoleDescription, setNewHoleDescription] = useState("");
  const [holeChat, setHoleChat] = useState("");
  const [holeChatLoading, setHoleChatLoading] = useState(false);
  const [holeMode, setHoleMode] = useState("chat");
  const [showArchivedHoles, setShowArchivedHoles] = useState(false);
  const [selectedHoleTranscriptId, setSelectedHoleTranscriptId] = useState(null);
  const [showAddHoleTranscript, setShowAddHoleTranscript] = useState(false);
  const [holeTranscriptTitle, setHoleTranscriptTitle] = useState("");
  const [holeTranscriptInput, setHoleTranscriptInput] = useState("");
  const [openHoleTranscriptOriginals, setOpenHoleTranscriptOriginals] = useState({});
  const [holeTranscriptLoading, setHoleTranscriptLoading] = useState(false);
  const [rabbitNoteInput, setRabbitNoteInput] = useState("");
  const [rabbitNotesCollapsed, setRabbitNotesCollapsed] = useState(true);
  const [rabbitNotesFilter, setRabbitNotesFilter] = useState("open");
  const [draggingRabbitNoteId, setDraggingRabbitNoteId] = useState(null);
  const holeChatRef = useRef(null);

  // Library
  const [libraryResults, setLibraryResults] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryLabel, setLibraryLabel] = useState("");
  const [librarySaved, setLibrarySaved] = useState(new Set());

  // Constellation
  const [activeConstNode, setActiveConstNode] = useState(null);
  const [constMode, setConstMode] = useState("list"); // list | map
  const [constSearch, setConstSearch] = useState("");
  const [constCertFilter, setConstCertFilter] = useState("all");
  const [constSort, setConstSort] = useState("recent");
  const [constQuestionLoading, setConstQuestionLoading] = useState(false);
  const [constChat, setConstChat] = useState("");
  const [constChatLoading, setConstChatLoading] = useState(false);
  const [constSettling, setConstSettling] = useState(false);
  const [constPosition, setConstPosition] = useState("");
  const [constCertainty, setConstCertainty] = useState("leaning");
  const [constHistoryOpen, setConstHistoryOpen] = useState(false);
  const constChatRef = useRef(null);

  // Shelf
  const [shelfSort, setShelfSort] = useState("newest");
  const [shelfForm, setShelfForm] = useState(null); // null | "add" | { ...item } (edit)
  const [shelfFormData, setShelfFormData] = useState({ title:"", note:"", source_url:"", status:"unexplored", tags:"", folder_id:"" });
  const [shelfHighlight, setShelfHighlight] = useState(null);
  const shelfCardRefs = useRef({});

  // Analysis
  const [analysis, setAnalysis] = useState(null);
  const [analysisSnapshots, setAnalysisSnapshots] = useState([]);
  const [activeAnalysisSection, setActiveAnalysisSection] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const incrementAiCallCount = useCallback(() => {
    setAiCallCount(prev => {
      const next = prev + 1;
      try {
        localStorage.setItem(AI_CALL_COUNT_KEY, String(next));
      } catch { /* localStorage unavailable */ }
      return next;
    });
  }, []);

  const handleAiError = useCallback((error) => {
    const message = error?.message || "";
    if (/JSON|array element|object property|Unexpected token|Unexpected end/i.test(message)) {
      return "The AI returned malformed JSON. I tried to repair it, but the response was still invalid. Please run Analyse Mind again.";
    }
    return message || "Couldn't reach the selected AI provider.";
  }, []);

  const setAiProviderAndPersist = useCallback((provider) => {
    const next = provider === "openrouter" ? "openrouter" : "claude";
    setAiProvider(next);
    setAiFallbackNotice("");
    try {
      localStorage.setItem(AI_PROVIDER_KEY, next);
    } catch { /* localStorage unavailable */ }
  }, []);

  const withAiProvider = useCallback((body = {}) => ({
    ...body,
    provider: aiProvider,
  }), [aiProvider]);

  const noteAiFallback = useCallback((result) => {
    if (result?.fallbackUsed) {
      setAiFallbackNotice(result.fallbackMessage || "Switched to Free OpenRouter fallback.");
    }
  }, []);

  const activeRabbitNotes = activeRabbitHole?.notes || [];
  const visibleRabbitNotes = activeRabbitNotes.filter(note => {
    if (rabbitNotesFilter === "done") return !!note.done;
    if (rabbitNotesFilter === "open") return !note.done;
    return true;
  });
  const doneRabbitNoteCount = activeRabbitNotes.filter(note => note.done).length;

  // Persists notes to the hole itself (server-backed) so they survive across sessions/devices.
  const updateActiveHoleNotes = async (nextNotes) => {
    if (!activeRabbitHole) return;
    const holeId = activeRabbitHole.id;
    setActiveRabbitHole(prev => prev ? { ...prev, notes: nextNotes } : prev);
    setRabbitHoles(prev => prev.map(h => h.id === holeId ? { ...h, notes: nextNotes } : h));
    await api.patch(`/rabbit-holes/${holeId}`, { notes: nextNotes });
  };

  const handleAddRabbitNote = () => {
    if (!activeRabbitHole || !rabbitNoteInput.trim()) return;
    const nextNote = {
      id: uid(),
      text: rabbitNoteInput.trim(),
      done: false,
      createdAt: Date.now(),
    };
    updateActiveHoleNotes([...activeRabbitNotes, nextNote]);
    setRabbitNoteInput("");
    setRabbitNotesCollapsed(false);
  };

  const handleToggleRabbitNote = (noteId) => {
    if (!activeRabbitHole) return;
    updateActiveHoleNotes(activeRabbitNotes.map(note =>
      note.id === noteId ? { ...note, done: !note.done } : note
    ));
  };

  const handleDeleteRabbitNote = (noteId) => {
    if (!activeRabbitHole) return;
    updateActiveHoleNotes(activeRabbitNotes.filter(note => note.id !== noteId));
  };

  const handleDropRabbitNote = (targetId) => {
    if (!activeRabbitHole || !draggingRabbitNoteId || draggingRabbitNoteId === targetId) {
      setDraggingRabbitNoteId(null);
      return;
    }
    const notes = [...activeRabbitNotes];
    const from = notes.findIndex(note => note.id === draggingRabbitNoteId);
    const to = notes.findIndex(note => note.id === targetId);
    if (from >= 0 && to >= 0) {
      const [moved] = notes.splice(from, 1);
      notes.splice(to, 0, moved);
      updateActiveHoleNotes(notes);
    }
    setDraggingRabbitNoteId(null);
  };

  // Spins a question off into its own rabbit hole without leaving the current chat.
  const handlePromoteNoteToHole = async (note) => {
    if (!activeRabbitHole) return;
    const id = uid();
    const title = note.text.length > 80 ? note.text.slice(0, 80) + "…" : note.text;
    await api.post("/rabbit-holes/save", { id, parent_id: activeRabbitHole.id, source_question_id: note.id, title, description: `Promoted question from "${activeRabbitHole.title}"` });
    await updateActiveHoleNotes(activeRabbitNotes.map(n => n.id === note.id ? { ...n, done: true } : n));
    loadAll();
  };

  // Parks a question on the Shelf for later, cross-topic, without breaking flow.
  const handlePromoteNoteToShelf = async (note) => {
    if (!activeRabbitHole) return;
    const id = uid();
    const title = note.text.length > 80 ? note.text.slice(0, 80) + "…" : note.text;
    await api.post("/shelf", { id, folder_id: activeRabbitHole.folder_id || null, title, note: `From rabbit hole: ${activeRabbitHole.title}`, status: "unexplored", tags: [] });
    await updateActiveHoleNotes(activeRabbitNotes.map(n => n.id === note.id ? { ...n, done: true } : n));
    loadAll();
  };

  const renderRabbitNotesRail = () => {
    if (view !== "rabbithole" || !activeRabbitHole) return null;

    if (rabbitNotesCollapsed) {
      return (
        <button className="aero-glass-button" onClick={() => setRabbitNotesCollapsed(false)} style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:8, padding:"5px 11px", borderRadius:8, border:`1px solid ${T.border}`, background:"rgba(184,255,156,0.07)", color:T.textLight, boxShadow:"0 0 14px rgba(184,255,156,0.08)", fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.10em", textTransform:"uppercase", cursor:"pointer" }}>
          <span style={{ color:T.glow }}>✦</span>
          <span>Questions</span>
          <span style={{ color:T.textFaint }}>{activeRabbitNotes.length}</span>
        </button>
      );
    }

    return (
      <section className="aero-glass-card" style={{ flex:"1 0 100%", marginTop:8, display:"grid", gridTemplateColumns: isMobile ? "1fr" : "260px 1fr", gap:10, padding:10, borderRadius:12, border:`1px solid ${T.borderSoft}`, background:"linear-gradient(135deg, rgba(13,25,16,0.72), rgba(4,10,6,0.86))", boxShadow:"inset 0 1px 0 rgba(239,246,220,0.06), 0 10px 24px rgba(0,0,0,0.28)", backdropFilter:"blur(14px)" }}>
        <div style={{ minWidth:0 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, marginBottom:8 }}>
            <div>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.moss, letterSpacing:"0.18em", textTransform:"uppercase" }}>✦ Questions</div>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:9, color:T.textFaint, marginTop:3 }}>{activeRabbitNotes.length} total · {doneRabbitNoteCount} done</div>
            </div>
            <button onClick={() => setRabbitNotesCollapsed(true)} title="Collapse questions" style={{ width:28, height:28, borderRadius:8, display:"grid", placeItems:"center", color:T.glow, border:`1px solid ${T.moss}55`, background:"rgba(184,255,156,0.08)", cursor:"pointer" }}>×</button>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"1fr 38px", gap:7 }}>
            <textarea value={rabbitNoteInput} onChange={e => setRabbitNoteInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleAddRabbitNote(); }} placeholder="Add a question… ⌘↵" rows={2} style={{ resize:"none", minHeight:42, borderRadius:8, border:`1px solid ${rabbitNoteInput ? T.moss+"88" : T.border}`, background:"rgba(226,237,206,0.10)", color:T.textLight, padding:"8px 9px", fontFamily:"'Fraunces',serif", fontSize:13, lineHeight:1.35, outline:"none" }}/>
            <button onClick={handleAddRabbitNote} disabled={!rabbitNoteInput.trim()} style={{ borderRadius:8, border:`1px solid ${rabbitNoteInput.trim() ? T.moss : T.border}`, background: rabbitNoteInput.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : "rgba(226,237,206,0.08)", color:T.textLight, fontFamily:"'JetBrains Mono',monospace", fontSize:18, cursor:rabbitNoteInput.trim() ? "pointer" : "default", opacity:rabbitNoteInput.trim() ? 1 : 0.5 }}>+</button>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:5, marginTop:8 }}>
            {[
              ["open", "Open"],
              ["all", "All"],
              ["done", "Done"],
            ].map(([id, label]) => (
              <button key={id} onClick={() => setRabbitNotesFilter(id)} style={{ borderRadius:7, padding:"5px 0", border:`1px solid ${rabbitNotesFilter === id ? T.moss+"88" : T.borderSoft}`, background:rabbitNotesFilter === id ? "rgba(184,255,156,0.12)" : "rgba(226,237,206,0.05)", color:rabbitNotesFilter === id ? T.textLight : T.textMute, fontFamily:"'JetBrains Mono',monospace", fontSize:9, letterSpacing:"0.08em", cursor:"pointer" }}>{label}</button>
            ))}
          </div>
        </div>

        <div style={{ minWidth:0, maxHeight:150, overflowY:"auto", paddingRight:2 }}>
          {visibleRabbitNotes.length === 0 ? (
            <div style={{ minHeight:88, display:"grid", placeItems:"center", borderRadius:10, border:`1px dashed ${T.border}`, background:"rgba(0,0,0,0.14)", textAlign:"center" }}>
              <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:13, lineHeight:1.45, color:T.textMute }}>{activeRabbitNotes.length ? "Nothing in this filter." : "Stack the questions you want to chase next."}</p>
            </div>
          ) : visibleRabbitNotes.map((note, index) => (
            <div key={note.id} draggable onDragStart={() => setDraggingRabbitNoteId(note.id)} onDragOver={e => e.preventDefault()} onDrop={() => handleDropRabbitNote(note.id)} onDragEnd={() => setDraggingRabbitNoteId(null)} style={{ display:"grid", gridTemplateColumns:"18px 1fr auto", gap:7, alignItems:"start", marginBottom:6, padding:"8px 8px", borderRadius:9, border:`1px solid ${draggingRabbitNoteId === note.id ? T.glow : T.borderSoft}`, background:note.done ? "rgba(127,159,106,0.07)" : "linear-gradient(135deg, rgba(226,237,206,0.13), rgba(127,159,106,0.08))", boxShadow:"inset 0 1px 0 rgba(255,255,255,0.06)", opacity:draggingRabbitNoteId === note.id ? 0.55 : 1, cursor:"grab" }}>
              <button onClick={() => handleToggleRabbitNote(note.id)} title={note.done ? "Mark open" : "Mark done"} style={{ width:16, height:16, marginTop:3, borderRadius:4, border:`1px solid ${note.done ? T.glow : T.border}`, background:note.done ? "rgba(184,255,156,0.22)" : "rgba(0,0,0,0.16)", color:T.glow, display:"grid", placeItems:"center", fontSize:11, cursor:"pointer", padding:0 }}>{note.done ? "✓" : ""}</button>
              <div>
                <p style={{ fontFamily:"'Fraunces',serif", fontSize:13, lineHeight:1.38, color:note.done ? T.textFaint : T.textLight, textDecoration:note.done ? "line-through" : "none", whiteSpace:"pre-wrap", overflowWrap:"anywhere" }}>{note.text}</p>
                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:8, color:T.textFaint, letterSpacing:"0.08em", marginTop:4 }}>drag · {index + 1}</div>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:4, alignItems:"center" }}>
                <button onClick={() => handlePromoteNoteToHole(note)} title="Spin off into a new rabbit hole" style={{ background:"transparent", border:"none", color:T.moss, fontSize:13, lineHeight:1, cursor:"pointer", padding:0 }}>🐇</button>
                <button onClick={() => handlePromoteNoteToShelf(note)} title="Park on the Shelf for later" style={{ background:"transparent", border:"none", color:T.gold, fontSize:13, lineHeight:1, cursor:"pointer", padding:0 }}>📚</button>
                <button onClick={() => handleDeleteRabbitNote(note.id)} title="Delete question" style={{ background:"transparent", border:"none", color:T.danger, fontSize:16, lineHeight:1, cursor:"pointer", padding:0 }}>×</button>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };


  // Favourites editing  
  const [favEdits, setFavEdits] = useState({});

  // Mobile
  const isMobile = window.innerWidth < 768;

  // ── Load all data ──
  const loadAll = useCallback(async () => {
    const [f, t, fav, rh, sh, cs, an] = await Promise.all([
      api.get("/folders"),
      api.get("/thoughts"),
      api.get("/favourites"),
      api.get("/rabbit-holes"),
      api.get("/shelf"),
      api.get("/constellation"),
      api.get("/analyse").catch(() => []),
    ]);
    setFolders(Array.isArray(f) ? f : []);
    setThoughts(Array.isArray(t) ? t : []);
    setFavourites(Array.isArray(fav) ? fav : []);
    setRabbitHoles(Array.isArray(rh) ? rh : []);
    setShelf(Array.isArray(sh) ? sh : []);
    setConstellation(Array.isArray(cs) ? cs : []);
    setAnalysisSnapshots(Array.isArray(an) ? an : []);
    setAnalysis(current => current || (Array.isArray(an) && an.length ? an[0] : null));
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (view === "inbox") { inboxFirstLoad.current = true; }
  }, [view]);

  useEffect(() => {
    if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [activeDialogue?.messages, chatLoading]);

  useEffect(() => {
    if (holeChatRef.current) holeChatRef.current.scrollTop = holeChatRef.current.scrollHeight;
  }, [activeRabbitHole?.messages, holeChatLoading]);

  useEffect(() => {
    if (constChatRef.current) constChatRef.current.scrollTop = constChatRef.current.scrollHeight;
  }, [activeConstNode?.messages, constChatLoading]);

  // ── Derived data ──
  const inboxThoughts = thoughts.filter(t => !t.folder_id);
  const folderThoughts = (folderId) => thoughts.filter(t => t.folder_id === folderId);
  const folderRabbitHoles = (folderId) => rabbitHoles.filter(h => h.folder_id === folderId);
  const folderShelfItems = (folderId) => shelf.filter(item => item.folder_id === folderId);
  const folderItemCount = (folderId) => folderThoughts(folderId).length + folderRabbitHoles(folderId).length + folderShelfItems(folderId).length;
  const allThoughts = thoughts;

  const constellationContext = () => {
    return constellation.slice(0, 15).map(n => {
      const last = constCurrent(n);
      return last ? `${n.question}: ${last.position} (${last.certainty})` : null;
    }).filter(Boolean).join("\n");
  };

  // ── Folders ──
  const handleAddFolder = async () => {
    const name = newFolderInput.trim();
    if (!name) return;
    const id = uid();
    await api.post("/folders", { id, name });
    setNewFolderInput(""); setShowNewFolder(false);
    loadAll();
  };

  const handleDeleteFolder = async (id) => {
    if (!confirm("Delete this folder? Its thoughts, rabbit holes, and shelf items will move out of the folder.")) return;
    await api.delete(`/folders/${id}`);
    loadAll();
  };

  // ── Thoughts ──
  const handleAddThought = async () => {
    if (nodeType === "thought" && !thoughtInput.trim()) return;
    if (nodeType === "source" && !sourceInput.trim()) return;
    if (nodeType === "dialogue" && !thoughtInput.trim() && !titleInput.trim()) return;
    if (nodeType === "transcript" && !thoughtInput.trim()) return;

    const id = uid();
    const tags = tagInput.split(",").map(t => t.trim()).filter(Boolean);

    if (nodeType === "thought") {
      await api.post("/thoughts", { id, folder_id: targetFolder || null, type: "thought", content: thoughtInput.trim(), source: sourceInput.trim() || null, tags });
    } else if (nodeType === "source") {
      await api.post("/thoughts", { id, folder_id: targetFolder || null, type: "source", title: titleInput.trim() || sourceInput.trim(), source: sourceInput.trim(), tags });
    } else if (nodeType === "dialogue") {
      const title = titleInput.trim() || thoughtInput.trim().split(/\s+/).slice(0, 6).join(" ") + "…";
      await api.post("/thoughts", { id, folder_id: targetFolder || null, type: "dialogue", title, content: thoughtInput.trim(), tags });
      const thought = { id, folder_id: targetFolder || null, type: "dialogue", title, content: thoughtInput.trim(), tags, messages: [], stance: null, created_at: Date.now() };
      setActiveDialogue(thought);
      setView("dialogue");
      if (thoughtInput.trim()) await sendDialogueMessage(thought, thoughtInput.trim());
      loadAll();
      setThoughtInput(""); setTitleInput(""); setSourceInput(""); setTagInput("");
      return;
    } else if (nodeType === "transcript") {
      const transcript = thoughtInput.trim();
      const title = titleInput.trim() || transcript.split(/\s+/).slice(0, 8).join(" ") + "…";
      const thought = { id, folder_id: targetFolder || null, type: "transcript", title, content: transcript, tags, summary: "", keyClaims: [], connections: [], followUpQuestions: [], processing: true, processingError: false, created_at: Date.now() };
      await api.post("/thoughts", thought);
      setThoughts(prev => [thought, ...prev]);
      analyseTranscript(thought);
    }

    setThoughtInput(""); setTitleInput(""); setSourceInput(""); setTagInput("");
    loadAll();
    if (isMobile) setView(targetFolder ? "folder" : "inbox");
    else setView(targetFolder ? "folder" : "inbox");
  };


  const transcriptExistingThoughts = (excludeId = null) => allThoughts
    .filter(t => t.id !== excludeId && t.type !== "transcript")
    .slice(0, 30)
    .map(t => ({ title: t.title, content: t.content, source: t.source, type: t.type }));

  const analyseTranscript = async (thought) => {
    incrementAiCallCount();
    try {
      const result = await api.post("/transcript/analyse", withAiProvider({
        transcript: thought.content,
        existingThoughts: transcriptExistingThoughts(thought.id),
      }));
      noteAiFallback(result);
      await api.patch(`/thoughts/${thought.id}`, { ...result, processing: 0, processingError: 0 });
      setThoughts(prev => prev.map(t => t.id === thought.id ? { ...t, ...result, processing: false, processingError: false } : t));
      setSelectedThought(prev => prev?.id === thought.id ? { ...prev, ...result, processing: false, processingError: false } : prev);
      loadAll();
    } catch (error) {
      await api.patch(`/thoughts/${thought.id}`, { processing: 0, processingError: 1 });
      setThoughts(prev => prev.map(t => t.id === thought.id ? { ...t, processing: false, processingError: true } : t));
      setSelectedThought(prev => prev?.id === thought.id ? { ...prev, processing: false, processingError: true } : prev);
      alert(handleAiError(error));
    }
  };

  const renderTranscriptDetails = (t) => {
    const section = (label, body) => (
      <div style={{ borderLeft:`3px solid ${T.gold}`, paddingLeft:12, marginBottom:12 }}>
        <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, letterSpacing:"0.14em", marginBottom:5 }}>{label}</div>
        {body}
      </div>
    );
    return (
      <div>
        {t.processing && section("PROCESSING", <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontStyle:"italic", color:T.textMute }}>Analysing transcript…</p>)}
        {t.processingError && section("PROCESSING ERROR", <button onClick={() => analyseTranscript({ ...t, processing: true, processingError: false })} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.gold, background:"transparent", border:`1px solid ${T.gold}70`, borderRadius:4, padding:"5px 10px" }}>↻ Re-analyse</button>)}
        {t.summary && section("SUMMARY", <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text }}>{t.summary}</p>)}
        {t.keyClaims?.length > 0 && section("KEY CLAIMS", <ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text }}>{t.keyClaims.map((item, i) => <li key={i}>{item}</li>)}</ul>)}
        {t.connections?.length > 0 && section("CONNECTIONS", <ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text }}>{t.connections.map((item, i) => <li key={i}>{item}</li>)}</ul>)}
        {t.followUpQuestions?.length > 0 && section("FOLLOW-UP QUESTIONS", <ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text }}>{t.followUpQuestions.map((item, i) => <li key={i}>{item}</li>)}</ul>)}
        <button onClick={() => setOpenTranscriptOriginals(prev => ({ ...prev, [t.id]: !prev[t.id] }))} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 10px", marginBottom:8 }}>
          {openTranscriptOriginals[t.id] ? "Hide original transcript" : "Show original transcript"}
        </button>
        {openTranscriptOriginals[t.id] && (
          <pre style={{ whiteSpace:"pre-wrap", maxHeight:260, overflowY:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:12, lineHeight:1.55, color:T.textMute, background:"rgba(25,34,24,0.14)", border:`1px solid ${T.border}`, borderRadius:6, padding:10 }}>{t.content}</pre>
        )}
      </div>
    );
  };

  const handleSaveThoughtEdit = async () => {
    if (!editingThought) return;
    await api.patch(`/thoughts/${editingThought.id}`, { content: editingThought.text });
    setThoughts(prev => prev.map(t => t.id === editingThought.id ? { ...t, content: editingThought.text } : t));
    setSelectedThought(prev => prev?.id === editingThought.id ? { ...prev, content: editingThought.text } : prev);
    setEditingThought(null);
  };

  const handleDeleteThought = async (id) => {
    if (!confirm("Delete this?")) return;
    await api.delete(`/thoughts/${id}`);
    if (selectedThought?.id === id) setSelectedThought(null);
    if (activeDialogue?.id === id) { setActiveDialogue(null); setView("inbox"); }
    loadAll();
  };

  const handleMoveToFolder = async (thoughtId, folderId) => {
    await api.patch(`/thoughts/${thoughtId}`, { folder_id: folderId || null });
    setThoughts(prev => prev.map(t => t.id === thoughtId ? { ...t, folder_id: folderId || null } : t));
    setSelectedThought(prev => prev?.id === thoughtId ? { ...prev, folder_id: folderId || null } : prev);
    loadAll();
  };

  const handleMoveRabbitHoleToFolder = async (holeId, folderId) => {
    await api.patch(`/rabbit-holes/${holeId}`, { folder_id: folderId || null });
    setRabbitHoles(prev => prev.map(h => h.id === holeId ? { ...h, folder_id: folderId || null } : h));
    setActiveRabbitHole(prev => prev?.id === holeId ? { ...prev, folder_id: folderId || null } : prev);
    loadAll();
  };

  const handleMoveShelfItemToFolder = async (item, folderId) => {
    const nextFolderId = folderId || null;
    await api.put(`/shelf/${item.id}`, {
      title: item.title,
      note: item.note || "",
      source_url: item.source_url || "",
      status: item.status,
      tags: item.tags || [],
      folder_id: nextFolderId,
    });
    setShelf(prev => prev.map(s => s.id === item.id ? { ...s, folder_id: nextFolderId } : s));
    loadAll();
  };

  // ── Dialogue ──
  const sendDialogueMessage = async (dialogue, text) => {
    const userMsg = { role: "user", content: text, ts: Date.now() };
    const updated = { ...dialogue, messages: [...(dialogue.messages || []), userMsg] };
    setActiveDialogue(updated);
    await api.patch(`/thoughts/${dialogue.id}`, { messages: updated.messages });
    setChatLoading(true);

    try {
      const assistantMsg = { role: "assistant", content: "", ts: Date.now() };
      const streaming = { ...updated, messages: [...updated.messages, assistantMsg] };
      setActiveDialogue(streaming);
      let gotFirstToken = false;
      incrementAiCallCount();
      const reply = await streamPost(
        "/dialogue",
        {
          messages: updated.messages.map(m => ({ role: m.role, content: m.content })),
          worldviewContext: constellationContext(),
          provider: aiProvider,
        },
        (_, fullText, event) => {
          noteAiFallback(event);
          if (!gotFirstToken) {
            gotFirstToken = true;
            setChatLoading(false);
          }
          setActiveDialogue(prev => prev ? {
            ...prev,
            messages: prev.messages.map((m, i) => i === prev.messages.length - 1 ? { ...m, content: fullText } : m)
          } : prev);
        }
      );
      const final = { ...updated, messages: [...updated.messages, { ...assistantMsg, content: reply }] };
      setActiveDialogue(final);
      await api.patch(`/thoughts/${dialogue.id}`, { messages: final.messages });
    } catch (error) {
      const message = handleAiError(error);
      const final = { ...updated, messages: [...updated.messages, { role: "assistant", content: message, ts: Date.now() }] };
      setActiveDialogue(final);
      await api.patch(`/thoughts/${dialogue.id}`, { messages: final.messages });
    }
    setChatLoading(false);
  };

  const handleSendChat = async () => {
    if (!chatInput.trim() || !activeDialogue || chatLoading) return;
    const text = chatInput.trim();
    setChatInput("");
    await sendDialogueMessage(activeDialogue, text);
  };

  const handleGetSocratic = async (force = false) => {
    if (!activeDialogue) return;
    if (!force && socraticQuestions.length > 0) return;
    setChatLoading(true);
    const wvAnswers = {};
    constellation.forEach(n => {
      const last = constCurrent(n);
      if (last) wvAnswers[n.question] = last.position;
    });
    incrementAiCallCount();
    try {
      const result = await api.post("/socratic", withAiProvider({
        thought: activeDialogue.content || activeDialogue.title,
        worldviewAnswers: wvAnswers,
      }));
      noteAiFallback(result);
      const { questions } = result;
      setSocraticQuestions(questions || []);
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setChatLoading(false);
    }
  };

  const handleCrystallize = async () => {
    if (!activeDialogue || activeDialogue.messages?.length < 2) return;
    setChatLoading(true);
    incrementAiCallCount();
    try {
      const result = await api.post("/crystallize", withAiProvider({
        messages: activeDialogue.messages.map(m => ({ role: m.role, content: m.content })),
      }));
      noteAiFallback(result);
      const { text } = result;
      const updated = { ...activeDialogue, stance: text };
      setActiveDialogue(updated);
      await api.patch(`/thoughts/${activeDialogue.id}`, { stance: text });
      setStanceEdit(text);
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setChatLoading(false);
    }
  };

  const handleSaveStance = async () => {
    if (!stanceEdit.trim() || !activeDialogue) return;
    const updated = { ...activeDialogue, stance: stanceEdit.trim() };
    setActiveDialogue(updated);
    await api.patch(`/thoughts/${activeDialogue.id}`, { stance: stanceEdit.trim() });
    setEditingStance(false);
    loadAll();
  };

  // ── Rabbit Holes ──
  const handleSuggestHoles = async () => {
    const thoughtSeeds = allThoughts.filter(t => t.type === "thought" && (t.content || t.title)?.trim()).slice(0, 30);
    if (thoughtSeeds.length === 0) {
      setSuggestedHoles([]);
      return;
    }
    setHolesLoading(true);
    incrementAiCallCount();
    try {
      const result = await api.post("/rabbit-holes", withAiProvider({
        thoughts: thoughtSeeds,
        existingHoles: rabbitHoles,
      }));
      noteAiFallback(result);
      const { holes } = result;
      setSuggestedHoles(holes || []);
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setHolesLoading(false);
    }
  };

  const handleSaveHole = async (hole) => {
    const id = uid();
    await api.post("/rabbit-holes/save", { id, folder_id: activeFolder?.id || null, title: hole.title, description: hole.description });
    loadAll();
  };

  const handleStartCustomHole = async () => {
    const title = newHoleTitle.trim();
    if (!title) return;
    const description = newHoleDescription.trim() || "A self-chosen rabbit hole to explore from scratch.";
    const id = uid();
    await api.post("/rabbit-holes/save", { id, folder_id: activeFolder?.id || null, title, description });
    const hole = { id, folder_id: activeFolder?.id || null, title, description, messages: [], transcripts: [], notes: [] };
    setNewHoleTitle("");
    setNewHoleDescription("");
    setActiveRabbitHole(hole);
    setRabbitNotesCollapsed(true);
    setView("rabbithole");
    loadAll();
  };

  const handleToggleArchiveHole = async (hole) => {
    const nextArchived = hole.archived ? 0 : 1;
    setRabbitHoles(prev => prev.map(h => h.id === hole.id ? { ...h, archived: nextArchived } : h));
    setActiveRabbitHole(prev => prev?.id === hole.id ? { ...prev, archived: nextArchived } : prev);
    await api.patch(`/rabbit-holes/${hole.id}`, { archived: nextArchived });
  };

  const handleOpenHole = async (hole) => {
    // One-time migration: this hole's questions used to live only in localStorage.
    let notes = hole.notes || [];
    if (!notes.length) {
      const legacy = readRabbitNotes();
      if (legacy[hole.id]?.length) {
        notes = legacy[hole.id];
        await api.patch(`/rabbit-holes/${hole.id}`, { notes });
        setRabbitHoles(prev => prev.map(h => h.id === hole.id ? { ...h, notes } : h));
        delete legacy[hole.id];
        try { localStorage.setItem(RABBIT_NOTES_KEY, JSON.stringify(legacy)); } catch { /* localStorage unavailable */ }
      }
    }
    setActiveRabbitHole({ ...hole, transcripts: hole.transcripts || [], notes });
    setRabbitNotesCollapsed(notes.length === 0);
    setHoleMode("chat");
    setSelectedHoleTranscriptId(null);
    setActiveFolder(null);
    setView("rabbithole");
  };

  const handleAddHoleTranscript = async () => {
    if (!activeRabbitHole || !holeTranscriptInput.trim() || holeTranscriptLoading) return;
    const id = uid();
    const content = holeTranscriptInput.trim();
    const title = holeTranscriptTitle.trim() || content.split(/\s+/).slice(0, 8).join(" ") + "…";
    const pending = { id, title, content, briefDescription: "", summary: "", keyFindings: [], keyClaims: [], connections: [], createdAt: Date.now(), processing: true, processingError: false };
    setHoleTranscriptTitle("");
    setHoleTranscriptInput("");
    setShowAddHoleTranscript(false);
    setSelectedHoleTranscriptId(id);
    setHoleTranscriptLoading(true);
    setActiveRabbitHole(prev => prev ? { ...prev, transcripts: [...(prev.transcripts || []), pending] } : prev);
    incrementAiCallCount();
    try {
      const result = await api.post(`/rabbit-holes/${activeRabbitHole.id}/transcripts`, withAiProvider({ id, title, content }));
      noteAiFallback(result);
      const { transcript } = result;
      setActiveRabbitHole(prev => prev ? { ...prev, transcripts: (prev.transcripts || []).map(t => t.id === id ? transcript : t) } : prev);
      setRabbitHoles(prev => prev.map(h => h.id === activeRabbitHole.id ? { ...h, transcripts: (h.transcripts || []).filter(t => t.id !== id).concat(transcript) } : h));
    } catch (error) {
      const failed = { ...pending, processing: false, processingError: true };
      setActiveRabbitHole(prev => prev ? { ...prev, transcripts: (prev.transcripts || []).map(t => t.id === id ? failed : t) } : prev);
      alert(handleAiError(error));
    } finally {
      setHoleTranscriptLoading(false);
      loadAll();
    }
  };

  const renderHoleTranscriptMap = () => {
    if (!activeRabbitHole) return null;
    const transcripts = activeRabbitHole.transcripts || [];
    const selected = transcripts.find(t => t.id === selectedHoleTranscriptId) || transcripts[0];
    const selectedFindings = selected ? ((selected.keyFindings?.length ? selected.keyFindings : selected.keyClaims) || []) : [];
    const selectedDescription = selected?.briefDescription || selected?.summary;
    const center = { x: 50, y: 44 };
    const nodePosition = (i, count) => {
      const angle = (-90 + (360 / Math.max(count, 1)) * i) * Math.PI / 180;
      return { x: center.x + Math.cos(angle) * 32, y: center.y + Math.sin(angle) * 27 };
    };
    return (
      <div style={{ flex:1, overflowY:"auto", padding:"20px 24px" }}>
        <div style={{ maxWidth:820, margin:"0 auto" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, letterSpacing:"0.16em", textTransform:"uppercase" }}>Transcript map</div>
            <button className="btn-primary" onClick={() => setShowAddHoleTranscript(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 12px" }}>+ Add transcript</button>
          </div>

          {showAddHoleTranscript && (
            <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.gold}`, borderRadius:8, padding:"14px 16px", marginBottom:18 }}>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:6 }}>TITLE</div>
              <input value={holeTranscriptTitle} onChange={e => setHoleTranscriptTitle(e.target.value)} placeholder="Optional transcript title…" style={{ width:"100%", background:"transparent", border:"none", fontSize:20, color:T.text, marginBottom:12 }}/>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:6 }}>PASTE TRANSCRIPT</div>
              <textarea value={holeTranscriptInput} onChange={e => setHoleTranscriptInput(e.target.value)} placeholder="Paste transcript for this rabbit hole…" rows={10} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.55 }}/>
              {holeTranscriptInput.length > 15000 && <p style={{ marginTop:8, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold }}>Long transcript — will be split into two passes before synthesis.</p>}
              <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:10 }}>
                <button onClick={() => setShowAddHoleTranscript(false)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 12px" }}>cancel</button>
                <button className="btn-primary" onClick={handleAddHoleTranscript} disabled={!holeTranscriptInput.trim() || holeTranscriptLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:holeTranscriptInput.trim()&&!holeTranscriptLoading ? `linear-gradient(135deg, ${T.mossDark}, ${T.purpleHi})` : T.disabled, border:"none", borderRadius:5, padding:"7px 12px" }}>{holeTranscriptLoading ? "Analysing…" : "Analyse"}</button>
              </div>
            </div>
          )}

          <div className="aero-map-panel" style={{ position:"relative", height:360, border:`1px solid ${T.borderSoft}`, borderRadius:12, overflow:"hidden", background:"radial-gradient(circle at 50% 45%, rgba(184,255,156,0.16), transparent 28%), linear-gradient(180deg, rgba(5,12,7,0.58), rgba(2,6,4,0.74))", boxShadow:"inset 0 0 60px rgba(0,0,0,0.55), 0 12px 30px rgba(0,0,0,0.35)", marginBottom:16 }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position:"absolute", inset:0, width:"100%", height:"100%", opacity:0.72 }}>
              {transcripts.map((t, i) => {
                const p = nodePosition(i, transcripts.length);
                return <path key={t.id} className="map-thread" d={`M ${center.x} ${center.y} Q ${(center.x+p.x)/2} ${(center.y+p.y)/2 - 10} ${p.x} ${p.y}`} stroke="rgba(184,255,156,0.5)" strokeWidth="0.35" fill="none"/>;
              })}
            </svg>
            <div className="map-node-center" style={{ position:"absolute", left:`${center.x}%`, top:`${center.y}%`, transform:"translate(-50%, -50%)", width:150, minHeight:74, borderRadius:999, display:"flex", alignItems:"center", justifyContent:"center", textAlign:"center", padding:"12px 16px", color:T.parchment, fontFamily:"'Fraunces',serif", fontSize:17, fontStyle:"italic", background:"rgba(14,32,20,0.72)", border:`1px solid ${T.gold}80`, boxShadow:"0 0 28px rgba(184,255,156,0.25), inset 0 1px 0 rgba(255,255,255,0.14)", backdropFilter:"blur(8px)" }}>{activeRabbitHole.title}</div>
            {transcripts.map((t, i) => {
              const p = nodePosition(i, transcripts.length);
              const isSelected = selected?.id === t.id;
              return (
                <button key={t.id} className="map-node" onClick={() => setSelectedHoleTranscriptId(t.id)} style={{ position:"absolute", left:`${p.x}%`, top:`${p.y}%`, transform:"translate(-50%, -50%)", width:120, minHeight:64, borderRadius:28, padding:"9px 10px", textAlign:"center", color:isSelected ? "#F7F0D4" : T.textLight, background:isSelected ? "rgba(37,165,90,0.34)" : "rgba(181,205,176,0.10)", border:`1px solid ${isSelected ? "rgba(180,160,80,0.85)" : "rgba(180,160,80,0.38)"}`, boxShadow:isSelected ? "0 4px 18px rgba(0,0,0,0.58), 0 0 24px rgba(184,255,156,0.30), inset 0 1px 0 rgba(255,255,255,0.18)" : "0 4px 14px rgba(0,0,0,0.52), 0 0 14px rgba(180,160,80,0.12), inset 0 1px 0 rgba(255,255,255,0.10)", backdropFilter:"blur(10px)", fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.06em" }}>
                  {t.processing ? "Analysing…" : t.title}
                </button>
              );
            })}
            {transcripts.length === 0 && <p style={{ position:"absolute", left:"50%", top:"68%", transform:"translate(-50%, -50%)", fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute }}>Add transcripts to grow the map.</p>}
          </div>

          {selected && (
            <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.gold}`, borderRadius:8, padding:"15px 17px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10, marginBottom:8 }}>
                <div>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, letterSpacing:"0.14em", marginBottom:6 }}>TRANSCRIPT</div>
                  <h3 style={{ fontFamily:"'Fraunces',serif", fontSize:22, color:T.text }}>{selected.title}</h3>
                </div>
                <button onClick={() => handleDeleteHoleTranscript(selected.id)} disabled={holeTranscriptLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"rgba(90,42,34,0.12)", border:`1px solid ${T.danger}55`, borderRadius:4, padding:"5px 9px", cursor:holeTranscriptLoading ? "default" : "pointer", opacity:holeTranscriptLoading ? 0.55 : 1 }}>delete map node</button>
              </div>
              {selected.processing && <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textMute, marginBottom:10 }}>Analysing transcript…</p>}
              {selected.processingError && <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.danger, marginBottom:10 }}>Analysis failed. Add it again to retry.</p>}
              {selectedDescription && <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text, marginBottom:12 }}>{selectedDescription}</p>}
              {selectedFindings.length > 0 && <div style={{ marginBottom:12 }}><div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.12em", marginBottom:5 }}>KEY FINDINGS</div><ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.6, color:T.text }}>{selectedFindings.map((finding, i) => <li key={i}>{finding}</li>)}</ul></div>}
              {selected.connections?.length > 0 && <div style={{ marginBottom:12 }}><div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.12em", marginBottom:5 }}>CONNECTIONS</div><ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.6, color:T.text }}>{selected.connections.map((connection, i) => <li key={i}>{connection}</li>)}</ul></div>}
              <button onClick={() => setOpenHoleTranscriptOriginals(prev => ({ ...prev, [selected.id]: !prev[selected.id] }))} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 10px", marginBottom:8 }}>
                {openHoleTranscriptOriginals[selected.id] ? "Hide full transcript" : "Show full transcript"}
              </button>
              {openHoleTranscriptOriginals[selected.id] && <pre style={{ whiteSpace:"pre-wrap", maxHeight:260, overflowY:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:12, lineHeight:1.55, color:T.textMute, background:"rgba(25,34,24,0.14)", border:`1px solid ${T.border}`, borderRadius:6, padding:10 }}>{selected.content}</pre>}
            </div>
          )}
        </div>
      </div>
    );
  };

  const handleDeleteHoleChat = async () => {
    if (!activeRabbitHole?.messages?.length || holeChatLoading) return;
    const ok = window.confirm("Delete this live chat? Saved Map transcripts will stay untouched.");
    if (!ok) return;

    const nextHole = { ...activeRabbitHole, messages: [] };
    setActiveRabbitHole(nextHole);
    setRabbitHoles(prev => prev.map(h => h.id === nextHole.id ? { ...h, messages: [] } : h));
    await api.patch(`/rabbit-holes/${nextHole.id}`, { messages: [] });
  };

  const handleDeleteHoleTranscript = async (transcriptId) => {
    if (!activeRabbitHole || !transcriptId || holeTranscriptLoading) return;
    const transcript = (activeRabbitHole.transcripts || []).find(t => t.id === transcriptId);
    const ok = window.confirm(`Delete this map transcript${transcript?.title ? `: ${transcript.title}` : ""}?`);
    if (!ok) return;

    const nextTranscripts = (activeRabbitHole.transcripts || []).filter(t => t.id !== transcriptId);
    const nextSelected = nextTranscripts[0]?.id || null;
    const nextHole = { ...activeRabbitHole, transcripts: nextTranscripts };
    setActiveRabbitHole(nextHole);
    setRabbitHoles(prev => prev.map(h => h.id === nextHole.id ? { ...h, transcripts: nextTranscripts } : h));
    setSelectedHoleTranscriptId(nextSelected);
    setOpenHoleTranscriptOriginals(prev => {
      const copy = { ...prev };
      delete copy[transcriptId];
      return copy;
    });
    await api.patch(`/rabbit-holes/${nextHole.id}`, { transcripts: nextTranscripts });
  };

  const handleHoleChat = async () => {
    if (!holeChat.trim() || !activeRabbitHole || holeChatLoading) return;
    const text = holeChat.trim();
    setHoleChat("");
    const userMsg = { role: "user", content: text, ts: Date.now() };
    const updated = { ...activeRabbitHole, messages: [...(activeRabbitHole.messages || []), userMsg] };
    setActiveRabbitHole(updated);
    await api.patch(`/rabbit-holes/${activeRabbitHole.id}`, { messages: updated.messages });
    setHoleChatLoading(true);

    try {
      const assistantMsg = { role: "assistant", content: "", ts: Date.now() };
      const streaming = { ...updated, messages: [...updated.messages, assistantMsg] };
      setActiveRabbitHole(streaming);
      let gotFirstToken = false;
      incrementAiCallCount();
      const reply = await streamPost(
        "/rabbit-hole/chat",
        {
          messages: updated.messages.map(m => ({ role: m.role, content: m.content })),
          title: activeRabbitHole.title,
          description: activeRabbitHole.description,
          provider: aiProvider,
        },
        (_, fullText, event) => {
          noteAiFallback(event);
          if (!gotFirstToken) {
            gotFirstToken = true;
            setHoleChatLoading(false);
          }
          setActiveRabbitHole(prev => prev ? {
            ...prev,
            messages: prev.messages.map((m, i) => i === prev.messages.length - 1 ? { ...m, content: fullText } : m)
          } : prev);
        }
      );
      const final = { ...updated, messages: [...updated.messages, { ...assistantMsg, content: reply }] };
      setActiveRabbitHole(final);
      await api.patch(`/rabbit-holes/${activeRabbitHole.id}`, { messages: final.messages });
    } catch (error) {
      const message = handleAiError(error);
      const final = { ...updated, messages: [...updated.messages, { role: "assistant", content: message, ts: Date.now() }] };
      setActiveRabbitHole(final);
      await api.patch(`/rabbit-holes/${activeRabbitHole.id}`, { messages: final.messages });
    } finally {
      setHoleChatLoading(false);
    }
  };

  const handleArchiveHoleChatToMap = async () => {
    if (!activeRabbitHole?.messages?.length || holeChatLoading) return;
    const ok = window.confirm("Wrap up this session into a synthesized Map transcript, then start a fresh chat? The full chat will stay inside the transcript node.");
    if (!ok) return;

    setHoleChatLoading(true);
    const holeSnapshot = activeRabbitHole;
    const transcriptContent = (holeSnapshot.messages || [])
      .map(m => `${m.role === "user" ? "USER" : "CLAUDE"}:\n${m.content || ""}`)
      .join("\n\n---\n\n");
    const title = "Session wrap-up";

    try {
      incrementAiCallCount();
      const data = await api.post(`/rabbit-holes/${holeSnapshot.id}/transcripts`, withAiProvider({
        title,
        content: transcriptContent
      }));
      noteAiFallback(data);
      const nextTranscripts = data.transcripts || [...(holeSnapshot.transcripts || []), data.transcript];
      const nextHole = { ...holeSnapshot, messages: [], transcripts: nextTranscripts };
      setActiveRabbitHole(nextHole);
      setSelectedHoleTranscriptId(data.transcript?.id || nextTranscripts[nextTranscripts.length - 1]?.id || null);
      setHoleMode("map");
      await api.patch(`/rabbit-holes/${holeSnapshot.id}`, {
        messages: [],
        transcripts: nextTranscripts
      });
    } catch (error) {
      alert(handleAiError(error));
      setActiveRabbitHole(holeSnapshot);
    } finally {
      setHoleChatLoading(false);
    }
  };

  // ── Shelf handlers ──
  const openShelfAdd = () => {
    setShelfFormData({ title:"", note:"", source_url:"", status:"unexplored", tags:"", folder_id: activeFolder?.id || "" });
    setShelfForm("add");
  };
  const openShelfEdit = (item) => {
    setShelfFormData({ title: item.title, note: item.note||"", source_url: item.source_url||"", status: item.status, tags: (item.tags||[]).join(", "), folder_id: item.folder_id || "" });
    setShelfForm(item);
  };
  const submitShelfForm = async () => {
    const { title, note, source_url, status, tags, folder_id } = shelfFormData;
    if (!title.trim()) return;
    const tagsArr = tags.split(",").map(t => t.trim()).filter(Boolean);
    if (shelfForm === "add") {
      await api.post("/shelf", { id: uid(), folder_id: folder_id || null, title, note, source_url, status, tags: tagsArr });
    } else {
      await api.put(`/shelf/${shelfForm.id}`, { folder_id: folder_id || null, title, note, source_url, status, tags: tagsArr });
    }
    setShelfForm(null);
    loadAll();
  };
  const deleteShelfItem = async (id) => {
    await api.delete(`/shelf/${id}`);
    loadAll();
  };
  const randomShelfPick = async () => {
    const item = await api.get("/shelf/random");
    if (!item) return;
    setShelfHighlight(item.id);
    setTimeout(() => {
      shelfCardRefs.current[item.id]?.scrollIntoView({ behavior:"smooth", block:"center" });
    }, 50);
    setTimeout(() => setShelfHighlight(null), 2000);
  };
  const promoteToRabbitHole = async (item) => {
    const newHoleId = uid();
    await api.post(`/shelf/${item.id}/promote`, { newHoleId });
    await loadAll();
    setView("rabbithole");
    // find and open the new hole
    const holes = await api.get("/rabbit-holes");
    const hole = holes.find(h => h.id === newHoleId);
    if (hole) { setActiveRabbitHole(hole); setHoleMode("chat"); setHoleChat(""); }
  };

  // Links a thought to an existing rabbit hole via /thoughts/:id/rabbit-hole.
  const handleLinkThoughtToRabbitHole = async (thought, rabbitHoleId) => {
    setRabbitHolePickerFor(null);
    await api.post(`/thoughts/${thought.id}/rabbit-hole`, { rabbit_hole_id: rabbitHoleId });
    await loadAll();
  };

  // Spawns a new rabbit hole from this thought — same create-and-open pattern
  // as promoteToRabbitHole above, but via the thought-linking endpoint.
  const handleSpawnRabbitHoleFromThought = async (thought) => {
    setRabbitHolePickerFor(null);
    const newHoleId = uid();
    const title = thought.title || thought.content?.split(/\s+/).slice(0, 8).join(" ") || "Untitled";
    await api.post(`/thoughts/${thought.id}/rabbit-hole`, { newHoleId, title, description: thought.content });
    await loadAll();
    setView("rabbithole");
    const holes = await api.get("/rabbit-holes");
    const hole = holes.find(h => h.id === newHoleId);
    if (hole) { setActiveRabbitHole(hole); setHoleMode("chat"); setHoleChat(""); }
  };

  const openThoughtRabbitHole = (hole) => {
    if (!hole) return;
    setActiveRabbitHole(hole);
    setHoleMode("chat");
    setHoleChat("");
    setView("rabbithole");
  };

  // ── Constellation handlers ──
  const openConstNode = (node) => {
    setActiveConstNode(node);
    setConstChat("");
    setConstSettling(false);
    setConstHistoryOpen(false);
    const current = constCurrent(node);
    setConstPosition(current?.position || "");
    setConstCertainty(current?.certainty || "leaning");
    setView("constellation");
  };

  const handleNewConstQuestion = async (searchQuery = "") => {
    if (constQuestionLoading) return;
    setConstQuestionLoading(true);
    incrementAiCallCount();
    try {
      const result = await api.post("/constellation/question", withAiProvider({ searchQuery: searchQuery.trim() || undefined }));
      noteAiFallback(result);
      const id = uid();
      await api.post("/constellation", { id, question: result.question, topic: result.topic, source: result.source });
      setConstSearch("");
      await loadAll();
      openConstNode({ id, question: result.question, topic: result.topic, source: result.source, messages: [], history: [], created_at: Date.now(), updated_at: Date.now() });
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setConstQuestionLoading(false);
    }
  };

  const handleConstChat = async () => {
    if (!constChat.trim() || !activeConstNode || constChatLoading) return;
    const text = constChat.trim();
    setConstChat("");
    const userMsg = { role: "user", content: text, ts: Date.now() };
    const updated = { ...activeConstNode, messages: [...(activeConstNode.messages || []), userMsg] };
    setActiveConstNode(updated);
    await api.patch(`/constellation/${activeConstNode.id}`, { messages: updated.messages });
    setConstChatLoading(true);
    try {
      const assistantMsg = { role: "assistant", content: "", ts: Date.now() };
      setActiveConstNode({ ...updated, messages: [...updated.messages, assistantMsg] });
      let gotFirstToken = false;
      incrementAiCallCount();
      const reply = await streamPost(
        `/constellation/${activeConstNode.id}/chat`,
        { messages: updated.messages.map(m => ({ role: m.role, content: m.content })), provider: aiProvider },
        (_, fullText, event) => {
          noteAiFallback(event);
          if (!gotFirstToken) { gotFirstToken = true; setConstChatLoading(false); }
          setActiveConstNode(prev => prev ? {
            ...prev,
            messages: prev.messages.map((m, i) => i === prev.messages.length - 1 ? { ...m, content: fullText } : m)
          } : prev);
        }
      );
      const final = { ...updated, messages: [...updated.messages, { ...assistantMsg, content: reply }] };
      setActiveConstNode(final);
      await api.patch(`/constellation/${activeConstNode.id}`, { messages: final.messages });
    } catch (error) {
      const message = handleAiError(error);
      const final = { ...updated, messages: [...updated.messages, { role: "assistant", content: message, ts: Date.now() }] };
      setActiveConstNode(final);
      await api.patch(`/constellation/${activeConstNode.id}`, { messages: final.messages });
    } finally {
      setConstChatLoading(false);
    }
  };

  const handleSettleConstNode = async () => {
    if (!activeConstNode || !constPosition.trim()) return;
    const { node } = await api.post(`/constellation/${activeConstNode.id}/settle`, { position: constPosition, certainty: constCertainty });
    setActiveConstNode(node);
    setConstSettling(false);
    loadAll();
  };

  const handleDeleteConstNode = async (node) => {
    if (!confirm(`Delete "${node.question}"${node.history?.length ? " and its full history" : ""}?`)) return;
    await api.delete(`/constellation/${node.id}`);
    if (activeConstNode?.id === node.id) setActiveConstNode(null);
    loadAll();
  };

  // Spawns a rabbit hole seeded with this question/position — same endpoint
  // and open pattern as promoteToRabbitHole.
  const handleConstToRabbitHole = async (node) => {
    const current = constCurrent(node);
    const newHoleId = uid();
    await api.post("/rabbit-holes/save", {
      id: newHoleId,
      title: node.question,
      description: current ? `My current position (${current.certainty}): ${current.position}` : "Spawned from a Constellation question.",
      source_question_id: node.id,
    });
    await loadAll();
    const holes = await api.get("/rabbit-holes");
    const hole = holes.find(h => h.id === newHoleId);
    if (hole) { setActiveRabbitHole(hole); setHoleMode("chat"); setHoleChat(""); setView("rabbithole"); }
  };

  // ── Favourites ──
  const handleSaveFavourite = async (category, label, value) => {
    await api.post("/favourites", { id: uid(), category, label, value });
    loadAll();
  };

  // ── Analyse ──
  const handleAnalyse = async () => {
    setAnalysisLoading(true);
    try {
      incrementAiCallCount();
      const next = await api.post("/analyse", withAiProvider());
      noteAiFallback(next);
      setAnalysis(next);
      setAnalysisSnapshots(prev => [next, ...prev.filter(s => s.id !== next.id)]);
      setActiveAnalysisSection(null);
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setAnalysisLoading(false);
    }
  };

  const currentAnalysis = analysis?.response || null;
  const analysisItems = (key) => {
    if (!currentAnalysis) return [];
    if (key === "portrait") return currentAnalysis.portrait?.points || [];
    return currentAnalysis[key] || [];
  };
  const analysisSections = [
    { id:"portrait", label:"Portrait", teaser: currentAnalysis?.portrait?.summary || "How your thinking tends to move.", items: analysisItems("portrait") },
    { id:"gaps", label:"Gaps", teaser: analysisItems("gaps")[0]?.text || "Thin areas and load-bearing assumptions.", items: analysisItems("gaps") },
    { id:"contradictions", label:"Contradictions & Double Standards", teaser: [...analysisItems("contradictions"), ...analysisItems("doubleStandards")][0]?.text || "Direct clashes and uneven principles.", items: [...analysisItems("contradictions"), ...analysisItems("doubleStandards")] },
    { id:"routes", label:"Routes", teaser: analysisItems("routes")[0]?.text || "Specific directions worth thinking through next.", items: analysisItems("routes") },
  ];
  const activeAnalysis = analysisSections.find(section => section.id === activeAnalysisSection);
  const goAnalysisRef = (ref) => {
    const thought = inboxThoughts.find(t => t.id === ref);
    if (thought) {
      setSelectedThought(thought);
      setView("inbox");
      return;
    }
    const node = constellation.find(n => n.id === ref);
    if (node) {
      setActiveConstNode(node);
      setView("constellation");
    }
  };

  // ── Folder search chat ──
  // Resolves a cited entry_id to its map node id (buildFolderGraph keys hole
  // orbs by the raw rabbit_holes.id). The SSE stream carries no metadata, so
  // resolution is client-side from data already loaded for the map:
  // message entries are `{holeId}:m{index}` (id derived server-side in
  // folderSearch.cjs), transcript entries carry the transcript's own id.
  const folderSearchEntryNode = (entryId) => {
    const mi = entryId.lastIndexOf(":m");
    if (mi > 0 && /^\d+$/.test(entryId.slice(mi + 2))) {
      const holeId = entryId.slice(0, mi);
      if (rabbitHoles.some(h => h.id === holeId)) return holeId;
    }
    const hole = rabbitHoles.find(h => (h.transcripts || []).some(t => t.id === entryId));
    return hole?.id || null;
  };

  const handleFolderSearchCiteClick = (entryId) => {
    const nodeId = folderSearchEntryNode(entryId);
    if (!nodeId) return;
    setFolderSearchHighlights(prev => new Set(prev).add(nodeId));
    const hole = rabbitHoles.find(h => h.id === nodeId);
    if (hole) handleOpenHole(hole);
  };

  const clearFolderSearch = () => {
    setFolderSearchMessages([]);
    setFolderSearchHighlights(new Set());
    setFolderSearchInput("");
    folderSearchFolderRef.current = null;
  };

  const handleFolderSearchSend = async () => {
    if (!folderSearchInput.trim() || folderSearchLoading || !activeFolder) return;
    const query = folderSearchInput.trim();
    const history = folderSearchMessages.map(m => ({ role: m.role, content: m.content }));
    setFolderSearchInput("");
    setFolderSearchMessages(prev => [...prev, { role: "user", content: query }, { role: "assistant", content: "" }]);
    setFolderSearchLoading(true);
    folderSearchFolderRef.current = activeFolder.id;
    try {
      incrementAiCallCount();
      const reply = await streamPost(
        `/api/folders/${activeFolder.id}/search`,
        { query, history },
        (_, fullText, event) => {
          noteAiFallback(event);
          setFolderSearchMessages(prev => prev.map((m, i) => i === prev.length - 1 ? { ...m, content: fullText } : m));
        }
      );
      // Response finished — accumulate cited nodes into the highlight set
      const cited = [...reply.matchAll(/\[\[cite:([^\]]+)\]\]/g)].map(m => m[1]);
      if (cited.length) {
        setFolderSearchHighlights(prev => {
          const next = new Set(prev);
          for (const id of cited) {
            const nodeId = folderSearchEntryNode(id);
            if (nodeId) next.add(nodeId);
          }
          return next;
        });
      }
    } catch (error) {
      const message = handleAiError(error);
      setFolderSearchMessages(prev => prev.map((m, i) => i === prev.length - 1 ? { ...m, content: message } : m));
    }
    setFolderSearchLoading(false);
  };

  // Assistant text with [[cite:...]] markers swapped for clickable chips
  // (same styling as Analyse Mind's source-ref chips).
  const renderFolderSearchContent = (content) => {
    const parts = String(content).split(/\[\[cite:([^\]]+)\]\]/g);
    return parts.map((part, i) => i % 2 === 0
      ? <span key={i}>{part}</span>
      : <button key={i} onClick={() => handleFolderSearchCiteClick(part)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textMute, background:T.vine, border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"4px 7px", margin:"0 3px", verticalAlign:"middle", cursor:"pointer" }}>{part}</button>
    );
  };

  // ── Nav helpers ──
  const goInbox = () => { setView("inbox"); setActiveFolder(null); setSelectedThought(null); };
  const goFolder = (f) => {
    // Session sticks to the folder it started in (so opening a cited hole and
    // coming back keeps the chat) but clears when moving to a different folder
    // — its corpus and node ids would be stale.
    if (folderSearchFolderRef.current && f?.id !== folderSearchFolderRef.current) clearFolderSearch();
    setView("folder"); setActiveFolder(f); setSelectedThought(null);
  };

  const renderFolderAssignment = (value, onChange, label = "Folder") => (
    <select
      className="folder-field"
      value={value || ""}
      onClick={e => e.stopPropagation()}
      onChange={e => onChange(e.target.value || null)}
      style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, border:`1px solid ${T.border}`, borderRadius:4, padding:"4px 8px", minWidth:150 }}
      aria-label={label}
    >
      <option value="">No folder</option>
      {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  );

  // Small popover: "+ New Rabbit Hole" pinned on top, existing holes below.
  // Anchors to the nearest position:relative ancestor (the inbox-artefact wrapper).
  const renderRabbitHolePicker = (thought) => (
    <>
      <div onClick={() => setRabbitHolePickerFor(null)} style={{ position:"fixed", inset:0, zIndex:19 }}/>
      <div onClick={e => e.stopPropagation()} className="rabbit-hole-picker parchment" style={{
        position:"absolute", zIndex:20, top:"100%", left:0, marginTop:6,
        minWidth:230, maxHeight:260, overflowY:"auto",
        border:`1px solid ${T.border}`, borderRadius:8,
        boxShadow:"0 18px 40px -16px rgba(0,0,0,0.55)", padding:6,
      }}>
        <button onClick={() => handleSpawnRabbitHoleFromThought(thought)} style={{ display:"block", width:"100%", textAlign:"left", fontFamily:"'JetBrains Mono',monospace", fontWeight:600, fontSize:12, letterSpacing:"0.04em", color:T.moss, background:"transparent", border:"none", borderRadius:5, padding:"7px 10px", cursor:"pointer" }}>+ New Rabbit Hole</button>
        {rabbitHoles.length > 0 && <div style={{ height:1, background:T.borderSoft, margin:"4px 2px" }}/>}
        {rabbitHoles.map(h => (
          <button key={h.id} onClick={() => handleLinkThoughtToRabbitHole(thought, h.id)} style={{ display:"block", width:"100%", textAlign:"left", fontFamily:"'Fraunces',serif", fontSize:14, color:T.text, background:"transparent", border:"none", borderRadius:5, padding:"7px 10px", cursor:"pointer" }}>{h.title}</button>
        ))}
        {rabbitHoles.length === 0 && <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, padding:"6px 10px" }}>No rabbit holes yet</div>}
      </div>
    </>
  );

  const openDialogue = (t) => {
    const fresh = thoughts.find(x => x.id === t.id) || t;
    setActiveDialogue({ ...fresh, messages: fresh.messages || [] });
    setView("dialogue");
    setSocraticQuestions([]);
    setEditingStance(false);
    setStanceEdit(fresh.stance || "");
  };

  // ── Mobile capture ──
  const [quickCapture, setQuickCapture] = useState("");
  const [newestId, setNewestId] = useState(null);
  const plantBtnRef = useRef(null);
  const inboxFirstLoad = useRef(true);
  const handleQuickCapture = async () => {
    if (!quickCapture.trim()) return;
    plantBtnRef.current?.animate(
      [{ boxShadow: "0 0 0 0 rgba(160,130,70,0.7)" }, { boxShadow: "0 0 0 18px rgba(160,130,70,0)" }],
      { duration: 650, easing: "ease-out" }
    );
    const id = uid();
    await api.post("/thoughts", { id, folder_id: null, type: "thought", content: quickCapture.trim(), tags: [] });
    setQuickCapture("");
    setNewestId(id);
    setTimeout(() => setNewestId(null), 600);
    loadAll();
  };

  // ── RENDER ──
  const isMobileView = window.innerWidth < 768;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,400;0,500;0,600;1,400;1,500&family=JetBrains+Mono:wght@300;400;500&family=Quicksand:wght@400;500;600;700&family=Source+Sans+3:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body, #root { height: 100%; }
        body { background: ${T.bodyBg}; color: ${T.textLight}; text-shadow: 0 1px 2px rgba(0,0,0,0.48); font-family: 'Fraunces', Georgia, serif; overflow: hidden; }
        ::-webkit-scrollbar { width: 7px; }
        ::-webkit-scrollbar-track { background: rgba(3,8,5,0.86); box-shadow: inset 0 0 10px rgba(0,0,0,0.65); }
        ::-webkit-scrollbar-thumb { background: linear-gradient(180deg, #B8FF9C, #25A55A); border-radius: 8px; border: 1px solid rgba(184,255,156,0.28); }
        ::placeholder { color: rgba(243,239,215,0.58); font-style: italic; opacity: 1; }
        textarea, input { resize: none; font-family: inherit; }
        textarea:focus, input:focus { outline: none; }
        button { font-family: inherit; cursor: pointer; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse { 0%,100% { opacity:0.4; } 50% { opacity:1; } }
        @keyframes cardEnter { from { opacity: 0; transform: scale(0.95) translateY(4px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @keyframes brrwCardRise { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:none; } }
        @keyframes brrwPulse { 0%,100% { opacity:.35; transform:scale(.8); } 50% { opacity:1; transform:scale(1.2); } }
        @keyframes plantShimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        .plant-btn { background: linear-gradient(180deg, #d8bd6a, #c9a84c) !important; color: #16140a !important; border-radius: 30px !important; border: 1px solid rgba(201,168,76,0.5) !important; box-shadow: 0 8px 24px -10px rgba(201,168,76,0.6), inset 0 1px 0 rgba(255,255,255,0.4) !important; transition: transform 0.3s ease, box-shadow 0.3s ease !important; }
        .plant-btn:hover:not(:disabled) { transform: translateY(-2px) !important; box-shadow: 0 14px 32px -10px rgba(201,168,76,0.75), inset 0 1px 0 rgba(255,255,255,0.5) !important; }
        .plant-btn:disabled { opacity: 0.45 !important; }
        [data-ritual] { transition: border-color .5s ease, box-shadow .5s ease, background .5s ease; }
        [data-ritual]:focus-within { border-color: rgba(201,168,76,.40) !important; box-shadow: 0 0 0 1px rgba(201,168,76,.14), 0 26px 60px -28px rgba(0,0,0,.8), inset 0 0 90px rgba(61,74,62,.20), 0 0 50px -12px rgba(201,168,76,.18) !important; background: linear-gradient(158deg, rgba(61,74,62,.26), rgba(61,74,62,.10)) !important; }
        [data-ritual] textarea { min-height: 62px; transition: min-height 200ms ease; }
        [data-ritual]:focus-within textarea { min-height: 82px; }
        [data-ritual] textarea::placeholder { color: rgba(201,168,76,.42); font-style: italic; font-family: 'Newsreader', serif; }
        @keyframes candleFlicker { 0%,100% { opacity: 0.86; filter: brightness(0.95); } 45% { opacity: 1; filter: brightness(1.08); } 62% { opacity: 0.92; } }
        @keyframes forestMist { 0% { background-position: 0% 0%, 100% 0%, 0 0; } 50% { background-position: 4% 2%, 96% 3%, 18px 10px; } 100% { background-position: 0% 0%, 100% 0%, 0 0; } }
        @keyframes ambientGlow { 0%,100% { opacity: 0.46; filter: brightness(0.96); } 50% { opacity: 0.66; filter: brightness(1.08); } }
        @keyframes mossBreath { 0%,100% { box-shadow: inset 4px 0 16px rgba(184,255,156,0.14), inset 0 0 22px rgba(0,0,0,0.28), 0 0 12px rgba(184,255,156,0.18); } 50% { box-shadow: inset 4px 0 20px rgba(184,255,156,0.24), inset 0 0 26px rgba(0,0,0,0.22), 0 0 26px rgba(184,255,156,0.28); } }
        @keyframes glassSheen { 0% { transform: translateX(-130%) skewX(-18deg); opacity: 0; } 18% { opacity: 0.18; } 42%,100% { transform: translateX(150%) skewX(-18deg); opacity: 0; } }
        @keyframes nodeBreath { 0%,100% { filter: brightness(0.98); box-shadow: 0 0 16px rgba(184,255,156,0.16), inset 0 1px 0 rgba(255,255,255,0.12); } 50% { filter: brightness(1.12); box-shadow: 0 0 30px rgba(184,255,156,0.30), inset 0 1px 0 rgba(255,255,255,0.18); } }
        @keyframes threadFlow { 0%,100% { opacity: 0.42; } 50% { opacity: 0.82; } }
        @keyframes constDrift { 0%,100% { transform: translate(-50%,-50%); } 25% { transform: translate(-50%,-50%) translate(2.6px,-3px); } 50% { transform: translate(-50%,-50%) translate(-1.8px,-1.4px); } 75% { transform: translate(-50%,-50%) translate(-2.6px,2.6px); } }
        @keyframes constThrob { 0%,100% { filter: brightness(0.9); } 50% { filter: brightness(1.22); } }
        @keyframes constThreadFlow { 0%,100% { stroke-opacity: 0.18; } 50% { stroke-opacity: 0.52; } }
        @keyframes buttonBreath { 0%,100% { box-shadow: inset 0 1px 0 rgba(181,205,176,0.12), inset 0 -5px 12px rgba(0,0,0,0.16), 0 3px 12px rgba(0,0,0,0.35); } 50% { box-shadow: inset 0 1px 0 rgba(181,205,176,0.18), inset 0 -5px 12px rgba(0,0,0,0.14), 0 0 18px rgba(184,255,156,0.14), 0 3px 12px rgba(0,0,0,0.35); } }
        .fade { animation: fadeIn 0.2s ease; }
        .parchment {
          background: ${PARCHMENT_BG};
          box-shadow: ${PARCHMENT_SHADOW};
          border-color: ${T.paperEdge} !important;
        }
        .parchment::selection { background: rgba(201,168,76,0.28); }
        .parchment {
          position: relative;
          text-shadow: 0 1px 2px rgba(0,0,0,0.52);
          backdrop-filter: blur(18px) saturate(128%);
          -webkit-backdrop-filter: blur(18px) saturate(128%);
        }
        .parchment::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(105deg, transparent 0%, rgba(244,255,226,0.10) 46%, transparent 62%);
          transform: translateX(-130%) skewX(-18deg);
          animation: glassSheen 8s ease-in-out infinite;
          pointer-events: none;
          border-radius: inherit;
        }
        .thought-card {
          background: linear-gradient(158deg, rgba(61,74,62,.20), rgba(61,74,62,.07));
          border: 1px solid rgba(124,150,120,.13);
          box-shadow: 0 1px 0 rgba(255,255,255,.03) inset, 0 12px 30px -16px rgba(0,0,0,.6), inset 0 0 60px rgba(61,74,62,.10);
        }
        .thought-card::selection { background: rgba(201,168,76,0.28); }
        .thought-card:hover {
          transform: translateY(-4px);
          border-color: rgba(201,168,76,.26) !important;
          box-shadow: inset 3px 0 0 #c9a84c, 0 1px 0 rgba(255,255,255,.05) inset, 0 26px 50px -20px rgba(0,0,0,.72), inset 0 0 74px rgba(61,74,62,.16), 0 0 44px -12px rgba(201,168,76,.14) !important;
        }
        .thought-card-selected {
          border-color: rgba(201,168,76,.4) !important;
          box-shadow: inset 3px 0 0 #c9a84c, 0 26px 50px -20px rgba(0,0,0,.72), 0 0 44px -12px rgba(201,168,76,.2) !important;
        }
        /* ── Inbox artefact treatment (inbox view only) ──
           fresh = untouched since it landed: floats above the desk.
           handled = reflected/tagged/edited: sits flat, corner folded. */
        .inbox-desk > .inbox-artefact { transform: rotate(-0.35deg); transition: transform 450ms cubic-bezier(.2,.7,.2,1); }
        .inbox-desk > .inbox-artefact:nth-child(even) { transform: rotate(0.3deg); }
        .inbox-desk > .inbox-artefact:hover, .inbox-desk > .artefact-open { transform: none; }
        .artefact-fresh .thought-card {
          background: linear-gradient(158deg, rgba(74,88,72,.30), rgba(61,74,62,.12));
          border-color: rgba(201,168,76,.22);
          box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 2px 4px -1px rgba(0,0,0,.55), 0 24px 46px -18px rgba(0,0,0,.78), inset 0 0 60px rgba(61,74,62,.10);
        }
        .artefact-handled .thought-card {
          background: linear-gradient(158deg, rgba(61,74,62,.16), rgba(61,74,62,.06));
          box-shadow: inset 0 1px 0 rgba(255,255,255,.02), 0 6px 16px -12px rgba(0,0,0,.55), inset 0 0 60px rgba(61,74,62,.08);
        }
        .artefact-handled .thought-card::after {
          content: ""; position: absolute; top: 0; right: 0; width: 20px; height: 20px;
          background: linear-gradient(225deg, transparent 49%, rgba(201,168,76,.30) 50%, rgba(31,40,30,.92) 52%, rgba(18,24,17,.96) 100%);
          border-bottom-left-radius: 5px; border-top-right-radius: 6px;
          box-shadow: -1px 1px 3px rgba(0,0,0,.35);
          pointer-events: none;
        }
        @media (prefers-reduced-motion: reduce) {
          .inbox-desk > .inbox-artefact { transition: none; }
        }
        .hover-card:hover {
          background: linear-gradient(145deg, rgba(226,237,206,0.26), rgba(181,205,176,0.16)), radial-gradient(circle at 18% 12%, rgba(181,205,176,0.10), transparent 30%) !important;
          transform: translateY(-1px);
          box-shadow: inset 0 1px 0 rgba(181,205,176,0.14), 0 12px 28px rgba(0,0,0,0.42), 0 0 22px rgba(184,255,156,0.15) !important;
        }
        .nav-item:hover { background: linear-gradient(90deg, rgba(127,159,106,0.16), rgba(184,255,156,0.06)) !important; }
        .nav-item-active {
          background: linear-gradient(90deg, rgba(127,159,106,0.22) 0%, rgba(184,255,156,0.10) 100%) !important;
          border-left: 2px solid ${T.moss} !important;
          box-shadow: inset 4px 0 16px rgba(184,255,156,0.16), inset 0 0 24px rgba(0,0,0,0.28), ${GOLD_GLOW};
          text-shadow: ${GOLD_TEXT};
          animation: mossBreath 5.8s ease-in-out infinite;
        }
        .gold-divider { background: ${T.rule}; box-shadow: 0 0 10px rgba(184,255,156,0.24), 0 0 18px rgba(127,159,106,0.12); }
        .gold-title { color: ${T.textLight}; text-shadow: 0 0 12px rgba(184,255,156,0.26), 0 0 22px rgba(37,165,90,0.14); }
        .gold-heading { color: ${T.textLight}; text-shadow: 0 1px 2px rgba(0,0,0,0.9), 0 0 14px rgba(184,255,156,0.26); }
        .top-beam {
          position: relative;
          overflow: hidden;
          background: ${T.beamImg};
          box-shadow: 0 5px 22px rgba(0,0,0,0.62), 0 2px 0 rgba(184,255,156,0.10), inset 0 1px 0 rgba(181,205,176,0.08), inset 0 -5px 12px rgba(0,0,0,0.45);
          border-bottom: 1px solid rgba(180,160,80,0.38);
        }
        .top-beam::after {
          content: "";
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 50% 0%, rgba(184,255,156,0.12), transparent 44%);
          animation: ambientGlow 6.5s ease-in-out infinite;
          pointer-events: none;
        }
        .btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); box-shadow: 0 0 18px rgba(184,255,156,0.24), 0 7px 20px rgba(0,0,0,0.34); }
        .btn-primary { transition: all 0.15s; box-shadow: inset 0 1px 0 rgba(181,205,176,0.12), inset 0 -5px 12px rgba(0,0,0,0.16), 0 3px 12px rgba(0,0,0,0.35); animation: buttonBreath 7s ease-in-out infinite; }
        .library-shell {
          background: radial-gradient(circle at 14% 84%, rgba(127,159,106,0.13), transparent 24%), radial-gradient(circle at 88% 12%, rgba(184,255,156,0.08), transparent 22%), #020604;
          background-size: 120% 120%, 115% 115%, auto;
          animation: forestMist 18s ease-in-out infinite;
          box-shadow: inset 0 0 160px rgba(0,0,0,0.88);
        }
        .library-shell > * {
          position: relative;
          z-index: 1;
        }
        .sidebar {
          overflow: hidden;
        }
        .sidebar::before {
          content: "";
          position: absolute;
          inset: 0;
          background:
            linear-gradient(90deg, rgba(184,255,156,0.12), transparent 12%, transparent 88%, rgba(0,0,0,0.32)),
            repeating-linear-gradient(0deg, transparent 0px, transparent 78px, rgba(0,0,0,0.16) 78px, rgba(0,0,0,0.16) 80px),
            repeating-linear-gradient(90deg, transparent 0px, transparent 88px, rgba(255,255,255,0.024) 88px, rgba(255,255,255,0.024) 89px);
          opacity: 0.72;
          animation: forestMist 22s ease-in-out infinite;
          pointer-events: none;
        }
        .sidebar > * {
          position: relative;
          z-index: 1;
        }
        .main-library {
          position: relative;
          isolation: isolate;
        }
        .main-library::before {
          content: "";
          position: absolute;
          inset: 0;
          background:
            linear-gradient(90deg, rgba(0,0,0,0.48), transparent 16%, transparent 84%, rgba(0,0,0,0.46)),
            radial-gradient(circle at 50% 0%, rgba(184,255,156,0.035), transparent 34%),
            ${T.stoneImg};
          opacity: 0.36;
          animation: ambientGlow 8s ease-in-out infinite;
          pointer-events: none;
          z-index: 0;
        }
        .main-library::after {
          display: none;
          content: "";
          position: absolute;
          inset: 0 0 0 auto;
          width: 178px;
          background:
            radial-gradient(ellipse at 24% 12%, rgba(127,159,106,0.52) 0 5%, transparent 12%),
            radial-gradient(ellipse at 64% 16%, rgba(184,255,156,0.28) 0 5%, transparent 15%),
            radial-gradient(ellipse at 42% 34%, rgba(31,58,37,0.58) 0 5%, transparent 13%),
            ${T.stoneImg};
          border-left: 1px solid rgba(127,159,106,0.32);
          box-shadow: inset 12px 0 24px rgba(0,0,0,0.42), inset 0 0 80px rgba(0,0,0,0.52);
          pointer-events: none;
          z-index: 0;
        }
        .main-library > * {
          position: relative;
          z-index: 1;
        }
        .map-node, .map-node-center {
          animation: nodeBreath 6.8s ease-in-out infinite;
        }
        .map-node:nth-of-type(odd) {
          animation-delay: -1.8s;
        }
        .map-thread {
          animation: threadFlow 5.4s ease-in-out infinite;
        }
        /* Constellation map: reference "Rabbit Holes" treatment — thin luminous
           threads + idle drift/throb. Node fill stays the certainty colour. */
        .const-link {
          stroke: #7F9F6A;
          stroke-width: 1;
          stroke-linecap: round;
          filter: drop-shadow(0 0 3px rgba(184,255,156,0.30));
          animation: constThreadFlow 5.6s ease-in-out infinite;
        }
        /* depth fog / vignette + ambient corner glows, lifted from the reference */
        .const-fog {
          background: radial-gradient(circle at 50% 46%, transparent 30%, rgba(3,6,4,0.30) 62%, rgba(2,4,3,0.72) 88%, rgba(1,3,2,0.90) 100%);
        }
        .const-ambient {
          background: radial-gradient(circle at 8% 88%, rgba(37,165,90,0.10), transparent 34%), radial-gradient(circle at 92% 12%, rgba(184,255,156,0.07), transparent 36%);
        }
        .const-hover-card {
          background: linear-gradient(158deg, rgba(15,26,17,0.94), rgba(6,12,8,0.97));
          border: 1px solid rgba(184,255,156,0.30);
          box-shadow: 0 18px 50px -18px rgba(0,0,0,0.85), inset 0 1px 0 rgba(239,246,220,0.08), 0 0 30px rgba(37,165,90,0.14);
        }
        .main-scroll { padding-right: 0; }

        input, textarea, select {
          color: ${T.text} !important;
          caret-color: ${T.ember};
        }
        input:focus, textarea:focus, select:focus {
          box-shadow: 0 0 0 1px rgba(184,255,156,0.22), 0 0 24px rgba(184,255,156,0.10) !important;
          border-color: rgba(184,255,156,0.45) !important;
        }
        .parchment option {
          background: #07100A;
          color: ${T.textLight};
        }
        .parchment {
          color: ${T.text};
          border-color: rgba(213,226,194,0.30) !important;
        }
        .brrw-scroll::-webkit-scrollbar { width: 10px; }
        .brrw-scroll::-webkit-scrollbar-thumb { background: rgba(124,150,120,.14); border-radius: 8px; border: 3px solid transparent; background-clip: padding-box; }
        .brrw-scroll::-webkit-scrollbar-thumb:hover { background: rgba(201,168,76,.25); background-clip: padding-box; }

        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.001ms !important;
            animation-iteration-count: 1 !important;
            scroll-behavior: auto !important;
          }
        }

        @media (max-width: 768px) {
          .desktop-only { display: none !important; }
          .sidebar { width: 100% !important; position: fixed !important; z-index: 100 !important; }
          .sidebar::before, .sidebar::after, .main-library::after { display: none; }
          .main-library::before { inset: 0; }
          .main-scroll { padding-right: 0; }
        }

        /* ── Frutiger Aero theme overrides ── */
        /* Layout: floating panels with gap */
        .library-shell[data-theme="aero"] {
          padding: 16px;
          gap: 16px;
          background: linear-gradient(180deg,#c4ecfb 0%,#8fd3f4 30%,#9fdcdf 52%,#b6e596 74%,#7cc243 100%);
          box-shadow: none !important;
          color: #083a58;
          font-family: 'Source Sans 3', sans-serif;
        }
        .library-shell[data-theme="aero"]::before {
          content: "";
          position: absolute;
          inset: 0;
          z-index: 0;
          pointer-events: none;
          background:
            radial-gradient(60% 45% at 82% 4%, rgba(255,255,240,.85), rgba(255,255,240,0) 60%),
            radial-gradient(120% 60% at 50% 112%, rgba(120,200,70,.55), transparent 60%),
            repeating-linear-gradient(108deg, rgba(255,255,255,0) 0px, rgba(255,255,255,0) 60px, rgba(255,255,255,.12) 90px, rgba(255,255,255,0) 130px);
          opacity: .78;
        }
        .library-shell[data-theme="aero"],
        .library-shell[data-theme="aero"] * {
          text-shadow: none !important;
        }
        .library-shell[data-theme="aero"] button,
        .library-shell[data-theme="aero"] input,
        .library-shell[data-theme="aero"] textarea,
        .library-shell[data-theme="aero"] select {
          font-family: 'Source Sans 3', sans-serif !important;
        }
        .library-shell[data-theme="aero"] .sidebar,
        .library-shell[data-theme="aero"] .sidebar button,
        .library-shell[data-theme="aero"] .sidebar span,
        .library-shell[data-theme="aero"] .sidebar div {
          font-family: 'Quicksand', sans-serif !important;
        }
        .library-shell[data-theme="aero"] .top-beam,
        .library-shell[data-theme="aero"] .top-beam * {
          font-family: 'Quicksand', sans-serif !important;
          font-style: normal !important;
        }
        .library-shell[data-theme="aero"] > aside.sidebar {
          border-radius: 20px !important;
          border: 1px solid rgba(255,255,255,.85) !important;
          border-right: 1px solid rgba(255,255,255,.85) !important;
          width: 278px !important;
        }
        .library-shell[data-theme="aero"] > main.main-library {
          border-radius: 20px !important;
          border: 1px solid rgba(255,255,255,.7) !important;
          border-right: 1px solid rgba(255,255,255,.7) !important;
          background: linear-gradient(180deg, rgba(255,255,255,.52), rgba(214,240,255,.34)) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.8), 0 24px 50px -28px rgba(12,80,120,.5) !important;
        }
        /* Hide dark-mode overlays and noise */
        .library-shell[data-theme="aero"] .main-library > svg:first-child { display: none; }
        /* Input/ritual area */
        [data-theme="aero"] [data-ritual]:focus-within {
          border-color: rgba(255,255,255,.95) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 0 0 3px rgba(95,179,239,.30), 0 22px 50px -24px rgba(12,80,120,.5) !important;
          background: linear-gradient(180deg, rgba(255,255,255,.62), rgba(214,240,255,.42)) !important;
        }
        [data-theme="aero"] [data-ritual] textarea::placeholder { color: rgba(8,58,88,0.6) !important; font-style: normal !important; font-family: 'Source Sans 3', sans-serif !important; }
        /* parchment panels */
        [data-theme="aero"] .parchment {
          background: linear-gradient(180deg, rgba(255,255,255,.66), rgba(214,240,255,.46)) !important;
          border-color: rgba(255,255,255,.85) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9) !important;
          color: #083a58 !important;
        }
        [data-theme="aero"] .parchment::after {
          background: linear-gradient(105deg, transparent 0%, rgba(255,255,255,.22) 46%, transparent 62%) !important;
        }
        [data-theme="aero"] .sidebar::before,
        [data-theme="aero"] .sidebar::after,
        [data-theme="aero"] .main-library::before,
        [data-theme="aero"] .main-library::after { display: none !important; }
        [data-theme="aero"] .top-beam {
          background: linear-gradient(180deg, rgba(255,255,255,.5), rgba(255,255,255,.12)) !important;
          border-bottom: 1px solid rgba(255,255,255,.55) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9) !important;
        }
        [data-theme="aero"] .top-beam::after { display: none; }
        [data-theme="aero"] .thought-card {
          background: linear-gradient(180deg, rgba(255,255,255,.7), rgba(214,240,255,.48)) !important;
          border: 1px solid rgba(255,255,255,.8) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 12px 30px -18px rgba(12,80,120,.45) !important;
          backdrop-filter: blur(8px) saturate(125%);
          -webkit-backdrop-filter: blur(8px) saturate(125%);
          color: #083a58 !important;
        }
        [data-theme="aero"] .thought-card p,
        [data-theme="aero"] .thought-card li,
        [data-theme="aero"] .thought-card [style*="rgba(8,58,88,0.85)"] {
          color: rgba(8,58,88,.92) !important;
        }
        [data-theme="aero"] .thought-card [style*="#eef1e9"],
        [data-theme="aero"] .thought-card [style*="#F7F0D4"],
        [data-theme="aero"] .parchment [style*="#eef1e9"],
        [data-theme="aero"] .parchment [style*="#F7F0D4"],
        [data-theme="aero"] .aero-glass-card [style*="#eef1e9"],
        [data-theme="aero"] .aero-glass-card [style*="#F7F0D4"] {
          color: #083a58 !important;
        }
        [data-theme="aero"] .thought-card::before,
        [data-theme="aero"] .aero-glass-card::before {
          content: "";
          position: absolute;
          left: 0;
          right: 0;
          top: 0;
          height: 44%;
          border-radius: inherit;
          background: linear-gradient(180deg, rgba(255,255,255,.42), rgba(255,255,255,0));
          pointer-events: none;
        }
        [data-theme="aero"] .thought-card:hover {
          transform: translateY(-4px);
          border-color: rgba(95,179,239,.7) !important;
          box-shadow: inset 4px 0 0 #5fb3ef, inset 0 1px 0 rgba(255,255,255,.95), 0 26px 50px -22px rgba(12,80,120,.55), 0 0 30px -8px rgba(95,179,239,.5) !important;
        }
        [data-theme="aero"] .thought-card-selected {
          border-color: rgba(95,179,239,.7) !important;
          box-shadow: inset 4px 0 0 #5fb3ef, inset 0 1px 0 rgba(255,255,255,.95), 0 26px 50px -22px rgba(12,80,120,.55) !important;
        }
        [data-theme="aero"] .nav-item:hover {
          background: linear-gradient(180deg, rgba(255,255,255,.6), rgba(214,240,255,.4)) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9) !important;
        }
        [data-theme="aero"] .nav-item-active {
          background: linear-gradient(180deg, rgba(255,255,255,.92), rgba(155,212,255,.7)) !important;
          border: 1px solid rgba(255,255,255,.95) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.95), inset 0 -2px 5px rgba(31,143,214,.18), 0 5px 14px -5px rgba(31,143,214,.55) !important;
          text-shadow: none !important;
          animation: none !important;
        }
        [data-theme="aero"] .nav-item span:first-child {
          width: 9px !important;
          height: 9px !important;
          border-radius: 50% !important;
          color: transparent !important;
          background: radial-gradient(circle at 35% 30%, #fff, #bcd9e6 60%, #8fb3c4) !important;
          box-shadow: inset 0 1px 1px rgba(255,255,255,.8) !important;
          flex: none;
        }
        [data-theme="aero"] .nav-item-active span:first-child {
          background: radial-gradient(circle at 35% 30%, #fff, #7cd2ff 45%, #1f8fd6) !important;
          box-shadow: 0 0 7px rgba(95,179,239,.7) !important;
        }
        [data-theme="aero"] .gold-divider {
          background: linear-gradient(90deg, #5fb3ef, rgba(95,179,239,0)) !important;
          box-shadow: none !important;
        }
        [data-theme="aero"] input,
        [data-theme="aero"] textarea,
        [data-theme="aero"] select {
          background-color: transparent !important;
          color: #083a58 !important;
          caret-color: #1f8fd6 !important;
        }
        [data-theme="aero"] input:focus,
        [data-theme="aero"] textarea:focus,
        [data-theme="aero"] select:focus {
          border-color: rgba(255,255,255,.95) !important;
          box-shadow: 0 0 0 3px rgba(95,179,239,.24) !important;
        }
        [data-theme="aero"] .aero-glass-button {
          background: linear-gradient(180deg, rgba(255,255,255,.70), rgba(190,228,255,.48)) !important;
          border-color: rgba(255,255,255,.82) !important;
          color: #083a58 !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 4px 10px -7px rgba(12,80,120,.42) !important;
        }
        [data-theme="aero"] .aero-glass-button:hover {
          background: linear-gradient(180deg, #fff, rgba(150,215,255,.75)) !important;
          transform: translateY(-1px);
        }
        [data-theme="aero"] .aero-glass-button:disabled {
          opacity: .45 !important;
          transform: none !important;
        }
        [data-theme="aero"] .btn-primary {
          position: relative;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,.85) !important;
          background: linear-gradient(180deg, #b6f08a 0%, #6cc62a 48%, #4ea514 100%) !important;
          color: #fff !important;
          border-radius: 12px !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 8px 20px -8px rgba(70,165,30,.65) !important;
          text-shadow: 0 1px 1px rgba(20,80,0,.35) !important;
          animation: none !important;
        }
        [data-theme="aero"] .btn-primary:hover:not(:disabled) {
          filter: none !important;
          transform: translateY(-2px) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 14px 28px -8px rgba(70,165,30,.7) !important;
        }
        [data-theme="aero"] .btn-primary:disabled {
          opacity: .45 !important;
        }
        [data-theme="aero"] .aero-glass-card,
        [data-theme="aero"] .aero-glass-dock,
        [data-theme="aero"] .aero-glass-strip,
        [data-theme="aero"] [style*="rgba(4,9,5"],
        [data-theme="aero"] [style*="rgba(5,10,6"],
        [data-theme="aero"] [style*="rgba(5,12,7"],
        [data-theme="aero"] [style*="rgba(16,24,17"],
        [data-theme="aero"] [style*="rgba(24,35,25"],
        [data-theme="aero"] [style*="rgba(13,25,16"],
        [data-theme="aero"] [style*="rgba(25,34,24"] {
          background: linear-gradient(180deg, rgba(255,255,255,.48), rgba(214,240,255,.28)) !important;
          border-color: rgba(255,255,255,.75) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.88), 0 12px 30px -20px rgba(12,80,120,.45) !important;
          color: #083a58 !important;
        }
        [data-theme="aero"] .aero-chat-bubble {
          background: linear-gradient(180deg, rgba(255,255,255,.55), rgba(214,240,255,.32)) !important;
          border: 1px solid rgba(255,255,255,.85) !important;
          border-left: 3px solid #1f8fd6 !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 10px 24px -18px rgba(12,80,120,.45) !important;
          color: #083a58 !important;
        }
        [data-theme="aero"] .aero-chat-bubble-user {
          background: linear-gradient(180deg, rgba(255,255,255,.82), rgba(155,212,255,.58)) !important;
          border-left: 1px solid rgba(255,255,255,.92) !important;
        }
        [data-theme="aero"] .aero-chat-bubble p,
        [data-theme="aero"] .aero-chat-bubble div {
          color: #083a58 !important;
        }
        [data-theme="aero"] .aero-chat-bubble div:first-child {
          color: rgba(8,58,88,.85) !important;
          font-family: 'Quicksand', sans-serif !important;
          font-size: 12px !important;
          font-weight: 700 !important;
        }
        [data-theme="aero"] .aero-map-panel {
          background: radial-gradient(circle at 50% 45%, rgba(255,255,255,.35), transparent 30%), linear-gradient(180deg, rgba(255,255,255,.42), rgba(214,240,255,.24)) !important;
          border-color: rgba(255,255,255,.75) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.88), 0 18px 40px -26px rgba(12,80,120,.45) !important;
        }
        [data-theme="aero"] .map-node,
        [data-theme="aero"] .map-node-center {
          background: linear-gradient(180deg, rgba(255,255,255,.72), rgba(155,212,255,.50)) !important;
          border-color: rgba(255,255,255,.9) !important;
          color: #083a58 !important;
          font-family: 'Quicksand', sans-serif !important;
          font-style: normal !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 8px 18px -12px rgba(12,80,120,.5) !important;
        }
        [data-theme="aero"] .map-thread {
          stroke: rgba(31,143,214,.48) !important;
        }
        [data-theme="aero"] .const-link {
          stroke: #1f8fd6;
          filter: drop-shadow(0 0 3px rgba(124,210,255,0.65));
        }
        [data-theme="aero"] .const-fog {
          background: radial-gradient(circle at 50% 42%, transparent 42%, rgba(120,190,240,0.16) 78%, rgba(60,140,200,0.28) 100%);
        }
        [data-theme="aero"] .const-ambient {
          background: radial-gradient(circle at 8% 88%, rgba(255,255,255,0.40), transparent 32%), radial-gradient(circle at 92% 12%, rgba(124,210,255,0.30), transparent 36%);
        }
        [data-theme="aero"] .const-hover-card {
          background: linear-gradient(180deg, rgba(255,255,255,0.94), rgba(214,240,255,0.86));
          border: 1px solid rgba(255,255,255,0.9);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.95), 0 18px 44px -20px rgba(12,80,120,0.55);
        }
        [data-theme="aero"] ::-webkit-scrollbar-track { background: rgba(120,190,240,.2); box-shadow: none; }
        [data-theme="aero"] ::-webkit-scrollbar-thumb { background: linear-gradient(180deg,rgba(255,255,255,.8),rgba(120,190,240,.7)); border-color: transparent; box-shadow: inset 0 1px 0 rgba(255,255,255,.9); }
        [data-theme="aero"] ::placeholder { color: rgba(8,58,88,0.6); font-style: normal; }

        /* ── Leather Journal theme overrides ── */
        .library-shell[data-theme="leather"] {
          background:
            radial-gradient(circle at 12% 84%, rgba(201,161,78,0.15), transparent 24%),
            radial-gradient(circle at 86% 10%, rgba(126,78,42,0.24), transparent 27%),
            repeating-linear-gradient(90deg, rgba(255,245,210,.018) 0 1px, transparent 1px 88px),
            linear-gradient(180deg, #3a2415 0%, #1b1009 100%);
          box-shadow: inset 0 0 150px rgba(0,0,0,0.70);
          color: #f2dfb9;
          font-family: 'Fraunces', Georgia, serif;
        }
        .library-shell[data-theme="leather"]::before {
          content: "";
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 0;
          opacity: .62;
          background:
            repeating-linear-gradient(0deg, rgba(255,248,210,.018) 0 1px, transparent 1px 5px),
            radial-gradient(circle at 50% 44%, transparent 0 58%, rgba(0,0,0,.38) 100%);
          mix-blend-mode: soft-light;
        }
        .library-shell[data-theme="leather"],
        .library-shell[data-theme="leather"] * {
          letter-spacing: 0;
        }
        .library-shell[data-theme="leather"] .sidebar::before {
          background:
            linear-gradient(90deg, rgba(232,205,150,0.12), transparent 13%, transparent 87%, rgba(0,0,0,0.36)),
            repeating-linear-gradient(0deg, transparent 0 32px, rgba(232,205,150,0.055) 32px 33px),
            repeating-linear-gradient(90deg, transparent 0 68px, rgba(0,0,0,0.16) 68px 70px);
          opacity: .76;
          animation: none;
        }
        [data-theme="leather"] .main-library::before {
          background:
            linear-gradient(90deg, rgba(0,0,0,.48), transparent 18%, transparent 84%, rgba(0,0,0,.44)),
            radial-gradient(circle at 50% 0%, rgba(232,205,150,.06), transparent 34%),
            repeating-linear-gradient(0deg, transparent 0 44px, rgba(232,205,150,.035) 44px 45px),
            ${T.stoneImg};
          opacity: .50;
          animation: none;
        }
        [data-theme="leather"] .top-beam {
          background:
            linear-gradient(180deg, rgba(89,54,29,.97), rgba(45,27,16,.98)),
            radial-gradient(circle at 50% 0%, rgba(232,205,150,.18), transparent 42%) !important;
          border-bottom: 1px solid rgba(232,205,150,.36) !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.12), inset 0 -8px 18px rgba(0,0,0,.28), 0 8px 26px rgba(0,0,0,.54) !important;
        }
        [data-theme="leather"] .top-beam::after {
          background: linear-gradient(90deg, transparent, rgba(232,205,150,.08), transparent);
          animation: none;
        }
        [data-theme="leather"] .gold-divider {
          background: linear-gradient(90deg, transparent, rgba(138,106,47,.78) 14%, rgba(232,205,150,.66) 50%, rgba(138,106,47,.78) 86%, transparent) !important;
          box-shadow: 0 0 12px rgba(201,161,78,.16) !important;
        }
        [data-theme="leather"] .gold-heading,
        [data-theme="leather"] .gold-title {
          color: #f4dfae !important;
          text-shadow: 0 1px 0 #2a190d, 0 0 13px rgba(201,161,78,.22) !important;
        }
        [data-theme="leather"] .nav-item {
          border-radius: 7px !important;
        }
        [data-theme="leather"] .nav-item:hover {
          background: linear-gradient(90deg, rgba(232,205,150,.13), rgba(91,57,33,.28)) !important;
        }
        [data-theme="leather"] .nav-item-active {
          background: linear-gradient(180deg, #ecd17c 0%, #c79a48 58%, #9c7430 100%) !important;
          border: 1px solid #7a5a26 !important;
          border-left: 1px solid #7a5a26 !important;
          color: #352415 !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.70), inset 0 -2px 5px rgba(70,45,10,.36), 0 5px 12px -7px rgba(0,0,0,.75) !important;
          text-shadow: 0 1px 0 rgba(255,245,205,.42) !important;
          animation: none !important;
        }
        [data-theme="leather"] .nav-item span:first-child {
          color: #e7c878 !important;
          text-shadow: 0 0 8px rgba(201,161,78,.38);
        }
        [data-theme="leather"] .nav-item-active span,
        [data-theme="leather"] .nav-item-active span:first-child {
          color: #352415 !important;
          text-shadow: 0 1px 0 rgba(255,245,205,.38) !important;
        }
        [data-theme="leather"] [data-ritual] {
          border-radius: 4px !important;
          border-color: rgba(205,185,140,.86) !important;
          background:
            linear-gradient(90deg, transparent 0 46px, rgba(156,58,42,.25) 46px 47px, transparent 47px),
            repeating-linear-gradient(0deg, transparent 0 33px, rgba(120,90,50,.16) 33px 34px),
            radial-gradient(120% 90% at 20% 0%, rgba(255,250,235,.78), transparent 60%),
            linear-gradient(180deg, #f8efd8, #ead9b5) !important;
          box-shadow: inset 0 1px 0 rgba(255,252,240,.74), inset 0 0 46px rgba(150,110,60,.14), 0 16px 36px -22px rgba(0,0,0,.72) !important;
        }
        [data-theme="leather"] [data-ritual]:focus-within {
          border-color: rgba(193,154,85,.88) !important;
          box-shadow: 0 0 0 1px rgba(201,161,78,.18), 0 24px 54px -28px rgba(0,0,0,.82), inset 0 0 58px rgba(150,110,60,.16) !important;
          background:
            linear-gradient(90deg, transparent 0 46px, rgba(156,58,42,.27) 46px 47px, transparent 47px),
            repeating-linear-gradient(0deg, transparent 0 33px, rgba(120,90,50,.18) 33px 34px),
            radial-gradient(120% 90% at 20% 0%, rgba(255,250,235,.86), transparent 60%),
            linear-gradient(180deg, #fff4dc, #efdfbd) !important;
        }
        [data-theme="leather"] [data-ritual] textarea::placeholder,
        [data-theme="leather"] ::placeholder {
          color: rgba(70,52,34,.54) !important;
          font-style: italic;
        }
        [data-theme="leather"] [data-ritual] textarea,
        [data-theme="leather"] [data-ritual] span {
          color: #352415 !important;
          text-shadow: none !important;
        }
        [data-theme="leather"] [data-ritual] > span:first-child {
          color: #b8893c !important;
          text-shadow: 0 1px 0 rgba(255,245,205,.48) !important;
        }
        [data-theme="leather"] .parchment {
          background:
            linear-gradient(90deg, transparent 0 34px, rgba(156,58,42,.15) 34px 35px, transparent 35px),
            repeating-linear-gradient(0deg, transparent 0 31px, rgba(120,90,50,.12) 31px 32px),
            radial-gradient(140% 80% at 12% 0%, rgba(255,252,240,.72), transparent 58%),
            linear-gradient(180deg, #f7ecd0, #ead8b4) !important;
          border-color: rgba(205,185,140,.70) !important;
          box-shadow: inset 0 1px 0 rgba(255,252,240,.72), inset 0 0 34px rgba(150,110,60,.10), 0 14px 28px -18px rgba(0,0,0,.70) !important;
          color: #352415 !important;
          text-shadow: none !important;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
        }
        [data-theme="leather"] .parchment::after {
          display: none;
        }
        [data-theme="leather"] .thought-card {
          background:
            linear-gradient(90deg, transparent 0 34px, rgba(156,58,42,.13) 34px 35px, transparent 35px),
            repeating-linear-gradient(0deg, transparent 0 31px, rgba(120,90,50,.11) 31px 32px),
            radial-gradient(130% 80% at 12% 0%, rgba(255,252,240,.78), transparent 55%),
            linear-gradient(180deg, #f8efd8, #ead8b4) !important;
          border: 1px solid rgba(205,185,140,.78) !important;
          border-top-color: rgba(255,252,240,.74) !important;
          border-radius: 4px !important;
          box-shadow: inset 0 1px 0 rgba(255,252,240,.72), inset 0 0 34px rgba(150,110,60,.10), 0 12px 24px -16px rgba(0,0,0,.72) !important;
          color: #352415 !important;
          text-shadow: none !important;
        }
        [data-theme="leather"] .thought-card *,
        [data-theme="leather"] .parchment * {
          color: #352415 !important;
          text-shadow: none !important;
        }
        [data-theme="leather"] .thought-card span:first-child,
        [data-theme="leather"] .thought-card [style*="THOUGHT"],
        [data-theme="leather"] .parchment [style*="uppercase"] {
          color: #9c7430 !important;
        }
        [data-theme="leather"] .thought-card:hover,
        [data-theme="leather"] .thought-card-selected {
          border-color: rgba(193,154,85,.86) !important;
          box-shadow: inset 4px 0 0 #b8893c, inset 0 1px 0 rgba(255,252,240,.82), 0 22px 40px -20px rgba(0,0,0,.78) !important;
        }
        [data-theme="leather"] .hover-card:hover {
          background:
            linear-gradient(90deg, transparent 0 34px, rgba(156,58,42,.14) 34px 35px, transparent 35px),
            repeating-linear-gradient(0deg, transparent 0 31px, rgba(120,90,50,.13) 31px 32px),
            radial-gradient(130% 80% at 12% 0%, rgba(255,252,240,.86), transparent 55%),
            linear-gradient(180deg, #fff3d8, #efdfbd) !important;
          box-shadow: inset 0 1px 0 rgba(255,252,240,.82), 0 18px 32px -18px rgba(0,0,0,.74) !important;
        }
        [data-theme="leather"] .plant-btn,
        [data-theme="leather"] .btn-primary {
          border: 1px solid #6a4a1f !important;
          border-radius: 6px !important;
          background: linear-gradient(180deg, #efd791 0%, #c49a4e 52%, #9c7430 100%) !important;
          color: #2c1b0c !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.75), inset 0 -2px 4px rgba(70,45,10,.45), 0 7px 16px -8px rgba(0,0,0,.8) !important;
          text-shadow: 0 1px 0 rgba(255,245,205,.45) !important;
          animation: none !important;
        }
        [data-theme="leather"] .plant-btn:hover:not(:disabled),
        [data-theme="leather"] .btn-primary:hover:not(:disabled) {
          transform: translateY(-1px) !important;
          filter: none !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.85), inset 0 -2px 4px rgba(70,45,10,.45), 0 10px 22px -9px rgba(0,0,0,.85), 0 0 18px rgba(201,161,78,.20) !important;
        }
        [data-theme="leather"] .top-beam button {
          border: 1px solid #6a4a1f !important;
          background: radial-gradient(circle at 38% 30%, #f0db9a, #bf9347 62%, #85622d) !important;
          color: #2c1b0c !important;
          box-shadow: inset 0 1px 1px rgba(255,248,210,.82), inset 0 -2px 4px rgba(70,45,10,.42), 0 5px 12px -6px rgba(0,0,0,.76) !important;
          text-shadow: 0 1px 0 rgba(255,245,205,.42) !important;
        }
        [data-theme="leather"] .top-beam button:hover:not(:disabled) {
          filter: brightness(1.06) !important;
          transform: translateY(-1px);
        }
        [data-theme="leather"] .aero-glass-button {
          background: linear-gradient(180deg, rgba(87,54,31,.62), rgba(40,25,15,.78)) !important;
          border-color: rgba(205,185,140,.34) !important;
          color: #d7bd86 !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.08), 0 6px 14px -10px rgba(0,0,0,.8) !important;
        }
        [data-theme="leather"] .aero-glass-button:hover {
          border-color: rgba(232,205,150,.52) !important;
          color: #fff1ca !important;
          transform: translateY(-1px);
        }
        [data-theme="leather"] input,
        [data-theme="leather"] textarea,
        [data-theme="leather"] select {
          color: #352415 !important;
          caret-color: #e7c878 !important;
        }
        [data-theme="leather"] input:focus,
        [data-theme="leather"] textarea:focus,
        [data-theme="leather"] select:focus {
          border-color: rgba(232,205,150,.55) !important;
          box-shadow: 0 0 0 1px rgba(201,161,78,.18), 0 0 18px rgba(201,161,78,.12) !important;
        }
        [data-theme="leather"] option,
        [data-theme="leather"] .parchment option {
          background: #24150d;
          color: #f2dfb9;
        }
        [data-theme="leather"] .aero-glass-card,
        [data-theme="leather"] .aero-glass-dock,
        [data-theme="leather"] .aero-glass-strip,
        [data-theme="leather"] [style*="rgba(4,9,5"],
        [data-theme="leather"] [style*="rgba(5,10,6"],
        [data-theme="leather"] [style*="rgba(5,12,7"],
        [data-theme="leather"] [style*="rgba(16,24,17"],
        [data-theme="leather"] [style*="rgba(24,35,25"],
        [data-theme="leather"] [style*="rgba(13,25,16"],
        [data-theme="leather"] [style*="rgba(25,34,24"] {
          background: linear-gradient(180deg, rgba(72,43,24,.88), rgba(36,21,12,.94)) !important;
          border-color: rgba(205,185,140,.32) !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.10), 0 12px 28px -20px rgba(0,0,0,.78) !important;
          color: #f2dfb9 !important;
        }
        [data-theme="leather"] .aero-chat-bubble {
          background:
            radial-gradient(120% 90% at 12% 0%, rgba(255,245,220,.10), transparent 56%),
            linear-gradient(180deg, rgba(87,54,31,.72), rgba(48,30,18,.88)) !important;
          border: 1px solid rgba(232,205,150,.34) !important;
          border-left: 3px solid #b8893c !important;
          color: #f2dfb9 !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.08), 0 10px 24px -18px rgba(0,0,0,.85) !important;
        }
        [data-theme="leather"] .aero-chat-bubble-user {
          background: linear-gradient(180deg, rgba(123,78,42,.78), rgba(68,41,24,.92)) !important;
          border-left: 1px solid rgba(232,205,150,.42) !important;
        }
        [data-theme="leather"] .aero-chat-bubble p,
        [data-theme="leather"] .aero-chat-bubble div {
          color: #f2dfb9 !important;
        }
        [data-theme="leather"] .aero-chat-bubble div:first-child {
          color: #d7bd86 !important;
        }
        [data-theme="leather"] .aero-map-panel {
          background:
            radial-gradient(circle at 50% 45%, rgba(201,161,78,.16), transparent 28%),
            linear-gradient(180deg, rgba(52,31,18,.72), rgba(25,15,9,.88)) !important;
          border-color: rgba(232,205,150,.30) !important;
          box-shadow: inset 0 0 54px rgba(0,0,0,.58), 0 12px 30px rgba(0,0,0,.42) !important;
        }
        [data-theme="leather"] .map-node,
        [data-theme="leather"] .map-node-center {
          background: linear-gradient(180deg, rgba(91,57,33,.92), rgba(42,25,15,.96)) !important;
          border-color: rgba(232,205,150,.44) !important;
          color: #fff1ca !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.10), 0 8px 18px -12px rgba(0,0,0,.9), 0 0 16px rgba(201,161,78,.14) !important;
          animation: none !important;
        }
        [data-theme="leather"] .const-link {
          stroke: rgba(231,200,120,0.85);
          filter: drop-shadow(0 0 3px rgba(201,161,78,0.50));
        }
        [data-theme="leather"] .const-fog {
          background: radial-gradient(circle at 50% 46%, transparent 30%, rgba(22,13,8,0.34) 62%, rgba(12,7,4,0.78) 90%, rgba(8,5,3,0.92) 100%);
        }
        [data-theme="leather"] .const-ambient {
          background: radial-gradient(circle at 8% 88%, rgba(201,161,78,0.14), transparent 32%), radial-gradient(circle at 92% 12%, rgba(231,200,120,0.09), transparent 36%);
        }
        [data-theme="leather"] .const-hover-card {
          background: linear-gradient(158deg, rgba(58,36,21,0.96), rgba(29,17,10,0.98));
          border: 1px solid rgba(232,205,150,0.38);
          box-shadow: 0 18px 50px -18px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,248,210,0.10), 0 0 26px rgba(201,161,78,0.12);
        }
        [data-theme="leather"] .map-thread {
          stroke: rgba(201,161,78,.50) !important;
          animation: none !important;
        }
        [data-theme="leather"] ::-webkit-scrollbar-track {
          background: rgba(22,13,8,.86);
          box-shadow: inset 0 0 10px rgba(0,0,0,.7);
        }
        [data-theme="leather"] ::-webkit-scrollbar-thumb {
          background: linear-gradient(180deg, #c9a14e, #7b4e2a);
          border-color: rgba(22,13,8,.72);
          box-shadow: inset 0 1px 0 rgba(255,248,210,.22);
        }

        .folder-field {
          background: linear-gradient(180deg, rgba(8,18,10,.96), rgba(17,31,18,.94)) !important;
          color: #f6f1da !important;
          -webkit-text-fill-color: #f6f1da !important;
          caret-color: #b8ff9c !important;
          border-color: rgba(181,205,176,.46) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 0 0 1px rgba(0,0,0,.22) !important;
          text-shadow: none !important;
        }
        .folder-field::placeholder {
          color: rgba(246,241,218,.62) !important;
          -webkit-text-fill-color: rgba(246,241,218,.62) !important;
        }
        .folder-field option {
          background: #07100a !important;
          color: #f6f1da !important;
        }
        [data-theme="aero"] .folder-field {
          background: linear-gradient(180deg, rgba(255,255,255,.94), rgba(214,240,255,.82)) !important;
          color: #083a58 !important;
          -webkit-text-fill-color: #083a58 !important;
          caret-color: #1f8fd6 !important;
          border-color: rgba(8,58,88,.55) !important;
          box-shadow: inset 0 1px 0 rgba(255,255,255,.95), 0 8px 18px -15px rgba(12,80,120,.45) !important;
        }
        [data-theme="aero"] .folder-field::placeholder {
          color: rgba(8,58,88,.8) !important;
          -webkit-text-fill-color: rgba(8,58,88,.8) !important;
        }
        [data-theme="aero"] .folder-field option {
          background: #f2fbff !important;
          color: #083a58 !important;
        }
        [data-theme="leather"] .folder-field {
          background: linear-gradient(180deg, rgba(57,34,20,.96), rgba(32,19,12,.98)) !important;
          color: #fff1ca !important;
          -webkit-text-fill-color: #fff1ca !important;
          caret-color: #e7c878 !important;
          border-color: rgba(232,205,150,.48) !important;
          box-shadow: inset 0 1px 0 rgba(255,248,210,.10), 0 8px 18px -14px rgba(0,0,0,.72) !important;
        }
        [data-theme="leather"] .folder-field::placeholder {
          color: rgba(255,241,202,.60) !important;
          -webkit-text-fill-color: rgba(255,241,202,.60) !important;
        }
        [data-theme="leather"] .folder-field option {
          background: #24150d !important;
          color: #fff1ca !important;
        }
      `}</style>
      {T.showAtmosphere && <Starfield />}
      {T.showAtmosphere && <Grain />}

      <div className="library-shell" data-theme={theme} style={{ display:"flex", height:"100vh", width:"100vw", position:"relative", zIndex:1 }}>

        {/* ══ SIDEBAR ══ */}
        {(sidebarOpen || !isMobileView) && (
          <aside className="sidebar brrw-scroll" style={{
            width: isMobileView ? "100%" : 240,
            flexShrink: 0,
            background: T.sidebar,
            backgroundImage: T.sidebarImg,
            backdropFilter: T.sidebarBackdrop,
            WebkitBackdropFilter: T.sidebarBackdrop,
            borderRight: `1px solid ${T.border}`,
            boxShadow: T.sidebarShadow,
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
            overflowX: "hidden",
            overscrollBehavior: "contain",
            position: isMobileView ? "fixed" : "relative",
            inset: isMobileView ? 0 : "auto",
            zIndex: isMobileView ? 100 : 1,
          }}>
            {/* Header */}
            <div style={{ padding:"30px 22px 14px" }}>
              <div style={{ display:"flex", alignItems:"center", gap:9, marginBottom:20 }}>
                <span style={{ color:T.titleAccent, fontSize:11, animation:"brrwPulse 4s ease-in-out infinite" }}>✦</span>
                <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10.5, letterSpacing:"3px", color:T.headerLabel }}>SECOND BRAIN</span>
                {isMobileView && <button onClick={() => setSidebarOpen(false)} style={{ marginLeft:"auto", background:"transparent", border:"none", color:T.textFaint, fontSize:20 }}>✕</button>}
              </div>
              <div>
                <div style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontWeight:400, fontSize:32, lineHeight:1, color:T.titleText, letterSpacing:"0.3px" }}>The Burrow</div>
                <div style={{ marginTop:12, height:1, width:48, background:T.rule }}/>
              </div>
            </div>

            <div className="gold-divider" style={{ height:1, margin:"0 16px 10px" }}/>

            {/* Mobile quick capture */}
            {isMobileView && (
              <div style={{ padding:"0 16px 14px" }}>
                <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:8, padding:"10px 12px" }}>
                  <textarea value={quickCapture} onChange={e => setQuickCapture(e.target.value)} placeholder="Capture a thought…" rows={2} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.5 }}/>
                  <button onClick={handleQuickCapture} disabled={!quickCapture.trim()} style={{ width:"100%", marginTop:8, padding:"8px", background:quickCapture.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : T.disabled, border:"none", borderRadius:6, color:T.textLight, fontFamily:"'JetBrains Mono',monospace", fontSize:20, letterSpacing:"0.08em" }}>✦ Plant</button>
                </div>
              </div>
            )}

            {/* Nav */}
            {(() => {
              const NavBtn = ({ id, label, count }) => {
                const active = view === id;
                return (
                  <button className={`nav-item${active ? " nav-item-active" : ""}`} onClick={() => { setView(id); setActiveFolder(null); if(isMobileView) setSidebarOpen(false); }} style={{
                    display:"flex", alignItems:"center", gap:10, width:"100%", padding:"9px 10px", borderRadius:6,
                    background: active ? T.navActiveBg : "transparent",
                    border:"none", borderLeft:`2px solid ${active ? T.navActiveBorder : "transparent"}`,
                    color: active ? T.navActiveText : T.navInactiveText, transition:"all 0.15s", marginBottom:1, cursor:"pointer",
                  }}>
                    <span style={{ color: active ? T.navActiveBorder : T.textFaint, fontSize:10 }}>✦</span>
                    <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11.5, letterSpacing:"0.12em", textTransform:"uppercase" }}>{label}</span>
                    {count !== undefined && <span style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.statFaint }}>{count}</span>}
                  </button>
                );
              };
              const SectionLabel = ({ text }) => (
                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:9, letterSpacing:"2px", color:T.sectionLabel, textTransform:"uppercase", padding:"6px 12px 4px" }}>{text}</div>
              );
              return (
                <div style={{ padding:"0 10px", marginBottom:6 }}>
                  <SectionLabel text="Thinking" />
                  <NavBtn id="inbox" label="Inbox" count={inboxThoughts.length} />
                  <NavBtn id="folders" label="Folders" count={folders.length} />
                  <NavBtn id="constellation" label="Constellation" count={constellation.length} />
                  <NavBtn id="analyse" label="Analyse Mind" />
                  <NavBtn id="journal" label="Journal" />

                  <div style={{ height:1, background:T.navSep, margin:"8px 2px" }}/>
                  <SectionLabel text="Learning" />
                  <NavBtn id="library" label="The Library" />
                  <NavBtn id="shelf" label="The Shelf" count={shelf.length} />
                  <NavBtn id="rabbithole" label="Rabbit Holes" count={rabbitHoles.length} />

                  <div style={{ height:1, background:T.navSep, margin:"8px 2px" }}/>
                  <NavBtn id="favourites" label="Favourites" />
                </div>
              );
            })()}

            <div className="gold-divider" style={{ height:1, margin:"4px 16px 10px" }}/>

            {/* Folders */}
            <div style={{ flex:"0 0 auto", overflowY:"visible", padding:"0 12px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"0 4px 8px" }}>
                <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", textTransform:"uppercase" }}>Folders</span>
                <button className="aero-glass-button" onClick={() => setShowNewFolder(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.moss, background:`linear-gradient(135deg, rgba(120,147,79,0.18), rgba(184,255,156,0.08))`, border:`1px solid ${T.moss}50`, borderRadius:4, width:22, height:22, lineHeight:1, padding:0 }}>+</button>
              </div>

              {showNewFolder && (
                <div style={{ marginBottom:10 }}>
                  <input className="folder-field" value={newFolderInput} onChange={e => setNewFolderInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter") handleAddFolder(); if(e.key==="Escape") setShowNewFolder(false); }} placeholder="folder name…" autoFocus style={{ width:"100%", border:`1px solid ${T.border}`, borderRadius:5, padding:"6px 10px", fontSize:20, color:T.text, outline:"none" }}/>
                </div>
              )}

              {folders.map(f => (
                <div key={f.id} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:2 }}>
                  <button className={`nav-item${activeFolder?.id === f.id ? " nav-item-active" : ""}`} onClick={() => { goFolder(f); if(isMobileView) setSidebarOpen(false); }} style={{
                    flex:1, display:"flex", alignItems:"center", gap:8, padding:"7px 10px", borderRadius:5,
                    background: activeFolder?.id === f.id ? "linear-gradient(90deg, rgba(127,159,106,0.22), rgba(184,255,156,0.08))" : "transparent",
                    borderLeft: `2px solid ${activeFolder?.id === f.id ? T.moss : "transparent"}`,
                    border:"none", cursor:"pointer", transition:"all 0.15s",
                  }}>
                    <span style={{ width:7, height:7, borderRadius:"50%", background:folderColor(f.id, folders), display:"inline-block", flexShrink:0 }}/>
                    <span style={{ fontFamily:"'Fraunces',serif", fontSize:18, color:T.textLight }}>{f.name}</span>
                    <span style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>{folderItemCount(f.id)}</span>
                  </button>
                  <button onClick={() => handleDeleteFolder(f.id)} style={{ background:"transparent", border:"none", color:T.textFaint, fontSize:11, padding:"4px 6px" }}>✕</button>
                </div>
              ))}
            </div>

            <div style={{ marginTop:"auto", padding:"10px 22px 18px", borderTop:`1px solid ${T.footerBorder}` }}>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.5px", color:T.statText }}>{thoughts.length + rabbitHoles.length + shelf.length} items · {folders.length} folders</div>
              <div style={{ marginTop:6, fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.5px", color:T.statFaint }}>{aiCallCount} AI calls this session</div>
              <div style={{ marginTop:12 }}>
                <div style={{ marginBottom:6, fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.statFaint, letterSpacing:"0.12em", textTransform:"uppercase" }}>AI Provider</div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
                  {[["claude","Claude"],["openrouter","Free OpenRouter"]].map(([id, label]) => (
                    <button key={id} onClick={() => setAiProviderAndPersist(id)} style={{ minHeight:28, padding:"5px 6px", borderRadius:7, border:`1px solid ${aiProvider===id ? T.gold : T.borderSoft}`, background: aiProvider===id ? T.vine : "transparent", color: aiProvider===id ? T.gold : T.textFaint, fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.02em", cursor:"pointer", transition:"all .2s" }}>{label}</button>
                  ))}
                </div>
                {aiFallbackNotice && (
                  <div style={{ marginTop:7, fontFamily:"'JetBrains Mono',monospace", fontSize:10, lineHeight:1.4, color:T.textFaint }}>
                    {aiFallbackNotice}
                  </div>
                )}
              </div>
              <div style={{ marginTop:12, display:"grid", gridTemplateColumns:"1fr", gap:6 }}>
                {[["dark","Dark"],["aero","Aero"],["leather","Leather Journal"]].map(([id, label]) => (
                  <button key={id} onClick={() => setThemeAndPersist(id)} style={{ flex:1, padding:"5px 0", borderRadius:7, border:`1px solid ${theme===id ? T.gold : T.borderSoft}`, background: theme===id ? T.vine : "transparent", color: theme===id ? T.gold : T.textFaint, fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.06em", cursor:"pointer", transition:"all .2s" }}>{label}</button>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* ══ MAIN ══ */}
        <main className="main-library" style={{ flex:"1 1 0", minWidth:0, width:0, maxWidth:"100%", display:"flex", flexDirection:"column", overflow:"hidden", position:"relative", background:T.panel, backgroundImage: T.panelImg, backdropFilter: T.panelBackdrop, WebkitBackdropFilter: T.panelBackdrop, boxShadow: T.panelShadow }}>
          <svg style={{ position:"absolute", inset:0, width:"100%", height:"100%", pointerEvents:"none", zIndex:0 }}>
            <filter id="contentNoise"><feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0.038"/></feComponentTransfer></filter>
            <rect width="100%" height="100%" filter="url(#contentNoise)" opacity="0.7"/>
          </svg>

          {/* Top bar */}
          <div className="top-beam" style={{ padding: isMobileView ? "12px 20px" : "12px 20px", display:"flex", alignItems:"center", gap:12, flexShrink:0 }}>
            {isMobileView && (
              <button onClick={() => setSidebarOpen(true)} style={{ background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, color:T.textMute, padding:"5px 10px", fontSize:14 }}>☰</button>
            )}
            <div style={{ display:"flex", alignItems:"center", gap:13, flex:1 }}>
              <span style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:27, fontWeight:400, color:T.titleText, letterSpacing:"0.3px" }}>
                {view === "inbox" && "Inbox"}
                {view === "folder" && activeFolder && activeFolder.name}
                {view === "folders" && "Folders"}
                {view === "new" && "New Thought"}
                {view === "dialogue" && (activeDialogue?.title || "Dialogue")}
                {view === "constellation" && (activeConstNode ? "Constellation ✦ Node" : "Constellation")}
                {view === "favourites" && "Favourites"}
                {view === "analyse" && "Analyse Mind"}
                {view === "journal" && "Journal"}
                {view === "library" && "The Library"}
                {view === "shelf" && "The Shelf"}
                {view === "rabbithole" && (activeRabbitHole ? activeRabbitHole.title : "Rabbit Holes")}
              </span>
            </div>

            {/* Action buttons */}
            {(view === "inbox" || view === "folder") && (
              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                <button onClick={() => { setNodeType("thought"); setTargetFolder(activeFolder?.id || null); setView("new"); }} style={{ display:"flex", alignItems:"center", gap:9, padding:"11px 24px", borderRadius:30, border:"1px solid rgba(201,168,76,0.5)", background:"linear-gradient(180deg, #d8bd6a, #c9a84c)", color:"#16140a", fontFamily:"'JetBrains Mono',monospace", fontWeight:600, fontSize:13, letterSpacing:"1.5px", cursor:"pointer", boxShadow:"0 8px 24px -10px rgba(201,168,76,0.6), inset 0 1px 0 rgba(255,255,255,0.4)", transition:"transform 0.3s ease, box-shadow 0.3s ease" }}
                  onMouseEnter={e => { e.currentTarget.style.transform="translateY(-2px)"; e.currentTarget.style.boxShadow="0 14px 32px -10px rgba(201,168,76,0.75), inset 0 1px 0 rgba(255,255,255,0.5)"; }}
                  onMouseLeave={e => { e.currentTarget.style.transform=""; e.currentTarget.style.boxShadow="0 8px 24px -10px rgba(201,168,76,0.6), inset 0 1px 0 rgba(255,255,255,0.4)"; }}>
                  <span style={{ fontSize:11 }}>✦</span> THOUGHT
                </button>
                <span style={{ position:"relative" }}>
                  <button title="New Rabbit Hole" onClick={() => setShowQuickHole(v => !v)} style={{ width:40, height:40, display:"flex", alignItems:"center", justifyContent:"center", borderRadius:"50%", border:`1px solid ${showQuickHole ? "rgba(201,168,76,0.45)" : "rgba(124,150,120,0.16)"}`, background:"rgba(61,74,62,0.14)", color:showQuickHole ? "#c9a84c" : "rgba(124,150,120,0.7)", cursor:"pointer", fontSize:16, transition:"all 0.3s ease" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor="rgba(201,168,76,0.45)"; e.currentTarget.style.color="#c9a84c"; }}
                    onMouseLeave={e => { if (!showQuickHole) { e.currentTarget.style.borderColor="rgba(124,150,120,0.16)"; e.currentTarget.style.color="rgba(124,150,120,0.7)"; } }}>🐇</button>
                  {showQuickHole && (
                    <>
                      <div onClick={() => setShowQuickHole(false)} style={{ position:"fixed", inset:0, zIndex:19 }}/>
                      <div onClick={e => e.stopPropagation()} className="parchment" style={{ position:"absolute", zIndex:20, top:"100%", right:0, marginTop:6, width:260, border:`1px solid ${T.paperEdge}`, borderRadius:8, boxShadow:"0 18px 40px -16px rgba(0,0,0,0.55)", padding:12 }}>
                        <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:8 }}>NEW RABBIT HOLE</div>
                        <input value={newHoleTitle} onChange={e => setNewHoleTitle(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && newHoleTitle.trim()) { handleStartCustomHole(); setShowQuickHole(false); } }} placeholder="What do you want to explore?" autoFocus style={{ width:"100%", background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 9px", fontFamily:"'Fraunces',serif", fontSize:16, color:T.text, marginBottom:8, boxSizing:"border-box" }}/>
                        <button onClick={() => { handleStartCustomHole(); setShowQuickHole(false); }} disabled={!newHoleTitle.trim()} style={{ width:"100%", fontFamily:"'JetBrains Mono',monospace", fontSize:12, fontWeight:600, letterSpacing:"0.06em", color:"#16140a", background: newHoleTitle.trim() ? "linear-gradient(180deg,#d8bd6a,#c9a84c)" : T.disabled, border:"none", borderRadius:5, padding:"8px 10px", cursor:newHoleTitle.trim() ? "pointer" : "default" }}>✦ Start</button>
                      </div>
                    </>
                  )}
                </span>
                {view === "folder" && (
                  <button title="Search this folder" onClick={() => setFolderSearchOpen(o => !o)} style={{ width:40, height:40, display:"flex", alignItems:"center", justifyContent:"center", borderRadius:"50%", border:`1px solid ${folderSearchOpen ? "rgba(201,168,76,0.45)" : "rgba(124,150,120,0.16)"}`, background:"rgba(61,74,62,0.14)", color:folderSearchOpen ? "#c9a84c" : "rgba(124,150,120,0.7)", cursor:"pointer", fontSize:16, transition:"all 0.3s ease" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor="rgba(201,168,76,0.45)"; e.currentTarget.style.color="#c9a84c"; }}
                    onMouseLeave={e => { if (!folderSearchOpen) { e.currentTarget.style.borderColor="rgba(124,150,120,0.16)"; e.currentTarget.style.color="rgba(124,150,120,0.7)"; } }}>🔎</button>
                )}
              </div>
            )}
            {view === "dialogue" && (
              <button onClick={() => { setView(activeDialogue?.folder_id ? "folder" : "inbox"); setActiveDialogue(null); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 11px" }}>← back</button>
            )}
            {view === "rabbithole" && activeRabbitHole && (
              <button onClick={() => { setActiveRabbitHole(null); setView("rabbithole"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 11px" }}>← back</button>
            )}

            {view === "new" && (
              <button onClick={() => setView(targetFolder ? "folder" : "inbox")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 11px" }}>← back</button>
            )}
            {view === "analyse" && (
              <button className="btn-primary" onClick={handleAnalyse} disabled={analysisLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background:analysisLoading ? T.disabled : `linear-gradient(135deg, ${T.mossDark}, ${T.purpleHi})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>{analysis ? "↻ Re-run" : "Run analysis"}</button>
            )}
            {view === "constellation" && activeConstNode && (
              <button onClick={() => { setActiveConstNode(null); setView("constellation"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 11px" }}>← back</button>
            )}
          </div>

          {/* ══ VIEWS ══ */}
          <div className="main-scroll brrw-scroll" style={{ flex:"1 1 0", minWidth:0, width:"100%", overflowY:"auto", overflowX:"hidden" }}>

            {/* ── INBOX ── */}
            {view === "inbox" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px" }}>
                {!isMobileView && (
                  <div data-ritual="1" style={{ position:"relative", padding:"30px 32px 22px", borderRadius:7, border:`1px solid ${T.inputBorder}`, background:T.inputBg, boxShadow:T.inputShadow, marginBottom:38 }}>
                    <span style={{ position:"absolute", top:16, left:16, color:T.titleAccent, fontSize:10, animation:"brrwPulse 3.5s ease-in-out infinite" }}>✦</span>
                    <textarea value={quickCapture} onChange={e => setQuickCapture(e.target.value)} onKeyDown={e => { if(e.key==="Enter" && (e.metaKey||e.ctrlKey)) handleQuickCapture(); }} placeholder="Think out loud…  ⌘↵ to plant" rows={2} style={{ width:"100%", background:"transparent", border:"none", outline:"none", color:T.inputText, fontFamily:"'Newsreader',serif", fontSize:23, lineHeight:1.5, letterSpacing:"0.2px", padding:"2px 0 0 6px", resize:"none" }}/>
                    <div style={{ display:"flex", alignItems:"flex-end", justifyContent:"space-between", marginTop:14, paddingTop:14, borderTop:`1px solid ${T.inputDivider}` }}>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"1.2px", color:T.inputHint }}>goes to inbox · sort into folders later</span>
                      <button ref={plantBtnRef} className="plant-btn" onClick={handleQuickCapture} disabled={!quickCapture.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontWeight:600, fontSize:13, letterSpacing:"1.5px", padding:"11px 24px", cursor:"pointer", display:"flex", alignItems:"center", gap:9 }}>
                        <span style={{ fontSize:11 }}>✦</span> PLANT
                      </button>
                    </div>
                  </div>
                )}

                {inboxThoughts.length === 0 ? (
                  <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", textAlign:"center", padding:"90px 20px 60px" }}>
                    <span style={{ color:"#c9a84c", fontSize:22, opacity:0.55, animation:"brrwPulse 4s ease-in-out infinite", marginBottom:22 }}>✦</span>
                    <div style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:26, color:T.text, marginBottom:12 }}>The burrow is quiet.</div>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12.5, letterSpacing:"0.6px", lineHeight:1.7, color:T.textMute, maxWidth:340 }}>Plant a thought above to begin.</div>
                  </div>
                ) : (
                  <div className="inbox-desk" style={{ display:"flex", flexDirection:"column", gap:16 }}>
                  {inboxThoughts.map((t, i) => (
                    <div key={t.id} className={`inbox-artefact ${(t.reflection || (t.tags||[]).length || (t.messages||[]).length || t.updated_at > t.created_at) ? "artefact-handled" : "artefact-fresh"}${selectedThought?.id === t.id ? " artefact-open" : ""}`} style={{ position:"relative" }}>
                      <ThoughtCard thought={t} folders={folders} isSelected={selectedThought?.id === t.id} themeTokens={T} theme={theme}
                        index={inboxFirstLoad.current ? i : undefined}
                        isNew={t.id === newestId}
                        rabbitHole={rabbitHoles.find(h => h.id === t.rabbit_hole_id)}
                        onRabbitHoleClick={() => openThoughtRabbitHole(rabbitHoles.find(h => h.id === t.rabbit_hole_id))}
                        onClick={() => {
                          inboxFirstLoad.current = false;
                          if (t.type === "dialogue") openDialogue(t);
                          else setSelectedThought(selectedThought?.id === t.id ? null : t);
                        }}/>
                      {selectedThought?.id === t.id && t.type !== "dialogue" && (
                        <div className="fade parchment" style={{ border:`1px solid ${T.paperEdge}`, borderRadius:8, padding:"14px 16px", marginTop:-4, marginBottom:8 }}>
                          {t.type === "transcript" && renderTranscriptDetails(t)}
                          {t.reflection && (
                            <div style={{ borderLeft:`3px solid ${T.moss}`, paddingLeft:12, marginBottom:12 }}>
                              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.14em", marginBottom:5 }}>◈ REFLECTION</div>
                              <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontStyle:"italic", lineHeight:1.65, color:T.textMute }}>{t.reflection}</p>
                            </div>
                          )}
                          {editingThought?.id === t.id && (
                            <div style={{ marginBottom:10 }}>
                              <textarea value={editingThought.text} onChange={e => setEditingThought({ id: t.id, text: e.target.value })} rows={4} style={{ width:"100%", fontFamily:"'Newsreader',serif", fontSize:17, color:T.textLight, background:"rgba(61,74,62,0.18)", border:`1px solid rgba(201,168,76,0.35)`, borderRadius:6, padding:"10px 12px", resize:"vertical", boxSizing:"border-box", outline:"none" }} autoFocus />
                              <div style={{ display:"flex", gap:6, marginTop:6 }}>
                                <button onClick={handleSaveThoughtEdit} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#16140a", background:"linear-gradient(180deg,#d8bd6a,#c9a84c)", border:"none", borderRadius:4, padding:"4px 12px" }}>Save</button>
                                <button onClick={() => setEditingThought(null)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"4px 10px" }}>Cancel</button>
                              </div>
                            </div>
                          )}
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
                            {renderFolderAssignment(t.folder_id, folderId => handleMoveToFolder(t.id, folderId), "Thought folder")}
                            {t.type !== "transcript" && <button onClick={() => setEditingThought(editingThought?.id === t.id ? null : { id: t.id, text: t.content || "" })} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#c9a84c", background:"transparent", border:`1px solid rgba(201,168,76,0.45)`, borderRadius:4, padding:"4px 10px" }}>✎ Edit</button>}
                            <span style={{ position:"relative" }}>
                              <button onClick={() => setRabbitHolePickerFor(rabbitHolePickerFor === t.id ? null : t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.moss, background:"transparent", border:`1px solid ${T.moss}60`, borderRadius:4, padding:"4px 10px", cursor:"pointer" }}>🐇 Send to Rabbit Hole</button>
                              {rabbitHolePickerFor === t.id && renderRabbitHolePicker(t)}
                            </span>
                            <button onClick={() => handleDeleteThought(t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"4px 10px" }}>🗑 Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  </div>
                )}
              </div>
            )}

            {/* ── FOLDERS INDEX ── */}
            {view === "folders" && (
              <div style={{ maxWidth:860, margin:"0 auto", padding:"24px 20px 80px" }}>
                {folders.length === 0 ? (
                  <div style={{ textAlign:"center", padding:"70px 0", color:T.textFaint }}>
                    <div style={{ fontSize:36, marginBottom:14 }}>✦</div>
                    <p style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:22, color:T.text, marginBottom:8 }}>No folders yet.</p>
                    <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, letterSpacing:"0.06em", color:T.textFaint }}>Create one from the sidebar, then use it for thoughts, rabbit holes, and shelf items.</p>
                  </div>
                ) : (
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(240px, 1fr))", gap:14 }}>
                    {folders.map(f => {
                      const thoughtCount = folderThoughts(f.id).length;
                      const holeCount = folderRabbitHoles(f.id).length;
                      const shelfCount = folderShelfItems(f.id).length;
                      return (
                        <button key={f.id} onClick={() => goFolder(f)} className="thought-card hover-card" style={{ textAlign:"left", border:"none", borderRadius:8, padding:"18px 20px", cursor:"pointer" }}>
                          <div style={{ display:"flex", alignItems:"center", gap:9, marginBottom:12 }}>
                            <span style={{ width:9, height:9, borderRadius:"50%", background:folderColor(f.id, folders), boxShadow:`0 0 14px ${folderColor(f.id, folders)}88`, flexShrink:0 }}/>
                            <div style={{ fontFamily:"'Newsreader',serif", fontSize:22, color:T.text, lineHeight:1.2 }}>{f.name}</div>
                          </div>
                          <div style={{ display:"flex", flexDirection:"column", gap:5, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.05em" }}>
                            <span>{thoughtCount} thoughts</span>
                            <span>{holeCount} rabbit holes</span>
                            <span>{shelfCount} shelf items</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── FOLDER VIEW ── */}
            {view === "folder" && activeFolder && (
              <div style={{ maxWidth: folderRabbitHoles(activeFolder.id).length ? 1100 : 720, margin:"0 auto", padding:"24px 20px" }}>
                {folderRabbitHoles(activeFolder.id).length > 0 && (
                  <div style={{ marginBottom:28 }}>
                    <FolderMap folderId={activeFolder.id} rabbitHoles={rabbitHoles} thoughts={thoughts} onOpenHole={handleOpenHole} theme={theme} highlightIds={folderSearchHighlights} />
                    {folderSearchOpen && (
                      <section style={{ marginTop:14, border:`1px solid ${T.borderSoft}`, borderRadius:12, padding:"16px 18px", background:T.panel }}>
                        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12 }}>
                          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.16em", textTransform:"uppercase", color:T.textFaint }}>🔎 Search this folder</div>
                          <button onClick={clearFolderSearch} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"5px 10px", cursor:"pointer" }}>Clear Chat</button>
                        </div>
                        {folderSearchMessages.length === 0 && (
                          <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:15, color:T.textFaint, margin:"6px 0 14px" }}>Ask anything about the rabbit holes in this folder. Cited sources light up on the map above.</p>
                        )}
                        {folderSearchMessages.length > 0 && (
                          <div style={{ maxHeight:320, overflowY:"auto", display:"flex", flexDirection:"column", gap:10, marginBottom:14 }}>
                            {folderSearchMessages.map((m, i) => m.role === "user" ? (
                              <div key={i} style={{ alignSelf:"flex-end", maxWidth:"80%", fontFamily:"'Newsreader',serif", fontSize:16, lineHeight:1.5, color:T.textLight, background:T.vine, border:`1px solid ${T.borderSoft}`, borderRadius:"10px 10px 2px 10px", padding:"8px 12px" }}>{m.content}</div>
                            ) : (
                              <div key={i} style={{ alignSelf:"flex-start", maxWidth:"92%", fontFamily:"'Fraunces',serif", fontSize:16, lineHeight:1.65, color:T.text, whiteSpace:"pre-wrap" }}>
                                {m.content ? renderFolderSearchContent(m.content) : <span style={{ color:T.textFaint, fontStyle:"italic" }}>thinking…</span>}
                              </div>
                            ))}
                          </div>
                        )}
                        <div style={{ display:"flex", gap:8 }}>
                          <input
                            value={folderSearchInput}
                            onChange={e => setFolderSearchInput(e.target.value)}
                            onKeyDown={e => { if (e.key === "Enter") handleFolderSearchSend(); }}
                            placeholder="Search your research in this folder…"
                            style={{ flex:1, fontFamily:"'Newsreader',serif", fontSize:16, color:T.textLight, background:"rgba(61,74,62,0.18)", border:`1px solid ${T.border}`, borderRadius:6, padding:"9px 12px", outline:"none" }}
                          />
                          <button onClick={handleFolderSearchSend} disabled={folderSearchLoading || !folderSearchInput.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#16140a", background:"linear-gradient(180deg,#d8bd6a,#c9a84c)", border:"none", borderRadius:6, padding:"9px 16px", cursor:folderSearchLoading ? "default" : "pointer", opacity:folderSearchLoading || !folderSearchInput.trim() ? 0.55 : 1 }}>
                            {folderSearchLoading ? "…" : "Send"}
                          </button>
                        </div>
                      </section>
                    )}
                  </div>
                )}
                <div style={{ maxWidth:720, margin:"0 auto" }}>
                {folderItemCount(activeFolder.id) === 0 ? (
                  <div style={{ textAlign:"center", padding:"60px 0", color:T.textFaint }}>
                    <div style={{ fontSize:36, marginBottom:14 }}>✦</div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, lineHeight:1.7 }}>This folder is empty.<br/>Add thoughts, rabbit holes, or shelf items here.</p>
                  </div>
                ) : (
                  <>
                  {folderThoughts(activeFolder.id).map(t => (
                    <div key={t.id}>
                      <ThoughtCard thought={t} folders={folders} isSelected={selectedThought?.id === t.id} themeTokens={T} onClick={() => {
                        if (t.type === "dialogue") openDialogue(t);
                        else setSelectedThought(selectedThought?.id === t.id ? null : t);
                      }}/>
                      {selectedThought?.id === t.id && t.type !== "dialogue" && (
                        <div className="fade parchment" style={{ border:`1px solid ${T.paperEdge}`, borderRadius:8, padding:"14px 16px", marginTop:-4, marginBottom:8 }}>
                          {t.type === "transcript" && renderTranscriptDetails(t)}
                          {t.reflection && (
                            <div style={{ borderLeft:`3px solid ${T.moss}`, paddingLeft:12, marginBottom:12 }}>
                              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.14em", marginBottom:5 }}>◈ REFLECTION</div>
                              <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontStyle:"italic", lineHeight:1.65, color:T.textMute }}>{t.reflection}</p>
                            </div>
                          )}
                          {editingThought?.id === t.id && (
                            <div style={{ marginBottom:10 }}>
                              <textarea value={editingThought.text} onChange={e => setEditingThought({ id: t.id, text: e.target.value })} rows={4} style={{ width:"100%", fontFamily:"'Newsreader',serif", fontSize:17, color:T.textLight, background:"rgba(61,74,62,0.18)", border:`1px solid rgba(201,168,76,0.35)`, borderRadius:6, padding:"10px 12px", resize:"vertical", boxSizing:"border-box", outline:"none" }} autoFocus />
                              <div style={{ display:"flex", gap:6, marginTop:6 }}>
                                <button onClick={handleSaveThoughtEdit} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#16140a", background:"linear-gradient(180deg,#d8bd6a,#c9a84c)", border:"none", borderRadius:4, padding:"4px 12px" }}>Save</button>
                                <button onClick={() => setEditingThought(null)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"4px 10px" }}>Cancel</button>
                              </div>
                            </div>
                          )}
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                            {renderFolderAssignment(t.folder_id, folderId => handleMoveToFolder(t.id, folderId), "Thought folder")}
                            {t.type !== "transcript" && <button onClick={() => setEditingThought(editingThought?.id === t.id ? null : { id: t.id, text: t.content || "" })} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#c9a84c", background:"transparent", border:`1px solid rgba(201,168,76,0.45)`, borderRadius:4, padding:"4px 10px" }}>✎ Edit</button>}
                            <span style={{ position:"relative" }}>
                              <button onClick={() => setRabbitHolePickerFor(rabbitHolePickerFor === t.id ? null : t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.moss, background:"transparent", border:`1px solid ${T.moss}60`, borderRadius:4, padding:"4px 10px", cursor:"pointer" }}>🐇 Send to Rabbit Hole</button>
                              {rabbitHolePickerFor === t.id && renderRabbitHolePicker(t)}
                            </span>
                            <button onClick={() => handleDeleteThought(t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"4px 10px" }}>🗑 Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {folderShelfItems(activeFolder.id).length > 0 && (
                    <section style={{ marginTop:24 }}>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:10 }}>SHELF</div>
                      {folderShelfItems(activeFolder.id).map(item => (
                        <div key={item.id} className="thought-card" style={{ padding:"18px 20px 16px", borderRadius:8, marginBottom:8 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", gap:12, alignItems:"flex-start", marginBottom:8 }}>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.moss, letterSpacing:"1.5px", textTransform:"uppercase" }}>{item.status}</span>
                            {renderFolderAssignment(item.folder_id, folderId => handleMoveShelfItemToFolder(item, folderId), "Shelf item folder")}
                          </div>
                          <div style={{ fontFamily:"'Newsreader',serif", fontSize:18, color:T.text, lineHeight:1.4, marginBottom:item.note ? 8 : 0 }}>{item.title}</div>
                          {item.note && <p style={{ fontFamily:"'Fraunces',serif", fontSize:15, color:T.textMute, lineHeight:1.55, margin:"0 0 10px" }}>{item.note}</p>}
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", borderTop:`1px solid ${T.borderSoft}`, paddingTop:10 }}>
                            <button onClick={() => { setActiveFolder(null); setView("shelf"); openShelfEdit(item); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:3, padding:"3px 8px" }}>edit</button>
                            <button onClick={() => deleteShelfItem(item.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:3, padding:"3px 8px" }}>delete</button>
                          </div>
                        </div>
                      ))}
                    </section>
                  )}
                  </>
                )}
                </div>
              </div>
            )}

            {/* ── NEW THOUGHT FORM ── */}
            {view === "new" && (
              <div style={{ maxWidth:640, margin:"0 auto", padding:"28px 20px" }}>
                <div style={{ marginBottom:12 }}>
                  <label style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, display:"block", marginBottom:6 }}>FOLDER (optional)</label>
                  <select value={targetFolder || ""} onChange={e => setTargetFolder(e.target.value || null)} className="folder-field" style={{ border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 10px", fontFamily:"'Fraunces',serif", fontSize:18, color:T.text, width:"100%" }}>
                    <option value="">Inbox (no folder)</option>
                    {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>

                <div className="parchment" style={{ border:`1px solid ${thoughtInput ? T.moss+"80" : T.border}`, borderRadius:8, padding:"14px 16px", marginBottom:12, transition:"all 0.2s" }}>
                  <textarea value={thoughtInput} onChange={e => setThoughtInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleAddThought(); }} placeholder="What are you thinking? ⌘↵ to plant" rows={4} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.65 }}/>
                </div>

                <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:10 }}>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:5 }}>SOURCE (optional)</div>
                  <input value={sourceInput} onChange={e => setSourceInput(e.target.value)} placeholder="URL that prompted this…" style={{ width:"100%", background:"transparent", border:"none", fontSize:20, color:T.text }}/>
                </div>

                <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:18 }}>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:5 }}>TAGS (comma separated)</div>
                  <input value={tagInput} onChange={e => setTagInput(e.target.value)} placeholder="philosophy, identity…" style={{ width:"100%", background:"transparent", border:"none", fontSize:18, color:T.text }}/>
                </div>

                <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
                  <button onClick={() => setView(targetFolder ? "folder" : "inbox")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"9px 16px" }}>cancel</button>
                  <button className="btn-primary" onClick={handleAddThought} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"9px 20px", letterSpacing:"0.06em" }}>Plant ↓</button>
                </div>
              </div>
            )}

            {/* ── DIALOGUE ── */}
            {view === "dialogue" && activeDialogue && (
              <div style={{ display:"flex", height:"100%", overflow:"hidden" }}>
                {/* Chat */}
                <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
                  {/* Mode toggle */}
                  <div style={{ padding:"10px 20px", borderBottom:`1px solid ${T.borderSoft}`, display:"flex", gap:8, alignItems:"center" }}>
                    <button className="aero-glass-button" onClick={() => setDialogueMode("ai")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: dialogueMode==="ai" ? "#F7F0D4" : T.textMute, background: dialogueMode==="ai" ? `linear-gradient(135deg, ${T.purple}, ${T.purpleHi})` : "transparent", border:`1px solid ${dialogueMode==="ai" ? T.purple : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>◈ AI Dialogue</button>
                    <button className="aero-glass-button" onClick={() => { setDialogueMode("socratic"); handleGetSocratic(); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: dialogueMode==="socratic" ? "#F7F0D4" : T.textMute, background: dialogueMode==="socratic" ? `linear-gradient(135deg, ${T.brown}, ${T.brownHi})` : "transparent", border:`1px solid ${dialogueMode==="socratic" ? T.brown : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>? Socratic</button>
                    <button onClick={() => handleDeleteThought(activeDialogue.id)} style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"5px 10px" }}>🗑</button>
                  </div>

                  {dialogueMode === "ai" ? (
                    <>
                      <div ref={chatScrollRef} style={{ flex:1, overflowY:"auto", padding:"20px 24px" }}>
                        <div style={{ maxWidth:640, margin:"0 auto" }}>
                          {activeDialogue.messages?.length === 0 && (
                            <div style={{ textAlign:"center", padding:"50px 0", color:T.textFaint }}>
                              <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, lineHeight:1.7 }}>Start the conversation below.</p>
                            </div>
                          )}
                          {activeDialogue.messages?.map((msg, i) => (
                            <div key={i} className="fade" style={{ marginBottom:16, display:"flex", flexDirection: msg.role==="user" ? "row-reverse" : "row" }}>
                              <div className={`${msg.role === "user" ? "" : "parchment "}aero-chat-bubble${msg.role === "user" ? " aero-chat-bubble-user" : ""}`} style={{ maxWidth:"80%", background: msg.role==="user" ? "linear-gradient(135deg, rgba(35,74,54,0.94), rgba(12,28,19,0.94))" : undefined, border:`1px solid ${msg.role==="user" ? T.purpleHi+"90" : T.paperEdge}`, borderLeft: msg.role==="user" ? `1px solid ${T.purpleHi}90` : `3px solid ${T.moss}`, borderRadius:10, padding:"11px 14px", boxShadow: msg.role==="user" ? "0 7px 18px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)" : undefined }}>
                                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color: msg.role==="user" ? T.textLight : T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:5 }}>{msg.role==="user" ? "you" : `◈ ${aiProviderLabel}`}</div>
                                <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.65, color:msg.role==="user" ? T.textLight : T.text, whiteSpace:"pre-wrap" }}>{msg.content || (msg.role === "assistant" ? (chatLoading ? "Thinking…" : "No response came through. Try again.") : "")}</p>
                              </div>
                            </div>
                          ))}
                          {chatLoading && (
                            <div style={{ display:"flex", gap:4, padding:"10px 0" }}>
                              {[0,1,2].map(i => <span key={i} style={{ width:6, height:6, borderRadius:"50%", background:T.moss, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="aero-glass-dock" style={{ display: holeMode === "chat" ? "block" : "none", borderTop:`1px solid ${T.borderSoft}`, padding:"14px 20px", background:"linear-gradient(180deg, rgba(16,24,17,0.86), rgba(5,10,6,0.94))" }}>
                        <div style={{ maxWidth:640, margin:"0 auto" }}>
                          <div className="parchment" style={{ border:`1px solid ${chatInput ? T.purple+"80" : T.border}`, borderRadius:9, padding:"11px 14px", marginBottom:8, transition:"all 0.2s" }}>
                            <textarea ref={chatInputRef} value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleSendChat(); }} placeholder="Continue… ⌘↵ to send" rows={2} disabled={chatLoading} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.6 }}/>
                          </div>
                          <div style={{ display:"flex", justifyContent:"space-between" }}>
                            <button onClick={handleCrystallize} disabled={!activeDialogue.messages?.length || chatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: activeDialogue.messages?.length ? T.brown : T.textFaint, background:"transparent", border:`1px solid ${activeDialogue.messages?.length ? T.brown+"60" : T.border}`, borderRadius:4, padding:"6px 12px" }}>✦ Crystallize Stance</button>
                            <button className="btn-primary" onClick={handleSendChat} disabled={!chatInput.trim()||chatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background: chatInput.trim()&&!chatLoading ? `linear-gradient(135deg, ${T.purple}, ${T.purpleHi})` : T.disabled, border:"none", borderRadius:5, padding:"7px 16px" }}>Send ↑</button>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div style={{ flex:1, overflowY:"auto", padding:"24px 20px" }}>
                      <div style={{ maxWidth:640, margin:"0 auto" }}>
                        <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLightMute, lineHeight:1.7, marginBottom:20 }}>Questions drawn from how you think — pick one to sit with, or write your own response below.</p>
                        {chatLoading && <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.moss }}>Generating questions…</p>}
                        {socraticQuestions.map((q, i) => (
                          <div key={i} onClick={() => { setChatInput(q); setDialogueMode("ai"); }} className="hover-card parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.brown}`, borderRadius:8, padding:"14px 16px", marginBottom:10, cursor:"pointer" }}>
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, letterSpacing:"0.12em", marginBottom:6 }}>QUESTION {i+1}</div>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.6, color:T.text }}>{q}</p>
                          </div>
                        ))}
                        <button onClick={() => handleGetSocratic(true)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.brown, background:"transparent", border:`1px solid ${T.brown}60`, borderRadius:5, padding:"7px 14px", marginTop:8 }}>↻ New questions</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Stance sidebar */}
                <aside style={{ width:280, flexShrink:0, background:T.stone, backgroundImage:T.stoneImg, borderLeft:`1px solid ${T.border}`, padding:"20px 18px", overflowY:"auto", display: isMobileView ? "none" : "block", boxShadow:"inset 12px 0 26px rgba(0,0,0,0.28)" }}>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:14 }}>✦ Final Stance</div>
                  {!activeDialogue.stance && !editingStance && (
                    <div style={{ textAlign:"center", padding:"20px 0" }}>
                      <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:14 }}>Talk it through.<br/>Crystallize when ready.</p>
                      <button onClick={() => { setStanceEdit(""); setEditingStance(true); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px dashed ${T.border}`, borderRadius:5, padding:"7px 14px" }}>✎ Write manually</button>
                    </div>
                  )}
                  {activeDialogue.stance && !editingStance && (
                    <>
                      <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.brown}`, borderRadius:7, padding:"14px 16px", marginBottom:10 }}>
                        <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.75, color:T.text }}>{activeDialogue.stance}</p>
                      </div>
                      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                        <button onClick={() => { setStanceEdit(activeDialogue.stance); setEditingStance(true); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"rgba(5,12,7,0.36)", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"5px 10px" }}>✎ Edit</button>
                      </div>
                    </>
                  )}
                  {editingStance && (
                    <>
                      <textarea value={stanceEdit} onChange={e => setStanceEdit(e.target.value)} autoFocus rows={5} placeholder="My position is…" style={{ width:"100%", backgroundImage: PARCHMENT_BG, boxShadow: PARCHMENT_SHADOW, border:`1px solid ${T.brown}`, borderRadius:7, padding:"11px 13px", fontSize:18, lineHeight:1.7, color:T.text, marginBottom:8 }}/>
                      <div style={{ display:"flex", gap:6 }}>
                        <button onClick={handleSaveStance} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:T.brown, border:"none", borderRadius:4, padding:"6px 12px" }}>✓ Save</button>
                        <button onClick={() => setEditingStance(false)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"rgba(5,12,7,0.36)", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"6px 12px" }}>cancel</button>
                      </div>
                    </>
                  )}
                </aside>
              </div>
            )}

            {/* ── CONSTELLATION LIST + MAP ── */}
            {view === "constellation" && !activeConstNode && (() => {
              const q = constSearch.trim().toLowerCase();
              let filtered = constellation;
              if (q) filtered = filtered.filter(n => n.question.toLowerCase().includes(q) || (n.topic || "").toLowerCase().includes(q) || (constCurrent(n)?.position || "").toLowerCase().includes(q));
              if (constCertFilter === "unanswered") filtered = filtered.filter(n => !constCurrent(n));
              else if (constCertFilter !== "all") filtered = filtered.filter(n => constCurrent(n)?.certainty === constCertFilter);
              const sorted = [...filtered].sort((a, b) => constSort === "certainty"
                ? CERTAINTY_ORDER.indexOf(constCurrent(b)?.certainty ?? -1) - CERTAINTY_ORDER.indexOf(constCurrent(a)?.certainty ?? -1) || b.updated_at - a.updated_at
                : b.updated_at - a.updated_at);

              const TabBtn = ({ id, label }) => (
                <button className="aero-glass-button" onClick={() => setConstMode(id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: constMode===id ? "#F7F0D4" : T.textMute, background: constMode===id ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : "transparent", border:`1px solid ${constMode===id ? T.moss : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>{label}</button>
              );

              const renderMap = () => <ConstellationMap nodes={sorted} onOpen={openConstNode} theme={theme} />;

              return (
                <div style={{ maxWidth:860, margin:"0 auto", padding:"24px 20px 60px" }}>
                  <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:18 }}>
                    Your evolving map of what you actually believe. Answer a question, get challenged, settle a position — revisit any star and watch it change.
                  </p>

                  <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:16 }}>
                    <TabBtn id="list" label="☰ Questions" />
                    <TabBtn id="map" label="🗺 Map" />
                    <button className="btn-primary" onClick={() => handleNewConstQuestion()} disabled={constQuestionLoading} style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background: constQuestionLoading ? T.disabled : `linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>
                      {constQuestionLoading ? "Finding a question…" : "✦ New question"}
                    </button>
                  </div>

                  <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", marginBottom:18 }}>
                    <input value={constSearch} onChange={e => setConstSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && constSearch.trim()) handleNewConstQuestion(constSearch); }} placeholder="Filter, or type a topic (e.g. gender)…" style={{ background:"transparent", border:`1px solid ${T.borderSoft}`, borderRadius:5, padding:"6px 11px", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.text, outline:"none", width:250 }}/>
                    {constSearch.trim() && (
                      <button onClick={() => handleNewConstQuestion(constSearch)} disabled={constQuestionLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.moss, background:"transparent", border:`1px solid ${T.moss}60`, borderRadius:4, padding:"5px 10px", cursor:"pointer" }}>? Ask me about "{constSearch.trim()}"</button>
                    )}
                    <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                      {["all", ...CERTAINTY_ORDER, "unanswered"].map(c => {
                        const color = CERTAINTY_META[c]?.color || "#c9a84c";
                        return (
                          <button key={c} onClick={() => setConstCertFilter(c)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.08em", padding:"5px 10px", borderRadius:4, border:`1px solid ${constCertFilter===c ? color+"99" : T.borderSoft}`, background: constCertFilter===c ? color+"1a" : "transparent", color: constCertFilter===c ? color : T.textFaint, cursor:"pointer" }}>{c}</button>
                        );
                      })}
                    </div>
                    <select value={constSort} onChange={e => setConstSort(e.target.value)} style={{ background:T.panel, border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"5px 9px", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute }}>
                      <option value="recent">recent first</option>
                      <option value="certainty">most certain first</option>
                    </select>
                  </div>

                  {constMode === "map" ? renderMap() : (
                    <>
                      {sorted.length === 0 && (
                        <div style={{ textAlign:"center", padding:"70px 0" }}>
                          <div style={{ color:"#c9a84c", fontSize:22, opacity:0.55, animation:"brrwPulse 4s ease-in-out infinite", marginBottom:20 }}>✦</div>
                          <div style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:26, color:T.text, marginBottom:12 }}>{constellation.length === 0 ? "The sky is empty." : "Nothing matches."}</div>
                          {constellation.length === 0 && <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, letterSpacing:"0.6px", color:T.textMute }}>Ask for a question to place your first star.</div>}
                        </div>
                      )}
                      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(340px, 1fr))", gap:14 }}>
                        {sorted.map(n => {
                          const current = constCurrent(n);
                          const cm = current ? CERTAINTY_META[current.certainty] : null;
                          return (
                            <div key={n.id} className="hover-card thought-card" onClick={() => openConstNode(n)} style={{ padding:"18px 20px 14px", borderRadius:8, borderLeft:`3px solid ${cm ? cm.color : T.borderSoft}`, cursor:"pointer" }}>
                              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:8, gap:8 }}>
                                <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"1.5px", color: cm ? cm.color : T.textFaint, textTransform:"uppercase" }}>{cm ? cm.label : "unanswered"}</span>
                                <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, letterSpacing:"0.5px", flexShrink:0 }}>{fmtDate(n.updated_at)}</span>
                              </div>
                              <div style={{ fontFamily:"'Newsreader',serif", fontSize:19, fontWeight:400, color:T.text, lineHeight:1.4, marginBottom:8 }}>{n.question}</div>
                              {current && <p style={{ fontFamily:"'Fraunces',serif", fontSize:15, color:T.textMute, lineHeight:1.6, margin:"0 0 10px", display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{current.position}</p>}
                              <div style={{ display:"flex", gap:8, alignItems:"center", borderTop:`1px solid ${T.borderSoft}`, paddingTop:8 }}>
                                {n.topic && <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.8px", color:T.textFaint, background:"rgba(127,159,106,0.10)", border:`1px solid ${T.borderSoft}`, borderRadius:3, padding:"2px 6px" }}>{n.topic}</span>}
                                {(n.history?.length || 0) > 1 && <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint }}>{n.history.length} versions</span>}
                                <button onClick={e => { e.stopPropagation(); handleDeleteConstNode(n); }} style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"transparent", border:"none", cursor:"pointer", opacity:0.6 }}>✕</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* ── CONSTELLATION NODE DETAIL ── */}
            {view === "constellation" && activeConstNode && (() => {
              const node = activeConstNode;
              const current = constCurrent(node);
              const cm = current ? CERTAINTY_META[current.certainty] : null;
              const history = node.history || [];
              return (
                <div style={{ height:"100%", width:"100%", maxWidth:"100%", minWidth:0, overflow:"hidden", display:"flex", justifyContent:"center" }}>
                <div style={{ width:"min(900px, calc(100% - 40px))", maxWidth:900, minWidth:0, flex:"0 1 900px", display:"flex", flexDirection:"column", overflow:"hidden" }}>
                  <div className="aero-glass-strip" style={{ padding:"14px 20px", borderBottom:`1px solid ${T.borderSoft}`, background:"rgba(5,12,7,0.58)" }}>
                    <p style={{ maxWidth:820, margin:"0 auto", textAlign:"center", fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:21, color:T.textLight, lineHeight:1.5, textShadow:"0 1px 2px rgba(0,0,0,0.7)", overflowWrap:"break-word" }}>{node.question}</p>
                    <div style={{ maxWidth:820, margin:"10px auto 0", display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", justifyContent:"center" }}>
                      {cm && <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"1.5px", color:cm.color, textTransform:"uppercase", border:`1px solid ${cm.color}60`, borderRadius:8, padding:"2px 9px" }}>{cm.label}</span>}
                      {node.topic && <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, letterSpacing:"0.8px" }}>{node.topic}</span>}
                      {history.length > 0 && (
                        <button onClick={() => setConstHistoryOpen(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, background:"transparent", border:`1px solid ${T.brown}50`, borderRadius:3, padding:"2px 8px", cursor:"pointer" }}>{constHistoryOpen ? "hide history" : `${history.length} version${history.length > 1 ? "s" : ""}`}</button>
                      )}
                      <button onClick={() => { setConstPosition(current?.position || ""); setConstCertainty(current?.certainty || "leaning"); setConstSettling(v => !v); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:"#c9a84c", background:"rgba(201,168,76,0.07)", border:"1px solid rgba(201,168,76,0.35)", borderRadius:3, padding:"2px 8px", cursor:"pointer" }}>✦ settle position</button>
                      <button onClick={() => handleConstToRabbitHole(node)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.moss, background:"transparent", border:`1px solid ${T.moss}60`, borderRadius:3, padding:"2px 8px", cursor:"pointer" }}>🐇 start a rabbit hole</button>
                    </div>
                  </div>

                  <div ref={constChatRef} style={{ flex:1, overflowY:"auto", padding:"20px 24px" }}>
                    <div style={{ maxWidth:640, margin:"0 auto" }}>
                      {current && (
                        <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${cm.color}`, borderRadius:8, padding:"13px 16px", marginBottom:16 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"1.5px", color:cm.color, textTransform:"uppercase" }}>current position · {cm.label}</span>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint }}>{fmtFull(current.saved_at)}</span>
                          </div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.7, color:T.text, margin:0 }}>{current.position}</p>
                        </div>
                      )}
                      {constHistoryOpen && history.length > 1 && (
                        <div className="fade" style={{ marginBottom:16, paddingLeft:14 }}>
                          {[...history].reverse().slice(1).map((h, i) => {
                            const hm = CERTAINTY_META[h.certainty] || CERTAINTY_META.uncertain;
                            return (
                              <div key={i} style={{ borderLeft:`2px solid ${hm.color}60`, paddingLeft:12, marginBottom:10 }}>
                                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, marginBottom:3 }}>{fmtFull(h.saved_at)} · <span style={{ color:hm.color }}>{hm.label}</span></div>
                                <p style={{ fontFamily:"'Fraunces',serif", fontSize:16, color:T.textMute, lineHeight:1.6, margin:0 }}>{h.position}</p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {(node.messages?.length || 0) === 0 && (
                        <div style={{ textAlign:"center", padding:"36px 0", color:T.textFaint }}>
                          <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, lineHeight:1.7 }}>
                            {current ? <>You previously settled on a position.<br/>Answer again — {aiProviderLabel} will ask what's changed.</> : <>Say what you think.<br/>{aiProviderLabel} will push back.</>}
                          </p>
                        </div>
                      )}
                      {node.messages?.map((msg, i) => (
                        <div key={i} className="fade" style={{ marginBottom:16, display:"flex", flexDirection: msg.role==="user" ? "row-reverse" : "row" }}>
                          <div className={`${msg.role === "user" ? "" : "parchment "}aero-chat-bubble${msg.role === "user" ? " aero-chat-bubble-user" : ""}`} style={{ maxWidth:"80%", background: msg.role==="user" ? "linear-gradient(135deg, rgba(35,74,54,0.94), rgba(12,28,19,0.94))" : undefined, border:`1px solid ${msg.role==="user" ? T.purpleHi+"90" : T.paperEdge}`, borderLeft: msg.role==="user" ? `1px solid ${T.purpleHi}90` : `3px solid ${T.moss}`, borderRadius:10, padding:"11px 14px", boxShadow: msg.role==="user" ? "0 7px 18px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)" : undefined }}>
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color: msg.role==="user" ? T.textLight : T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:5 }}>{msg.role==="user" ? "you" : `◈ ${aiProviderLabel}`}</div>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.65, color:msg.role==="user" ? T.textLight : T.text, whiteSpace:"pre-wrap" }}>{msg.content || (msg.role === "assistant" ? (constChatLoading ? "Thinking…" : "No response came through. Try again.") : "")}</p>
                          </div>
                        </div>
                      ))}
                      {constChatLoading && (
                        <div style={{ display:"flex", gap:4, padding:"10px 0" }}>
                          {[0,1,2].map(i => <span key={i} style={{ width:6, height:6, borderRadius:"50%", background:T.moss, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="aero-glass-dock" style={{ borderTop:`1px solid ${T.borderSoft}`, padding:"14px 20px", background:"linear-gradient(180deg, rgba(16,24,17,0.86), rgba(5,10,6,0.94))" }}>
                    {constSettling ? (
                      <div style={{ maxWidth:640, margin:"0 auto" }}>
                        <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:"rgba(201,168,76,0.7)", letterSpacing:"0.14em", marginBottom:8 }}>SETTLE YOUR POSITION</div>
                        <textarea value={constPosition} onChange={e => setConstPosition(e.target.value)} autoFocus rows={3} placeholder="My position, in my own words…" style={{ width:"100%", backgroundImage: PARCHMENT_BG, boxShadow: PARCHMENT_SHADOW, border:`1px solid ${T.brown}`, borderRadius:7, padding:"11px 13px", fontSize:18, lineHeight:1.6, color:T.text, marginBottom:10 }}/>
                        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
                          {CERTAINTY_ORDER.map(c => (
                            <button key={c} onClick={() => setConstCertainty(c)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, padding:"5px 11px", borderRadius:4, border:`1px solid ${constCertainty===c ? CERTAINTY_META[c].color : T.borderSoft}`, background: constCertainty===c ? CERTAINTY_META[c].color+"22" : "transparent", color: constCertainty===c ? CERTAINTY_META[c].color : T.textFaint, cursor:"pointer" }}>{c}</button>
                          ))}
                          <button onClick={handleSettleConstNode} disabled={!constPosition.trim()} style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#16140a", background: constPosition.trim() ? "linear-gradient(180deg,#d8bd6a,#c9a84c)" : T.disabled, border:"none", borderRadius:5, padding:"7px 16px", cursor:"pointer" }}>✦ Save version</button>
                          <button onClick={() => setConstSettling(false)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:5, padding:"7px 12px", cursor:"pointer" }}>cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ maxWidth:640, margin:"0 auto", display:"flex", gap:8 }}>
                        <div className="parchment" style={{ flex:1, border:`1px solid ${constChat ? T.moss+"80" : T.border}`, borderRadius:9, padding:"10px 13px", transition:"all 0.2s" }}>
                          <textarea value={constChat} onChange={e => setConstChat(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleConstChat(); }} placeholder={current ? "Has your view changed? ⌘↵ to send" : "What do you actually think? ⌘↵ to send"} rows={2} disabled={constChatLoading} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.5 }}/>
                        </div>
                        <button className="btn-primary" onClick={handleConstChat} disabled={!constChat.trim()||constChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background: constChat.trim()&&!constChatLoading ? `linear-gradient(135deg, ${T.moss}, ${T.mossDark})` : T.disabled, border:"none", borderRadius:8, padding:"0 16px", alignSelf:"stretch" }}>↑</button>
                      </div>
                    )}
                  </div>
                </div>
                </div>
              );
            })()}

            {/* ── FAVOURITES ── */}
            {view === "favourites" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 60px" }}>
                <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:24 }}>The small things that make you, you.</p>
                {["Taste","Senses","Culture","Place","Self"].map(category => (
                  <section key={category} style={{ marginBottom:28 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                      <h3 className="gold-heading" style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontStyle:"italic" }}>{category}</h3>
                      <div className="gold-divider" style={{ flex:1, height:1 }}/>
                    </div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(200px, 1fr))", gap:8 }}>
                      {FAVOURITES_TEMPLATE.filter(f => f.category === category).map(({ label }) => {
                        const saved = favourites.find(f => f.category === category && f.label === label);
                        const editKey = `${category}-${label}`;
                        const val = favEdits[editKey] !== undefined ? favEdits[editKey] : (saved?.value || "");
                        return (
                          <div key={label} className="parchment" style={{ border:`1px solid ${val ? T.brown+"60" : T.paperEdge}`, borderRadius:7, padding:"10px 12px" }}>
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.12em", marginBottom:5, fontWeight:600, textShadow:"0 1px 0 rgba(181,205,176,0.14)" }}>{label.toUpperCase()}</div>
                            <input
                              value={val}
                              onChange={e => setFavEdits(prev => ({ ...prev, [editKey]: e.target.value }))}
                              onBlur={() => {
                                const v = favEdits[editKey];
                                if (v !== undefined && v !== (saved?.value || "")) {
                                  handleSaveFavourite(category, label, v);
                                  setFavEdits(prev => { const n = {...prev}; delete n[editKey]; return n; });
                                }
                              }}
                              placeholder="…"
                              style={{ width:"100%", background:"transparent", border:"none", fontFamily:"'Fraunces',serif", fontSize:18, color:T.text }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* ── RABBIT HOLES ── */}
            {view === "rabbithole" && !activeRabbitHole && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 60px" }}>
                <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:20 }}>
                  Topics worth diving into, suggested from your thoughts. Explore them in conversation with {aiProviderLabel}.
                </p>

                <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.moss}`, borderRadius:8, padding:"14px 16px", marginBottom:20 }}>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:10 }}>Start from scratch</div>
                  <input
                    value={newHoleTitle}
                    onChange={e => setNewHoleTitle(e.target.value)}
                    onKeyDown={e => { if(e.key==="Enter" && (e.metaKey||e.ctrlKey)) handleStartCustomHole(); }}
                    placeholder="What do you want to explore?"
                    style={{ width:"100%", background:"transparent", border:"none", fontFamily:"'Fraunces',serif", fontSize:22, color:T.text, marginBottom:10 }}
                  />
                  <textarea
                    value={newHoleDescription}
                    onChange={e => setNewHoleDescription(e.target.value)}
                    onKeyDown={e => { if(e.key==="Enter" && (e.metaKey||e.ctrlKey)) handleStartCustomHole(); }}
                    placeholder={`Optional: what angle should ${aiProviderLabel} help you investigate?`}
                    rows={2}
                    style={{ width:"100%", background:"transparent", border:"none", fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.55, color:T.textMute, marginBottom:10 }}
                  />
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:12 }}>
                    <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, fontWeight:500, letterSpacing:"0.04em" }}>opens a blank exploration chat</span>
                    <button className="btn-primary" onClick={handleStartCustomHole} disabled={!newHoleTitle.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:13, color:T.textLight, background:newHoleTitle.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : T.disabled, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em", flexShrink:0 }}>✦ Start</button>
                  </div>
                </div>

                <button className="btn-primary" onClick={handleSuggestHoles} disabled={holesLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background: holesLoading ? T.disabled : `linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"9px 18px", marginBottom:20, letterSpacing:"0.06em" }}>
                  {holesLoading ? "Finding rabbit holes…" : "🐇 Suggest rabbit holes"}
                </button>

                {suggestedHoles.length > 0 && (
                  <div style={{ marginBottom:24 }}>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:10 }}>SUGGESTED</div>
                    {suggestedHoles.map((h, i) => (
                      <div key={i} className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.moss}`, borderRadius:8, padding:"13px 15px", marginBottom:8, display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                        <div style={{ flex:1 }}>
                          <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:500, color:T.text, marginBottom:4 }}>{h.title}</div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.55, color:T.textMute }}>{h.description}</p>
                        </div>
                        <button onClick={() => handleSaveHole(h)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.moss, background:"transparent", border:`1px solid ${T.moss}60`, borderRadius:4, padding:"5px 10px", marginLeft:10, flexShrink:0 }}>+ Save</button>
                      </div>
                    ))}
                  </div>
                )}

                {(() => {
                  const activeHoles = rabbitHoles.filter(h => !h.archived);
                  const archivedHoles = rabbitHoles.filter(h => h.archived);
                  const renderHoleCard = h => (
                    <div key={h.id} className="hover-card parchment" onClick={() => handleOpenHole(h)} style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.purple}`, borderRadius:8, padding:"13px 15px", marginBottom:8, cursor:"pointer", transition:"all 0.15s", opacity: h.archived ? 0.6 : 1 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                        <div>
                          <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:500, color:T.text, marginBottom:3 }}>{h.title}</div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.55, color:T.textMute }}>{h.description}</p>
                        </div>
                        <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", gap:4 }}>
                          <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>{h.messages?.length || 0} msgs</span>
                          {renderFolderAssignment(h.folder_id, folderId => handleMoveRabbitHoleToFolder(h.id, folderId), "Rabbit hole folder")}
                          <button onClick={e => { e.stopPropagation(); handleToggleArchiveHole(h); }} title={h.archived ? "Unarchive" : "Archive — keeps it, hides it from the main list"} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, background:"transparent", border:"none" }}>{h.archived ? "📤" : "📥"}</button>
                          <button onClick={e => { e.stopPropagation(); if (!window.confirm(`Delete rabbit hole "${h.title}"? This can't be undone.`)) return; api.delete(`/rabbit-holes/${h.id}`).then(loadAll); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"transparent", border:"none" }}>🗑</button>
                        </div>
                      </div>
                    </div>
                  );
                  return (
                    <>
                      {activeHoles.length > 0 && (
                        <>
                          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:10 }}>YOUR RABBIT HOLES</div>
                          {activeHoles.map(renderHoleCard)}
                        </>
                      )}
                      {archivedHoles.length > 0 && (
                        <>
                          <button onClick={() => setShowArchivedHoles(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", fontWeight:600, marginBottom:10, marginTop: activeHoles.length ? 16 : 0, background:"transparent", border:"none", cursor:"pointer", display:"block" }}>{showArchivedHoles ? "▾" : "▸"} ARCHIVED ({archivedHoles.length})</button>
                          {showArchivedHoles && archivedHoles.map(renderHoleCard)}
                        </>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {/* ── RABBIT HOLE CHAT ── */}
            {view === "rabbithole" && activeRabbitHole && (
              <div style={{ height:"100%", width:"100%", maxWidth:"100%", minWidth:0, overflow:"hidden", display:"flex", justifyContent:"center" }}>
              <div style={{ width:"min(900px, calc(100% - 40px))", maxWidth:900, minWidth:0, flex:"0 1 900px", display:"flex", flexDirection:"column", overflow:"hidden" }}>
                <div className="aero-glass-strip" style={{ padding:"9px 20px", borderBottom:`1px solid ${T.borderSoft}`, display:"flex", flexWrap:"wrap", gap:8, alignItems:"center", background:"rgba(4,9,5,0.72)" }}>
                  <button className="aero-glass-button" onClick={() => setHoleMode("chat")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: holeMode==="chat" ? "#F7F0D4" : T.textMute, background: holeMode==="chat" ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : "transparent", border:`1px solid ${holeMode==="chat" ? T.moss : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>💬 Chat</button>
                  <button className="aero-glass-button" onClick={() => setHoleMode("map")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: holeMode==="map" ? "#F7F0D4" : T.textMute, background: holeMode==="map" ? `linear-gradient(135deg, ${T.mossDark}, ${T.purpleHi})` : "transparent", border:`1px solid ${holeMode==="map" ? T.gold : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>🗺 Map</button>
                  {renderRabbitNotesRail()}
                </div>
                {holeMode === "map" && renderHoleTranscriptMap()}
                <div className="aero-glass-strip" style={{ display: holeMode === "chat" ? "block" : "none", padding:"10px 20px", borderBottom:`1px solid ${T.borderSoft}`, background:"rgba(5,12,7,0.58)" }}>
                  <p style={{ maxWidth:820, margin:"0 auto", textAlign:"center", fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLight, lineHeight:1.55, textShadow:"0 1px 2px rgba(0,0,0,0.7)", overflowWrap:"break-word" }}>{activeRabbitHole.description}</p>
                  {holeJournalLinkDate && (
                    <div
                      onClick={() => { setActiveRabbitHole(null); setView("journal"); }}
                      style={{ maxWidth:820, margin:"6px auto 0", textAlign:"center", fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.06em", color:T.gold, cursor:"pointer", textDecoration:"underline dotted" }}
                    >
                      spawned from journal entry {holeJournalLinkDate}
                    </div>
                  )}
                </div>
                <div ref={holeChatRef} style={{ display: holeMode === "chat" ? "block" : "none", flex:1, overflowY:"auto", padding:"20px 24px" }}>
                  <div style={{ maxWidth:640, margin:"0 auto" }}>
                    {activeRabbitHole.messages?.length === 0 && (
                      <div style={{ textAlign:"center", padding:"50px 0", color:T.textFaint }}>
                        <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, lineHeight:1.7 }}>Ask anything about this topic.<br/>{aiProviderLabel} will guide you deeper.</p>
                      </div>
                    )}
                    {activeRabbitHole.messages?.map((msg, i) => (
                      <div key={i} className="fade" style={{ marginBottom:16, display:"flex", flexDirection: msg.role==="user" ? "row-reverse" : "row" }}>
                        <div className={`${msg.role === "user" ? "" : "parchment "}aero-chat-bubble${msg.role === "user" ? " aero-chat-bubble-user" : ""}`} style={{ maxWidth:"80%", background: msg.role==="user" ? "linear-gradient(135deg, rgba(35,74,54,0.94), rgba(12,28,19,0.94))" : undefined, border:`1px solid ${msg.role==="user" ? T.purpleHi+"90" : T.paperEdge}`, borderLeft: msg.role==="user" ? `1px solid ${T.purpleHi}90` : `3px solid ${T.moss}`, borderRadius:10, padding:"11px 14px", boxShadow: msg.role==="user" ? "0 7px 18px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)" : undefined }}>
                          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color: msg.role==="user" ? T.textLight : T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:5 }}>{msg.role==="user" ? "you" : `◈ ${aiProviderLabel}`}</div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.65, color:msg.role==="user" ? T.textLight : T.text, whiteSpace:"pre-wrap" }}>{msg.content || (msg.role === "assistant" ? (holeChatLoading ? "Thinking…" : "No response came through. Try again.") : "")}</p>
                        </div>
                      </div>
                    ))}
                    {holeChatLoading && (
                      <div style={{ display:"flex", gap:4, padding:"10px 0" }}>
                        {[0,1,2].map(i => <span key={i} style={{ width:6, height:6, borderRadius:"50%", background:T.moss, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="aero-glass-dock" style={{ borderTop:`1px solid ${T.borderSoft}`, padding:"14px 20px", background:"linear-gradient(180deg, rgba(16,24,17,0.86), rgba(5,10,6,0.94))" }}>
                  {activeRabbitHole.messages?.length > 0 && (
                    <div style={{ maxWidth:640, margin:"0 auto 10px", display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, flexWrap:"wrap" }}>
                      <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
                        <button onClick={handleArchiveHoleChatToMap} disabled={holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, background:"rgba(24,35,25,0.72)", border:`1px solid ${T.border}`, borderRadius:4, padding:"6px 9px", letterSpacing:"0.06em", cursor:holeChatLoading ? "default" : "pointer", opacity:holeChatLoading ? 0.55 : 1 }}>
                          📜 Wrap up this session
                        </button>
                        <button onClick={handleDeleteHoleChat} disabled={holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"rgba(90,42,34,0.12)", border:`1px solid ${T.danger}55`, borderRadius:4, padding:"6px 9px", letterSpacing:"0.06em", cursor:holeChatLoading ? "default" : "pointer", opacity:holeChatLoading ? 0.55 : 1 }}>
                          delete chat
                        </button>
                      </div>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, letterSpacing:"0.04em", flex:"1 1 180px", textAlign:"right" }}>saves a synthesized map node and starts fresh</span>
                    </div>
                  )}
                  <div style={{ maxWidth:640, margin:"0 auto", display:"flex", gap:8 }}>
                    <div className="parchment" style={{ flex:1, border:`1px solid ${holeChat ? T.moss+"80" : T.border}`, borderRadius:9, padding:"10px 13px", transition:"all 0.2s" }}>
                      <textarea value={holeChat} onChange={e => setHoleChat(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleHoleChat(); }} placeholder="Ask something… ⌘↵ to send" rows={2} disabled={holeChatLoading} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.5 }}/>
                    </div>
                    <button className="btn-primary" onClick={handleHoleChat} disabled={!holeChat.trim()||holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textLight, background: holeChat.trim()&&!holeChatLoading ? `linear-gradient(135deg, ${T.moss}, ${T.mossDark})` : T.disabled, border:"none", borderRadius:8, padding:"0 16px", alignSelf:"stretch" }}>↑</button>
                  </div>
                </div>
              </div>

              </div>
            )}

            {/* ── THE LIBRARY ── */}
            {view === "library" && (() => {
              const WIKI_REST = "https://en.wikipedia.org/api/rest_v1/page/summary/";
              const WIKI_OPEN = "https://en.wikipedia.org/w/api.php?action=opensearch&limit=6&format=json&origin=*&search=";

              const fetchSummary = async (title) => {
                const r = await fetch(WIKI_REST + encodeURIComponent(title));
                if (r.ok) {
                  const d = await r.json();
                  if (d.type !== "disambiguation") return d;
                }
                // ponytail: REST summary needs near-exact titles; on miss, resolve via opensearch then retry once
                try {
                  const o = await fetch(WIKI_OPEN + encodeURIComponent(title));
                  const [, titles] = await o.json();
                  if (titles?.[0] && titles[0].toLowerCase() !== title.toLowerCase()) {
                    const r2 = await fetch(WIKI_REST + encodeURIComponent(titles[0]));
                    if (r2.ok) { const d2 = await r2.json(); if (d2.type !== "disambiguation") return d2; }
                  }
                } catch { /* keep unresolved Wikipedia titles out of results */ }
                return null;
              };

              const TOPIC_SEEDS = {
                Philosophy: ["Ship of Theseus", "Experience machine", "Chinese room", "Mary's room", "Brain in a vat", "Pascal's wager", "Veil of ignorance", "Sorites paradox", "Buridan's ass", "Gettier problem", "Trolley problem", "Philosophical zombie", "Euthyphro dilemma", "Molyneux's problem", "Newcomb's paradox", "Nozick's utility monster", "Swampman", "The Ones Who Walk Away from Omelas", "Theseus's paradox"],
                Physics: ["Schrodinger's cat", "Twin paradox", "Maxwell's demon", "Fermi paradox", "Olbers' paradox", "EPR paradox", "Double-slit experiment", "Quantum Zeno effect", "Casimir effect", "Unruh effect", "Aharonov-Bohm effect", "Bell's theorem", "Black hole information paradox", "Mossbauer effect", "Pioneer anomaly", "Mpemba effect", "Sagnac effect", "Quantum tunnelling", "Hafele-Keating experiment", "Copenhagen interpretation"],
                History: ["Dancing plague of 1518", "Defenestrations of Prague", "Emu War", "Great Molasses Flood", "Tulip mania", "South Sea Bubble", "Taiping Rebellion", "Sea Peoples", "D. B. Cooper", "Voynich manuscript", "Bronze Age collapse", "Year Without a Summer", "Operation Mincemeat", "Cadaver Synod", "War of the Bucket", "The Hum", "Tanganyika laughter epidemic", "Erfurt latrine disaster", "Batavia (1628 ship)", "New Chronology (Fomenko)"],
                Psychology: ["Stanford prison experiment", "Milgram experiment", "Asch conformity experiments", "Bystander effect", "Dunning-Kruger effect", "Impostor syndrome", "Capgras delusion", "Cotard's syndrome", "Prosopagnosia", "Baader-Meinhof phenomenon", "Stroop effect", "False memory syndrome", "Cognitive dissonance", "Learned helplessness", "Mere-exposure effect", "Placebo effect", "Rubber hand illusion", "Marshmallow test", "Tetris effect", "Fundamental attribution error"],
                Mathematics: ["Monty Hall problem", "Hilbert's hotel paradox", "Banach-Tarski paradox", "Birthday problem", "Gabriel's horn", "Klein bottle", "Mandelbrot set", "Hairy ball theorem", "Four color theorem", "Godel's incompleteness theorems", "Collatz conjecture", "P versus NP problem", "Riemann hypothesis", "Nash equilibrium", "Arrow's impossibility theorem", "Prisoner's dilemma", "Secretary problem", "Russell's paradox", "Penrose tiling", "Sierpinski triangle"],
                Linguistics: ["Sapir-Whorf hypothesis", "Garden-path sentence", "Wug test", "Bouba/kiki effect", "McGurk effect", "Grammaticality judgment", "Piraha language", "Voynich manuscript", "Rongorongo", "Click consonant", "Linguistic relativity", "Code-switching", "Shibboleth", "Eggcorn", "Mondegreen", "Snowclones", "Euphemism treadmill", "Phonaesthetics", "Semantic satiation", "Colorless green ideas sleep furiously"],
                Cosmology: ["Fermi paradox", "Great Filter", "Drake equation", "Boltzmann brain", "Dark flow", "Great Attractor", "Cosmic microwave background", "Axis of evil (cosmology)", "Big Rip", "Heat death of the universe", "Inflation (cosmology)", "Multiverse", "False vacuum decay", "Anthropic principle", "Holographic principle", "Cosmic inflation", "Olbers' paradox", "Wow! signal", "Kardashev scale", "Dyson sphere"],
                Biology: ["Endosymbiotic theory", "Turritopsis dohrnii", "Lazarus taxon", "Red Queen hypothesis", "Cambrian explosion", "Mimicry", "Kleptoplasty", "Horizontal gene transfer", "CRISPR", "Prion", "RNA world", "Peto's paradox", "Great Oxygenation Event", "Ediacaran biota", "Coevolution", "Batesian mimicry", "Kin selection", "Island gigantism", "Extremophile", "Symbiogenesis"],
                Economics: ["Cobra effect", "Dutch disease", "Gresham's law", "Tragedy of the commons", "Moral hazard", "Tulip mania", "Information asymmetry", "Prisoner's dilemma", "Baumol effect", "Lucas critique", "Lemon market", "Jevons paradox", "Veblen good", "Positional good", "Winner's curse", "Sunk cost", "Broken window fallacy", "Cantillon effect", "Resource curse", "Principal-agent problem"],
                "Art History": ["Salon des Refuses", "Degenerate art", "Mona Lisa theft", "Fountain (Duchamp)", "The Treachery of Images", "Las Meninas", "The Ambassadors (Holbein)", "Arnolfini Portrait", "Vienna Secession", "Cabinet of curiosities", "Iconoclasm", "Dada", "Futurism", "Outsider art", "Kintsugi", "Chiaroscuro", "Anamorphosis", "Trompe-l'oeil", "Blue Period (Picasso)", "Readymades of Marcel Duchamp"],
                Logic: ["Russell's paradox", "Godel's incompleteness theorems", "Curry's paradox", "Liar paradox", "Barber paradox", "Grelling-Nelson paradox", "Skolem's paradox", "Zeno's paradoxes", "Raven paradox", "Unexpected hanging paradox", "Munchausen trilemma", "Modal realism", "Possible world", "Principle of explosion", "Law of excluded middle", "Tarski's undefinability theorem", "Quine's paradox", "Knights and Knaves", "Berry paradox", "Paradox of entailment"],
                Neuroscience: ["Split-brain", "Phineas Gage", "Blindsight", "Synesthesia", "Mirror neuron", "Neuroplasticity", "Default mode network", "Alien hand syndrome", "Hemispherectomy", "Locked-in syndrome", "Phantom limb", "Kluver-Bucy syndrome", "Prosopagnosia", "Capgras delusion", "Place cell", "Grid cell", "Long-term potentiation", "Broca's area", "Wernicke's area", "Connectome"],
                "The Unexplained": ["Dyatlov Pass incident", "Tunguska event", "Voynich manuscript", "Wow! signal", "D. B. Cooper", "Somerton Man", "Mary Celeste", "Roanoke Colony", "Bloop", "Taos Hum", "Oak Island mystery", "Green children of Woolpit", "Hessdalen lights", "Dancing plague of 1518", "Pollock twins", "Lead Masks Case", "Max Headroom signal hijacking", "Zodiac Killer", "Tamam Shud case", "Devil's Footprints"],
              };

              const BROAD_OVERVIEW_ARTICLES = new Set(["art history", "biology", "cosmology", "economics", "history", "linguistics", "logic", "mathematics", "neuroscience", "philosophy", "physics", "psychology", "the unexplained"]);
              const normalizeTitle = (title = "") => title.trim().toLowerCase().replace(/[_\s]+/g, " ");
              const isBroadOverviewArticle = (title, topic) => {
                const normalizedTitle = normalizeTitle(title);
                return normalizedTitle === normalizeTitle(topic) || BROAD_OVERVIEW_ARTICLES.has(normalizedTitle);
              };
              const shuffleArticles = (items) => {
                const shuffled = [...items];
                for (let i = shuffled.length - 1; i > 0; i--) {
                  const j = Math.floor(Math.random() * (i + 1));
                  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
                }
                return shuffled;
              };

              const setResults = (articles, label) => {
                setLibraryResults(articles.filter(Boolean));
                setLibraryLabel(label);
                setLibraryLoading(false);
              };

              const doRandom = async () => {
                setLibraryLoading(true);
                try {
                  const r = await fetch("https://en.wikipedia.org/api/rest_v1/page/random/summary");
                  const d = await r.json();
                  setResults([d], "Random article");
                } catch { setLibraryLoading(false); }
              };

              const doSearch = async (q = librarySearch) => {
                if (!q.trim()) return;
                setLibraryLoading(true);
                try {
                  const result = await api.post("/library/suggestions", withAiProvider({ searchQuery: q }));
                  noteAiFallback(result);
                  const { titles } = result;
                  const articles = await Promise.all(titles.map(fetchSummary));
                  setResults(articles, `Exploring "${q}"`);
                } catch { setLibraryLoading(false); }
              };

              const doTopic = async (topic) => {
                setLibraryLoading(true);
                try {
                  const seeds = TOPIC_SEEDS[topic] || [];
                  const articles = await Promise.all(seeds.map(fetchSummary));
                  const seen = new Set();
                  const rabbitHoles = shuffleArticles(articles.filter(article => {
                    if (!article?.title || isBroadOverviewArticle(article.title, topic)) return false;
                    const normalized = normalizeTitle(article.title);
                    if (seen.has(normalized)) return false;
                    seen.add(normalized);
                    return true;
                  })).slice(0, 8 + Math.floor(Math.random() * 3));
                  setResults(rabbitHoles, topic);
                } catch { setLibraryLoading(false); }
              };

              const doForYou = async () => {
                setLibraryLoading(true);
                try {
                  const digest = {
                    constellation: constellation.map(n => { const c = constCurrent(n); return c ? `${n.question} → ${c.position}` : n.question; }),
                    shelf: shelf.map(s => s.title),
                    rabbitHoles: rabbitHoles.map(h => h.title),
                  };
                  const result = await api.post("/library/suggestions", withAiProvider(digest));
                  noteAiFallback(result);
                  const { titles } = result;
                  const articles = await Promise.all(titles.map(fetchSummary));
                  setResults(articles, "✦ For You");
                } catch { setLibraryLoading(false); }
              };

              const saveToShelf = async (article) => {
                await api.post("/shelf", { id: uid(), title: article.title, note: article.extract, source_url: article.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title)}`, status:"unexplored", tags:["library"] });
                setLibrarySaved(prev => new Set([...prev, article.pageid]));
                loadAll();
              };

              const TOPICS = ["Philosophy","Physics","History","Psychology","Mathematics","Linguistics","Cosmology","Biology","Economics","Art History","Logic","Neuroscience","The Unexplained"];

              return (
                <div style={{ maxWidth:860, margin:"0 auto", padding:"24px 20px 60px" }}>

                  {/* search row */}
                  <div style={{ display:"flex", gap:8, marginBottom:14, flexWrap:"wrap" }}>
                    <input value={librarySearch} onChange={e => setLibrarySearch(e.target.value)} onKeyDown={e => e.key==="Enter" && doSearch()} placeholder="Search Wikipedia…" style={{ flex:1, minWidth:200, background:"transparent", border:`1px solid ${T.borderSoft}`, borderRadius:5, padding:"8px 12px", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.text, outline:"none" }}/>
                    <button onClick={() => doSearch()} disabled={!librarySearch.trim()||libraryLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"8px 16px", cursor:"pointer", opacity: librarySearch.trim() ? 1 : 0.5 }}>Search</button>
                    <button onClick={doRandom} disabled={libraryLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.borderSoft}`, borderRadius:5, padding:"8px 14px", cursor:"pointer" }}>Random</button>
                    <button className="aero-glass-button" onClick={doForYou} disabled={libraryLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#c9a84c", background:"rgba(201,168,76,0.07)", border:`1px solid rgba(201,168,76,0.3)`, borderRadius:5, padding:"8px 14px", cursor:"pointer" }}>✦ For You</button>
                  </div>

                  {/* topic chips */}
                  <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:20 }}>
                    {TOPICS.map(topic => (
                      <button key={topic} onClick={() => doTopic(topic)} disabled={libraryLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.08em", padding:"5px 11px", borderRadius:4, border:`1px solid ${T.borderSoft}`, background:"transparent", color:T.textFaint, cursor:"pointer", transition:"all 0.15s" }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor="rgba(201,168,76,0.4)"; e.currentTarget.style.color="#c9a84c"; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor=`rgba(181, 205, 176, 0.15)`; e.currentTarget.style.color=T.textFaint; }}>
                        {topic}
                      </button>
                    ))}
                  </div>

                  <div className="gold-divider" style={{ height:1, marginBottom:18 }}/>

                  {/* results label */}
                  {(libraryLabel || libraryLoading) && (
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"1px", marginBottom:16 }}>
                      {libraryLoading ? "Fetching…" : `${libraryResults.length} result${libraryResults.length!==1?"s":""} · ${libraryLabel}`}
                    </div>
                  )}

                  {/* empty state */}
                  {!libraryLoading && libraryResults.length === 0 && (
                    <div style={{ textAlign:"center", padding:"70px 0" }}>
                      <div style={{ color:"#c9a84c", fontSize:22, opacity:0.4, animation:"brrwPulse 4s ease-in-out infinite", marginBottom:20 }}>✦</div>
                      <div style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:24, color:T.text, marginBottom:10 }}>Explore anything.</div>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, letterSpacing:"0.6px", color:T.textMute }}>Search, pick a topic, or let the app suggest based on your thinking.</div>
                    </div>
                  )}

                  {/* loading pulse */}
                  {libraryLoading && (
                    <div style={{ display:"flex", gap:5, padding:"20px 0" }}>
                      {[0,1,2].map(i => <span key={i} style={{ width:6, height:6, borderRadius:"50%", background:T.moss, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                    </div>
                  )}

                  {/* card grid */}
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(300px, 1fr))", gap:16 }}>
                    {libraryResults.map(article => {
                      if (!article) return null;
                      const wikiUrl = article.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title)}`;
                      const saved = librarySaved.has(article.pageid);
                      return (
                        <div key={article.pageid || article.title} className="thought-card" style={{ padding:"20px 22px 18px", borderRadius:8, cursor:"default" }}>
                          {article.description && (
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"1.5px", color:T.textMute, textTransform:"uppercase", marginBottom:8 }}>{article.description}</div>
                          )}
                          <div style={{ fontFamily:"'Newsreader',serif", fontSize:19, fontWeight:400, color:T.text, lineHeight:1.35, marginBottom:10 }}>{article.title}</div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:15, color:T.textMute, lineHeight:1.6, margin:"0 0 14px", display:"-webkit-box", WebkitLineClamp:4, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{article.extract}</p>
                          <div style={{ display:"flex", gap:8, borderTop:`1px solid ${T.borderSoft}`, paddingTop:10 }}>
                            <a href={wikiUrl} target="_blank" rel="noreferrer" style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, textDecoration:"none", padding:"3px 8px", border:`1px solid ${T.borderSoft}`, borderRadius:3 }}>↗ Wikipedia</a>
                            <button onClick={() => !saved && saveToShelf(article)} disabled={saved} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color: saved ? T.moss : T.textFaint, background:"transparent", border:`1px solid ${saved ? T.moss+"60" : T.paperEdge}`, borderRadius:3, padding:"3px 10px", cursor: saved ? "default" : "pointer" }}>{saved ? "✓ Saved" : "Save to Shelf"}</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ── THE SHELF ── */}
            {view === "journal" && (
              <JournalCalendar
                themeTokens={T}
                onOpenRabbitHole={async (id) => {
                  const hole = rabbitHoles.find(h => h.id === id) || (await api.get("/rabbit-holes")).find(h => h.id === id);
                  if (hole) handleOpenHole(hole);
                }}
                onRabbitHoleCreated={loadAll}
              />
            )}

            {view === "shelf" && (() => {
              const STATUS_META = {
                unexplored: { label:"unexplored", color: T.textFaint },
                circling:   { label:"circling",   color: "#c9a84c" },
                deep_dive:  { label:"deep dive",  color: T.moss },
              };
              const sorted = [...shelf].sort((a, b) => {
                if (shelfSort === "oldest") return a.created_at - b.created_at;
                if (shelfSort === "untouched") return a.updated_at - b.updated_at;
                if (shelfSort === "status") return a.status.localeCompare(b.status);
                return b.created_at - a.created_at; // newest
              });
              return (
                <div style={{ maxWidth:860, margin:"0 auto", padding:"24px 20px 100px", position:"relative" }}>

                  {/* toolbar */}
                  <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:24, flexWrap:"wrap" }}>
                    <button className="btn-primary" onClick={randomShelfPick} disabled={!shelf.some(s => s.status === "unexplored")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>✦ Random Pick</button>
                    <div style={{ display:"flex", gap:4, marginLeft:"auto" }}>
                      {["newest","oldest","untouched","status"].map(s => (
                        <button key={s} onClick={() => setShelfSort(s)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.08em", padding:"5px 10px", borderRadius:4, border:`1px solid ${shelfSort===s ? T.moss+"80" : T.borderSoft}`, background: shelfSort===s ? `rgba(127,159,106,0.14)` : "transparent", color: shelfSort===s ? T.textLight : T.textFaint, cursor:"pointer" }}>{s}</button>
                      ))}
                    </div>
                  </div>

                  {/* empty state */}
                  {shelf.length === 0 && !shelfForm && (
                    <div style={{ textAlign:"center", padding:"70px 0", color:T.textFaint }}>
                      <div style={{ fontSize:36, marginBottom:14 }}>📚</div>
                      <p style={{ fontFamily:"'Newsreader',serif", fontStyle:"italic", fontSize:22, color:T.text, marginBottom:8 }}>The Shelf is empty.</p>
                      <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, letterSpacing:"0.06em", color:T.textFaint }}>Add topics, questions, and ideas to explore later.</p>
                    </div>
                  )}

                  {/* add / edit form */}
                  {shelfForm && (
                    <div className="parchment fade" style={{ border:`1px solid ${T.border}`, borderRadius:10, padding:"20px 22px", marginBottom:24 }}>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.14em", marginBottom:12 }}>{shelfForm === "add" ? "ADD TO SHELF" : "EDIT"}</div>
                      <input value={shelfFormData.title} onChange={e => setShelfFormData(p=>({...p,title:e.target.value}))} placeholder="Title (required)" autoFocus style={{ width:"100%", background:"transparent", border:"none", borderBottom:`1px solid ${T.borderSoft}`, padding:"6px 0", fontFamily:"'Newsreader',serif", fontSize:22, color:T.text, marginBottom:12, outline:"none" }}/>
                      <textarea value={shelfFormData.note} onChange={e => setShelfFormData(p=>({...p,note:e.target.value}))} placeholder="Note (optional)…" rows={2} style={{ width:"100%", background:"transparent", border:"none", borderBottom:`1px solid ${T.borderSoft}`, padding:"6px 0", fontFamily:"'Fraunces',serif", fontSize:18, color:T.textMute, marginBottom:12, outline:"none", resize:"none" }}/>
                      <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginBottom:12 }}>
                        <input value={shelfFormData.source_url} onChange={e => setShelfFormData(p=>({...p,source_url:e.target.value}))} placeholder="Source URL" style={{ flex:1, minWidth:200, background:"transparent", border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"5px 9px", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, outline:"none" }}/>
                        <input value={shelfFormData.tags} onChange={e => setShelfFormData(p=>({...p,tags:e.target.value}))} placeholder="Tags (comma separated)" style={{ flex:1, minWidth:200, background:"transparent", border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"5px 9px", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, outline:"none" }}/>
                        <select value={shelfFormData.status} onChange={e => setShelfFormData(p=>({...p,status:e.target.value}))} style={{ background:T.panel, border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"5px 9px", fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute }}>
                          <option value="unexplored">unexplored</option>
                          <option value="circling">circling</option>
                          <option value="deep_dive">deep dive</option>
                        </select>
                        <select className="folder-field" value={shelfFormData.folder_id || ""} onChange={e => setShelfFormData(p=>({...p,folder_id:e.target.value}))} style={{ border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"5px 9px", fontFamily:"'JetBrains Mono',monospace", fontSize:12 }}>
                          <option value="">No folder</option>
                          {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                      </div>
                      <div style={{ display:"flex", gap:8 }}>
                        <button onClick={submitShelfForm} disabled={!shelfFormData.title.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textLight, background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 16px", cursor:"pointer" }}>✓ Save</button>
                        <button onClick={() => setShelfForm(null)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:5, padding:"7px 12px", cursor:"pointer" }}>cancel</button>
                      </div>
                    </div>
                  )}

                  {/* card grid */}
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(280px, 1fr))", gap:14 }}>
                    {sorted.map(item => {
                      const sm = STATUS_META[item.status] || STATUS_META.unexplored;
                      const isHighlighted = shelfHighlight === item.id;
                      return (
                        <div key={item.id} ref={el => shelfCardRefs.current[item.id] = el}
                          className="thought-card"
                          style={{ padding:"18px 20px 16px", borderRadius:8, cursor:"default", transition:"box-shadow 600ms ease, border-color 600ms ease",
                            ...(isHighlighted ? { borderColor:"rgba(201,168,76,.6)", boxShadow:"0 0 0 2px rgba(201,168,76,.3), 0 16px 40px -16px rgba(0,0,0,.7), inset 0 0 50px rgba(201,168,76,.08)", animation:"brrwPulse 0.6s ease-out" } : {}) }}>
                          {/* header row */}
                          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:8 }}>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"1.5px", color: sm.color, textTransform:"uppercase" }}>{sm.label}</span>
                            <div style={{ display:"flex", gap:6, alignItems:"center" }}>
                              {item.linked_rabbit_hole_id && <span title="Linked to rabbit hole" style={{ color:T.moss, fontSize:11 }}>🐇</span>}
                              {item.source_url && <a href={item.source_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} style={{ color:T.textFaint, fontSize:12, textDecoration:"none", opacity:0.7 }}>↗</a>}
                            </div>
                          </div>

                          {/* title */}
                          <div style={{ fontFamily:"'Newsreader',serif", fontSize:18, fontWeight:400, color:T.text, lineHeight:1.4, marginBottom: item.note ? 8 : 12 }}>{item.title}</div>

                          {/* note preview */}
                          {item.note && <p style={{ fontFamily:"'Fraunces',serif", fontSize:15, color:T.textMute, lineHeight:1.55, margin:"0 0 12px", display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{item.note}</p>}

                          {/* tags */}
                          {item.tags?.length > 0 && (
                            <div style={{ display:"flex", flexWrap:"wrap", gap:4, marginBottom:12 }}>
                              {item.tags.map(tag => (
                                <span key={tag} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.8px", color:T.textFaint, background:`rgba(127,159,106,0.10)`, border:`1px solid ${T.borderSoft}`, borderRadius:3, padding:"2px 6px" }}>{tag}</span>
                              ))}
                            </div>
                          )}

                          {/* actions */}
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", borderTop:`1px solid ${T.borderSoft}`, paddingTop:10, marginTop:"auto" }}>
                            {renderFolderAssignment(item.folder_id, folderId => handleMoveShelfItemToFolder(item, folderId), "Shelf item folder")}
                            <button onClick={() => openShelfEdit(item)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:3, padding:"3px 8px", cursor:"pointer" }}>edit</button>
                            <button onClick={() => deleteShelfItem(item.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:3, padding:"3px 8px", cursor:"pointer" }}>delete</button>
                            <button onClick={() => !item.linked_rabbit_hole_id && promoteToRabbitHole(item)} disabled={!!item.linked_rabbit_hole_id} title={item.linked_rabbit_hole_id ? "Already a rabbit hole" : "Open as Rabbit Hole"} style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color: item.linked_rabbit_hole_id ? T.textFaint : T.moss, background:"transparent", border:`1px solid ${item.linked_rabbit_hole_id ? T.borderSoft : T.moss+"60"}`, borderRadius:3, padding:"3px 8px", cursor: item.linked_rabbit_hole_id ? "default" : "pointer", opacity: item.linked_rabbit_hole_id ? 0.5 : 1 }}>🐇 {item.linked_rabbit_hole_id ? "linked" : "promote"}</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* floating add button */}
                  <button onClick={openShelfAdd} style={{ position:"fixed", bottom:32, right:32, width:52, height:52, borderRadius:"50%", background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", color:T.textLight, fontSize:24, cursor:"pointer", boxShadow:"0 8px 24px rgba(0,0,0,0.5), 0 0 20px rgba(127,159,106,0.3)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:10, transition:"transform 0.2s ease, box-shadow 0.2s ease" }}
                    onMouseEnter={e => { e.currentTarget.style.transform="scale(1.08)"; e.currentTarget.style.boxShadow="0 12px 32px rgba(0,0,0,0.5), 0 0 30px rgba(127,159,106,0.4)"; }}
                    onMouseLeave={e => { e.currentTarget.style.transform=""; e.currentTarget.style.boxShadow="0 8px 24px rgba(0,0,0,0.5), 0 0 20px rgba(127,159,106,0.3)"; }}>+</button>
                </div>
              );
            })()}

            {/* ── ANALYSE MIND ── */}
            {view === "analyse" && (
              <div style={{ maxWidth:960, margin:"0 auto", padding:"24px 20px 70px" }}>
                <div style={{ marginBottom:18 }}>
                  <div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLightMute, lineHeight:1.6, marginBottom:6 }}>A mirror built from Constellation and Inbox only.</p>
                    {analysis && <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.08em" }}>Generated {new Date(analysis.generatedAt).toLocaleString()} · {analysis.model}</p>}
                  </div>
                </div>

                {analysisLoading && (
                  <div style={{ textAlign:"center", padding:"70px 0" }}>
                    <div style={{ display:"inline-flex", gap:5, marginBottom:16 }}>
                      {[0,1,2].map(i => <span key={i} style={{ width:9, height:9, borderRadius:"50%", background:T.purple, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                    </div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textMute }}>Reading the Constellation and Inbox…</p>
                  </div>
                )}

                {!analysis && !analysisLoading && (
                  <div style={{ textAlign:"center", padding:"70px 0" }}>
                    <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:16, color:T.textFaint, letterSpacing:"0.06em", lineHeight:1.8 }}>No snapshots yet.<br/>Run Analyse Mind to save the first dated read.</p>
                  </div>
                )}

                {analysis && !analysisLoading && !activeAnalysis && (
                  <div className="fade">
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(210px, 1fr))", gap:14, marginBottom:22 }}>
                      {analysisSections.map(section => (
                        <button key={section.id} onClick={() => setActiveAnalysisSection(section.id)} className="thought-card" style={{ textAlign:"left", minHeight:166, border:`1px solid ${T.borderSoft}`, borderRadius:8, padding:"18px 18px 16px", background:T.card, boxShadow:T.inputShadow, cursor:"pointer" }}>
                          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.16em", textTransform:"uppercase", color:T.textFaint, marginBottom:12 }}>{section.label}</div>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.45, color:T.text, display:"-webkit-box", WebkitLineClamp:4, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{section.teaser}</p>
                          <div style={{ marginTop:14, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute }}>{section.items.length} point{section.items.length === 1 ? "" : "s"}</div>
                        </button>
                      ))}
                    </div>

                    {analysisSnapshots.length > 0 && (
                      <section className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderRadius:8, padding:"14px 16px" }}>
                        <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.16em", textTransform:"uppercase", color:T.textFaint, marginBottom:10 }}>Past snapshots</div>
                        <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
                          {analysisSnapshots.map(snapshot => (
                            <button key={snapshot.id} onClick={() => { setAnalysis(snapshot); setActiveAnalysisSection(null); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:analysis?.id === snapshot.id ? T.textLight : T.textMute, background:analysis?.id === snapshot.id ? T.vine : "transparent", border:`1px solid ${analysis?.id === snapshot.id ? T.moss : T.borderSoft}`, borderRadius:5, padding:"6px 9px" }}>
                              {new Date(snapshot.generatedAt).toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                )}

                {analysis && !analysisLoading && activeAnalysis && (
                  <div className="fade" style={{ animation:"fadeIn 0.22s ease" }}>
                    <button onClick={() => setActiveAnalysisSection(null)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 12px", marginBottom:18 }}>back</button>
                    <section className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderRadius:8, padding:"22px 24px" }}>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, letterSpacing:"0.16em", textTransform:"uppercase", color:T.textFaint, marginBottom:12 }}>{activeAnalysis.label}</div>
                      {activeAnalysis.id === "portrait" && currentAnalysis?.portrait?.summary && (
                        <p style={{ fontFamily:"'Fraunces',serif", fontSize:22, lineHeight:1.55, color:T.text, fontStyle:"italic", marginBottom:18 }}>{currentAnalysis.portrait.summary}</p>
                      )}
                      {activeAnalysis.items.length === 0 && <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, color:T.textMute }}>No points returned for this section.</p>}
                      {activeAnalysis.items.map((item, i) => (
                        <div key={i} style={{ borderTop:i ? `1px solid ${T.borderSoft}` : "none", paddingTop:i ? 16 : 0, marginTop:i ? 16 : 0 }}>
                          <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.65, color:T.text }}>{item.text}</p>
                          {item.refs?.length > 0 && (
                            <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginTop:10 }}>
                              {item.refs.map(ref => (
                                <button key={ref} onClick={() => goAnalysisRef(ref)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textMute, background:T.vine, border:`1px solid ${T.borderSoft}`, borderRadius:4, padding:"4px 7px" }}>{ref}</button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </section>
                  </div>
                )}
              </div>
            )}

          </div>
        </main>
      </div>

    </>
  );
}
