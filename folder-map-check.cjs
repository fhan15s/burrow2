// Self-check for the folder orb map graph + layout (src/folderMap.js).
// Pure — no server needed. Run: node folder-map-check.cjs
const assert = require("assert");

(async () => {
  const { buildFolderGraph, layoutGraph } = await import("./src/folderMap.js");

  const holes = [
    { id: "h1", folder_id: "f1", title: "Parent", notes: [{ id: "q1", text: "spawned this", done: true }, { id: "q2", text: "still parked" }], transcripts: [{ id: "tr1", title: "Chat archive", summary: "A summary." }] },
    { id: "h2", folder_id: "f1", title: "Child", parent_id: "h1", source_question_id: "q1" },
    { id: "h3", folder_id: "f1", title: "Orphan child", parent_id: "h1", source_question_id: "gone" },
    { id: "h4", folder_id: "f1", title: "Loner", thought_id: "th2" },
    { id: "hX", folder_id: "f2", title: "Other folder" },
    { id: "hA", folder_id: "f1", title: "Archived", archived: 1 },
  ];
  const thoughts = [
    { id: "th1", rabbit_hole_id: "h2", title: "Captured", summary: "S" },
    { id: "th2", title: "Origin thought", content: "long ".repeat(60) },
    { id: "th3", rabbit_hole_id: "hX", title: "Elsewhere" },
  ];

  const { nodes, edges } = buildFolderGraph("f1", holes, thoughts);
  const ids = new Set(nodes.map(n => n.id));

  // scope: only this folder's live holes + their satellites
  assert(["h1", "h2", "h3", "h4"].every(id => ids.has(id)), "missing folder holes");
  assert(!ids.has("hX") && !ids.has("hA") && !ids.has("t:th3"), "leaked out-of-scope entities");
  // every hole is the same tier — children are holes, not smaller kinds
  assert(nodes.filter(n => n.kind === "hole").length === 4, "hole tier wrong");
  // satellites
  assert(ids.has("q:q1") && ids.has("q:q2") && ids.has("t:tr1") && ids.has("t:th1") && ids.has("t:th2"), "missing satellites");
  const th2 = nodes.find(n => n.id === "t:th2");
  assert(th2.summary.length <= 140 && th2.summary.endsWith("…"), "summary not truncated to one line");

  // Part 1 surface: spawn edge leaves the SPECIFIC question orb…
  assert(edges.some(e => e.kind === "spawn" && e.a === "q:q1" && e.b === "h2"), "spawn edge must come from the source question orb");
  // …and falls back to the parent hole only when that question is gone
  assert(edges.some(e => e.kind === "spawn" && e.a === "h1" && e.b === "h3"), "missing parent fallback edge");
  assert(!edges.some(e => e.a === "h1" && e.b === "h2"), "generic parent→child edge must not exist when the question orb does");

  // layout: deterministic, in-bounds, clustered, unrelated holes separated
  const p1 = layoutGraph(nodes, edges, "f1");
  const p2 = layoutGraph(nodes, edges, "f1");
  assert.deepStrictEqual(p1, p2, "layout must be deterministic per folder");
  for (const id in p1) {
    assert(p1[id].x >= 0.04 && p1[id].x <= 0.96 && p1[id].y >= 0.08 && p1[id].y <= 0.92, `node ${id} out of bounds`);
  }
  const dist = (a, b) => Math.hypot(p1[a].x - p1[b].x, p1[a].y - p1[b].y);
  assert(dist("q:q2", "h1") < dist("q:q2", "h4"), "parked question should cluster near its own hole");
  assert(dist("t:tr1", "h1") < dist("t:tr1", "h4"), "transcript should cluster near its own hole");
  assert(dist("h1", "h4") > 2 * dist("q:q2", "h1"), "unconnected holes should separate into distinct clusters");

  console.log(`✓ folder-map-check passed (${nodes.length} nodes, ${edges.length} edges)`);
})().catch(e => { console.error("✗", e.message); process.exit(1); });
