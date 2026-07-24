// Self-check for the folder search corpus builder (folderSearch.cjs):
// folder scoping, child pickup via parent_id, entry tag shape, node ids
// matching the map's hole ids, and findings staying unwrapped.
// Run with: node folder-search-check.cjs   (no server needed)
const assert = require("assert");
const Database = require("better-sqlite3");
const { buildFolderSearchCorpus } = require("./folderSearch.cjs");

const db = new Database(":memory:");
db.exec(`CREATE TABLE rabbit_holes (
  id TEXT PRIMARY KEY, folder_id TEXT, title TEXT, description TEXT,
  messages TEXT DEFAULT '[]', transcripts TEXT DEFAULT '[]', notes TEXT DEFAULT '[]',
  findings TEXT, archived INTEGER DEFAULT 0, parent_id TEXT
)`);

const insert = db.prepare("INSERT INTO rabbit_holes (id, folder_id, title, description, messages, transcripts, notes, findings, archived, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
insert.run("hole-a", "f1", "Hole A", "About bats",
  JSON.stringify([{ role: "user", content: "I think bats navigate by sound", ts: 1 }, { role: "assistant", content: "Echolocation, yes", ts: 2 }]),
  JSON.stringify([{ id: "tr-1", title: "Bat session", content: "Long transcript text", keyFindings: ["Bats use echolocation"] }]),
  JSON.stringify([{ id: "q1", text: "Do all bats echolocate?", done: false }]),
  "Overall finding: sound-based navigation", 0, null);
// Child of A, stray folder_id (parent re-foldered after spawn) — must be picked up via parent_id.
insert.run("hole-b", null, "Hole B", null, JSON.stringify([{ role: "user", content: "child entry text" }]), "[]", "[]", null, 0, "hole-a");
// Grandchild — transitive pickup.
insert.run("hole-c", null, "Hole C", null, "[]", "[]", "[]", null, 0, "hole-b");
// Other folder and archived-in-folder — both excluded.
insert.run("hole-x", "f2", "Hole X", null, JSON.stringify([{ role: "user", content: "unrelated" }]), "[]", "[]", null, 0, null);
insert.run("hole-z", "f1", "Hole Z", null, "[]", "[]", "[]", null, 1, null);

const corpus = buildFolderSearchCorpus(db, "f1");

// Scoping
assert(corpus.includes("Hole A") && corpus.includes("Hole B") && corpus.includes("Hole C"), "folder holes + descendants included");
assert(!corpus.includes("Hole X"), "other folders excluded");
assert(!corpus.includes("Hole Z"), "archived holes excluded");

// Entry tags: transcript by its own id, message by derived id, node = raw hole id (map orb key)
assert(corpus.includes("[entry:tr-1|node:hole-a]"), "transcript entry tag");
assert(corpus.includes("[entry:hole-a:m0|node:hole-a]"), "message entry tag with derived id");
assert(corpus.includes("[entry:hole-b:m0|node:hole-b]"), "child hole entries tagged with child node id");
assert(corpus.includes("Assistant: Echolocation, yes"), "assistant messages included with role label");
assert.equal((corpus.match(/\[entry:/g) || []).length, (corpus.match(/\[\/entry\]/g) || []).length, "entry tags balanced");

// Findings + parked questions present but never inside entry tags
assert(corpus.includes("Overall finding: sound-based navigation"), "hole findings included");
assert(corpus.includes("Bats use echolocation"), "transcript keyFindings included");
assert(corpus.includes("Do all bats echolocate?"), "parked questions included");
for (const block of corpus.split("[entry:").slice(1)) {
  const inside = block.split("[/entry]")[0];
  assert(!inside.includes("Key findings"), "findings stay outside entry tags");
}

assert.equal(buildFolderSearchCorpus(db, "empty-folder"), "", "empty folder yields empty corpus");

console.log("folder-search-check: all assertions passed");
