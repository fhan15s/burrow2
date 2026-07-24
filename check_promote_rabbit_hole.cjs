// Runnable check (no framework): promoting a parked question inside a rabbit
// hole must produce a new rabbit hole with the right parent_id,
// source_question_id, and folder_id (inherited from the parent).
// Run: node check_promote_rabbit_hole.cjs
const assert = require("assert");
const Database = require("better-sqlite3");
const { createRabbitHole } = require("./rabbitHoles.cjs");

const db = new Database(":memory:");
db.exec(`
  CREATE TABLE rabbit_holes (
    id TEXT PRIMARY KEY,
    folder_id TEXT,
    thought_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    parent_id TEXT,
    source_question_id TEXT
  );
`);

// Create a rabbit hole in a folder.
createRabbitHole(db, { id: "hole-parent", folder_id: "folder-1", title: "Parent hole" });

// Add a question inside it, then promote that question into its own hole.
const parkedQuestionId = "note-1";
createRabbitHole(db, {
  id: "hole-child",
  parent_id: "hole-parent",
  source_question_id: parkedQuestionId,
  title: "Promoted question",
});

const child = db.prepare("SELECT * FROM rabbit_holes WHERE id = ?").get("hole-child");
assert.strictEqual(child.parent_id, "hole-parent", "parent_id should point at the source rabbit hole");
assert.strictEqual(child.source_question_id, parkedQuestionId, "source_question_id should point at the parked question");
assert.strictEqual(child.folder_id, "folder-1", "folder_id should be inherited from the parent rabbit hole");

// Promoting from somewhere with no parent rabbit hole (e.g. the Shelf) leaves
// parent_id null and keeps whatever folder_id the caller already had.
createRabbitHole(db, { id: "hole-from-shelf", folder_id: "folder-2", source_question_id: "shelf-1", title: "From shelf" });
const fromShelf = db.prepare("SELECT * FROM rabbit_holes WHERE id = ?").get("hole-from-shelf");
assert.strictEqual(fromShelf.parent_id, null);
assert.strictEqual(fromShelf.source_question_id, "shelf-1");
assert.strictEqual(fromShelf.folder_id, "folder-2");

console.log("OK: promote-to-rabbit-hole inherits parent_id, source_question_id, folder_id");
