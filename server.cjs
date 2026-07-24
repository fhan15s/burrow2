require("dotenv").config();
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

const express = require("express");
const cors = require("cors");
const Database = require("better-sqlite3");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { createRabbitHole: createRabbitHoleRow } = require("./rabbitHoles.cjs");
const { buildFolderSearchCorpus } = require("./folderSearch.cjs");

const app = express();
process.on('uncaughtException', (err) => {
  console.error('Server error:', err);
});
const PORT = 3001;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

// ── Database setup ──
const DB_PATH = path.join(os.homedir(), "burrow-data.db");
const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS thoughts (
    id TEXT PRIMARY KEY,
    folder_id TEXT,
    type TEXT NOT NULL DEFAULT 'thought',
    title TEXT,
    content TEXT,
    source TEXT,
    reflection TEXT,
    stance TEXT,
    tags TEXT DEFAULT '[]',
    messages TEXT DEFAULT '[]',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (folder_id) REFERENCES folders(id)
  );

  CREATE TABLE IF NOT EXISTS worldview_answers (
    id TEXT PRIMARY KEY,
    domain_id TEXT NOT NULL,
    question_index INTEGER NOT NULL,
    question TEXT NOT NULL,
    history TEXT DEFAULT '[]',
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS favourites (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    label TEXT NOT NULL,
    value TEXT,
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    ordinal INTEGER NOT NULL,
    answers TEXT DEFAULT '{}',
    sealed INTEGER DEFAULT 0,
    started_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    sealed_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS rabbit_holes (
    id TEXT PRIMARY KEY,
    folder_id TEXT,
    thought_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    messages TEXT DEFAULT '[]',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (folder_id) REFERENCES folders(id),
    FOREIGN KEY (thought_id) REFERENCES thoughts(id)
  );

  CREATE TABLE IF NOT EXISTS shelf (
    id TEXT PRIMARY KEY,
    folder_id TEXT,
    title TEXT NOT NULL,
    note TEXT,
    source_url TEXT,
    status TEXT NOT NULL DEFAULT 'unexplored',
    tags TEXT NOT NULL DEFAULT '[]',
    linked_rabbit_hole_id TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS analyse_mind_snapshots (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    provider TEXT,
    model TEXT NOT NULL,
    response_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    date TEXT UNIQUE NOT NULL,
    title TEXT,
    content TEXT,
    summary TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS journal_entry_rabbit_holes (
    id TEXT PRIMARY KEY,
    journal_entry_id TEXT NOT NULL,
    rabbit_hole_id TEXT NOT NULL,
    anchor_text TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
    FOREIGN KEY (rabbit_hole_id) REFERENCES rabbit_holes(id)
  );

  CREATE TABLE IF NOT EXISTS journal_tags (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (entry_id) REFERENCES journal_entries(id)
  );
`);

const ensureJournalAnchorColumn = (name, definition) => {
  const exists = db.prepare("PRAGMA table_info(journal_entry_rabbit_holes)").all().some(col => col.name === name);
  if (!exists) db.prepare(`ALTER TABLE journal_entry_rabbit_holes ADD COLUMN ${name} ${definition}`).run();
};

ensureJournalAnchorColumn("position", "INTEGER");

const ensureJournalEntryColumn = (name, definition) => {
  const exists = db.prepare("PRAGMA table_info(journal_entries)").all().some(col => col.name === name);
  if (!exists) db.prepare(`ALTER TABLE journal_entries ADD COLUMN ${name} ${definition}`).run();
};

ensureJournalEntryColumn("summary_hash", "TEXT");

const ensureThoughtColumn = (name, definition) => {
  const exists = db.prepare("PRAGMA table_info(thoughts)").all().some(col => col.name === name);
  if (!exists) db.prepare(`ALTER TABLE thoughts ADD COLUMN ${name} ${definition}`).run();
};

ensureThoughtColumn("summary", "TEXT");
ensureThoughtColumn("keyClaims", "TEXT DEFAULT '[]'");
ensureThoughtColumn("connections", "TEXT DEFAULT '[]'");
ensureThoughtColumn("followUpQuestions", "TEXT DEFAULT '[]'");
ensureThoughtColumn("processing", "INTEGER DEFAULT 0");
ensureThoughtColumn("processingError", "INTEGER DEFAULT 0");
ensureThoughtColumn("is_canon", "INTEGER DEFAULT 0");
ensureThoughtColumn("confidence", "TEXT DEFAULT 'confident'");
ensureThoughtColumn("source_rabbit_hole_id", "TEXT");
ensureThoughtColumn("source_shelf_id", "TEXT");
ensureThoughtColumn("linked_canon_ids", "TEXT DEFAULT '[]'");
ensureThoughtColumn("history", "TEXT DEFAULT '[]'");
ensureThoughtColumn("rabbit_hole_id", "TEXT");

const ensureRabbitHoleColumn = (name, definition) => {
  const exists = db.prepare("PRAGMA table_info(rabbit_holes)").all().some(col => col.name === name);
  if (!exists) db.prepare(`ALTER TABLE rabbit_holes ADD COLUMN ${name} ${definition}`).run();
};

const ensureShelfColumn = (name, definition) => {
  const exists = db.prepare("PRAGMA table_info(shelf)").all().some(col => col.name === name);
  if (!exists) db.prepare(`ALTER TABLE shelf ADD COLUMN ${name} ${definition}`).run();
};

ensureRabbitHoleColumn("folder_id", "TEXT");
ensureRabbitHoleColumn("transcripts", "TEXT DEFAULT '[]'");
ensureRabbitHoleColumn("archived", "INTEGER DEFAULT 0");
ensureRabbitHoleColumn("notes", "TEXT DEFAULT '[]'");
ensureRabbitHoleColumn("findings", "TEXT");
ensureRabbitHoleColumn("parent_id", "TEXT");
ensureRabbitHoleColumn("source_question_id", "TEXT");
ensureShelfColumn("folder_id", "TEXT");

// ── Constellation ──
// Replaces Worldview / Snapshots / Canon. Each node is one question with a
// versioned history: [{ position, certainty, saved_at, transcript }].
// Current position/certainty = last history entry; messages = the live chat.
db.exec(`
  CREATE TABLE IF NOT EXISTS constellation_nodes (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    topic TEXT,
    source TEXT DEFAULT 'seed',
    messages TEXT DEFAULT '[]',
    history TEXT DEFAULT '[]',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );
`);

const CERTAINTY_STATES = ["uncertain", "leaning", "confident", "settled"];

// One-time migration: seed nodes from worldview_answers + the Canon.
// ponytail: guarded by "table is empty", so it never re-runs or duplicates.
(() => {
  if (db.prepare("SELECT COUNT(*) AS c FROM constellation_nodes").get().c > 0) return;
  const insert = db.prepare("INSERT INTO constellation_nodes (id, question, topic, source, history, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    for (const w of db.prepare("SELECT * FROM worldview_answers").all()) {
      let history;
      try { history = JSON.parse(w.history || "[]"); } catch { history = []; }
      const versions = history
        .filter(h => h?.answer?.trim())
        .map(h => ({ position: h.answer.trim(), certainty: "leaning", saved_at: h.saved_at }));
      if (!versions.length) continue;
      insert.run(`cw-${w.id}`, w.question, w.domain_id, "worldview", JSON.stringify(versions), versions[0].saved_at, w.updated_at || versions[versions.length - 1].saved_at);
    }
    for (const c of db.prepare("SELECT * FROM thoughts WHERE is_canon = 1").all()) {
      let history;
      try { history = JSON.parse(c.history || "[]"); } catch { history = []; }
      const joinEntry = (title, content) => [title, content].filter(v => v?.trim()).join(" — ");
      const versions = history
        .filter(h => joinEntry(h.title, h.content))
        .map(h => ({ position: joinEntry(h.title, h.content), certainty: "settled", saved_at: h.saved_at }));
      versions.push({ position: joinEntry(c.title, c.content), certainty: "settled", saved_at: c.updated_at || c.created_at });
      insert.run(`cc-${c.id}`, c.title, "canon", "canon", JSON.stringify(versions), c.created_at, c.updated_at || c.created_at);
    }
  })();
  console.log("Constellation: migrated worldview + canon into constellation_nodes");
})();

// Seed bank of evergreen debate/ethics topics. Never asked verbatim — the AI
// personalizes phrasing using what it knows about the user.
const CONSTELLATION_TOPICS = [
  // Politics & society
  { id: "immigration", area: "politics", seed: "How open should a country's borders be, and who decides?" },
  { id: "free-speech", area: "politics", seed: "Should any speech be off-limits, and who gets to draw that line?" },
  { id: "wealth-inequality", area: "politics", seed: "Is extreme wealth inequality unjust in itself, or only if the poor lack enough?" },
  { id: "universal-basic-income", area: "politics", seed: "Should everyone receive an unconditional basic income?" },
  { id: "capital-punishment", area: "politics", seed: "Is the death penalty ever justified?" },
  { id: "drug-legalization", area: "politics", seed: "Should all drugs be decriminalized or legalized?" },
  { id: "gun-control", area: "politics", seed: "How should a society balance gun rights against gun deaths?" },
  { id: "prison-purpose", area: "politics", seed: "Should prisons punish, rehabilitate, or mostly not exist?" },
  { id: "surveillance", area: "politics", seed: "How much privacy should citizens trade for security?" },
  { id: "nationalism", area: "politics", seed: "Do you owe more to your countrymen than to strangers abroad?" },
  { id: "healthcare-right", area: "politics", seed: "Is healthcare a right or a service?" },
  { id: "climate-obligation", area: "politics", seed: "What sacrifices does climate change actually demand of individuals and states?" },
  { id: "nuclear-energy", area: "politics", seed: "Is nuclear power a moral imperative, a necessary evil, or a mistake?" },
  { id: "foreign-intervention", area: "politics", seed: "When, if ever, should one country intervene in another's affairs?" },
  { id: "reparations", area: "politics", seed: "Are reparations owed for historical injustices, and to whom?" },
  { id: "democracy-limits", area: "politics", seed: "Is democracy the best system we have, or just the least bad one — and could something beat it?" },
  // Ethics
  { id: "factory-farming", area: "ethics", seed: "Is factory farming a moral catastrophe, and does eating meat make you complicit?" },
  { id: "animal-moral-status", area: "ethics", seed: "How much does an animal's suffering matter compared to a human's?" },
  { id: "abortion", area: "ethics", seed: "When, if ever, is abortion morally permissible?" },
  { id: "euthanasia", area: "ethics", seed: "Should people have the right to choose when and how they die?" },
  { id: "charity-obligation", area: "ethics", seed: "If you can prevent suffering at little cost to yourself, are you obligated to?" },
  { id: "genetic-engineering", area: "ethics", seed: "Should parents be allowed to genetically design their children?" },
  { id: "ai-ethics", area: "ethics", seed: "Could an AI deserve moral consideration, and what do we owe it if so?" },
  { id: "ai-risk", area: "ethics", seed: "Is building ever-more-capable AI reckless, inevitable, or good?" },
  { id: "honesty-absolutism", area: "ethics", seed: "Is lying ever the right thing to do?" },
  { id: "organ-markets", area: "ethics", seed: "Should people be allowed to sell their organs?" },
  { id: "sex-work", area: "ethics", seed: "Is sex work legitimate work, exploitation, or something in between?" },
  { id: "longtermism", area: "ethics", seed: "How much should people alive today sacrifice for people who don't exist yet?" },
  { id: "moral-luck", area: "ethics", seed: "Do outcomes outside your control change how blameworthy you are?" },
  { id: "vegetarian-line", area: "ethics", seed: "Where exactly is your line on what it's acceptable to do to animals for human benefit?" },
  // Culture
  { id: "gender", area: "culture", seed: "What is gender — biology, identity, social role, or some mix — and what follows from that?" },
  { id: "religion-public-life", area: "culture", seed: "What role, if any, should religion play in public life?" },
  { id: "cancel-culture", area: "culture", seed: "When someone says something awful, what response is proportionate — and who enforces it?" },
  { id: "cultural-appropriation", area: "culture", seed: "Is cultural appropriation a real harm or a confused idea?" },
  { id: "monogamy", area: "culture", seed: "Is monogamy natural, ideal, neither, or both?" },
  { id: "social-media", area: "culture", seed: "Has social media been net good or net bad for humanity?" },
  { id: "children-tech", area: "culture", seed: "Should children be kept away from smartphones and social media, and until when?" },
  { id: "meritocracy", area: "culture", seed: "Is meritocracy fair, or a myth that launders luck into desert?" },
  { id: "tradition-progress", area: "culture", seed: "When tradition and progress conflict, which deserves the benefit of the doubt?" },
  { id: "education-purpose", area: "culture", seed: "What is education actually for — jobs, citizenship, or the person themselves?" },
  { id: "pornography", area: "culture", seed: "Is pornography harmful, harmless, or does the question miss the point?" },
  { id: "work-centrality", area: "culture", seed: "Should work be central to a life, or is that a trap we've normalized?" },
  // Philosophy
  { id: "objective-morality", area: "philosophy", seed: "Is anything actually right or wrong, or is morality invented?" },
  { id: "free-will", area: "philosophy", seed: "Do you genuinely choose anything, or was it always going to happen?" },
  { id: "personal-identity", area: "philosophy", seed: "What makes you the same person as the child you were?" },
  { id: "consciousness", area: "philosophy", seed: "Is consciousness purely physical, or something more?" },
  { id: "death", area: "philosophy", seed: "Is death bad for the person who dies?" },
  { id: "meaning-of-life", area: "philosophy", seed: "Does life have meaning in itself, or only the meaning we give it?" },
  { id: "simulation", area: "philosophy", seed: "Does it matter whether we live in a simulation?" },
  { id: "truth-relativism", area: "philosophy", seed: "Is truth the same for everyone, or relative to culture and perspective?" },
  { id: "human-nature", area: "philosophy", seed: "Are people fundamentally good, fundamentally selfish, or fundamentally neither?" },
  { id: "suffering-value", area: "philosophy", seed: "Is suffering ever valuable, or just something to minimize?" },
];

// ── AI clients ──
const SONNET_MODEL = "claude-sonnet-4-6";
const HAIKU_MODEL = "claude-haiku-4-5-20251001";
const ANALYSE_MIND_MODEL = process.env.ANALYSE_MIND_MODEL || "claude-sonnet-5";
const FOLDER_SEARCH_MODEL = process.env.FOLDER_SEARCH_MODEL || "claude-sonnet-5";
const OPENROUTER_ANALYSE_MIND_MODEL = process.env.OPENROUTER_ANALYSE_MIND_MODEL || process.env.OPENROUTER_MODEL || "openrouter/free";
const DEFAULT_AI_PROVIDER = process.env.DEFAULT_AI_PROVIDER || "claude";
const FALLBACK_MESSAGE = "Switched to Free OpenRouter fallback.";

const normalizeProvider = (provider) => provider === "openrouter" ? "openrouter" : "claude";

const messageContentToText = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(part => {
    if (typeof part === "string") return part;
    return part?.text || part?.content || "";
  }).join("");
  return content == null ? "" : String(content);
};

const toChatMessages = (messages = []) => messages.map(message => ({
  role: message.role === "assistant" ? "assistant" : "user",
  content: messageContentToText(message.content),
}));

const supportsThinkingDisabled = (model = "") => (
  /\bclaude-(sonnet-5|sonnet-4-6|opus-4)/.test(model)
);

const isClaudeFallbackError = (error) => {
  const status = error?.status || error?.response?.status;
  if ([401, 402, 403, 429].includes(status)) return true;
  const type = String(error?.type || error?.error?.type || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return /auth|billing|credit|quota|rate|limit|payment|overload/.test(`${type} ${message}`);
};

const callClaude = async (messages, system, maxTokens = 500, model = SONNET_MODEL, cacheSystem = false) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    const error = new Error("ANTHROPIC_API_KEY is missing. Add it to the backend .env to use Claude.");
    error.status = 400;
    throw error;
  }

  const body = {
    model,
    max_tokens: maxTokens,
    system: cacheSystem
      ? [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }]
      : system,
    messages,
  };
  if (cacheSystem) {
    body.cache_control = { type: "ephemeral" };
  }
  if (supportsThinkingDisabled(model)) {
    body.thinking = { type: "disabled" };
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    const error = new Error(data?.error?.message || data?.message || `Claude request failed: ${response.status}`);
    error.status = response.status;
    error.type = data?.error?.type;
    throw error;
  }

  if (process.env.DEBUG_CACHE && data?.usage) {
    console.log("[DEBUG_CACHE]", {
      cache_read_input_tokens: data.usage.cache_read_input_tokens,
      cache_creation_input_tokens: data.usage.cache_creation_input_tokens,
    });
  }

  const text = (data.content || []).filter(b => b.type === "text").map(b => b.text || "").join("");
  if (!text.trim()) {
    const contentTypes = (data.content || []).map(b => b.type).join(", ") || "none";
    const error = new Error(`Claude returned no visible text. stop_reason=${data.stop_reason || "unknown"} content_types=${contentTypes}`);
    error.status = 502;
    error.type = "empty_response";
    throw error;
  }
  return text;
};

// ponytail: the free OpenRouter model alias can resolve to a reasoning model
// that spends its token budget on hidden reasoning before ever writing
// `content` — if it hits max_tokens mid-thought, `content` comes back null
// with the real text (if any) in `reasoning`. Floor is generous headroom for
// that; the content-or-reasoning fallback covers the rest. Upgrade path if
// this ever isn't enough: read OPENROUTER_MODEL and only apply the floor/
// fallback for models known to reason (id contains "poolside" etc).
const OPENROUTER_MIN_TOKENS = 1200;

const callOpenRouter = async (messages, system, maxTokens = 800, model) => {
  if (!process.env.OPENROUTER_API_KEY) {
    const error = new Error("OPENROUTER_API_KEY is missing. Add it to the backend .env to use Free OpenRouter.");
    error.status = 400;
    throw error;
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:5173",
      "X-Title": "The Burrow"
    },
    body: JSON.stringify({
      model: model || process.env.OPENROUTER_MODEL || "openrouter/free",
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        ...toChatMessages(messages)
      ],
      max_tokens: Math.max(maxTokens || 800, OPENROUTER_MIN_TOKENS)
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    const error = new Error(data?.error?.message || data?.message || `OpenRouter request failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }

  const message = data?.choices?.[0]?.message;
  const text = message?.content || message?.reasoning || "";
  if (!text.trim()) {
    const error = new Error("OpenRouter's free model returned no usable text (it may have used its whole budget on hidden reasoning). Try again, or switch to Claude.");
    error.status = 502;
    throw error;
  }
  return text;
};

const callAI = async ({ provider, system, messages, maxTokens, model, cacheSystem }) => {
  const selectedProvider = normalizeProvider(provider || DEFAULT_AI_PROVIDER);

  if (selectedProvider === "openrouter") {
    return {
      text: await callOpenRouter(messages, system, maxTokens || 800, model),
      provider: "openrouter",
      fallbackUsed: false,
    };
  }

  try {
    return {
      text: await callClaude(messages, system, maxTokens, model, cacheSystem),
      provider: "claude",
      fallbackUsed: false,
    };
  } catch (error) {
    if (!isClaudeFallbackError(error)) throw error;
    try {
      return {
        text: await callOpenRouter(messages, system, maxTokens || 800),
        provider: "openrouter",
        fallbackUsed: true,
        fallbackMessage: FALLBACK_MESSAGE,
      };
    } catch {
      throw error;
    }
  }
};

// Some free/low-end models (notably OpenRouter's rotating "openrouter/free"
// alias) ignore "STRICT JSON only" and just think out loud instead. With no
// bracket match, JSON.parse(prose) throws a cryptic native error — surface a
// clear one instead so it's actionable in the UI rather than "Unexpected
// end of JSON input" / "Unexpected token".
const parseJsonArray = (raw) => {
  const clean = raw.replace(/```json|```/g, "").trim();
  const match = clean.match(/\[[\s\S]*\]/);
  if (!match) throw new Error(`AI response wasn't JSON: "${clean.slice(0, 160)}"`);
  return JSON.parse(match[0]);
};

const parseJsonObject = (raw) => {
  const clean = raw.replace(/```json|```/g, "").trim();
  const match = clean.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`AI response wasn't JSON: "${clean.slice(0, 160)}"`);
  return JSON.parse(match[0]);
};

const parseAnalyseMindResponse = (raw) => {
  try {
    return parseJsonObject(raw);
  } catch (error) {
    console.error("Analyse Mind raw response before JSON parse failure:", raw);
    throw error;
  }
};

const repairAnalyseMindResponse = async ({ raw, provider, model, parseError }) => {
  const repairSystem = `You repair malformed JSON. Return ONLY valid JSON, no markdown, no commentary.

The corrected JSON must match this shape exactly:
{
  "portrait": {
    "summary": "2-3 sentence overview",
    "points": [ { "text": "...", "refs": ["node_id or thought_id", "..."] } ]
  },
  "gaps": [ { "text": "...", "refs": ["..."] } ],
  "contradictions": [ { "text": "...", "refs": ["..."] } ],
  "doubleStandards": [ { "text": "...", "refs": ["..."] } ],
  "routes": [ { "text": "...", "refs": ["..."] } ]
}`;
  const result = await callAI({
    provider,
    model,
    system: repairSystem,
    maxTokens: 3600,
    messages: [{
      role: "user",
      content: `JSON parse error: ${parseError.message}\n\nMalformed JSON to repair:\n${raw}`,
    }],
  });
  return parseAnalyseMindResponse(result.text);
};

const streamAI = async (res, { provider, messages, system, maxTokens = 500, model, cacheSystem }) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    const result = await callAI({ provider, messages, system, maxTokens, model, cacheSystem });
    const text = result.text;
    if (!text.trim()) {
      send({ error: `${result.provider === "openrouter" ? "OpenRouter" : "Claude"} returned no visible text.` });
      res.end();
      return;
    }
    if (result.fallbackUsed) {
      send({ fallbackUsed: true, fallbackMessage: result.fallbackMessage || FALLBACK_MESSAGE });
    }
    send({ text });
    send({ done: true });
    res.end();
  } catch (e) {
    console.error("Route error:", e);
    send({ error: e.message });
    res.end();
  }
};

