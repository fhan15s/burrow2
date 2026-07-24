// Runnable check (no framework) against the live server: creates today's
// journal entry, updates it, links a dummy rabbit hole, reads it back, and
// confirms a summary was generated on first save but NOT regenerated on a
// no-op update (summary_hash gate). Requires the server running on :3001
// with ANTHROPIC_API_KEY set (real Haiku call, no mocking).
// Run: node check_journal_routes.cjs
const assert = require("assert");
const Database = require("better-sqlite3");

const API = "http://localhost:3001";
const DB_PATH = process.env.BURROW_DB_PATH || `${require("os").homedir()}/burrow-data.db`;

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

(async () => {
  const date = todayStr();
  const db = new Database(DB_PATH);
  // clean slate so re-running this check doesn't collide with a prior run's row
  const existing = db.prepare("SELECT id FROM journal_entries WHERE date = ?").get(date);
  if (existing) {
    db.prepare("DELETE FROM journal_entry_rabbit_holes WHERE journal_entry_id = ?").run(existing.id);
    db.prepare("DELETE FROM journal_entries WHERE id = ?").run(existing.id);
  }

  // create
  let res = await fetch(`${API}/journal/entries/${date}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "Spent the morning debugging a flaky test, then went for a long walk to clear my head." }),
  });
  let entry = await res.json();
  assert.strictEqual(res.status, 200);
  assert.ok(entry.id, "entry should have an id");
  assert.ok(entry.summary, "summary should be generated on first save");
  const firstSummary = entry.summary;
  const firstHash = entry.summary_hash;
  console.log("✓ created entry with summary:", firstSummary);

  // update with the SAME content — no-op, summary must not regenerate
  res = await fetch(`${API}/journal/entries/${date}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: entry.content }),
  });
  entry = await res.json();
  assert.strictEqual(entry.summary, firstSummary, "no-op update must not regenerate summary");
  assert.strictEqual(entry.summary_hash, firstHash);
  console.log("✓ no-op update did not regenerate summary");

  // update with DIFFERENT content — summary must regenerate
  res = await fetch(`${API}/journal/entries/${date}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "Actually, the bug turned out to be a race condition in the retry logic." }),
  });
  entry = await res.json();
  assert.ok(entry.summary, "summary should exist after real content change");
  assert.notStrictEqual(entry.summary_hash, firstHash, "changed content must produce a new summary_hash");
  console.log("✓ changed content regenerated summary:", entry.summary);

  // link a dummy rabbit hole
  const holeId = require("crypto").randomUUID();
  db.prepare("INSERT INTO rabbit_holes (id, folder_id, title) VALUES (?, NULL, ?)").run(holeId, "check-journal-routes dummy");
  res = await fetch(`${API}/journal/entries/${date}/rabbit-holes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rabbit_hole_id: holeId, anchor_text: "race condition" }),
  });
  const link = await res.json();
  assert.strictEqual(res.status, 200);
  assert.ok(link.id, "junction row should have an id");
  console.log("✓ linked rabbit hole");

  // read back and confirm everything persisted
  res = await fetch(`${API}/journal/entries/${date}`);
  const readBack = await res.json();
  assert.strictEqual(readBack.id, entry.id);
  assert.strictEqual(readBack.summary, entry.summary);
  const links = db.prepare("SELECT * FROM journal_entry_rabbit_holes WHERE journal_entry_id = ?").all(entry.id);
  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].rabbit_hole_id, holeId);
  assert.strictEqual(links[0].anchor_text, "race condition");
  console.log("✓ read back entry with rabbit hole link intact");

  // month filter
  res = await fetch(`${API}/journal/entries?month=${date.slice(0, 7)}`);
  const monthRows = await res.json();
  assert.ok(monthRows.some(r => r.id === entry.id), "month filter should include today's entry");
  console.log("✓ month filter returns today's entry");

  // cleanup
  db.prepare("DELETE FROM journal_entry_rabbit_holes WHERE journal_entry_id = ?").run(entry.id);
  db.prepare("DELETE FROM journal_entries WHERE id = ?").run(entry.id);
  db.prepare("DELETE FROM rabbit_holes WHERE id = ?").run(holeId);

  console.log("\nAll journal route checks passed.");
})().catch(err => {
  console.error("FAILED:", err);
  process.exit(1);
});
