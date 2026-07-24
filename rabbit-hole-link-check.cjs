// Self-check for "Send to Rabbit Hole": linking sets thoughts.rabbit_hole_id,
// re-linking overwrites (not duplicates), and spawning a new hole reuses
// createRabbitHole and sets the link in one round trip.
// Run with the server up: node rabbit-hole-link-check.cjs
const assert = require("assert");
const API = "http://localhost:3001";

const j = (r) => r.json();
const post = (path, body) => fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(j);

(async () => {
  const thoughtId = `check-${Date.now()}`;
  await post("/thoughts", { id: thoughtId, type: "thought", content: "self-check thought" });

  // Link to an existing rabbit hole
  const holeId = `check-hole-${Date.now()}`;
  await post("/rabbit-holes/save", { id: holeId, title: "Self-check hole" });
  const r1 = await post(`/thoughts/${thoughtId}/rabbit-hole`, { rabbit_hole_id: holeId });
  assert.equal(r1.rabbit_hole_id, holeId);
  let thought = await fetch(`${API}/thoughts`).then(j).then(ts => ts.find(t => t.id === thoughtId));
  assert.equal(thought.rabbit_hole_id, holeId, "linking should set rabbit_hole_id");
  assert.equal(thought.content, "self-check thought", "linking must not touch content");

  // Spawn a new rabbit hole from the thought — should overwrite, not duplicate
  const newHoleId = `check-hole2-${Date.now()}`;
  const r2 = await post(`/thoughts/${thoughtId}/rabbit-hole`, { newHoleId, title: "Spawned hole", description: "desc" });
  assert.equal(r2.rabbit_hole_id, newHoleId);
  thought = await fetch(`${API}/thoughts`).then(j).then(ts => ts.find(t => t.id === thoughtId));
  assert.equal(thought.rabbit_hole_id, newHoleId, "re-linking must overwrite rabbit_hole_id");

  const holes = await fetch(`${API}/rabbit-holes`).then(j);
  assert(holes.some(h => h.id === holeId), "original hole must still exist untouched");
  assert(holes.some(h => h.id === newHoleId && h.title === "Spawned hole"), "spawned hole must be created via createRabbitHole");
  assert.equal(holes.filter(h => h.thought_id === thoughtId).length, 1, "spawning must not create duplicate links");

  // Cleanup — delete rabbit holes first: newHoleId.thought_id references thoughtId (FK).
  await fetch(`${API}/rabbit-holes/${holeId}`, { method: "DELETE" }).then(j);
  await fetch(`${API}/rabbit-holes/${newHoleId}`, { method: "DELETE" }).then(j);
  await fetch(`${API}/thoughts/${thoughtId}`, { method: "DELETE" }).then(j);

  console.log("✓ rabbit-hole-link-check passed");
})().catch(e => { console.error("✗", e.message); process.exit(1); });