// ═══════════════════════════════════════════════
// FOLDER ROUTES
// ═══════════════════════════════════════════════

app.get("/folders", (req, res) => {
  const folders = db.prepare("SELECT * FROM folders ORDER BY created_at ASC").all();
  res.json(folders);
});

app.post("/folders", (req, res) => {
  const { id, name } = req.body;
  try {
    db.prepare("INSERT INTO folders (id, name) VALUES (?, ?)").run(id, name);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete("/folders/:id", (req, res) => {
  db.prepare("UPDATE thoughts SET folder_id = NULL WHERE folder_id = ?").run(req.params.id);
  db.prepare("UPDATE rabbit_holes SET folder_id = NULL WHERE folder_id = ?").run(req.params.id);
  db.prepare("UPDATE shelf SET folder_id = NULL WHERE folder_id = ?").run(req.params.id);
  db.prepare("DELETE FROM folders WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════
// THOUGHT ROUTES
// ═══════════════════════════════════════════════

app.get("/thoughts", (req, res) => {
  const { folder_id } = req.query;
  let thoughts;
  if (folder_id === "inbox") {
    thoughts = db.prepare("SELECT * FROM thoughts WHERE folder_id IS NULL ORDER BY created_at DESC").all();
  } else if (folder_id) {
    thoughts = db.prepare("SELECT * FROM thoughts WHERE folder_id = ? ORDER BY created_at DESC").run(folder_id);
  } else {
    thoughts = db.prepare("SELECT * FROM thoughts ORDER BY created_at DESC").all();
  }
  thoughts = thoughts.map(t => ({
    ...t,
    tags: JSON.parse(t.tags || "[]"),
    messages: JSON.parse(t.messages || "[]"),
    keyClaims: JSON.parse(t.keyClaims || "[]"),
    connections: JSON.parse(t.connections || "[]"),
    followUpQuestions: JSON.parse(t.followUpQuestions || "[]"),
    processing: !!t.processing,
    processingError: !!t.processingError,
  }));
  res.json(thoughts);
});

app.post("/thoughts", (req, res) => {
  const { id, folder_id, type, title, content, source, tags, summary, keyClaims, connections, followUpQuestions, processing, processingError } = req.body;
  db.prepare(`
    INSERT INTO thoughts (id, folder_id, type, title, content, source, tags, summary, keyClaims, connections, followUpQuestions, processing, processingError)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    folder_id || null,
    type || "thought",
    title || null,
    content || null,
    source || null,
    JSON.stringify(tags || []),
    summary || null,
    JSON.stringify(keyClaims || []),
    JSON.stringify(connections || []),
    JSON.stringify(followUpQuestions || []),
    processing ? 1 : 0,
    processingError ? 1 : 0
  );
  res.json({ ok: true });
});

app.patch("/thoughts/:id", (req, res) => {
  const updates = req.body;
  const fields = Object.keys(updates).map(k => `${k} = ?`).join(", ");
  const values = Object.values(updates).map(v => typeof v === "object" ? JSON.stringify(v) : v);
  db.prepare(`UPDATE thoughts SET ${fields}, updated_at = ? WHERE id = ?`).run(...values, Date.now(), req.params.id);
  res.json({ ok: true });
});

app.delete("/thoughts/:id", (req, res) => {
  db.prepare("DELETE FROM thoughts WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

const parseThought = (t) => ({
  ...t,
  tags: JSON.parse(t.tags || "[]"),
  messages: JSON.parse(t.messages || "[]"),
  keyClaims: JSON.parse(t.keyClaims || "[]"),
  connections: JSON.parse(t.connections || "[]"),
  followUpQuestions: JSON.parse(t.followUpQuestions || "[]"),
  linked_canon_ids: JSON.parse(t.linked_canon_ids || "[]"),
  history: JSON.parse(t.history || "[]"),
  processing: !!t.processing,
  processingError: !!t.processingError,
  is_canon: !!t.is_canon,
});

// ═══════════════════════════════════════════════
// LIBRARY ROUTES
// ═══════════════════════════════════════════════

app.post("/library/suggestions", async (req, res) => {
  const { searchQuery, constellation, shelf, rabbitHoles, provider } = req.body;
  let system, userMsg;
  if (searchQuery) {
    system = `You are a curious research librarian who loves unexpected connections. When given a topic, suggest 7 Wikipedia article titles that are related but surprising — interesting edge cases, named effects, historical episodes, paradoxes, or niche concepts that illuminate the topic in unexpected ways. Never suggest the obvious top-level article for the topic itself. Return only a JSON array of title strings, nothing else.`;
    userMsg = `Topic: ${searchQuery}`;
  } else {
    const lines = [];
    constellation?.slice(0,15).forEach(c => lines.push(`Belief: ${c}`));
    shelf?.slice(0,10).forEach(s => lines.push(`Shelf: ${s}`));
    rabbitHoles?.slice(0,10).forEach(r => lines.push(`Rabbit hole: ${r}`));
    system = `You are a research librarian. Based on the user's intellectual interests and current thinking, suggest 7 Wikipedia article titles they would find genuinely interesting. Return only a JSON array of title strings, no other text.`;
    userMsg = `My intellectual landscape:\n${lines.join("\n")}`;
  }
  try {
    const result = await callAI({ provider, messages: [{ role:"user", content: userMsg }], system, maxTokens: 200, model: HAIKU_MODEL });
    res.json({ titles: parseJsonArray(result.text), fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════
// AI ROUTES
// ═══════════════════════════════════════════════

app.post("/reflect", async (req, res) => {
  const { thought, provider } = req.body;
  try {
    const result = await callAI({
      provider,
      messages: [{ role: "user", content: thought }],
      system: "You are a sharp Socratic thinking partner. The user shares a thought. Respond with: one sentence reflecting back what you heard, then ONE penetrating follow-up question. Optionally one tension worth examining. Max 3 sentences. Never flatter. Be real, be sharp.",
      maxTokens: 150,
      model: HAIKU_MODEL
    });
    res.json({ text: result.text, fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/dialogue", async (req, res) => {
  const { messages, worldviewContext, provider } = req.body;
  const system = `You are a sharp, honest thinking partner having a real conversation. Push back when something doesn't add up. Ask follow-up questions that go deeper. Surface tensions and contradictions. Don't flatter. Keep responses to 2-4 sentences usually — be punchy, not lecturing.${worldviewContext ? `\n\nContext about this person's worldview:\n${worldviewContext}` : ""}`;
  await streamAI(res, { provider, messages, system, maxTokens: 1000, model: HAIKU_MODEL });
});

app.post("/socratic", async (req, res) => {
  const { thought, worldviewAnswers, provider } = req.body;
  const worldviewSample = worldviewAnswers
    ? Object.entries(worldviewAnswers).slice(0, 10).map(([q, a]) => `Q: ${q}\nA: ${a}`).join("\n\n")
    : "";
  const system = `You are generating Socratic questions to help someone think more deeply. Based on their thought and what you know about their worldview, generate 3 genuinely probing questions that will push their thinking further. Make them specific to what they wrote, not generic. Return ONLY a JSON array of 3 question strings, nothing else.${worldviewSample ? `\n\nWhat you know about how they think:\n${worldviewSample}` : ""}`;
  try {
    const result = await callAI({ provider, messages: [{ role: "user", content: thought }], system, maxTokens: 300, model: HAIKU_MODEL });
    const questions = parseJsonArray(result.text);
    res.json({ questions, fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/crystallize", async (req, res) => {
  const { messages, provider } = req.body;
  try {
    const result = await callAI({
      provider,
      messages: [...messages, { role: "user", content: "Based on our whole conversation, write my final stance as a 2-4 sentence first-person position. Just the stance itself — no preamble." }],
      system: "You are helping the user crystallize their position from a dialogue. Write a clear, first-person final stance using 'I'. Be specific. Don't hedge.",
      maxTokens: 200
    });
    res.json({ text: result.text, fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/rabbit-holes", async (req, res) => {
  const { thoughts, existingHoles, provider } = req.body;
  const thoughtSample = thoughts.slice(0, 20).map(t => t.content || t.title).join("\n");
  const existing = existingHoles?.map(h => h.title).join(", ") || "";
  const system = `Based on someone's collection of thoughts, suggest 4 genuinely interesting rabbit holes they could research and explore. Make them specific and intellectually compelling — not generic topics but specific angles or questions worth diving into. Return ONLY a JSON array of objects with shape { title: string, description: string }. Nothing else.${existing ? `\n\nThey already have these rabbit holes (don't repeat): ${existing}` : ""}`;
  try {
    const result = await callAI({ provider, messages: [{ role: "user", content: `My thoughts:\n${thoughtSample}` }], system, maxTokens: 400, model: HAIKU_MODEL });
    let holes;
    try {
      holes = parseJsonArray(result.text);
    } catch(e) {
      console.error("JSON parse error, raw was:", result.text);
      holes = [];
    }
    res.json({ holes, fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

app.post("/rabbit-hole/chat", async (req, res) => {
  const { messages, title, description, provider } = req.body;
  const system = `You are helping someone explore a specific rabbit hole: "${title}". ${description ? `Context: ${description}` : ""}. Be a knowledgeable guide — share interesting facts, ask questions that go deeper, suggest connections to other ideas. Be genuinely interesting, not just informative. Keep responses to 3-5 sentences.`;
  await streamAI(res, { provider, messages, system, maxTokens: 1000, cacheSystem: true });
});


app.post("/transcript/analyse", async (req, res) => {
  const { transcript, existingThoughts, provider } = req.body;
  const existing = (existingThoughts || [])
    .slice(0, 30)
    .map((t, i) => `${i + 1}. ${t.title || t.content || t.source || "Untitled"}${t.content ? ` — ${String(t.content).slice(0, 240)}` : ""}`)
    .join("\n");

  const finalSystem = `You analyse pasted conversation transcripts for a personal second brain. Return STRICT JSON only, with this exact shape:
{
  "summary": "2-3 sentence synthesis",
  "keyClaims": ["claim"],
  "connections": ["connection to an existing thought, referencing its title/content only if genuinely relevant"],
  "followUpQuestions": ["question"]
}
No markdown fences. No preamble. Keep keyClaims specific. Include 3-5 followUpQuestions.`;

  const parseTranscriptResult = (raw) => {
    try {
      const parsed = parseJsonObject(raw);
      return {
        summary: parsed.summary || raw,
        keyClaims: Array.isArray(parsed.keyClaims) ? parsed.keyClaims : [],
        connections: Array.isArray(parsed.connections) ? parsed.connections : [],
        followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions : [],
      };
    } catch {
      return { summary: raw, keyClaims: [], connections: [], followUpQuestions: [] };
    }
  };

  const splitTranscript = (text) => {
    const midpoint = Math.floor(text.length / 2);
    const before = text.lastIndexOf("\n\n", midpoint);
    const after = text.indexOf("\n\n", midpoint);
    const splitAt = before > text.length * 0.35 ? before : (after > -1 ? after : midpoint);
    return [text.slice(0, splitAt), text.slice(splitAt)];
  };

  try {
    if (!transcript?.trim()) return res.status(400).json({ error: "Transcript is empty." });

    let raw;
    let fallbackUsed = false;
    let fallbackMessage;
    if (transcript.length > 15000) {
      const [first, second] = splitTranscript(transcript);
      const partialSystem = "Summarise this half of a conversation transcript for later synthesis. Capture main claims, tensions, notable details, and open questions. Return concise prose, not JSON.";
      const firstSummary = await callAI({ provider, messages: [{ role: "user", content: first }], system: partialSystem, maxTokens: 600, model: SONNET_MODEL });
      const secondSummary = await callAI({ provider, messages: [{ role: "user", content: second }], system: partialSystem, maxTokens: 600, model: SONNET_MODEL });
      const final = await callAI({
        provider,
        messages: [{ role: "user", content: `Existing thoughts:\n${existing || "(none)"}\n\nPartial summary A:\n${firstSummary.text}\n\nPartial summary B:\n${secondSummary.text}` }],
        system: finalSystem,
        maxTokens: 1200,
        model: SONNET_MODEL
      });
      raw = final.text;
      fallbackUsed = firstSummary.fallbackUsed || secondSummary.fallbackUsed || final.fallbackUsed;
      fallbackMessage = firstSummary.fallbackMessage || secondSummary.fallbackMessage || final.fallbackMessage;
    } else {
      const result = await callAI({
        provider,
        messages: [{ role: "user", content: `Existing thoughts:\n${existing || "(none)"}\n\nTranscript:\n${transcript}` }],
        system: finalSystem,
        maxTokens: 1200,
        model: SONNET_MODEL
      });
      raw = result.text;
      fallbackUsed = result.fallbackUsed;
      fallbackMessage = result.fallbackMessage;
    }

    res.json({ ...parseTranscriptResult(raw), fallbackUsed, fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/analyse", (req, res) => {
  const rows = db.prepare("SELECT * FROM analyse_mind_snapshots ORDER BY created_at DESC").all();
  res.json(rows.map(row => ({
    id: row.id,
    generatedAt: row.created_at,
    provider: row.provider,
    model: row.model,
    response: JSON.parse(row.response_json || "{}"),
  })));
});

app.post("/analyse", async (req, res) => {
  const { provider } = req.body || {};
  const constellation = db.prepare("SELECT * FROM constellation_nodes ORDER BY updated_at DESC").all().map(parseConstNode).map(node => {
    const current = node.history?.[node.history.length - 1] || null;
    const priorHistory = (node.history || []).slice(0, Math.max(0, (node.history || []).length - 1));
    return {
      node_id: node.id,
      question: node.question,
      current_answer: current?.position || "",
      current_confidence: current?.certainty || "unanswered",
      domain: node.topic || "uncategorized",
      revision_history: priorHistory.map(h => ({
        answer: h.position || "",
        confidence: h.certainty || "",
        date: h.saved_at ? new Date(h.saved_at).toISOString() : null,
      })),
    };
  }).filter(node => node.current_answer || node.revision_history.length);

  const inbox = db.prepare("SELECT id, content, created_at FROM thoughts WHERE folder_id IS NULL AND type = 'thought' ORDER BY created_at DESC").all()
    .filter(t => String(t.content || "").trim())
    .map(t => ({ thought_id: t.id, text: t.content, timestamp: new Date(t.created_at).toISOString() }));

  const system = `You are analysing one person's mind, built from two sources:

1. CONSTELLATION — worldview questions they've answered, each with a current answer, a confidence level, a domain/category, and a revision history (prior answers, confidence, and date, if they've changed their mind).

2. INBOX — raw, unfiltered thoughts they've captured, unedited and off-guard. These were not reconciled into a formal position, so they often reveal what someone actually believes before they've smoothed it into something presentable.

Both sources are first-person and already-stated. Treat everything as something the person meant, at the confidence level given.

EVIDENCE RULES
- Every claim you make must cite the specific node_id(s) or thought_id(s) it comes from.
- Do not make a claim you cannot trace to a specific entry.
- A constellation node revised more than once, or currently held at low confidence, is UNRESOLVED even if the current answer reads as settled. Say so explicitly, and when a revision is meaningful, name what changed and when (e.g. "went from X to Y on [date]") rather than just noting that it changed.
- Weigh disagreements between an Inbox thought and a constellation answer heavily — these are the sharpest contradiction signal available, sharper than two formal answers disagreeing with each other.
- Do not flatter. Do not hedge into vagueness. If something looks like a real inconsistency, say so plainly.

PRODUCE FOUR SECTIONS

1. PORTRAIT — Who this person's thinking reveals them to be. Recurring reasoning patterns, what kind of explanation they reach for by default, what they're consistently skeptical of, what they take for granted. Ground every point in specific entries, not generic personality-summary language.

2. GAPS — Domains that are thin relative to others. Low-confidence answers sitting inside domains the person otherwise reasons about confidently. High-confidence conclusions that quietly rest on an assumption never examined anywhere else in the system. Distinguish "unexplored" from "load-bearing but unexamined."

3. CONTRADICTIONS AND DOUBLE STANDARDS — Two distinct kinds, both required:
(a) Direct contradictions: entries or answers that cannot both be true.
(b) Structural double standards: the person applies a principle rigorously in one domain and quietly exempts a structurally similar situation in another, without acknowledging the inconsistency. Look for this deliberately — it is harder to find than (a) and easy to miss if you stop after logical conflicts.

4. ROUTES — 2 to 4 specific directions worth thinking about next. Each must derive from a specific gap or contradiction named above — no generic suggestions.

OUTPUT FORMAT
Return ONLY valid JSON. No markdown formatting, no code fences, no commentary before or after. Match this exact shape:
Use double quotes for every string, escape any quote inside text values, include commas between every array item and object property, and do not use trailing commas.

{
  "portrait": {
    "summary": "2-3 sentence overview",
    "points": [ { "text": "...", "refs": ["node_id or thought_id", "..."] } ]
  },
  "gaps": [ { "text": "...", "refs": ["..."] } ],
  "contradictions": [ { "text": "...", "refs": ["..."] } ],
  "doubleStandards": [ { "text": "...", "refs": ["..."] } ],
  "routes": [ { "text": "...", "refs": ["..."] } ]
}`;

  try {
    const selectedProvider = normalizeProvider(provider || DEFAULT_AI_PROVIDER);
    const model = selectedProvider === "openrouter" ? OPENROUTER_ANALYSE_MIND_MODEL : ANALYSE_MIND_MODEL;
    const analysisInput = JSON.stringify({ constellation, inbox });
    console.log("Analyse Mind input", {
      provider: selectedProvider,
      model,
      constellationNodes: constellation.length,
      inboxThoughts: inbox.length,
      chars: analysisInput.length,
      roughTokens: Math.ceil(analysisInput.length / 4),
    });
    const result = await callAI({
      provider: selectedProvider,
      messages: [{ role: "user", content: analysisInput }],
      system,
      maxTokens: 3200,
      model,
      cacheSystem: true,
    });
    let response;
    let repaired = false;
    try {
      response = parseAnalyseMindResponse(result.text);
    } catch (parseError) {
      console.warn("Analyse Mind JSON parse failed; attempting repair:", parseError.message);
      response = await repairAnalyseMindResponse({
        raw: result.text,
        provider: result.provider,
        model,
        parseError,
      });
      repaired = true;
    }
    const id = crypto.randomUUID();
    const createdAt = Date.now();
    db.prepare("INSERT INTO analyse_mind_snapshots (id, created_at, provider, model, response_json) VALUES (?, ?, ?, ?, ?)")
      .run(id, createdAt, result.provider, model, JSON.stringify(response));
    res.json({ id, generatedAt: createdAt, provider: result.provider, model, response, repaired, fallbackUsed: result.fallbackUsed, fallbackMessage: result.fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════
// FAVOURITES ROUTES
// ═══════════════════════════════════════════════

app.get("/favourites", (req, res) => {
  const favs = db.prepare("SELECT * FROM favourites ORDER BY category ASC").all();
  res.json(favs);
});

app.post("/favourites", (req, res) => {
  const { id, category, label, value } = req.body;
  const existing = db.prepare("SELECT * FROM favourites WHERE category = ? AND label = ?").get(category, label);
  if (existing) {
    db.prepare("UPDATE favourites SET value = ?, updated_at = ? WHERE id = ?").run(value, Date.now(), existing.id);
  } else {
    db.prepare("INSERT INTO favourites (id, category, label, value) VALUES (?, ?, ?, ?)").run(id, category, label, value);
  }
  res.json({ ok: true });
});

app.delete("/favourites/:id", (req, res) => {
  db.prepare("DELETE FROM favourites WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════
// CONSTELLATION ROUTES
// ═══════════════════════════════════════════════

const parseConstNode = (n) => ({
  ...n,
  messages: JSON.parse(n.messages || "[]"),
  history: JSON.parse(n.history || "[]"),
});

app.get("/constellation", (req, res) => {
  const nodes = db.prepare("SELECT * FROM constellation_nodes ORDER BY updated_at DESC").all();
  res.json(nodes.map(parseConstNode));
});

app.post("/constellation", (req, res) => {
  const { id, question, topic, source } = req.body;
  if (!question?.trim()) return res.status(400).json({ error: "question required" });
  db.prepare("INSERT INTO constellation_nodes (id, question, topic, source) VALUES (?, ?, ?, ?)")
    .run(id, question.trim(), topic || null, source || "seed");
  res.json({ ok: true });
});

app.patch("/constellation/:id", (req, res) => {
  const allowed = ["messages", "question", "topic"];
  const keys = Object.keys(req.body).filter(k => allowed.includes(k));
  if (!keys.length) return res.json({ ok: true });
  const fields = keys.map(k => `${k} = ?`).join(", ");
  const values = keys.map(k => {
    const v = req.body[k];
    return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  });
  db.prepare(`UPDATE constellation_nodes SET ${fields}, updated_at = ? WHERE id = ?`).run(...values, Date.now(), req.params.id);
  res.json({ ok: true });
});

// Settling never overwrites: it appends a new version (with the chat that led
// to it) and clears the live chat, so history shows how positions evolved.
app.post("/constellation/:id/settle", (req, res) => {
  const { position, certainty } = req.body;
  if (!position?.trim()) return res.status(400).json({ error: "position required" });
  if (!CERTAINTY_STATES.includes(certainty)) return res.status(400).json({ error: `certainty must be one of: ${CERTAINTY_STATES.join(", ")}` });
  const node = db.prepare("SELECT * FROM constellation_nodes WHERE id = ?").get(req.params.id);
  if (!node) return res.status(404).json({ error: "not found" });
  const history = JSON.parse(node.history || "[]");
  history.push({ position: position.trim(), certainty, saved_at: Date.now(), transcript: JSON.parse(node.messages || "[]") });
  db.prepare("UPDATE constellation_nodes SET history = ?, messages = '[]', updated_at = ? WHERE id = ?")
    .run(JSON.stringify(history), Date.now(), req.params.id);
  res.json({ node: parseConstNode(db.prepare("SELECT * FROM constellation_nodes WHERE id = ?").get(req.params.id)) });
});

app.delete("/constellation/:id", (req, res) => {
  db.prepare("DELETE FROM constellation_nodes WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// Generate the next question: a blend of the seed bank (personalized, never
// verbatim) and emergent gaps/tensions found in rabbit holes and thoughts.
app.post("/constellation/question", async (req, res) => {
  const { searchQuery, provider } = req.body;
  const nodes = db.prepare("SELECT question, topic FROM constellation_nodes").all();
  const covered = new Set(nodes.map(n => n.topic).filter(Boolean));
  const uncovered = CONSTELLATION_TOPICS.filter(t => !covered.has(t.id));
  const pool = (uncovered.length ? uncovered : CONSTELLATION_TOPICS)
    .slice().sort(() => Math.random() - 0.5).slice(0, 8);
  const holes = db.prepare("SELECT title, description FROM rabbit_holes WHERE archived = 0 ORDER BY created_at DESC LIMIT 12").all();
  const recentThoughts = db.prepare("SELECT title, content FROM thoughts ORDER BY created_at DESC LIMIT 15").all();
  const positions = db.prepare("SELECT question, history FROM constellation_nodes ORDER BY updated_at DESC LIMIT 20").all()
    .map(n => { const h = JSON.parse(n.history || "[]"); const last = h[h.length - 1]; return last ? `${n.question} → ${last.position}` : null; })
    .filter(Boolean);

  const system = `You generate ONE question for someone's "Constellation" — their personal database of what they actually believe about significant, contested topics (ethics, politics, culture, philosophy). The question must invite a real stance, be specific enough to argue about, and be phrased personally to THIS person based on what they've explored and already believe — never generic survey wording. Never repeat or trivially rephrase a question they already have. Return STRICT JSON only: {"question": "...", "topic": "short-kebab-case-topic", "source": "seed" | "emergent"}. Use "emergent" when the question grows out of their own explorations or a tension in their stated positions; otherwise "seed". No markdown fences, no preamble.`;

  const lines = [];
  if (searchQuery?.trim()) {
    lines.push(`Give me a question specifically about: ${searchQuery.trim()}`);
  } else {
    lines.push(`Candidate seed topics (pick ONE to personalize, or go emergent instead):\n${pool.map(t => `- [${t.id}] ${t.seed}`).join("\n")}`);
  }
  if (positions.length) lines.push(`Positions I already hold:\n${positions.slice(0, 15).map(p => `- ${p.slice(0, 200)}`).join("\n")}`);
  if (nodes.length) lines.push(`Questions I already have (do not repeat):\n${nodes.slice(-40).map(n => `- ${n.question}`).join("\n")}`);
  if (holes.length) lines.push(`Rabbit holes I've explored:\n${holes.map(h => `- ${h.title}${h.description ? `: ${String(h.description).slice(0, 120)}` : ""}`).join("\n")}`);
  if (recentThoughts.length) lines.push(`Recent thoughts:\n${recentThoughts.map(t => `- ${(t.title || t.content || "").slice(0, 140)}`).join("\n")}`);
  lines.push(searchQuery?.trim()
    ? "Personalize it to my existing beliefs and explorations where possible."
    : "Weight toward what I've recently explored or tensions in my positions, not pure randomness.");

  // ponytail: weaker free models (via OpenRouter) sometimes ignore "STRICT
  // JSON only" and dump raw reasoning as content instead — that's a parse
  // failure, not an auth/network one, and usually succeeds on a second try.
  // Claude follows the instruction reliably and won't need the retry.
  const ATTEMPTS = 3;
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const result = await callAI({ provider, messages: [{ role: "user", content: lines.join("\n\n") }], system, maxTokens: 250, model: SONNET_MODEL });
      const parsed = parseJsonObject(result.text);
      if (!parsed.question?.trim()) throw new Error("No question in AI response.");
      return res.json({
        question: parsed.question.trim(),
        topic: parsed.topic || (searchQuery?.trim() ? searchQuery.trim().toLowerCase().replace(/\s+/g, "-") : null),
        source: parsed.source === "emergent" ? "emergent" : (searchQuery?.trim() ? "search" : "seed"),
        fallbackUsed: result.fallbackUsed,
        fallbackMessage: result.fallbackMessage,
      });
    } catch (e) {
      lastError = e;
      if (!/wasn't JSON|No question in AI response/.test(e.message) || attempt === ATTEMPTS) break;
    }
  }
  console.error("Route error:", lastError);
  res.status(500).json({ error: lastError.message });
});

app.post("/constellation/:id/chat", async (req, res) => {
  const { messages, provider } = req.body;
  const node = db.prepare("SELECT * FROM constellation_nodes WHERE id = ?").get(req.params.id);
  if (!node) return res.status(404).json({ error: "not found" });
  const history = JSON.parse(node.history || "[]");
  const last = history[history.length - 1];
  const system = `You are a sharp, honest thinking partner challenging someone to work out what they really believe about: "${node.question}". They state their view; you push back — surface the strongest counterarguments, steelman the other side, probe edge cases and tensions with follow-up questions. Never flatter, never lecture. 2-4 punchy sentences per reply.${last ? `\n\nThey previously settled on this position (certainty: ${last.certainty}): "${last.position}". Reference it — ask whether it still holds and what's changed.` : ""}\n\nWhen their view seems stable under pressure, invite them to write their final position in their own words and pick a certainty level (uncertain / leaning / confident / settled).`;
  await streamAI(res, { provider, messages, system, maxTokens: 1000, model: HAIKU_MODEL });
});

// ═══════════════════════════════════════════════
// RABBIT HOLE ROUTES
// ═══════════════════════════════════════════════

// Folder-scoped AI search chat. Stateless: the corpus is rebuilt from SQLite
// on every call and history comes from the client — nothing is persisted.
// Citation contract ([entry:...|node:...] wrapping, [[cite:...]] output) is
// documented in folderSearch.cjs.
app.post("/api/folders/:folderTag/search", async (req, res) => {
  const { query, history } = req.body || {};
  if (!query?.trim()) return res.status(400).json({ error: "query is required" });

  const corpus = buildFolderSearchCorpus(db, req.params.folderTag);
  if (!corpus) return res.status(404).json({ error: "No rabbit holes in this folder." });

  const system = `You are a search assistant for one folder of the user's research notes ("rabbit holes"). Answer ONLY from the corpus below — never present outside knowledge as fact. If the corpus doesn't contain the answer, say so plainly.

The corpus contains citable entries wrapped in [entry:{entry_id}|node:{node_id}] ... [/entry] tags. When you reference something specific the user said or captured, wrap that claim with [[cite:{entry_id}]], using an entry_id copied verbatim from an entry tag in the corpus. Never invent an entry or node id, and never cite an id that does not appear in the corpus. "Key findings" and "Parked questions" lines are background context only and cannot be cited.

CORPUS:

${corpus}`;

  await streamAI(res, {
    provider: "claude",
    messages: [...toChatMessages(history || []), { role: "user", content: query.trim() }],
    system,
    maxTokens: 8000,
    model: FOLDER_SEARCH_MODEL,
  });
});

app.get("/rabbit-holes", (req, res) => {
  const { folder_id } = req.query;
  let holes;
  if (folder_id === "inbox") {
    holes = db.prepare("SELECT * FROM rabbit_holes WHERE folder_id IS NULL ORDER BY created_at DESC").all();
  } else if (folder_id) {
    holes = db.prepare("SELECT * FROM rabbit_holes WHERE folder_id = ? ORDER BY created_at DESC").all(folder_id);
  } else {
    holes = db.prepare("SELECT * FROM rabbit_holes ORDER BY created_at DESC").all();
  }
  res.json(holes.map(h => ({
    ...h,
    messages: JSON.parse(h.messages || "[]"),
    transcripts: JSON.parse(h.transcripts || "[]"),
    notes: JSON.parse(h.notes || "[]"),
  })));
});

const createRabbitHole = (args) => createRabbitHoleRow(db, args);

app.post("/rabbit-holes/save", (req, res) => {
  const { id, folder_id, thought_id, title, description, parent_id, source_question_id } = req.body;
  createRabbitHole({ id, folder_id, thought_id, title, description, parent_id, source_question_id });
  res.json({ ok: true });
});

// Links a thought to a rabbit hole: either an existing one (rabbit_hole_id) or
// a freshly spawned one (newHoleId + title/description), reusing createRabbitHole
// above rather than re-inserting. Only thoughts.rabbit_hole_id is written.
app.post("/thoughts/:id/rabbit-hole", (req, res) => {
  const thought = db.prepare("SELECT * FROM thoughts WHERE id = ?").get(req.params.id);
  if (!thought) return res.status(404).json({ error: "not found" });
  let holeId = req.body.rabbit_hole_id;
  if (!holeId) {
    holeId = req.body.newHoleId;
    if (!holeId) return res.status(400).json({ error: "rabbit_hole_id or newHoleId required" });
    createRabbitHole({
      id: holeId,
      folder_id: thought.folder_id,
      thought_id: thought.id,
      title: req.body.title || thought.title || "Untitled",
      description: req.body.description,
      parent_id: thought.rabbit_hole_id || null,
      source_question_id: thought.id,
    });
  }
  db.prepare("UPDATE thoughts SET rabbit_hole_id = ? WHERE id = ?").run(holeId, req.params.id);
  res.json({ ok: true, rabbit_hole_id: holeId });
});

app.patch("/rabbit-holes/:id", (req, res) => {
  const updates = req.body;
  const allowed = ["folder_id", "messages", "transcripts", "findings", "archived", "notes"];
  const keys = Object.keys(updates).filter(k => allowed.includes(k));
  if (!keys.length) return res.json({ ok: true });
  const fields = keys.map(k => `${k} = ?`).join(", ");
  const values = keys.map(k => {
    const v = updates[k];
    if (v === null || typeof v !== "object") return v;
    return JSON.stringify(v);
  });
  db.prepare(`UPDATE rabbit_holes SET ${fields} WHERE id = ?`).run(...values, req.params.id);
  res.json({ ok: true });
});

const analyseRabbitHoleTranscript = async ({ transcript, title, hole, existingThoughts, existingTranscripts, provider }) => {
  const thoughtContext = (existingThoughts || [])
    .slice(0, 25)
    .map((t, i) => `${i + 1}. Thought: ${t.title || t.content || t.source || "Untitled"}${t.content ? ` — ${String(t.content).slice(0, 220)}` : ""}`)
    .join("\n");
  const transcriptContext = (existingTranscripts || [])
    .slice(0, 12)
    .map((t, i) => `${i + 1}. Transcript: ${t.title || "Untitled"} — ${t.summary || String(t.content || "").slice(0, 220)}`)
    .join("\n");

  const finalSystem = `You analyse transcripts inside a specific rabbit hole. Return STRICT JSON only:
{
  "title": "3-7 word map node title",
  "briefDescription": "one concise sentence describing the key findings",
  "summary": "2-3 sentence synthesis",
  "keyFindings": ["specific finding"],
  "keyClaims": ["specific claim"],
  "connections": ["connection referencing relevant existing thoughts or transcripts by title/content if genuinely relevant"]
}
No markdown fences. No preamble. Keep the title short and specific. The briefDescription should be readable as the node subtitle. Connections should reference BOTH other thoughts and other transcripts in this rabbit hole when genuinely relevant.`;

  const parseResult = (raw) => {
    try {
      const parsed = parseJsonObject(raw);
      const fallbackTitle = title?.trim() || "Session wrap-up";
      const parsedTitle = typeof parsed.title === "string" ? parsed.title.trim() : "";
      const briefDescription = parsed.briefDescription || parsed.description || parsed.summary || raw;
      const keyFindings = Array.isArray(parsed.keyFindings)
        ? parsed.keyFindings
        : (Array.isArray(parsed.keyClaims) ? parsed.keyClaims : []);
      return {
        title: parsedTitle || fallbackTitle,
        briefDescription,
        summary: parsed.summary || briefDescription,
        keyFindings,
        keyClaims: Array.isArray(parsed.keyClaims) ? parsed.keyClaims : keyFindings,
        connections: Array.isArray(parsed.connections) ? parsed.connections : [],
      };
    } catch {
      return {
        title: title?.trim() || "Session wrap-up",
        briefDescription: raw,
        summary: raw,
        keyFindings: [],
        keyClaims: [],
        connections: [],
      };
    }
  };

  const splitTranscript = (text) => {
    const midpoint = Math.floor(text.length / 2);
    const before = text.lastIndexOf("\n\n", midpoint);
    const after = text.indexOf("\n\n", midpoint);
    const splitAt = before > text.length * 0.35 ? before : (after > -1 ? after : midpoint);
    return [text.slice(0, splitAt), text.slice(splitAt)];
  };

  const context = `Rabbit hole: ${hole.title}\n${hole.description || ""}\n\nExisting thoughts:\n${thoughtContext || "(none)"}\n\nOther transcripts in this rabbit hole:\n${transcriptContext || "(none)"}`;

  let raw;
  let fallbackUsed = false;
  let fallbackMessage;
  if (transcript.length > 15000) {
    const [first, second] = splitTranscript(transcript);
    const partialSystem = "Summarise this half of a rabbit-hole transcript for later synthesis. Capture main claims, evidence, tensions, and notable details. Return concise prose, not JSON.";
    const firstSummary = await callAI({ provider, messages: [{ role: "user", content: first }], system: partialSystem, maxTokens: 600, model: SONNET_MODEL });
    const secondSummary = await callAI({ provider, messages: [{ role: "user", content: second }], system: partialSystem, maxTokens: 600, model: SONNET_MODEL });
    const final = await callAI({
      provider,
      messages: [{ role: "user", content: `${context}\n\nTranscript title: ${title}\n\nPartial summary A:\n${firstSummary.text}\n\nPartial summary B:\n${secondSummary.text}` }],
      system: finalSystem,
      maxTokens: 1200,
      model: SONNET_MODEL
    });
    raw = final.text;
    fallbackUsed = firstSummary.fallbackUsed || secondSummary.fallbackUsed || final.fallbackUsed;
    fallbackMessage = firstSummary.fallbackMessage || secondSummary.fallbackMessage || final.fallbackMessage;
  } else {
    const result = await callAI({
      provider,
      messages: [{ role: "user", content: `${context}\n\nTranscript title: ${title}\n\nTranscript:\n${transcript}` }],
      system: finalSystem,
      maxTokens: 1200,
      model: SONNET_MODEL
    });
    raw = result.text;
    fallbackUsed = result.fallbackUsed;
    fallbackMessage = result.fallbackMessage;
  }
  return { ...parseResult(raw), fallbackUsed, fallbackMessage };
};

app.post("/rabbit-holes/:id/transcripts", async (req, res) => {
  const { id, title, content, provider } = req.body;
  const hole = db.prepare("SELECT * FROM rabbit_holes WHERE id = ?").get(req.params.id);
  if (!hole) return res.status(404).json({ error: "Rabbit hole not found." });
  if (!content?.trim()) return res.status(400).json({ error: "Transcript is empty." });

  const transcripts = JSON.parse(hole.transcripts || "[]");
  const transcript = {
    id: id || `tr-${Date.now()}`,
    title: title?.trim() || content.trim().split(/\s+/).slice(0, 8).join(" ") + "…",
    content: content.trim(),
    briefDescription: "",
    summary: "",
    keyFindings: [],
    keyClaims: [],
    connections: [],
    createdAt: Date.now(),
    processing: true,
    processingError: false,
  };
  const pending = [...transcripts, transcript];
  db.prepare("UPDATE rabbit_holes SET transcripts = ? WHERE id = ?").run(JSON.stringify(pending), req.params.id);

  try {
    const existingThoughts = db.prepare("SELECT title, content, source, type FROM thoughts ORDER BY created_at DESC LIMIT 40").all();
    const result = await analyseRabbitHoleTranscript({
      transcript: transcript.content,
      title: transcript.title,
      hole,
      existingThoughts,
      existingTranscripts: transcripts,
      provider,
    });
    const { fallbackUsed, fallbackMessage, ...analysis } = result;
    const analysed = { ...transcript, ...analysis, processing: false, processingError: false };
    const finalTranscripts = pending.map(t => t.id === analysed.id ? analysed : t);
    db.prepare("UPDATE rabbit_holes SET transcripts = ? WHERE id = ?").run(JSON.stringify(finalTranscripts), req.params.id);
    res.json({ transcript: analysed, transcripts: finalTranscripts, fallbackUsed, fallbackMessage });
  } catch (e) {
    console.error("Route error:", e);
    const failed = { ...transcript, processing: false, processingError: true };
    const finalTranscripts = pending.map(t => t.id === failed.id ? failed : t);
    db.prepare("UPDATE rabbit_holes SET transcripts = ? WHERE id = ?").run(JSON.stringify(finalTranscripts), req.params.id);
    res.status(500).json({ error: e.message, transcript: failed, transcripts: finalTranscripts });
  }
});

app.delete("/rabbit-holes/:id", (req, res) => {
  db.prepare("DELETE FROM journal_entry_rabbit_holes WHERE rabbit_hole_id = ?").run(req.params.id);
  db.prepare("DELETE FROM rabbit_holes WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════
// SHELF ROUTES
// ═══════════════════════════════════════════════

const parseShelf = (row) => ({ ...row, tags: JSON.parse(row.tags || "[]") });

app.get("/shelf", (req, res) => {
  const { folder_id } = req.query;
  let rows;
  if (folder_id === "inbox") {
    rows = db.prepare("SELECT * FROM shelf WHERE folder_id IS NULL ORDER BY created_at DESC").all();
  } else if (folder_id) {
    rows = db.prepare("SELECT * FROM shelf WHERE folder_id = ? ORDER BY created_at DESC").all(folder_id);
  } else {
    rows = db.prepare("SELECT * FROM shelf ORDER BY created_at DESC").all();
  }
  res.json(rows.map(parseShelf));
});

app.get("/shelf/random", (req, res) => {
  const row = db.prepare("SELECT * FROM shelf WHERE status = 'unexplored' ORDER BY RANDOM() LIMIT 1").get();
  res.json(row ? parseShelf(row) : null);
});

app.post("/shelf", (req, res) => {
  const { id, folder_id, title, note, source_url, status, tags } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: "title required" });
  const now = Date.now();
  db.prepare("INSERT INTO shelf (id, folder_id, title, note, source_url, status, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, folder_id || null, title.trim(), note || null, source_url || null, status || "unexplored", JSON.stringify(tags || []), now, now);
  res.json({ ok: true });
});

app.put("/shelf/:id", (req, res) => {
  const { folder_id, title, note, source_url, status, tags } = req.body;
  db.prepare("UPDATE shelf SET folder_id=?, title=?, note=?, source_url=?, status=?, tags=?, updated_at=? WHERE id=?")
    .run(folder_id || null, title, note || null, source_url || null, status, JSON.stringify(tags || []), Date.now(), req.params.id);
  res.json({ ok: true });
});

app.delete("/shelf/:id", (req, res) => {
  db.prepare("DELETE FROM shelf WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

app.post("/shelf/:id/promote", (req, res) => {
  const { newHoleId } = req.body;
  const item = db.prepare("SELECT * FROM shelf WHERE id = ?").get(req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  // Shelf items have no parent rabbit hole, so parent_id stays null and
  // folder_id falls back to the shelf item's own folder (existing default).
  createRabbitHole({
    id: newHoleId,
    folder_id: item.folder_id,
    title: item.title,
    description: item.note,
    source_question_id: item.id,
  });
  db.prepare("UPDATE shelf SET linked_rabbit_hole_id=?, updated_at=? WHERE id=?").run(newHoleId, Date.now(), req.params.id);
  res.json({ ok: true, holeId: newHoleId });
});

// ═══════════════════════════════════════════════
// JOURNAL ROUTES
// ═══════════════════════════════════════════════

const hashContent = (s) => crypto.createHash("sha1").update(s || "").digest("hex");
const stripHtml = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

// Parses #hashtags out of an entry's content and replaces the stored tag set
// for that entry. Called on every write that touches content.
const syncJournalTags = (entry) => {
  const matches = stripHtml(entry.content).match(/#(\w+)/g) || [];
  const tags = [...new Set(matches.map((t) => t.slice(1).toLowerCase()))];
  db.prepare("DELETE FROM journal_tags WHERE entry_id = ?").run(entry.id);
  const insert = db.prepare("INSERT INTO journal_tags (id, entry_id, tag) VALUES (?, ?, ?)");
  for (const tag of tags) insert.run(crypto.randomUUID(), entry.id, tag);
};

// Pure predicate so the hash-gate is testable without spinning up the timer/AI call.
const needsSummary = (row) => Boolean(stripHtml(row.content)) && hashContent(row.content) !== row.summary_hash;

const JOURNAL_SUMMARY_SYSTEM = `You summarize one person's private journal entry in 1-2 sentences for a table of contents. Ground every word in what they actually wrote — name the specific topics, events, or questions in the entry. No flattery, no hedging into vagueness, no filler like "the author reflects on". Write in third person present tense.`;

// Runs inline on save/update (no frontend exists yet to debounce against);
// gated by summary_hash so a no-op update never re-calls the model.
const maybeGenerateJournalSummary = async (row) => {
  if (!needsSummary(row)) return row;
  try {
    const result = await callAI({
      system: JOURNAL_SUMMARY_SYSTEM,
      messages: [{ role: "user", content: stripHtml(row.content) }],
      maxTokens: 150,
      model: HAIKU_MODEL,
    });
    const summary = result.text.trim();
    const summary_hash = hashContent(row.content);
    db.prepare("UPDATE journal_entries SET summary = ?, summary_hash = ? WHERE id = ?").run(summary, summary_hash, row.id);
    return { ...row, summary, summary_hash };
  } catch (err) {
    console.error("journal summary generation failed", err);
    return row;
  }
};

app.get("/journal/entries", (req, res) => {
  const { month } = req.query;
  const rows = month
    ? db.prepare("SELECT * FROM journal_entries WHERE date LIKE ? ORDER BY date DESC").all(`${month}%`)
    : db.prepare("SELECT * FROM journal_entries ORDER BY date DESC").all();
  const tagsByEntry = {};
  db.prepare("SELECT entry_id, tag FROM journal_tags").all().forEach(({ entry_id, tag }) => {
    (tagsByEntry[entry_id] ||= []).push(tag);
  });
  rows.forEach((row) => { row.tags = tagsByEntry[row.id] || []; });
  res.json(rows);
});

app.get("/journal/entries/:date", (req, res) => {
  const row = db.prepare("SELECT * FROM journal_entries WHERE date = ?").get(req.params.date);
  if (!row) return res.status(404).json({ error: "not found" });
  row.tags = db.prepare("SELECT tag FROM journal_tags WHERE entry_id = ?").all(row.id).map(r => r.tag);
  res.json(row);
});

app.get("/journal/tags", (req, res) => {
  const tags = db.prepare("SELECT DISTINCT tag FROM journal_tags ORDER BY tag").all().map(r => r.tag);
  res.json(tags);
});

app.post("/journal/entries/:date", async (req, res) => {
  const { title, content } = req.body;
  const { date } = req.params;
  let row = db.prepare("SELECT * FROM journal_entries WHERE date = ?").get(date);
  if (row) {
    db.prepare("UPDATE journal_entries SET title = COALESCE(?, title), content = COALESCE(?, content), updated_at = ? WHERE id = ?")
      .run(title ?? null, content ?? null, Date.now(), row.id);
    row = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(row.id);
  } else {
    const id = crypto.randomUUID();
    db.prepare("INSERT INTO journal_entries (id, date, title, content) VALUES (?, ?, ?, ?)").run(id, date, title || null, content || null);
    row = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(id);
  }
  if (content !== undefined) syncJournalTags(row);
  row = await maybeGenerateJournalSummary(row);
  row.tags = db.prepare("SELECT tag FROM journal_tags WHERE entry_id = ?").all(row.id).map(r => r.tag);
  res.json(row);
});

app.patch("/journal/entries/:date", async (req, res) => {
  const { title, content } = req.body;
  let row = db.prepare("SELECT * FROM journal_entries WHERE date = ?").get(req.params.date);
  if (!row) return res.status(404).json({ error: "not found" });
  db.prepare("UPDATE journal_entries SET title = COALESCE(?, title), content = COALESCE(?, content), updated_at = ? WHERE id = ?")
    .run(title ?? null, content ?? null, Date.now(), row.id);
  row = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(row.id);
  if (content !== undefined) syncJournalTags(row);
  row = await maybeGenerateJournalSummary(row);
  row.tags = db.prepare("SELECT tag FROM journal_tags WHERE entry_id = ?").all(row.id).map(r => r.tag);
  res.json(row);
});

app.post("/journal/entries/:date/rabbit-holes", (req, res) => {
  const { rabbit_hole_id, anchor_text } = req.body;
  if (!rabbit_hole_id) return res.status(400).json({ error: "rabbit_hole_id required" });
  const entry = db.prepare("SELECT id FROM journal_entries WHERE date = ?").get(req.params.date);
  if (!entry) return res.status(404).json({ error: "not found" });
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO journal_entry_rabbit_holes (id, journal_entry_id, rabbit_hole_id, anchor_text) VALUES (?, ?, ?, ?)")
    .run(id, entry.id, rabbit_hole_id, anchor_text || null);
  res.json({ ok: true, id });
});

app.get("/journal/entries/:date/rabbit-holes", (req, res) => {
  const rows = db.prepare(`
    SELECT rh.id, rh.title FROM journal_entry_rabbit_holes jerh
    JOIN journal_entries je ON je.id = jerh.journal_entry_id
    JOIN rabbit_holes rh ON rh.id = jerh.rabbit_hole_id
    WHERE je.date = ?
    ORDER BY jerh.created_at DESC
  `).all(req.params.date);
  res.json(rows);
});

// Backlink for the Rabbit Hole view: which journal entry (if any) spawned this
// hole. A hole could in principle be linked from more than one entry; most
// recent link wins since that's the one a "spawned from" backlink means.
app.get("/rabbit-holes/:id/journal-link", (req, res) => {
  const link = db.prepare(`
    SELECT je.date FROM journal_entry_rabbit_holes jerh
    JOIN journal_entries je ON je.id = jerh.journal_entry_id
    WHERE jerh.rabbit_hole_id = ?
    ORDER BY jerh.created_at DESC LIMIT 1
  `).get(req.params.id);
  res.json({ date: link?.date || null });
});

// Serve the built frontend (npm run build -> dist/) so this one process
// covers both API and static assets. express.static already serves
// dist/index.html for "/" — no SPA catch-all needed, there's no client router.
app.use(express.static(path.join(__dirname, "dist")));

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🪨 Burrow server running on http://localhost:${PORT}`);
});

server.on('error', (err) => console.error('Server error:', err));
process.on('uncaughtException', (err) => console.error('Uncaught:', err));
process.on('unhandledRejection', (err) => console.error('Unhandled:', err));
process.stdin.resume();setInterval(() => {}, 1000 * 60 * 60);
