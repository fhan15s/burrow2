// Self-check for Constellation: migration invariants + settle/version logic.
// Run with the server up: node constellation-check.cjs
const assert = require("assert");
const API = "http://localhost:3001";

const j = (r) => r.json();

(async () => {
  // Migration invariants
  const nodes = await fetch(`${API}/constellation`).then(j);
  assert(Array.isArray(nodes) && nodes.length > 0, "constellation is empty");
  for (const n of nodes) {
    assert(n.question?.trim(), `node ${n.id} has no question`);
    assert(Array.isArray(n.history), `node ${n.id} history not an array`);
    for (const v of n.history) {
      assert(v.position?.trim(), `node ${n.id} has empty position version`);
      assert(["uncertain", "leaning", "confident", "settled"].includes(v.certainty), `node ${n.id} bad certainty ${v.certainty}`);
      assert(typeof v.saved_at === "number", `node ${n.id} version missing saved_at`);
    }
  }
  const canonNodes = nodes.filter(n => n.source === "canon");
  assert(canonNodes.every(n => n.history[n.history.length - 1].certainty === "settled"), "canon node not settled");

  // Settle appends a version (never overwrites) and clears the live chat
  const id = `check-${Date.now()}`;
  await fetch(`${API}/constellation`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, question: "Self-check question?", topic: "self-check", source: "seed" }) }).then(j);
  await fetch(`${API}/constellation/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) }).then(j);
  const s1 = await fetch(`${API}/constellation/${id}/settle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: "First take", certainty: "uncertain" }) }).then(j);
  assert.equal(s1.node.history.length, 1);
  assert.equal(s1.node.messages.length, 0, "settle should clear live chat");
  assert.equal(s1.node.history[0].transcript.length, 1, "settle should keep the chat in the version");
  const s2 = await fetch(`${API}/constellation/${id}/settle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: "Second take", certainty: "settled" }) }).then(j);
  assert.equal(s2.node.history.length, 2, "re-settle must append, not overwrite");
  assert.equal(s2.node.history[0].position, "First take", "old version must survive");
  const bad = await fetch(`${API}/constellation/${id}/settle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: "x", certainty: "kinda" }) });
  assert.equal(bad.status, 400, "invalid certainty must be rejected");
  await fetch(`${API}/constellation/${id}`, { method: "DELETE" }).then(j);
  assert(!(await fetch(`${API}/constellation`).then(j)).some(n => n.id === id), "delete failed");

  console.log(`✓ constellation-check passed (${nodes.length} nodes)`);
})().catch(e => { console.error("✗", e.message); process.exit(1); });
