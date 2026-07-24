// Single place a rabbit hole gets created from a parked question/thought
// (in-rabbit-hole "promote", Constellation spawn, Shelf promote, thought
// spawn). When parent_id is given, folder_id is always inherited from that
// parent rabbit hole — the caller's folder_id is ignored in that case, so
// there's one source of truth instead of every caller re-deriving it.
function createRabbitHole(db, { id, folder_id, thought_id, title, description, parent_id, source_question_id }) {
  let resolvedFolderId = folder_id || null;
  if (parent_id) {
    const parent = db.prepare("SELECT folder_id FROM rabbit_holes WHERE id = ?").get(parent_id);
    resolvedFolderId = parent?.folder_id || null;
  }
  db.prepare("INSERT INTO rabbit_holes (id, folder_id, thought_id, title, description, parent_id, source_question_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, resolvedFolderId, thought_id || null, title, description || null, parent_id || null, source_question_id || null);
}

module.exports = { createRabbitHole };
