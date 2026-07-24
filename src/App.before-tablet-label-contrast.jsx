import { useState, useEffect, useRef, useCallback } from "react";

// ═══════════════════════════════════════════════════════════
// THE BURROW — Fresh build
// ═══════════════════════════════════════════════════════════

const API = "http://localhost:3001";
const AI_CALL_COUNT_KEY = "burrow_ai_calls";
let _id = 0;
const uid = () => `n${++_id}${Date.now().toString(36)}`;

const readAiCallCount = () => {
  try {
    return Number(localStorage.getItem(AI_CALL_COUNT_KEY) || 0);
  } catch {
    return 0;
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
      if (event.text) {
        fullText += event.text;
        onChunk?.(event.text, fullText);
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
    throw new Error("Claude returned no visible text. This can happen if the request is interrupted or your Anthropic credits are exhausted.");
  }
  return fullText;
};

// ── Theme ──
const T = {
  bg:        "#060A07",
  sidebar:   "#0B120D",
  panel:     "#071009",
  card:      "#B8B39A",
  cardHover: "#C9C4AA",
  border:    "#4F604A",
  borderSoft:"#243024",
  text:      "#10160F",
  textMute:  "#263022",
  textFaint: "#B4C69D",
  textLight: "#F4EBCB",
  textLightMute:"#D2D9BF",
  gold:      "#C5AE6D",
  moss:      "#8FBA68",
  mossDark:  "#314A2B",
  brown:     "#6F8F64",
  purple:    "#6F8A78",
  purpleHi:  "#A6C4A6",
  brownHi:   "#A9B886",
  disabled:  "#3B4338",
  danger:    "#B97863",
  paperEdge: "#66745A",
  parchment: "#F4EBCB",
  ink:       "#172018",
  ember:     "#B8FF9C",
  soot:      "#050A06",
  stone:     "#1E261F",
  stoneHi:   "#53614F",
  vine:      "#1F3F24",
  rule:      "linear-gradient(90deg, transparent, #7F9F6A55 16%, #B8FF9C33 50%, #7F9F6A55 84%, transparent)",
};

// ── Visual textures (CSS-only) ──
const WOOD_GRAIN = `
  repeating-linear-gradient(0deg,
    rgba(184,255,156,0.035) 0px, rgba(184,255,156,0.035) 1px,
    transparent 1px, transparent 44px,
    rgba(0,0,0,0.24) 44px, rgba(0,0,0,0.24) 47px,
    transparent 47px, transparent 88px
  ),
  repeating-linear-gradient(90deg,
    rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 1px,
    transparent 1px, transparent 72px,
    rgba(0,0,0,0.22) 72px, rgba(0,0,0,0.22) 75px,
    transparent 75px, transparent 146px
  ),
  radial-gradient(ellipse at 12% 18%, rgba(127,159,106,0.18), transparent 30%),
  radial-gradient(ellipse at 84% 72%, rgba(64,91,58,0.18), transparent 34%)
`;
const STONE_MOSS = `radial-gradient(ellipse at 14% 12%, rgba(127,159,106,0.34) 0 8%, transparent 20%), radial-gradient(ellipse at 86% 22%, rgba(31,58,37,0.58) 0 10%, transparent 24%), radial-gradient(ellipse at 18% 72%, rgba(50,78,47,0.5) 0 12%, transparent 26%), radial-gradient(ellipse at 75% 82%, rgba(184,255,156,0.10) 0 10%, transparent 26%), repeating-linear-gradient(0deg, rgba(255,255,255,0.024) 0px, rgba(255,255,255,0.024) 1px, transparent 1px, transparent 82px, rgba(0,0,0,0.18) 82px, rgba(0,0,0,0.18) 84px), repeating-linear-gradient(90deg, transparent 0px, transparent 94px, rgba(0,0,0,0.16) 94px, rgba(0,0,0,0.16) 96px, transparent 97px, transparent 168px), linear-gradient(135deg, #394238 0%, ${T.stone} 44%, #101811 100%)`;
const SIDEBAR_WOOD = `radial-gradient(ellipse at 0% 12%, rgba(184,255,156,0.14), transparent 34%), radial-gradient(ellipse at 100% 86%, rgba(127,159,106,0.10), transparent 30%), linear-gradient(180deg, rgba(35,45,35,0.98) 0%, ${T.sidebar} 48%, rgba(7,13,8,0.98) 100%), ${WOOD_GRAIN}`;
const PANEL_WOOD = `radial-gradient(circle at 82% 18%, rgba(184,255,156,0.065), transparent 26%), radial-gradient(circle at 10% 76%, rgba(127,159,106,0.10), transparent 24%), linear-gradient(90deg, transparent calc(100% - 178px), rgba(18,26,18,0.92) calc(100% - 178px), rgba(9,15,10,0.96) 100%), ${STONE_MOSS}`;
const BEAM_WOOD = `linear-gradient(180deg, #1F2A20 0%, #101811 52%, #060A07 100%), ${WOOD_GRAIN}`;
const PARCHMENT_BG = `radial-gradient(circle at 14% 8%, rgba(255,255,230,0.42) 0%, transparent 28%), radial-gradient(circle at 86% 88%, rgba(34,42,32,0.18) 0%, transparent 34%), linear-gradient(155deg, #C9C4AA 0%, ${T.card} 48%, #9F9A83 100%), repeating-linear-gradient(0deg, rgba(255,255,235,0.035) 0px, rgba(255,255,235,0.035) 1px, transparent 1px, transparent 24px), repeating-linear-gradient(90deg, transparent 0px, transparent 56px, rgba(24,32,22,0.045) 56px, rgba(24,32,22,0.045) 57px)`;
const PARCHMENT_SHADOW = "inset 0 2px 0 rgba(255,255,230,0.38), inset 0 -8px 18px rgba(29,36,27,0.28), inset 4px 0 12px rgba(20,28,18,0.16), inset -4px 0 12px rgba(20,28,18,0.14), 0 12px 26px rgba(0,0,0,0.56), 0 0 0 1px rgba(255,255,230,0.08)";
const GOLD_GLOW = "0 0 12px rgba(184,255,156,0.42), 0 0 28px rgba(127,159,106,0.22)";
const GOLD_TEXT = "0 0 9px rgba(184,255,156,0.48), 0 0 20px rgba(127,159,106,0.24)";

const FOLDER_COLORS = [
  "#6f9152","#9c6f54","#5d7d9c","#9a9152","#7d6ba0",
  "#56998a","#9c5f76","#7e9152","#5d86a0","#9c8654",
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

// ── Worldview domains ──
const WORLDVIEW_DOMAINS = [
  { id: "free-will", title: "Free Will & Agency", emoji: "🜂", questions: [
    "Do you think human behaviour is determined by prior causes, or genuinely free?",
    "When someone does something terrible, could they really have done otherwise?",
    "Do your own choices feel truly yours, or like they were always going to happen?",
    "Is moral responsibility real, or a useful fiction we agree to?",
  ]},
  { id: "consciousness", title: "Consciousness & Mind", emoji: "◉", questions: [
    "What is consciousness, to you? Purely physical, or something more?",
    "How much inner life do you think animals actually have?",
    "Could a machine ever be genuinely conscious? What would convince you?",
    "Is your sense of being 'you' the most real thing there is, or something the brain constructs?",
  ]},
  { id: "meaning", title: "Meaning & Purpose", emoji: "✦", questions: [
    "Does life have meaning in itself, or only the meaning we give it?",
    "Is suffering just bad, or can it be necessary for a meaningful life?",
    "Do you think you're here for a reason?",
    "How much does leaving a legacy actually matter to you?",
  ]},
  { id: "metaphysics", title: "God & Metaphysics", emoji: "☉", questions: [
    "Do you believe something created or caused existence?",
    "Is there anything beyond the physical world?",
    "Can intention, prayer, or attention affect reality?",
    "What do you think death is — a complete ending, or a transition?",
  ]},
  { id: "ethics", title: "Ethics & Morality", emoji: "⚖", questions: [
    "Is morality invented by humans, or discovered like mathematics?",
    "What makes an action right — its consequences, or the principle behind it?",
    "Would you break a rule to prevent serious harm? Where exactly is your line?",
    "How much should a stranger's suffering weigh against someone you love?",
    "How much moral consideration do animals deserve?",
    "How much should future generations weigh on decisions we make now?",
  ]},
  { id: "politics", title: "Politics & Society", emoji: "⌂", questions: [
    "How should a society balance markets and the state?",
    "When individual freedom and collective good conflict, which should win?",
    "Are existing institutions broadly legitimate, or need radical change?",
    "Is human nature fundamentally cooperative or competitive?",
    "Is progress real and reliable, or an illusion?",
    "Is violence ever justified for political change?",
  ]},
  { id: "knowledge", title: "Knowledge & Truth", emoji: "✧", questions: [
    "Does objective truth exist, and can we actually get closer to it?",
    "Is science the only real path to knowledge, or one of many?",
    "Are your intuitions a form of real knowledge, or usually misleading?",
    "Are you more rational, or less rational, than you think you are?",
    "Should expertise be deferred to, or questioned?",
  ]},
  { id: "self", title: "Self & Identity", emoji: "❂", questions: [
    "Is your personality fixed, or genuinely changeable?",
    "How well do you actually understand your own motivations?",
    "Are you mostly a product of your environment, or something that transcended it?",
    "Is your sense of self across time continuous and real, or a useful fiction?",
    "How authentically do you present yourself to others?",
    "'I am the kind of person who…' — finish that however feels true.",
  ]},
  { id: "others", title: "Relationships & Others", emoji: "❀", questions: [
    "Are people fundamentally self-interested, or genuinely altruistic?",
    "Do you trust people by default, or only once they've earned it?",
    "How understood do you feel by the people closest to you?",
    "Is loneliness something you fix yourself, or a structural problem?",
    "What do you actually owe other people?",
  ]},
  { id: "time", title: "Time & Change", emoji: "↻", questions: [
    "Do you live mostly in the past, the present, or the future?",
    "Are you becoming who you want to be, or drifting from it?",
    "Are the best years of your life behind you or ahead of you?",
    "Does change in yourself feel threatening or exciting?",
  ]},
  { id: "uncertainty", title: "Uncertainty & Not-Knowing", emoji: "◌", questions: [
    "How does not having an answer to something feel to you?",
    "Do you decide once you have enough information, or from the gut?",
    "Are you more certain about your beliefs than you should be?",
    "Is mystery just unexplained stuff, or something worth protecting?",
  ]},
  { id: "unanswerable", title: "The Unanswerable", emoji: "∞", questions: [
    "What do you think happens when you die?",
    "What are you most afraid of, honestly?",
    "What do you believe that you can't justify rationally?",
    "Is there anything you think is true but hope isn't?",
    "What would have to happen for you to consider your life well-lived?",
    "What question do you most avoid asking yourself?",
    "What do you think your biggest blind spot is?",
  ]},
  { id: "now", title: "Right Now", emoji: "☼", questions: [
    "Right now, how at peace are you with your life?",
    "Right now, how honest are you being with yourself?",
    "What's the most alive you've felt recently, and what caused it?",
    "What are you running from?",
    "If you could tell your past self one thing — not advice, just a truth — what would it be?",
  ]},
];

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

// ── Candlelight atmosphere ──
const Grain = () => (
  <svg style={{ position:"fixed", inset:0, width:"100%", height:"100%", pointerEvents:"none", zIndex:0 }}>
    <radialGradient id="candleL" cx="6%" cy="84%" r="30%"><stop offset="0%" stopColor="rgba(255,184,66,0.42)"/><stop offset="25%" stopColor="rgba(211,99,20,0.12)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="candleR" cx="94%" cy="78%" r="26%"><stop offset="0%" stopColor="rgba(255,170,45,0.34)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="candleTop" cx="58%" cy="6%" r="34%"><stop offset="0%" stopColor="rgba(255,198,92,0.1)"/><stop offset="100%" stopColor="transparent"/></radialGradient>
    <radialGradient id="vig" cx="50%" cy="50%" r="68%"><stop offset="0%" stopColor="transparent"/><stop offset="68%" stopColor="rgba(6,2,0,0.28)"/><stop offset="100%" stopColor="rgba(1,0,0,0.88)"/></radialGradient>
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
function ThoughtCard({ thought, onClick, isSelected, folders }) {
  const isInbox = !thought.folder_id;
  const folder = folders.find(f => f.id === thought.folder_id);
  const color = thought.type === "dialogue" ? T.purple : thought.type === "source" ? T.brown : thought.type === "transcript" ? T.gold : T.moss;
  const typeLabel = thought.type === "dialogue" ? "💬" : thought.type === "source" ? "🔗" : thought.type === "transcript" ? "📜" : "✦";

  return (
    <div onClick={onClick} className={`thought-card${isSelected ? " thought-card-selected" : ""}`} style={{
      border: `1px solid ${isSelected ? color : T.paperEdge}`,
      borderLeft: `3px solid ${color}`,
      borderRadius: 8,
      padding: "12px 14px",
      cursor: "pointer",
      marginBottom: 8,
      transition: "all 0.15s",
      boxShadow: isSelected ? `inset 0 1px 0 rgba(255,255,255,0.44), inset 0 -4px 14px rgba(91,55,18,0.18), 0 8px 22px ${color}35, 0 3px 10px rgba(5,2,0,0.44)` : undefined,
    }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom: 6 }}>
        <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color, letterSpacing:"0.12em" }}>
          {typeLabel} {thought.type?.toUpperCase()}
        </span>
        <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>
          {fmtDate(thought.created_at)}
        </span>
      </div>
      {thought.title && (
        <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:500, color:T.text, marginBottom:4 }}>
          {thought.title}
        </div>
      )}
      <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.55, color:T.textMute, overflow:"hidden", display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical" }}>
        {thought.type === "transcript" ? (thought.processing ? "Analysing transcript…" : thought.summary || thought.content) : (thought.content || thought.source)}
      </p>
      {isInbox && folder && (
        <div style={{ marginTop:6, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>
          📁 {folder.name}
        </div>
      )}
    </div>
  );
}

