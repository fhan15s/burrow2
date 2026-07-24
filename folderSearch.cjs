// Corpus builder for folder-scoped AI search chat. Pure: takes db, returns a
// string (or "" when the folder holds nothing) — server.cjs feeds it to the
// system prompt, folder-search-check.cjs asserts on it directly.
//
// Citable entries (transcripts + chat messages) are wrapped in
// [entry:{entry_id}|node:{hole_id}] tags. The node id is the raw
// rabbit_holes.id because that is how buildFolderGraph (src/folderMap.js)
// keys its hole orbs. Transcripts cite by their own tr.id; chat messages have
// no stored id, so they get a derived stable id `{holeId}:m{index}` — the
// chat is append-only, so indexes don't shift.
// Key findings are included as plain background text above the entries, on
// purpose: they're AI syntheses, not something the user said, so not citable.

const messageText = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(p => (typeof p === "string" ? p : p?.text || p?.content || "")).join("");
  return content == null ? "" : String(content);
};

function buildFolderSearchCorpus(db, folderTag) {
  const all = db.prepare("SELECT * FROM rabbit_holes WHERE archived = 0").all();
  const inFolder = new Map(all.filter(h => h.folder_id === folderTag).map(h => [h.id, h]));
  // Children normally inherit folder_id at creation (rabbitHoles.cjs), but a
  // parent can be re-foldered later — walk parent_id until no hole is added
  // so descendants follow their parent into the corpus either way.
  let grew = true;
  while (grew) {
    grew = false;
    for (const h of all) {
      if (!inFolder.has(h.id) && h.parent_id && inFolder.has(h.parent_id)) {
        inFolder.set(h.id, h);
        grew = true;
      }
    }
  }

  const sections = [];
  for (const h of inFolder.values()) {
    const notes = JSON.parse(h.notes || "[]");
    const transcripts = JSON.parse(h.transcripts || "[]");
    const messages = JSON.parse(h.messages || "[]");
    const findings = [
      ...(h.findings ? [String(h.findings)] : []),
      ...transcripts.flatMap(t => t.keyFindings || []),
    ];

    const lines = [`## Rabbit Hole: ${h.title}${h.description ? `\n${h.description}` : ""}`];
    if (findings.length) lines.push(`Key findings (background context — NOT citable):\n${findings.map(f => `- ${f}`).join("\n")}`);
    if (notes.length) lines.push(`Parked questions:\n${notes.map(q => `- ${q.text}${q.done ? " (resolved)" : ""}`).join("\n")}`);
    for (const t of transcripts) {
      const body = String(t.content || t.summary || "").trim();
      if (body) lines.push(`[entry:${t.id}|node:${h.id}]\n${t.title ? `${t.title}\n` : ""}${body}\n[/entry]`);
    }
    messages.forEach((m, i) => {
      const text = messageText(m.content).trim();
      if (text) lines.push(`[entry:${h.id}:m${i}|node:${h.id}]\n${m.role === "assistant" ? "Assistant" : "User"}: ${text}\n[/entry]`);
    });
    sections.push(lines.join("\n\n"));
  }
  return sections.join("\n\n---\n\n");
}

module.exports = { buildFolderSearchCorpus };
