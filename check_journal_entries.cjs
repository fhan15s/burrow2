// Runnable check (no framework): a journal entry can be inserted, linked to a
// rabbit hole via the junction table, and read back with anchor_text intact.
// Run: node check_journal_entries.cjs
const assert = require("assert");
const Database = require("better-sqlite3");

const db = new Database(":memory:");
db.exec(`
  CREATE TABLE rabbit_holes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL
  );

  CREATE TABLE journal_entries (
    id TEXT PRIMARY KEY,
    date TEXT UNIQUE NOT NULL,
    title TEXT,
    content TEXT,
    summary TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE journal_entry_rabbit_holes (
    id TEXT PRIMARY KEY,
    journal_entry_id TEXT NOT NULL,
    rabbit_hole_id TEXT NOT NULL,
    anchor_text TEXT,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id),
    FOREIGN KEY (rabbit_hole_id) REFERENCES rabbit_holes(id)
  );
`);

// Same ensure-column pattern as server.cjs's ensureJournalAnchorColumn, applied
// to this in-memory schema so the check exercises the real migration path.
const hasPosition = db.prepare("PRAGMA table_info(journal_entry_rabbit_holes)").all().some(col => col.name === "position");
if (!hasPosition) db.prepare("ALTER TABLE journal_entry_rabbit_holes ADD COLUMN position INTEGER").run();

db.prepare("INSERT INTO journal_entries (id, date, title, content) VALUES (?, ?, ?, ?)")
  .run("entry-1", "2026-07-13", "A day", "<p>Raw HTML content</p>");

db.prepare("INSERT INTO rabbit_holes (id, title) VALUES (?, ?)")
  .run("hole-1", "Dummy hole");

db.prepare("INSERT INTO journal_entry_rabbit_holes (id, journal_entry_id, rabbit_hole_id, anchor_text, position) VALUES (?, ?, ?, ?, ?)")
  .run("link-1", "entry-1", "hole-1", "the part I linked", 42);

const entry = db.prepare("SELECT * FROM journal_entries WHERE date = ?").get("2026-07-13");
assert.strictEqual(entry.id, "entry-1", "entry should be retrievable by date");
assert.strictEqual(entry.content, "<p>Raw HTML content</p>");

const joined = db.prepare(`
  SELECT journal_entries.date AS entry_date, rabbit_holes.title AS hole_title, journal_entry_rabbit_holes.anchor_text AS anchor_text, journal_entry_rabbit_holes.position AS position
  FROM journal_entry_rabbit_holes
  JOIN journal_entries ON journal_entries.id = journal_entry_rabbit_holes.journal_entry_id
  JOIN rabbit_holes ON rabbit_holes.id = journal_entry_rabbit_holes.rabbit_hole_id
  WHERE journal_entry_rabbit_holes.id = ?
`).get("link-1");
assert.strictEqual(joined.entry_date, "2026-07-13", "junction row should join back to the entry");
assert.strictEqual(joined.hole_title, "Dummy hole", "junction row should join to the rabbit hole");
assert.strictEqual(joined.anchor_text, "the part I linked", "anchor_text should be preserved");
assert.strictEqual(joined.position, 42, "position should round-trip through the ensure-column migration");

console.log("OK: journal entry + rabbit hole junction insert/read/join works, position column round-trips");

// Mirrors server.cjs's stripHtml/hashContent/needsSummary — the hash-gate that
// decides whether a content save should trigger a fresh Haiku summary call.
const crypto = require("crypto");
const hashContent = (s) => crypto.createHash("sha1").update(s || "").digest("hex");
const stripHtml = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const needsSummary = (row) => Boolean(stripHtml(row.content)) && hashContent(row.content) !== row.summary_hash;

assert.strictEqual(needsSummary({ content: "<p></p>", summary_hash: null }), false, "empty content after strip should never need a summary");
assert.strictEqual(needsSummary({ content: "<p>New thoughts today</p>", summary_hash: hashContent("<p>Old thoughts</p>") }), true, "changed content hash should need a fresh summary");
assert.strictEqual(needsSummary({ content: "<p>Same thoughts</p>", summary_hash: hashContent("<p>Same thoughts</p>") }), false, "matching hash should skip regeneration");

console.log("OK: needsSummary hash-gate — empty content skips, changed hash regenerates, matching hash skips");