// ── Main App ──
export default function App() {
  // Data
  const [folders, setFolders] = useState([]);
  const [thoughts, setThoughts] = useState([]);
  const [worldview, setWorldview] = useState([]);
  const [favourites, setFavourites] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [rabbitHoles, setRabbitHoles] = useState([]);

  // View state
  const [view, setView] = useState("inbox"); // inbox | folder | new | dialogue | worldview | favourites | snapshot | analyse | rabbithole
  const [activeFolder, setActiveFolder] = useState(null);
  const [selectedThought, setSelectedThought] = useState(null);
  const [activeDialogue, setActiveDialogue] = useState(null);
  const [activeRabbitHole, setActiveRabbitHole] = useState(null);
  const [activeSnapshot, setActiveSnapshot] = useState(null);
  const [snapMode, setSnapMode] = useState("list"); // list | take | read

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [loading, setLoading] = useState(false);
  const [aiCallCount, setAiCallCount] = useState(readAiCallCount);
  const [reflectLoadingId, setReflectLoadingId] = useState(null);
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
  const [selectedHoleTranscriptId, setSelectedHoleTranscriptId] = useState(null);
  const [showAddHoleTranscript, setShowAddHoleTranscript] = useState(false);
  const [holeTranscriptTitle, setHoleTranscriptTitle] = useState("");
  const [holeTranscriptInput, setHoleTranscriptInput] = useState("");
  const [openHoleTranscriptOriginals, setOpenHoleTranscriptOriginals] = useState({});
  const [holeTranscriptLoading, setHoleTranscriptLoading] = useState(false);
  const holeChatRef = useRef(null);

  // Analysis
  const [analysis, setAnalysis] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const incrementAiCallCount = useCallback(() => {
    setAiCallCount(prev => {
      const next = prev + 1;
      try {
        localStorage.setItem(AI_CALL_COUNT_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleAiError = useCallback((error) => {
    return error?.message || "Couldn't reach Claude.";
  }, []);

  // Worldview editing
  const [worldviewEdits, setWorldviewEdits] = useState({});
  const [worldviewHistory, setWorldviewHistory] = useState(null);

  // Favourites editing  
  const [favEdits, setFavEdits] = useState({});

  // Mobile
  const isMobile = window.innerWidth < 768;

  // ── Load all data ──
  const loadAll = useCallback(async () => {
    const [f, t, w, fav, s, rh] = await Promise.all([
      api.get("/folders"),
      api.get("/thoughts"),
      api.get("/worldview"),
      api.get("/favourites"),
      api.get("/snapshots"),
      api.get("/rabbit-holes"),
    ]);
    setFolders(Array.isArray(f) ? f : []);
    setThoughts(Array.isArray(t) ? t : []);
    setWorldview(Array.isArray(w) ? w : []);
    setFavourites(Array.isArray(fav) ? fav : []);
    setSnapshots(Array.isArray(s) ? s : []);
    setRabbitHoles(Array.isArray(rh) ? rh : []);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [activeDialogue?.messages, chatLoading]);

  useEffect(() => {
    if (holeChatRef.current) holeChatRef.current.scrollTop = holeChatRef.current.scrollHeight;
  }, [activeRabbitHole?.messages, holeChatLoading]);

  // ── Derived data ──
  const inboxThoughts = thoughts.filter(t => !t.folder_id);
  const folderThoughts = (folderId) => thoughts.filter(t => t.folder_id === folderId);
  const allThoughts = thoughts;

  const getWorldviewAnswer = (domainId, qi) => {
    const entry = worldview.find(w => w.domain_id === domainId && w.question_index === qi);
    return entry ? (entry.history?.[entry.history.length - 1]?.answer || "") : "";
  };

  const worldviewContext = () => {
    return worldview.slice(0, 15).map(w => {
      const last = w.history?.[w.history.length - 1];
      return last ? `${w.question}: ${last.answer}` : null;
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
    if (!confirm("Delete this folder? Thoughts inside will move to inbox.")) return;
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

  const handleReflectThought = async (thought) => {
    const reflectionSeed = thought?.content || thought?.title || thought?.source;
    if (!thought?.id || !reflectionSeed || reflectLoadingId === thought.id) return;

    setReflectLoadingId(thought.id);
    incrementAiCallCount();
    try {
      const { text } = await api.post("/reflect", { thought: reflectionSeed });
      await api.patch(`/thoughts/${thought.id}`, { reflection: text });
      setSelectedThought(prev => prev?.id === thought.id ? { ...prev, reflection: text } : prev);
      setThoughts(prev => prev.map(t => t.id === thought.id ? { ...t, reflection: text } : t));
      loadAll();
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setReflectLoadingId(null);
    }
  };


  const transcriptExistingThoughts = (excludeId = null) => allThoughts
    .filter(t => t.id !== excludeId && t.type !== "transcript")
    .slice(0, 30)
    .map(t => ({ title: t.title, content: t.content, source: t.source, type: t.type }));

  const analyseTranscript = async (thought) => {
    incrementAiCallCount();
    try {
      const result = await api.post("/transcript/analyse", {
        transcript: thought.content,
        existingThoughts: transcriptExistingThoughts(thought.id),
      });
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

  const handleDeleteThought = async (id) => {
    if (!confirm("Delete this?")) return;
    await api.delete(`/thoughts/${id}`);
    if (selectedThought?.id === id) setSelectedThought(null);
    if (activeDialogue?.id === id) { setActiveDialogue(null); setView("inbox"); }
    loadAll();
  };

  const handleMoveToFolder = async (thoughtId, folderId) => {
    await api.patch(`/thoughts/${thoughtId}`, { folder_id: folderId || null });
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
          worldviewContext: worldviewContext(),
        },
        (_, fullText) => {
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
    worldview.forEach(w => {
      const last = w.history?.[w.history.length - 1];
      if (last) wvAnswers[w.question] = last.answer;
    });
    incrementAiCallCount();
    try {
      const { questions } = await api.post("/socratic", {
        thought: activeDialogue.content || activeDialogue.title,
        worldviewAnswers: wvAnswers,
      });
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
      const { text } = await api.post("/crystallize", {
        messages: activeDialogue.messages.map(m => ({ role: m.role, content: m.content })),
      });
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
      const { holes } = await api.post("/rabbit-holes", {
        thoughts: thoughtSeeds,
        existingHoles: rabbitHoles,
      });
      setSuggestedHoles(holes || []);
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setHolesLoading(false);
    }
  };

  const handleSaveHole = async (hole) => {
    if (rabbitHoles.length >= 10) { alert("Max 10 rabbit holes — delete one first."); return; }
    const id = uid();
    await api.post("/rabbit-holes/save", { id, title: hole.title, description: hole.description });
    loadAll();
  };

  const handleStartCustomHole = async () => {
    const title = newHoleTitle.trim();
    if (!title) return;
    if (rabbitHoles.length >= 10) { alert("Max 10 rabbit holes — delete one first."); return; }
    const description = newHoleDescription.trim() || "A self-chosen rabbit hole to explore from scratch.";
    const id = uid();
    await api.post("/rabbit-holes/save", { id, title, description });
    const hole = { id, title, description, messages: [], transcripts: [] };
    setNewHoleTitle("");
    setNewHoleDescription("");
    setActiveRabbitHole(hole);
    setView("rabbithole");
    loadAll();
  };

  const handleOpenHole = async (hole) => {
    setActiveRabbitHole({ ...hole, transcripts: hole.transcripts || [] });
    setHoleMode("chat");
    setSelectedHoleTranscriptId(null);
    setView("rabbithole");
  };

  const handleAddHoleTranscript = async () => {
    if (!activeRabbitHole || !holeTranscriptInput.trim() || holeTranscriptLoading) return;
    const id = uid();
    const content = holeTranscriptInput.trim();
    const title = holeTranscriptTitle.trim() || content.split(/\s+/).slice(0, 8).join(" ") + "…";
    const pending = { id, title, content, summary: "", keyClaims: [], connections: [], createdAt: Date.now(), processing: true, processingError: false };
    setHoleTranscriptTitle("");
    setHoleTranscriptInput("");
    setShowAddHoleTranscript(false);
    setSelectedHoleTranscriptId(id);
    setHoleTranscriptLoading(true);
    setActiveRabbitHole(prev => prev ? { ...prev, transcripts: [...(prev.transcripts || []), pending] } : prev);
    incrementAiCallCount();
    try {
      const { transcript } = await api.post(`/rabbit-holes/${activeRabbitHole.id}/transcripts`, { id, title, content });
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
            <button className="btn-primary" onClick={() => setShowAddHoleTranscript(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 12px" }}>+ Add transcript</button>
          </div>

          {showAddHoleTranscript && (
            <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.gold}`, borderRadius:8, padding:"14px 16px", marginBottom:18 }}>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:6 }}>TITLE</div>
              <input value={holeTranscriptTitle} onChange={e => setHoleTranscriptTitle(e.target.value)} placeholder="Optional transcript title…" style={{ width:"100%", background:"transparent", border:"none", fontSize:20, color:T.text, marginBottom:12 }}/>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:6 }}>PASTE TRANSCRIPT</div>
              <textarea value={holeTranscriptInput} onChange={e => setHoleTranscriptInput(e.target.value)} placeholder="Paste transcript for this rabbit hole…" rows={10} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.55 }}/>
              {holeTranscriptInput.length > 15000 && <p style={{ marginTop:8, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold }}>Long transcript — will be split into two passes before synthesis.</p>}
              <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:10 }}>
                <button onClick={() => setShowAddHoleTranscript(false)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 12px" }}>cancel</button>
                <button className="btn-primary" onClick={handleAddHoleTranscript} disabled={!holeTranscriptInput.trim() || holeTranscriptLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#F7F0D4", background:holeTranscriptInput.trim()&&!holeTranscriptLoading ? `linear-gradient(135deg, ${T.brown}, ${T.gold})` : T.disabled, border:"none", borderRadius:5, padding:"7px 12px" }}>{holeTranscriptLoading ? "Analysing…" : "Analyse"}</button>
              </div>
            </div>
          )}

          <div style={{ position:"relative", height:360, border:`1px solid ${T.borderSoft}`, borderRadius:12, overflow:"hidden", background:"radial-gradient(circle at 50% 45%, rgba(184,255,156,0.16), transparent 28%), linear-gradient(180deg, rgba(12,5,2,0.58), rgba(5,2,1,0.74))", boxShadow:"inset 0 0 60px rgba(0,0,0,0.55), 0 12px 30px rgba(0,0,0,0.35)", marginBottom:16 }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position:"absolute", inset:0, width:"100%", height:"100%", opacity:0.72 }}>
              {transcripts.map((t, i) => {
                const p = nodePosition(i, transcripts.length);
                return <path key={t.id} d={`M ${center.x} ${center.y} Q ${(center.x+p.x)/2} ${(center.y+p.y)/2 - 10} ${p.x} ${p.y}`} stroke="rgba(184,255,156,0.5)" strokeWidth="0.35" fill="none"/>;
              })}
            </svg>
            <div style={{ position:"absolute", left:`${center.x}%`, top:`${center.y}%`, transform:"translate(-50%, -50%)", width:150, minHeight:74, borderRadius:999, display:"flex", alignItems:"center", justifyContent:"center", textAlign:"center", padding:"12px 16px", color:T.parchment, fontFamily:"'Fraunces',serif", fontSize:17, fontStyle:"italic", background:"rgba(77,43,13,0.58)", border:`1px solid ${T.gold}80`, boxShadow:"0 0 28px rgba(184,255,156,0.25), inset 0 1px 0 rgba(255,255,255,0.14)", backdropFilter:"blur(8px)" }}>{activeRabbitHole.title}</div>
            {transcripts.map((t, i) => {
              const p = nodePosition(i, transcripts.length);
              const isSelected = selected?.id === t.id;
              return (
                <button key={t.id} onClick={() => setSelectedHoleTranscriptId(t.id)} style={{ position:"absolute", left:`${p.x}%`, top:`${p.y}%`, transform:"translate(-50%, -50%)", width:120, minHeight:64, borderRadius:18, padding:"9px 10px", textAlign:"center", color:isSelected ? "#F7F0D4" : T.textLight, background:isSelected ? "rgba(154,96,33,0.72)" : "rgba(232,201,142,0.12)", border:`1px solid ${isSelected ? T.gold : "rgba(184,255,156,0.42)"}`, boxShadow:isSelected ? "0 0 24px rgba(184,255,156,0.34), inset 0 1px 0 rgba(255,255,255,0.18)" : "0 0 18px rgba(184,255,156,0.16), inset 0 1px 0 rgba(255,255,255,0.12)", backdropFilter:"blur(10px)", fontFamily:"'JetBrains Mono',monospace", fontSize:10, letterSpacing:"0.06em" }}>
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
              {selected.summary && <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.65, color:T.text, marginBottom:12 }}>{selected.summary}</p>}
              {selected.keyClaims?.length > 0 && <div style={{ marginBottom:12 }}><div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.12em", marginBottom:5 }}>KEY CLAIMS</div><ul style={{ paddingLeft:18, fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.6, color:T.text }}>{selected.keyClaims.map((claim, i) => <li key={i}>{claim}</li>)}</ul></div>}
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
        },
        (_, fullText) => {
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
    const ok = window.confirm("Save this chat into the Map as a transcript, then start a fresh chat? The full chat will stay inside the transcript node.");
    if (!ok) return;

    setHoleChatLoading(true);
    const holeSnapshot = activeRabbitHole;
    const transcriptContent = (holeSnapshot.messages || [])
      .map(m => `${m.role === "user" ? "USER" : "CLAUDE"}:\n${m.content || ""}`)
      .join("\n\n---\n\n");
    const stamp = new Date().toLocaleDateString(undefined, { year:"numeric", month:"short", day:"numeric" });
    const title = `Chat archive — ${stamp}`;

    try {
      incrementAiCallCount();
      const { data } = await api.post(`/rabbit-holes/${holeSnapshot.id}/transcripts`, {
        title,
        content: transcriptContent
      });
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

  const handleSummarizeHole = async () => {
    if (!activeRabbitHole?.messages?.length) return;
    setHoleChatLoading(true);
    let gotFirstToken = false;
    try {
      incrementAiCallCount();
      const text = await streamPost(
        "/dialogue",
        {
          messages: [
            ...activeRabbitHole.messages.map(m => ({ role: m.role, content: m.content })),
            { role: "user", content: "Summarize the key findings from our conversation in 4-6 bullet points. Start each with •" }
          ],
          worldviewContext: ""
        },
        (_, fullText) => {
          if (!gotFirstToken) {
            gotFirstToken = true;
            setHoleChatLoading(false);
          }
          setActiveRabbitHole(prev => ({ ...prev, findings: fullText }));
        }
      );
      setActiveRabbitHole(prev => ({ ...prev, findings: text }));
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setHoleChatLoading(false);
    }
  };

  // ── Worldview ──
  const handleSaveWorldviewAnswer = async (domainId, qi, question, answer) => {
    if (!answer.trim()) return;
    await api.post("/worldview", { id: uid(), domain_id: domainId, question_index: qi, question, answer });
    loadAll();
  };

  // ── Favourites ──
  const handleSaveFavourite = async (category, label, value) => {
    await api.post("/favourites", { id: uid(), category, label, value });
    loadAll();
  };

  // ── Snapshots ──
  const handleStartSnapshot = async () => {
    const sealed = snapshots.filter(s => s.sealed).length;
    const id = uid();
    await api.post("/snapshots", { id, ordinal: snapshots.length + 1 });
    const snap = { id, ordinal: snapshots.length + 1, answers: {}, sealed: false, started_at: Date.now() };
    setActiveSnapshot(snap);
    setSnapMode("take");
    loadAll();
  };

  const handleUpdateSnapshotAnswer = async (key, value) => {
    if (!activeSnapshot) return;
    const updated = { ...activeSnapshot, answers: { ...activeSnapshot.answers, [key]: value } };
    setActiveSnapshot(updated);
    await api.patch(`/snapshots/${activeSnapshot.id}`, { answers: updated.answers });
  };

  const handleSealSnapshot = async () => {
    if (!activeSnapshot) return;
    const answered = Object.values(activeSnapshot.answers || {}).filter(v => v?.trim()).length;
    if (!confirm(`Seal this snapshot? You've answered ${answered} questions. Once sealed it's permanent.`)) return;
    await api.patch(`/snapshots/${activeSnapshot.id}`, { sealed: 1, sealed_at: Date.now() });
    setSnapMode("read");
    loadAll();
  };

  // ── Analyse ──
  const handleAnalyse = async () => {
    setAnalysisLoading(true);
    try {
      const sealed = snapshots.filter(s => s.sealed).sort((a, b) => b.sealed_at - a.sealed_at);
      incrementAiCallCount();
      const raw = await streamPost("/analyse", {
        thoughts: allThoughts.map(t => t.type === "transcript" ? { ...t, content: "", summary: t.summary || "", keyClaims: t.keyClaims || [], connections: t.connections || [] } : t),
        snapshots: sealed.slice(0, 1),
      });
      const clean = raw.replace(/```json|```/g, "").trim();
      const { contradictions, dissonance, nextThoughts, brainPortrait } = JSON.parse(clean);
      setAnalysis({ contradictions, dissonance, nextThoughts, brainPortrait, generatedAt: Date.now() });
    } catch (error) {
      alert(handleAiError(error));
    } finally {
      setAnalysisLoading(false);
    }
  };

  // ── Nav helpers ──
  const goInbox = () => { setView("inbox"); setActiveFolder(null); setSelectedThought(null); };
  const goFolder = (f) => { setView("folder"); setActiveFolder(f); setSelectedThought(null); };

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
  const handleQuickCapture = async () => {
    if (!quickCapture.trim()) return;
    const id = uid();
    await api.post("/thoughts", { id, folder_id: null, type: "thought", content: quickCapture.trim(), tags: [] });
    setQuickCapture("");
    loadAll();
  };

  // ── RENDER ──
  const isMobileView = window.innerWidth < 768;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,400;0,500;0,600;1,400;1,500&family=JetBrains+Mono:wght@300;400;500&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body, #root { height: 100%; }
        body { background: ${T.bg}; color: ${T.textLight}; text-shadow: 0 1px 2px rgba(0,0,0,0.34); font-family: 'Fraunces', Georgia, serif; overflow: hidden; }
        ::-webkit-scrollbar { width: 7px; }
        ::-webkit-scrollbar-track { background: rgba(7,13,8,0.72); box-shadow: inset 0 0 10px rgba(0,0,0,0.55); }
        ::-webkit-scrollbar-thumb { background: linear-gradient(180deg, #7F9F6A, #2F4732); border-radius: 8px; border: 1px solid rgba(184,255,156,0.18); }
        ::placeholder { color: #4E5B4A; font-style: italic; opacity: 1; }
        textarea, input { resize: none; font-family: inherit; }
        textarea:focus, input:focus { outline: none; }
        button { font-family: inherit; cursor: pointer; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse { 0%,100% { opacity:0.4; } 50% { opacity:1; } }
        @keyframes candleFlicker { 0%,100% { opacity: 0.86; filter: brightness(0.95); } 45% { opacity: 1; filter: brightness(1.08); } 62% { opacity: 0.92; } }
        .fade { animation: fadeIn 0.2s ease; }
        .parchment, .thought-card {
          background: ${PARCHMENT_BG};
          box-shadow: ${PARCHMENT_SHADOW};
          border-color: ${T.paperEdge} !important;
        }
        .parchment::selection, .thought-card::selection { background: rgba(127,159,106,0.25); }
        .thought-card, .parchment {
          text-shadow: 0 1px 0 rgba(255,255,230,0.20);
        }
        .thought-card:hover {
          transform: translateY(-1px);
          box-shadow: inset 0 1px 0 rgba(255,255,235,0.5), inset 0 -4px 16px rgba(44,51,43,0.2), 0 8px 24px rgba(0,0,0,0.42), 0 0 18px rgba(184,255,156,0.10) !important;
        }
        .thought-card-selected {
          background: radial-gradient(circle at 12% 8%, rgba(255,255,235,0.52), transparent 28%), linear-gradient(155deg, #E9E1C4 0%, ${T.cardHover} 42%, #C8C0A2 100%), repeating-linear-gradient(0deg, transparent, transparent 18px, rgba(47,59,43,0.06) 18px, rgba(47,59,43,0.06) 19px) !important;
        }
        .hover-card:hover {
          background: radial-gradient(circle at 18% 12%, rgba(255,255,235,0.44), transparent 30%), linear-gradient(155deg, #E4DDBF 0%, ${T.cardHover} 52%, #C7BE9D 100%) !important;
          transform: translateY(-1px);
          box-shadow: inset 0 1px 0 rgba(255,255,235,0.42), 0 8px 22px rgba(0,0,0,0.36), 0 0 18px rgba(184,255,156,0.11) !important;
        }
        .nav-item:hover { background: linear-gradient(90deg, rgba(127,159,106,0.16), rgba(184,255,156,0.06)) !important; }
        .nav-item-active {
          background: linear-gradient(90deg, rgba(127,159,106,0.22) 0%, rgba(184,255,156,0.10) 100%) !important;
          border-left: 2px solid ${T.moss} !important;
          box-shadow: inset 4px 0 16px rgba(184,255,156,0.16), inset 0 0 24px rgba(0,0,0,0.28), ${GOLD_GLOW};
          text-shadow: ${GOLD_TEXT};
        }
        .gold-divider { background: ${T.rule}; box-shadow: 0 0 10px rgba(184,255,156,0.24), 0 0 18px rgba(127,159,106,0.12); }
        .gold-title { color: ${T.gold}; text-shadow: 0 0 12px rgba(184,255,156,0.22), 0 0 22px rgba(184,255,156,0.10); }
        .gold-heading { color: #F6EFD2; text-shadow: 0 1px 2px rgba(0,0,0,0.85), 0 0 12px rgba(184,255,156,0.24); }
        .top-beam {
          background: ${BEAM_WOOD};
          box-shadow: 0 5px 22px rgba(0,0,0,0.62), 0 2px 0 rgba(184,255,156,0.10), inset 0 1px 0 rgba(255,255,235,0.08), inset 0 -5px 12px rgba(0,0,0,0.45);
          border-bottom: 1px solid rgba(184,255,156,0.22);
        }
        .btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); box-shadow: 0 0 18px rgba(184,255,156,0.24), 0 7px 20px rgba(0,0,0,0.34); }
        .btn-primary { transition: all 0.15s; box-shadow: inset 0 1px 0 rgba(255,255,235,0.18), inset 0 -5px 12px rgba(0,0,0,0.16), 0 3px 12px rgba(0,0,0,0.35); }
        .library-shell {
          background: radial-gradient(circle at 12% 80%, rgba(127,159,106,0.11), transparent 24%), radial-gradient(circle at 88% 12%, rgba(184,255,156,0.055), transparent 22%), #050A06;
          box-shadow: inset 0 0 140px rgba(0,0,0,0.82);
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
          inset: 0 178px 0 0;
          background:
            linear-gradient(90deg, rgba(0,0,0,0.48), transparent 16%, transparent 84%, rgba(0,0,0,0.46)),
            radial-gradient(circle at 50% 0%, rgba(184,255,156,0.035), transparent 34%),
            ${STONE_MOSS};
          opacity: 0.36;
          pointer-events: none;
          z-index: 0;
        }
        .main-library::after {
          content: "";
          position: absolute;
          inset: 0 0 0 auto;
          width: 178px;
          background:
            radial-gradient(ellipse at 24% 12%, rgba(127,159,106,0.52) 0 5%, transparent 12%),
            radial-gradient(ellipse at 64% 16%, rgba(184,255,156,0.28) 0 5%, transparent 15%),
            radial-gradient(ellipse at 42% 34%, rgba(31,58,37,0.58) 0 5%, transparent 13%),
            ${STONE_MOSS};
          border-left: 1px solid rgba(127,159,106,0.32);
          box-shadow: inset 12px 0 24px rgba(0,0,0,0.42), inset 0 0 80px rgba(0,0,0,0.52);
          pointer-events: none;
          z-index: 0;
        }
        .main-library > * {
          position: relative;
          z-index: 1;
        }
        .main-scroll { padding-right: 178px; }
        @media (max-width: 768px) {
          .desktop-only { display: none !important; }
          .sidebar { width: 100% !important; position: fixed !important; z-index: 100 !important; }
          .sidebar::before, .sidebar::after, .main-library::after { display: none; }
          .main-library::before { inset: 0; }
          .main-scroll { padding-right: 0; }
        }
      `}</style>
      <Grain />

      <div className="library-shell" style={{ display:"flex", height:"100vh", width:"100vw", position:"relative", zIndex:1 }}>

        {/* ══ SIDEBAR ══ */}
        {(sidebarOpen || !isMobileView) && (
          <aside className="sidebar" style={{
            width: isMobileView ? "100%" : 240,
            flexShrink: 0,
            background: T.sidebar,
            backgroundImage: SIDEBAR_WOOD,
            borderRight: `1px solid ${T.border}`,
            boxShadow: "inset -1px 0 0 rgba(184,255,156,0.12), 7px 0 32px rgba(0,0,0,0.62), inset 0 0 80px rgba(0,0,0,0.36)",
            display: "flex",
            flexDirection: "column",
            position: isMobileView ? "fixed" : "relative",
            inset: isMobileView ? 0 : "auto",
            zIndex: isMobileView ? 100 : 1,
          }}>
            {/* Header */}
            <div style={{ padding:"20px 20px 14px" }}>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.2em", textTransform:"uppercase", marginBottom:4 }}>◈ second brain</div>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                <h1 className="gold-title" style={{ fontFamily:"'Fraunces',serif", fontSize:26, fontWeight:400, fontStyle:"italic" }}>The Burrow</h1>
                {isMobileView && <button onClick={() => setSidebarOpen(false)} style={{ background:"transparent", border:"none", color:T.textFaint, fontSize:20 }}>✕</button>}
              </div>
            </div>

            <div className="gold-divider" style={{ height:1, margin:"0 16px 10px" }}/>

            {/* Mobile quick capture */}
            {isMobileView && (
              <div style={{ padding:"0 16px 14px" }}>
                <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:8, padding:"10px 12px" }}>
                  <textarea value={quickCapture} onChange={e => setQuickCapture(e.target.value)} placeholder="Capture a thought…" rows={2} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.5 }}/>
                  <button onClick={handleQuickCapture} disabled={!quickCapture.trim()} style={{ width:"100%", marginTop:8, padding:"8px", background:quickCapture.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : T.disabled, border:"none", borderRadius:6, color:"#F7F0D4", fontFamily:"'JetBrains Mono',monospace", fontSize:20, letterSpacing:"0.08em" }}>✦ Plant</button>
                </div>
              </div>
            )}

            {/* Nav */}
            <div style={{ padding:"0 12px", marginBottom:6 }}>
              {[
                { id:"inbox", label:"Inbox", emoji:"📥", count: inboxThoughts.length },
                { id:"worldview", label:"Worldview", emoji:"🌍" },
                { id:"favourites", label:"Favourites", emoji:"★" },
                { id:"rabbithole", label:"Rabbit Holes", emoji:"🐇", count: rabbitHoles.length },
                { id:"snapshot", label:"Snapshots", emoji:"🪞", count: snapshots.length },
                { id:"analyse", label:"Analyse Mind", emoji:"🧠" },
              ].map(item => (
                <button key={item.id} className={`nav-item${view === item.id ? " nav-item-active" : ""}`} onClick={() => { setView(item.id); if(isMobileView) setSidebarOpen(false); }} style={{
                  display:"flex", alignItems:"center", gap:10, width:"100%", padding:"8px 10px", borderRadius:6,
                  background: view === item.id ? "linear-gradient(90deg, rgba(127,159,106,0.24), rgba(184,255,156,0.09))" : "transparent",
                  borderLeft: `2px solid ${view === item.id ? T.moss : "transparent"}`,
                  border:"none", color: view === item.id ? T.parchment : T.textLightMute, transition:"all 0.15s", marginBottom:2,
                }}>
                  <span style={{ fontSize:14 }}>{item.emoji}</span>
                  <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, letterSpacing:"0.08em", textTransform:"uppercase" }}>{item.label}</span>
                  {item.count !== undefined && <span style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>{item.count}</span>}
                </button>
              ))}
            </div>

            <div className="gold-divider" style={{ height:1, margin:"4px 16px 10px" }}/>

            {/* Folders */}
            <div style={{ flex:1, overflowY:"auto", padding:"0 12px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"0 4px 8px" }}>
                <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.14em", textTransform:"uppercase" }}>Folders</span>
                <button onClick={() => setShowNewFolder(v => !v)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.moss, background:`linear-gradient(135deg, rgba(120,147,79,0.18), rgba(184,255,156,0.08))`, border:`1px solid ${T.moss}50`, borderRadius:4, width:22, height:22, lineHeight:1, padding:0 }}>+</button>
              </div>

              {showNewFolder && (
                <div style={{ marginBottom:10 }}>
                  <input value={newFolderInput} onChange={e => setNewFolderInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter") handleAddFolder(); if(e.key==="Escape") setShowNewFolder(false); }} placeholder="folder name…" autoFocus style={{ width:"100%", backgroundImage: PARCHMENT_BG, boxShadow: PARCHMENT_SHADOW, border:`1px solid ${T.border}`, borderRadius:5, padding:"6px 10px", fontSize:20, color:T.text }}/>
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
                    <span style={{ marginLeft:"auto", fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>{folderThoughts(f.id).length}</span>
                  </button>
                  <button onClick={() => handleDeleteFolder(f.id)} style={{ background:"transparent", border:"none", color:T.textFaint, fontSize:11, padding:"4px 6px" }}>✕</button>
                </div>
              ))}
            </div>

            <div style={{ padding:"10px 16px 14px", borderTop:"1px solid rgba(127,159,106,0.24)", boxShadow:"inset 0 1px 0 rgba(184,255,156,0.08)" }}>
              <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute, letterSpacing:"0.05em" }}>{thoughts.length} thoughts · {folders.length} folders</div>
              <div style={{ marginTop:5, fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, letterSpacing:"0.06em" }}>{aiCallCount} AI calls this session</div>
            </div>
          </aside>
        )}

        {/* ══ MAIN ══ */}
        <main className="main-library" style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden", background:T.panel, backgroundImage: PANEL_WOOD, boxShadow:"inset 0 0 120px rgba(0,0,0,0.62), inset 0 0 230px rgba(5,10,6,0.58)" }}>

          {/* Top bar */}
          <div className="top-beam" style={{ padding: isMobileView ? "12px 20px" : "12px 194px 12px 20px", display:"flex", alignItems:"center", gap:12, flexShrink:0 }}>
            {isMobileView && (
              <button onClick={() => setSidebarOpen(true)} style={{ background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, color:T.textMute, padding:"5px 10px", fontSize:14 }}>☰</button>
            )}
            <div style={{ flex:1 }}>
              <span className="gold-heading" style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontStyle:"italic" }}>
                {view === "inbox" && "📥 Inbox"}
                {view === "folder" && activeFolder && `📁 ${activeFolder.name}`}
                {view === "new" && `✦ New ${nodeType}`}
                {view === "dialogue" && `💬 ${activeDialogue?.title || "Dialogue"}`}
                {view === "worldview" && "🌍 Worldview"}
                {view === "favourites" && "★ Favourites"}
                {view === "snapshot" && "🪞 Snapshots"}
                {view === "analyse" && "🧠 Analyse Mind"}
                {view === "rabbithole" && (activeRabbitHole ? `🐇 ${activeRabbitHole.title}` : "🐇 Rabbit Holes")}
              </span>
            </div>

            {/* Action buttons */}
            {(view === "inbox" || view === "folder") && (
              <div style={{ display:"flex", gap:6 }}>
                <button onClick={() => { setNodeType("thought"); setTargetFolder(activeFolder?.id || null); setView("new"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>✦ Thought</button>
                <button onClick={() => { setNodeType("dialogue"); setTargetFolder(activeFolder?.id || null); setView("new"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.purple, background:"transparent", border:`1px solid ${T.purple}80`, borderRadius:5, padding:"7px 12px" }}>💬</button>
                <button onClick={() => { setNodeType("source"); setTargetFolder(activeFolder?.id || null); setView("new"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.brown, background:"transparent", border:`1px solid ${T.brown}80`, borderRadius:5, padding:"7px 12px" }}>🔗</button>
                <button onClick={() => { setNodeType("transcript"); setTargetFolder(activeFolder?.id || null); setView("new"); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.gold, background:"transparent", border:`1px solid ${T.gold}80`, borderRadius:5, padding:"7px 12px" }}>📜</button>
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
              <button className="btn-primary" onClick={handleAnalyse} disabled={analysisLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:analysisLoading ? T.disabled : `linear-gradient(135deg, ${T.mossDark}, ${T.purpleHi})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>{analysis ? "↻ Re-run" : "Run analysis"}</button>
            )}
            {view === "snapshot" && snapMode === "take" && activeSnapshot && (
              <button className="btn-primary" onClick={handleSealSnapshot} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.brown}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>✦ Seal</button>
            )}
            {view === "worldview" && (
              <button className="btn-primary" onClick={async () => {
                const id = uid();
                const answers = {};
                WORLDVIEW_DOMAINS.forEach(domain => {
                  domain.questions.forEach((q, qi) => {
                    const val = getWorldviewAnswer(domain.id, qi);
                    if (val) answers[`${domain.id}-${qi}`] = val;
                  });
                });
                await api.post("/snapshots", { id, ordinal: snapshots.length + 1 });
                await api.patch(`/snapshots/${id}`, { answers, sealed: 1, sealed_at: Date.now() });
                loadAll();
                alert("Worldview frozen!");
              }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:13, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.brown}, ${T.moss})`, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em" }}>🪞 Freeze snapshot</button>
            )}
          </div>

          {/* ══ VIEWS ══ */}
          <div className="main-scroll" style={{ flex:1, overflowY:"auto" }}>

            {/* ── INBOX ── */}
            {view === "inbox" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px" }}>
                {!isMobileView && (
                  <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:10, padding:"14px 16px", marginBottom:24 }}>
                    <textarea value={quickCapture} onChange={e => setQuickCapture(e.target.value)} onKeyDown={e => { if(e.key==="Enter" && (e.metaKey||e.ctrlKey)) handleQuickCapture(); }} placeholder="Think out loud… ⌘↵ to plant" rows={2} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.6 }}/>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginTop:8 }}>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>goes to inbox · sort into folders later</span>
                      <button className="btn-primary" onClick={handleQuickCapture} disabled={!quickCapture.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:quickCapture.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : T.disabled, border:"none", borderRadius:5, padding:"7px 16px" }}>✦ Plant</button>
                    </div>
                  </div>
                )}

                {inboxThoughts.length === 0 ? (
                  <div style={{ textAlign:"center", padding:"60px 0", color:T.textFaint }}>
                    <div style={{ fontSize:40, marginBottom:14 }}>📥</div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, lineHeight:1.7 }}>Inbox is empty.<br/>Plant a thought above.</p>
                  </div>
                ) : (
                  inboxThoughts.map(t => (
                    <div key={t.id} style={{ position:"relative" }}>
                      <ThoughtCard thought={t} folders={folders} isSelected={selectedThought?.id === t.id} onClick={() => {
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
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
                            <select onChange={e => { if(e.target.value) handleMoveToFolder(t.id, e.target.value === "inbox" ? null : e.target.value); }} defaultValue="" style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, backgroundImage: PARCHMENT_BG, border:`1px solid ${T.border}`, borderRadius:4, padding:"4px 8px" }}>
                              <option value="">Move to folder…</option>
                              {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                            </select>
                            {t.type !== "transcript" && <button onClick={() => handleReflectThought(t)} disabled={reflectLoadingId === t.id} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: reflectLoadingId === t.id ? T.textFaint : T.mossDark, background:"transparent", border:`1px solid ${T.moss}70`, borderRadius:4, padding:"4px 10px" }}>{reflectLoadingId === t.id ? "Reflecting…" : "✦ Reflect"}</button>}
                            {t.type !== "transcript" && <button onClick={() => openDialogue({ ...t, type:"dialogue", title: t.content?.split(/\s+/).slice(0,6).join(" ")+"…", messages:[] })} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.purple, background:"transparent", border:`1px solid ${T.purple}60`, borderRadius:4, padding:"4px 10px" }}>💬 Dialogue</button>}
                            <button onClick={() => handleDeleteThought(t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"4px 10px" }}>🗑 Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── FOLDER VIEW ── */}
            {view === "folder" && activeFolder && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px" }}>
                {folderThoughts(activeFolder.id).length === 0 ? (
                  <div style={{ textAlign:"center", padding:"60px 0", color:T.textFaint }}>
                    <div style={{ fontSize:36, marginBottom:14 }}>✦</div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, lineHeight:1.7 }}>This folder is empty.<br/>Add a thought above.</p>
                  </div>
                ) : (
                  folderThoughts(activeFolder.id).map(t => (
                    <div key={t.id}>
                      <ThoughtCard thought={t} folders={folders} isSelected={selectedThought?.id === t.id} onClick={() => {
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
                          <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                            {t.type !== "transcript" && <button onClick={() => handleReflectThought(t)} disabled={reflectLoadingId === t.id} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: reflectLoadingId === t.id ? T.textFaint : T.mossDark, background:"transparent", border:`1px solid ${T.moss}70`, borderRadius:4, padding:"4px 10px" }}>{reflectLoadingId === t.id ? "Reflecting…" : "✦ Reflect"}</button>}
                            {t.type !== "transcript" && <button onClick={() => openDialogue({ ...t, type:"dialogue", title: t.content?.split(/\s+/).slice(0,6).join(" ")+"…", messages:[] })} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.purple, background:"transparent", border:`1px solid ${T.purple}60`, borderRadius:4, padding:"4px 10px" }}>💬 Dialogue</button>}
                            <button onClick={() => handleDeleteThought(t.id)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.danger, background:"transparent", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"4px 10px" }}>🗑 Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── NEW THOUGHT FORM ── */}
            {view === "new" && (
              <div style={{ maxWidth:640, margin:"0 auto", padding:"28px 20px" }}>
                <div style={{ display:"flex", gap:6, marginBottom:18 }}>
                  {[["thought","✦ Thought",T.moss],["dialogue","💬 Dialogue",T.purple],["source","🔗 Source",T.brown],["transcript","📜 Transcript",T.gold]].map(([type,label,color]) => (
                    <button key={type} onClick={() => setNodeType(type)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, letterSpacing:"0.06em", color: nodeType===type ? "#F7F0D4" : T.textMute, background: nodeType===type ? `linear-gradient(135deg, ${color}, ${color}cc)` : "transparent", border:`1px solid ${nodeType===type ? color : T.border}`, borderRadius:5, padding:"7px 14px", transition:"all 0.15s" }}>{label}</button>
                  ))}
                </div>

                <div style={{ marginBottom:12 }}>
                  <label style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", display:"block", marginBottom:6 }}>FOLDER (optional)</label>
                  <select value={targetFolder || ""} onChange={e => setTargetFolder(e.target.value || null)} className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:5, padding:"7px 10px", fontFamily:"'Fraunces',serif", fontSize:18, color:T.text, width:"100%" }}>
                    <option value="">Inbox (no folder)</option>
                    {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>

                {(nodeType === "thought" || nodeType === "dialogue") && (
                  <div className="parchment" style={{ border:`1px solid ${thoughtInput ? T.moss+"80" : T.border}`, borderRadius:8, padding:"14px 16px", marginBottom:12, transition:"all 0.2s" }}>
                    {nodeType === "dialogue" && <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:6 }}>OPENING THOUGHT</div>}
                    <textarea value={thoughtInput} onChange={e => setThoughtInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleAddThought(); }} placeholder={nodeType==="thought" ? "What are you thinking? ⌘↵ to plant" : "What do you want to think through?"} rows={4} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.65 }}/>
                  </div>
                )}

                {(nodeType === "dialogue" || nodeType === "transcript") && (
                  <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:12 }}>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:5 }}>TITLE {nodeType === "transcript" ? "(optional)" : "(optional)"}</div>
                    <input value={titleInput} onChange={e => setTitleInput(e.target.value)} placeholder={nodeType === "transcript" ? "Name this transcript…" : "Name this dialogue…"} style={{ width:"100%", background:"transparent", border:"none", fontSize:20, color:T.text }}/>
                  </div>
                )}

                {nodeType === "transcript" && (
                  <div className="parchment" style={{ border:`1px solid ${thoughtInput ? T.gold+"90" : T.border}`, borderRadius:8, padding:"14px 16px", marginBottom:12, transition:"all 0.2s" }}>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:6 }}>PASTE TRANSCRIPT</div>
                    <textarea value={thoughtInput} onChange={e => setThoughtInput(e.target.value)} placeholder="Paste the full conversation transcript…" rows={14} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:18, lineHeight:1.6 }}/>
                    {thoughtInput.length > 15000 && <p style={{ marginTop:8, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold }}>Long transcript — will be split into two passes before synthesis.</p>}
                  </div>
                )}

                {nodeType === "source" && (
                  <>
                    <div className="parchment" style={{ border:`1px solid ${sourceInput ? T.brown : T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:10, transition:"all 0.2s" }}>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:5 }}>URL *</div>
                      <input value={sourceInput} onChange={e => setSourceInput(e.target.value)} placeholder="https://…" style={{ width:"100%", background:"transparent", border:"none", fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.text }}/>
                    </div>
                    <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:10 }}>
                      <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:5 }}>TITLE</div>
                      <input value={titleInput} onChange={e => setTitleInput(e.target.value)} placeholder="A short description…" style={{ width:"100%", background:"transparent", border:"none", fontSize:18, color:T.text }}/>
                    </div>
                  </>
                )}

                {nodeType === "thought" && (
                  <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:10 }}>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:5 }}>SOURCE (optional)</div>
                    <input value={sourceInput} onChange={e => setSourceInput(e.target.value)} placeholder="URL that prompted this…" style={{ width:"100%", background:"transparent", border:"none", fontSize:20, color:T.text }}/>
                  </div>
                )}

                <div className="parchment" style={{ border:`1px solid ${T.border}`, borderRadius:7, padding:"10px 14px", marginBottom:18 }}>
                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:5 }}>TAGS (comma separated)</div>
                  <input value={tagInput} onChange={e => setTagInput(e.target.value)} placeholder="philosophy, identity…" style={{ width:"100%", background:"transparent", border:"none", fontSize:18, color:T.text }}/>
                </div>

                <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
                  <button onClick={() => setView(targetFolder ? "folder" : "inbox")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:5, padding:"9px 16px" }}>cancel</button>
                  <button className="btn-primary" onClick={handleAddThought} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:`linear-gradient(135deg, ${nodeType==="dialogue"?T.purple:nodeType==="source"?T.brown:nodeType==="transcript"?T.gold:T.mossDark}, ${nodeType==="dialogue"?T.purpleHi:nodeType==="source"?T.brownHi:nodeType==="transcript"?T.brownHi:T.moss})`, border:"none", borderRadius:5, padding:"9px 20px", letterSpacing:"0.06em" }}>{nodeType === "dialogue" ? "Begin ↓" : nodeType === "transcript" ? "Analyse ↓" : "Plant ↓"}</button>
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
                    <button onClick={() => setDialogueMode("ai")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: dialogueMode==="ai" ? "#F7F0D4" : T.textMute, background: dialogueMode==="ai" ? `linear-gradient(135deg, ${T.purple}, ${T.purpleHi})` : "transparent", border:`1px solid ${dialogueMode==="ai" ? T.purple : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>◈ AI Dialogue</button>
                    <button onClick={() => { setDialogueMode("socratic"); handleGetSocratic(); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: dialogueMode==="socratic" ? "#F7F0D4" : T.textMute, background: dialogueMode==="socratic" ? `linear-gradient(135deg, ${T.brown}, ${T.brownHi})` : "transparent", border:`1px solid ${dialogueMode==="socratic" ? T.brown : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>? Socratic</button>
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
                              <div className={msg.role === "user" ? undefined : "parchment"} style={{ maxWidth:"80%", background: msg.role==="user" ? "linear-gradient(135deg, rgba(69,42,78,0.94), rgba(29,15,36,0.92))" : undefined, border:`1px solid ${msg.role==="user" ? T.purpleHi+"90" : T.paperEdge}`, borderLeft: msg.role==="user" ? `1px solid ${T.purpleHi}90` : `3px solid ${T.moss}`, borderRadius:10, padding:"11px 14px", boxShadow: msg.role==="user" ? "0 7px 18px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)" : undefined }}>
                                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color: msg.role==="user" ? T.textLight : T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:5 }}>{msg.role==="user" ? "you" : "◈ claude"}</div>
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
                      <div style={{ display: holeMode === "chat" ? "block" : "none", borderTop:`1px solid ${T.borderSoft}`, padding:"14px 20px", background:"linear-gradient(180deg, rgba(16,24,17,0.86), rgba(5,10,6,0.94))" }}>
                        <div style={{ maxWidth:640, margin:"0 auto" }}>
                          <div className="parchment" style={{ border:`1px solid ${chatInput ? T.purple+"80" : T.border}`, borderRadius:9, padding:"11px 14px", marginBottom:8, transition:"all 0.2s" }}>
                            <textarea ref={chatInputRef} value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleSendChat(); }} placeholder="Continue… ⌘↵ to send" rows={2} disabled={chatLoading} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.6 }}/>
                          </div>
                          <div style={{ display:"flex", justifyContent:"space-between" }}>
                            <button onClick={handleCrystallize} disabled={!activeDialogue.messages?.length || chatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: activeDialogue.messages?.length ? T.brown : T.textFaint, background:"transparent", border:`1px solid ${activeDialogue.messages?.length ? T.brown+"60" : T.border}`, borderRadius:4, padding:"6px 12px" }}>✦ Crystallize Stance</button>
                            <button className="btn-primary" onClick={handleSendChat} disabled={!chatInput.trim()||chatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background: chatInput.trim()&&!chatLoading ? `linear-gradient(135deg, ${T.purple}, ${T.purpleHi})` : T.disabled, border:"none", borderRadius:5, padding:"7px 16px" }}>Send ↑</button>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div style={{ flex:1, overflowY:"auto", padding:"24px 20px" }}>
                      <div style={{ maxWidth:640, margin:"0 auto" }}>
                        <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLightMute, lineHeight:1.7, marginBottom:20 }}>Questions drawn from your worldview — pick one to sit with, or write your own response below.</p>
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
                <aside style={{ width:280, flexShrink:0, background:T.stone, backgroundImage:STONE_MOSS, borderLeft:`1px solid ${T.border}`, padding:"20px 18px", overflowY:"auto", display: isMobileView ? "none" : "block", boxShadow:"inset 12px 0 26px rgba(0,0,0,0.28)" }}>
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
                      <button onClick={() => { setStanceEdit(activeDialogue.stance); setEditingStance(true); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"rgba(7,3,1,0.22)", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"5px 10px" }}>✎ Edit</button>
                    </>
                  )}
                  {editingStance && (
                    <>
                      <textarea value={stanceEdit} onChange={e => setStanceEdit(e.target.value)} autoFocus rows={5} placeholder="My position is…" style={{ width:"100%", backgroundImage: PARCHMENT_BG, boxShadow: PARCHMENT_SHADOW, border:`1px solid ${T.brown}`, borderRadius:7, padding:"11px 13px", fontSize:18, lineHeight:1.7, color:T.text, marginBottom:8 }}/>
                      <div style={{ display:"flex", gap:6 }}>
                        <button onClick={handleSaveStance} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:"#F7F0D4", background:T.brown, border:"none", borderRadius:4, padding:"6px 12px" }}>✓ Save</button>
                        <button onClick={() => setEditingStance(false)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textFaint, background:"rgba(7,3,1,0.22)", border:`1px solid ${T.paperEdge}`, borderRadius:4, padding:"6px 12px" }}>cancel</button>
                      </div>
                    </>
                  )}
                </aside>
              </div>
            )}

            {/* ── WORLDVIEW ── */}
            {view === "worldview" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 60px" }}>
                <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:28 }}>
                  Deep questions about how you see the world. Answers are saved with history — come back and update them as you change.
                </p>
                {WORLDVIEW_DOMAINS.map(domain => (
                  <section key={domain.id} style={{ marginBottom:32 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
                      <span style={{ fontSize:16 }}>{domain.emoji}</span>
                      <h3 className="gold-heading" style={{ fontFamily:"'Fraunces',serif", fontSize:19, fontWeight:500, fontStyle:"italic" }}>{domain.title}</h3>
                      <div className="gold-divider" style={{ flex:1, height:1 }}/>
                    </div>
                    {domain.questions.map((q, qi) => {
                      const key = `${domain.id}-${qi}`;
                      const currentAnswer = getWorldviewAnswer(domain.id, qi);
                      const editVal = worldviewEdits[key] !== undefined ? worldviewEdits[key] : currentAnswer;
                      const entry = worldview.find(w => w.domain_id === domain.id && w.question_index === qi);
                      const history = entry?.history || [];

                      return (
                        <div key={key} style={{ marginBottom:16 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:7 }}>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, color:"#e1c487", lineHeight:1.55, flex:1 }}>
                              <span style={{ color: currentAnswer ? T.brown : T.textFaint, marginRight:8, fontSize:11 }}>{currentAnswer ? "●" : "○"}</span>
                              {q}
                            </p>
                            {history.length > 1 && (
                              <button onClick={() => setWorldviewHistory(worldviewHistory === key ? null : key)} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, background:"transparent", border:`1px solid ${T.brown}50`, borderRadius:3, padding:"2px 7px", marginLeft:8, flexShrink:0 }}>
                                {history.length} versions
                              </button>
                            )}
                          </div>
                          {worldviewHistory === key && (
                            <div className="fade" style={{ marginBottom:8, paddingLeft:18 }}>
                              {[...history].reverse().slice(1).map((h, i) => (
                                <div key={i} style={{ borderLeft:`2px solid ${T.brown}40`, paddingLeft:10, marginBottom:6 }}>
                                  <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textFaint, marginBottom:2 }}>{fmtFull(h.saved_at)}</div>
                                  <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, color:T.text, lineHeight:1.6 }}>{h.answer}</p>
                                </div>
                              ))}
                            </div>
                          )}
                          <textarea
                            value={editVal}
                            onChange={e => setWorldviewEdits(prev => ({ ...prev, [key]: e.target.value }))}
                            onBlur={() => {
                              const val = worldviewEdits[key];
                              if (val !== undefined && val !== currentAnswer) {
                                handleSaveWorldviewAnswer(domain.id, qi, q, val);
                                setWorldviewEdits(prev => { const n = {...prev}; delete n[key]; return n; });
                              }
                            }}
                            placeholder="…"
                            rows={2}
                            style={{ width:"100%", background: editVal ? PARCHMENT_BG : "linear-gradient(168deg, rgba(234,214,170,0.6), rgba(175,139,82,0.36))", boxShadow: editVal ? PARCHMENT_SHADOW : "inset 0 1px 0 rgba(255,255,255,0.16)", border:`1px solid ${editVal ? T.brown+"70" : T.borderSoft}`, borderRadius:7, padding:"10px 13px", fontSize:18, lineHeight:1.65, color:T.text, transition:"all 0.2s" }}
                          />
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
            )}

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
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.1em", marginBottom:5 }}>{label.toUpperCase()}</div>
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
                  Topics worth diving into, suggested from your thoughts. Explore them in conversation with Claude.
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
                    placeholder="Optional: what angle should Claude help you investigate?"
                    rows={2}
                    style={{ width:"100%", background:"transparent", border:"none", fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.55, color:T.textMute, marginBottom:10 }}
                  />
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:12 }}>
                    <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>opens a blank exploration chat</span>
                    <button className="btn-primary" onClick={handleStartCustomHole} disabled={!newHoleTitle.trim()} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:13, color:"#F7F0D4", background:newHoleTitle.trim() ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : T.disabled, border:"none", borderRadius:5, padding:"7px 14px", letterSpacing:"0.06em", flexShrink:0 }}>✦ Start</button>
                  </div>
                </div>

                <button className="btn-primary" onClick={handleSuggestHoles} disabled={holesLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background: holesLoading ? T.disabled : `linear-gradient(135deg, ${T.mossDark}, ${T.moss})`, border:"none", borderRadius:5, padding:"9px 18px", marginBottom:20, letterSpacing:"0.06em" }}>
                  {holesLoading ? "Finding rabbit holes…" : "🐇 Suggest rabbit holes"}
                </button>

                {suggestedHoles.length > 0 && (
                  <div style={{ marginBottom:24 }}>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:10 }}>SUGGESTED</div>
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

                {rabbitHoles.length > 0 && (
                  <>
                    <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.14em", marginBottom:10 }}>YOUR RABBIT HOLES</div>
                    {rabbitHoles.map(h => (
                      <div key={h.id} className="hover-card parchment" onClick={() => handleOpenHole(h)} style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.purple}`, borderRadius:8, padding:"13px 15px", marginBottom:8, cursor:"pointer", transition:"all 0.15s" }}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                          <div>
                            <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:500, color:T.text, marginBottom:3 }}>{h.title}</div>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.55, color:T.textMute }}>{h.description}</p>
                          </div>
                          <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", gap:4 }}>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>{h.messages?.length || 0} msgs</span>
                            <button onClick={e => { e.stopPropagation(); api.delete(`/rabbit-holes/${h.id}`).then(loadAll); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"transparent", border:"none" }}>🗑</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {/* ── RABBIT HOLE CHAT ── */}
            {view === "rabbithole" && activeRabbitHole && (
              <div style={{ display:"flex", height:"100%", overflow:"hidden" }}>
              <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
                <div style={{ padding:"9px 20px", borderBottom:`1px solid ${T.borderSoft}`, display:"flex", gap:8, alignItems:"center", background:"rgba(4,9,5,0.72)" }}>
                  <button onClick={() => setHoleMode("chat")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: holeMode==="chat" ? "#F7F0D4" : T.textMute, background: holeMode==="chat" ? `linear-gradient(135deg, ${T.mossDark}, ${T.moss})` : "transparent", border:`1px solid ${holeMode==="chat" ? T.moss : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>💬 Chat</button>
                  <button onClick={() => setHoleMode("map")} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color: holeMode==="map" ? "#F7F0D4" : T.textMute, background: holeMode==="map" ? `linear-gradient(135deg, ${T.brown}, ${T.gold})` : "transparent", border:`1px solid ${holeMode==="map" ? T.gold : T.border}`, borderRadius:4, padding:"5px 12px", letterSpacing:"0.06em" }}>🗺 Map</button>
                </div>
                {holeMode === "map" && renderHoleTranscriptMap()}
                <div style={{ display: holeMode === "chat" ? "block" : "none", padding:"10px 20px", borderBottom:`1px solid ${T.borderSoft}`, background:"rgba(5,12,7,0.58)" }}>
                  <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLight, lineHeight:1.55, textShadow:"0 1px 2px rgba(0,0,0,0.7)" }}>{activeRabbitHole.description}</p>
                </div>
                <div ref={holeChatRef} style={{ display: holeMode === "chat" ? "block" : "none", flex:1, overflowY:"auto", padding:"20px 24px" }}>
                  <div style={{ maxWidth:640, margin:"0 auto" }}>
                    {activeRabbitHole.messages?.length === 0 && (
                      <div style={{ textAlign:"center", padding:"50px 0", color:T.textFaint }}>
                        <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, lineHeight:1.7 }}>Ask anything about this topic.<br/>Claude will guide you deeper.</p>
                      </div>
                    )}
                    {activeRabbitHole.messages?.map((msg, i) => (
                      <div key={i} className="fade" style={{ marginBottom:16, display:"flex", flexDirection: msg.role==="user" ? "row-reverse" : "row" }}>
                        <div className={msg.role === "user" ? undefined : "parchment"} style={{ maxWidth:"80%", background: msg.role==="user" ? "linear-gradient(135deg, rgba(69,42,78,0.94), rgba(29,15,36,0.92))" : undefined, border:`1px solid ${msg.role==="user" ? T.purpleHi+"90" : T.paperEdge}`, borderLeft: msg.role==="user" ? `1px solid ${T.purpleHi}90` : `3px solid ${T.moss}`, borderRadius:10, padding:"11px 14px", boxShadow: msg.role==="user" ? "0 7px 18px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.1)" : undefined }}>
                          <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color: msg.role==="user" ? T.textLight : T.mossDark, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:5 }}>{msg.role==="user" ? "you" : "◈ claude"}</div>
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
                <div style={{ borderTop:`1px solid ${T.borderSoft}`, padding:"14px 20px", background:"linear-gradient(180deg, rgba(16,24,17,0.86), rgba(5,10,6,0.94))" }}>
                  {activeRabbitHole.messages?.length > 0 && (
                    <div style={{ maxWidth:640, margin:"0 auto 10px", display:"flex", justifyContent:"space-between", alignItems:"center", gap:10 }}>
                      <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
                        <button onClick={handleArchiveHoleChatToMap} disabled={holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, background:"rgba(24,35,25,0.72)", border:`1px solid ${T.border}`, borderRadius:4, padding:"6px 9px", letterSpacing:"0.06em", cursor:holeChatLoading ? "default" : "pointer", opacity:holeChatLoading ? 0.55 : 1 }}>
                          📜 Send chat to map + start fresh
                        </button>
                        <button onClick={handleDeleteHoleChat} disabled={holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, background:"rgba(90,42,34,0.12)", border:`1px solid ${T.danger}55`, borderRadius:4, padding:"6px 9px", letterSpacing:"0.06em", cursor:holeChatLoading ? "default" : "pointer", opacity:holeChatLoading ? 0.55 : 1 }}>
                          delete chat
                        </button>
                      </div>
                      <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, letterSpacing:"0.04em" }}>archives this thread as a transcript node</span>
                    </div>
                  )}
                  <div style={{ maxWidth:640, margin:"0 auto", display:"flex", gap:8 }}>
                    <div className="parchment" style={{ flex:1, border:`1px solid ${holeChat ? T.moss+"80" : T.border}`, borderRadius:9, padding:"10px 13px", transition:"all 0.2s" }}>
                      <textarea value={holeChat} onChange={e => setHoleChat(e.target.value)} onKeyDown={e => { if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)) handleHoleChat(); }} placeholder="Ask something… ⌘↵ to send" rows={2} disabled={holeChatLoading} style={{ width:"100%", background:"transparent", border:"none", color:T.text, fontSize:20, lineHeight:1.5 }}/>
                    </div>
                    <button className="btn-primary" onClick={handleHoleChat} disabled={!holeChat.trim()||holeChatLoading} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background: holeChat.trim()&&!holeChatLoading ? `linear-gradient(135deg, ${T.moss}, ${T.mossDark})` : T.disabled, border:"none", borderRadius:8, padding:"0 16px", alignSelf:"stretch" }}>↑</button>
                  </div>
                </div>
              </div>
              <aside style={{ width:260, flexShrink:0, background:"linear-gradient(180deg, rgba(18,27,19,0.96), rgba(7,13,8,0.98))", borderLeft:`1px solid ${T.border}`, padding:"20px 16px", overflowY:"auto", boxShadow:"inset 12px 0 26px rgba(0,0,0,0.38)" }}>
                <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:14 }}>✦ Key Findings</div>
                {!activeRabbitHole?.findings ? (
                  <div style={{ textAlign:"center", paddingTop:20 }}>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:16, color:T.textLight, lineHeight:1.7, marginBottom:14 }}>Explore the topic.<br/>Summarise when ready.</p>
                    <button onClick={handleSummarizeHole} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.gold, background:"rgba(184,255,156,0.08)", border:`1px dashed ${T.gold}70`, borderRadius:5, padding:"7px 14px", cursor:"pointer" }}>✦ Summarise now</button>
                  </div>
                ) : (
                  <div>
                    <div className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.brown}`, borderRadius:7, padding:"13px 15px", marginBottom:10 }}>
                      <p style={{ fontFamily:"'Fraunces',serif", fontSize:14, lineHeight:1.75, color:T.text, whiteSpace:"pre-wrap" }}>{activeRabbitHole.findings}</p>
                    </div>
                    <button onClick={() => setActiveRabbitHole(prev => ({ ...prev, findings: null }))} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:10, color:T.textFaint, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"4px 10px" }}>↻ Regenerate</button>
                  </div>
                )}
              </aside>
              </div>
            )}

            {/* ── SNAPSHOTS ── */}
            {view === "snapshot" && snapMode === "list" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 60px" }}>
                <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:18, color:T.textLightMute, lineHeight:1.7, marginBottom:20 }}>
                  A worldview held in amber. Answer deep questions, seal it, come back later and see what changed.
                </p>
                <button className="btn-primary" onClick={handleStartSnapshot} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.brown}, ${T.moss})`, border:"none", borderRadius:5, padding:"9px 18px", marginBottom:20, letterSpacing:"0.06em" }}>＋ New snapshot</button>

                {snapshots.length === 0 ? (
                  <div style={{ textAlign:"center", padding:"50px 0", color:T.textFaint }}>
                    <div style={{ fontSize:36, marginBottom:14 }}>🪞</div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, lineHeight:1.7 }}>No snapshots yet.<br/>The first one becomes your baseline.</p>
                  </div>
                ) : (
                  snapshots.map(s => {
                    const answered = Object.values(s.answers || {}).filter(v => v?.trim()).length;
                    const total = WORLDVIEW_DOMAINS.reduce((n, d) => n + d.questions.length, 0);
                    return (
                      <div key={s.id} className="hover-card parchment" onClick={() => { setActiveSnapshot(s); setSnapMode(s.sealed ? "read" : "take"); }} style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${s.sealed ? T.brown : T.moss}`, borderRadius:9, padding:"14px 17px", marginBottom:10, cursor:"pointer", transition:"all 0.15s" }}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                          <div>
                            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:4 }}>
                              <span style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontWeight:500, color:T.text }}>Snapshot {s.ordinal}</span>
                              <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color: s.sealed ? T.brown : T.mossDark, background: s.sealed ? `${T.brown}18` : `${T.moss}18`, border:`1px solid ${s.sealed ? T.brown : T.moss}50`, borderRadius:8, padding:"2px 8px" }}>{s.sealed ? "✦ sealed" : "○ in progress"}</span>
                            </div>
                            <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>
                              Started {fmtFull(s.started_at)}{s.sealed ? ` · Sealed ${fmtFull(s.sealed_at)}` : ""}
                            </div>
                          </div>
                          <button onClick={e => { e.stopPropagation(); api.delete(`/snapshots/${s.id}`).then(loadAll); }} style={{ background:"transparent", border:"none", color:T.danger, fontSize:13 }}>🗑</button>
                        </div>
                        <div style={{ marginTop:10, display:"flex", alignItems:"center", gap:10 }}>
                          <div style={{ flex:1, height:4, background:"rgba(30,20,10,0.1)", borderRadius:2, overflow:"hidden" }}>
                            <div style={{ width:`${(answered/total)*100}%`, height:"100%", background: s.sealed ? T.brown : `linear-gradient(90deg, ${T.mossDark}, ${T.moss})`, borderRadius:2 }}/>
                          </div>
                          <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textMute }}>{answered}/{total}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* ── SNAPSHOT TAKE/READ ── */}
            {view === "snapshot" && (snapMode === "take" || snapMode === "read") && activeSnapshot && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 80px" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
                  <button onClick={() => { setSnapMode("list"); loadAll(); }} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:12, color:T.textMute, background:"transparent", border:`1px solid ${T.border}`, borderRadius:4, padding:"5px 11px" }}>← all snapshots</button>
                  {snapMode === "take" && (
                    <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint }}>
                      {Object.values(activeSnapshot.answers||{}).filter(v=>v?.trim()).length} answered · auto-saves
                    </span>
                  )}
                </div>

                {WORLDVIEW_DOMAINS.map(domain => {
                  const answeredInDomain = domain.questions.filter((_, i) => activeSnapshot.answers?.[`${domain.id}-${i}`]?.trim()).length;
                  if (snapMode === "read" && answeredInDomain === 0) return null;
                  return (
                    <section key={domain.id} style={{ marginBottom:30 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                        <span>{domain.emoji}</span>
                        <h3 className="gold-heading" style={{ fontFamily:"'Fraunces',serif", fontSize:18, fontWeight:500, fontStyle:"italic" }}>{domain.title}</h3>
                        <div className="gold-divider" style={{ flex:1, height:1 }}/>
                      </div>
                      {domain.questions.map((q, qi) => {
                        const key = `${domain.id}-${qi}`;
                        const val = activeSnapshot.answers?.[key] || "";
                        if (snapMode === "read" && !val.trim()) return null;
                        return (
                          <div key={key} style={{ marginBottom:14 }}>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, color:"#e1c487", lineHeight:1.55, marginBottom:6 }}>
                              <span style={{ color: val ? T.brown : T.textFaint, marginRight:8, fontSize:11 }}>{val ? "●" : "○"}</span>
                              {q}
                            </p>
                            {snapMode === "take" ? (
                              <textarea value={val} onChange={e => handleUpdateSnapshotAnswer(key, e.target.value)} placeholder="…" rows={2} style={{ width:"100%", background: val ? PARCHMENT_BG : "linear-gradient(168deg, rgba(234,214,170,0.6), rgba(175,139,82,0.36))", boxShadow: val ? PARCHMENT_SHADOW : "inset 0 1px 0 rgba(255,255,255,0.16)", border:`1px solid ${val ? T.brown+"70" : T.borderSoft}`, borderRadius:7, padding:"10px 13px", fontSize:18, lineHeight:1.65, color:T.text, transition:"all 0.2s" }}/>
                            ) : (
                              <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.75, color:T.textMute, borderLeft:`2px solid ${T.brown}50`, paddingLeft:14, whiteSpace:"pre-wrap" }}>{val}</p>
                            )}
                          </div>
                        );
                      })}
                    </section>
                  );
                })}

                {snapMode === "take" && (
                  <div style={{ textAlign:"center", marginTop:20 }}>
                    <button className="btn-primary" onClick={handleSealSnapshot} style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.brown}, ${T.moss})`, border:"none", borderRadius:6, padding:"11px 26px", letterSpacing:"0.08em" }}>✦ Seal Snapshot</button>
                  </div>
                )}
              </div>
            )}

            {/* ── ANALYSE MIND ── */}
            {view === "analyse" && (
              <div style={{ maxWidth:720, margin:"0 auto", padding:"24px 20px 60px" }}>
                {!analysis && !analysisLoading && (
                  <div style={{ textAlign:"center", padding:"70px 0" }}>
                    <div style={{ fontSize:40, marginBottom:16 }}>🧠</div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textLightMute, lineHeight:1.7, marginBottom:8 }}>A mirror for your mind.</p>
                    <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.textFaint, letterSpacing:"0.06em", lineHeight:1.9 }}>Reads every thought, dialogue, stance and snapshot.<br/>Surfaces contradictions, blind spots, and the shape of how you think.</p>
                    <button className="btn-primary" onClick={handleAnalyse} style={{ marginTop:22, fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:"#F7F0D4", background:`linear-gradient(135deg, ${T.mossDark}, ${T.purpleHi})`, border:"none", borderRadius:6, padding:"11px 24px", letterSpacing:"0.08em" }}>Run analysis</button>
                  </div>
                )}

                {analysisLoading && (
                  <div style={{ textAlign:"center", padding:"70px 0" }}>
                    <div style={{ display:"inline-flex", gap:5, marginBottom:16 }}>
                      {[0,1,2].map(i => <span key={i} style={{ width:9, height:9, borderRadius:"50%", background:T.purple, animation:`pulse 1.2s ${i*0.15}s infinite` }}/>)}
                    </div>
                    <p style={{ fontFamily:"'Fraunces',serif", fontStyle:"italic", fontSize:20, color:T.textMute }}>Reading across everything you've thought…</p>
                  </div>
                )}

                {analysis && !analysisLoading && (
                  <div className="fade">
                    <p style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.textFaint, letterSpacing:"0.08em", marginBottom:20 }}>Generated {new Date(analysis.generatedAt).toLocaleString()}</p>

                    {analysis.brainPortrait && (
                      <div style={{ background:`linear-gradient(135deg, ${T.purple}14, ${T.moss}10)`, border:`1px solid ${T.purple}40`, borderLeft:`3px solid ${T.purple}`, borderRadius:8, padding:"18px 20px", marginBottom:22 }}>
                        <div style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.purple, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:10 }}>◈ Portrait</div>
                        <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.75, color:T.text, fontStyle:"italic" }}>{analysis.brainPortrait}</p>
                      </div>
                    )}

                    {analysis.contradictions?.length > 0 && (
                      <section style={{ marginBottom:20 }}>
                        <h3 style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.danger, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:10 }}>⚔ Contradictions</h3>
                        {analysis.contradictions.map((c, i) => (
                          <div key={i} className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.danger}`, borderRadius:7, padding:"12px 15px", marginBottom:7 }}>
                            <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:600, color:T.text, marginBottom:3 }}>{c.between}</div>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.6, color:T.textMute }}>{c.explanation}</p>
                          </div>
                        ))}
                      </section>
                    )}

                    {analysis.dissonance?.length > 0 && (
                      <section style={{ marginBottom:20 }}>
                        <h3 style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.brown, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:10 }}>◐ Cognitive dissonance</h3>
                        {analysis.dissonance.map((d, i) => (
                          <div key={i} className="parchment" style={{ border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.brown}`, borderRadius:7, padding:"12px 15px", marginBottom:7 }}>
                            <div style={{ fontFamily:"'Fraunces',serif", fontSize:20, fontWeight:600, color:T.text, marginBottom:3 }}>{d.tension}</div>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:18, lineHeight:1.6, color:T.textMute }}>{d.explanation}</p>
                          </div>
                        ))}
                      </section>
                    )}

                    {analysis.nextThoughts?.length > 0 && (
                      <section style={{ marginBottom:20 }}>
                        <h3 style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:11, color:T.mossDark, letterSpacing:"0.16em", textTransform:"uppercase", marginBottom:10 }}>✦ Thoughts that follow</h3>
                        {analysis.nextThoughts.map((t, i) => (
                          <div key={i} className="parchment" style={{ display:"flex", gap:10, border:`1px solid ${T.paperEdge}`, borderLeft:`3px solid ${T.moss}`, borderRadius:7, padding:"12px 15px", marginBottom:7 }}>
                            <span style={{ fontFamily:"'JetBrains Mono',monospace", fontSize:20, color:T.moss, marginTop:2 }}>{String(i+1).padStart(2,"0")}</span>
                            <p style={{ fontFamily:"'Fraunces',serif", fontSize:20, lineHeight:1.6, color:T.text }}>{t}</p>
                          </div>
                        ))}
                      </section>
                    )}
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
