// Folder orb map — pure graph build + force layout. No DOM, no React:
// imported by App.jsx (FolderMap component) and folder-map-check.cjs.

// Orb radii per entity tier (world px). Hierarchy is shown by connection,
// not size: every rabbit hole is the same large tier.
export const ORB_R = { hole: 26, question: 8, thought: 5 };

export const hashSeed = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h || 1; };

// Deterministic PRNG so a folder's layout is stable across visits.
const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const oneLine = (s, max = 140) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
};

// Entities: every rabbit hole in the folder (holes), its parked questions
// (hole.notes), and captured thoughts/transcripts it references
// (hole.transcripts + thoughts.rabbit_hole_id + hole.thought_id origin).
// Spawn edges leave from the specific parked-question orb that was promoted
// (source_question_id); parent hole is only the fallback when that question
// no longer exists on the parent.
export function buildFolderGraph(folderId, rabbitHoles, thoughts) {
  const holes = (rabbitHoles || []).filter(h => h.folder_id === folderId && !h.archived);
  const holeIds = new Set(holes.map(h => h.id));
  const nodes = [], edges = [];
  const nodeSeen = new Set(), edgeSeen = new Set();
  const addNode = (n) => { if (!nodeSeen.has(n.id)) { nodeSeen.add(n.id); nodes.push(n); } };
  const addEdge = (a, b, kind) => {
    const key = `${a}|${b}`;
    if (!edgeSeen.has(key)) { edgeSeen.add(key); edges.push({ a, b, kind }); }
  };
  const addThought = (id, holeId, title, summary) => {
    addNode({ id, kind: "thought", holeId, title: oneLine(title, 80) || "Thought", summary: oneLine(summary) });
    addEdge(holeId, id, "cluster");
  };

  for (const h of holes) {
    addNode({ id: h.id, kind: "hole", title: h.title, summary: oneLine(h.description, 220), data: h });
    for (const q of h.notes || []) {
      addNode({ id: `q:${q.id}`, kind: "question", holeId: h.id, title: oneLine(q.text, 160), done: !!q.done });
      addEdge(h.id, `q:${q.id}`, "cluster");
    }
    for (const tr of h.transcripts || [])
      addThought(`t:${tr.id}`, h.id, tr.title, tr.summary || tr.briefDescription || tr.content);
  }
  for (const t of thoughts || []) {
    if (t.rabbit_hole_id && holeIds.has(t.rabbit_hole_id))
      addThought(`t:${t.id}`, t.rabbit_hole_id, t.title || t.content, t.summary || t.content);
  }
  // Origin thought a hole was spun off from also reads as "referenced".
  const byThoughtId = new Map((thoughts || []).map(t => [t.id, t]));
  for (const h of holes) {
    const t = h.thought_id && byThoughtId.get(h.thought_id);
    if (t) addThought(`t:${t.id}`, h.id, t.title || t.content, t.summary || t.content);
  }
  for (const h of holes) {
    if (!h.parent_id || !holeIds.has(h.parent_id)) continue;
    const qid = `q:${h.source_question_id}`;
    addEdge(h.source_question_id && nodeSeen.has(qid) ? qid : h.parent_id, h.id, "spawn");
  }
  return { nodes, edges };
}

// ponytail: O(n²·ticks) brute-force force sim — a folder holds dozens of orbs,
// not thousands; upgrade path is Barnes-Hut if that ever changes. Runs to
// convergence up front (positions are then static + ambient CSS drift), which
// is why no d3 dependency is warranted. Unconnected components separate
// naturally via pairwise repulsion — nothing is hand-placed.
export function layoutGraph(nodes, edges, seed = 1) {
  const pos = {};
  if (!nodes.length) return pos;
  const rand = mulberry32(hashSeed(seed));
  const W = 1200, H = 760;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const R = nodes.map(n => ORB_R[n.kind] || 8);
  const px = [], py = [];
  // Seed each cluster near its own random anchor so springs start coherent.
  const anchors = new Map();
  for (const n of nodes) if (n.kind === "hole") anchors.set(n.id, [W * (0.15 + rand() * 0.7), H * (0.15 + rand() * 0.7)]);
  nodes.forEach((n, i) => {
    const a = anchors.get(n.holeId) || anchors.get(n.id) || [W / 2, H / 2];
    px[i] = a[0] + (rand() - 0.5) * 90;
    py[i] = a[1] + (rand() - 0.5) * 90;
  });
  const springs = edges
    .map(e => {
      const a = idx.get(e.a), b = idx.get(e.b);
      if (a == null || b == null) return null;
      const len = e.kind === "spawn" ? 175 : nodes[b].kind === "question" ? 62 : 46;
      return { a, b, len };
    })
    .filter(Boolean);

  const TICKS = 280;
  for (let t = 0; t < TICKS; t++) {
    const alpha = 1 - t / TICKS;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        let dx = px[j] - px[i], dy = py[j] - py[i];
        const d2 = dx * dx + dy * dy || 1;
        const d = Math.sqrt(d2);
        dx /= d; dy /= d;
        // charge ∝ orb sizes; capped so overlapping starts don't explode
        let f = Math.min((R[i] * R[j] * 10) / d2, 12) * alpha;
        const minGap = (R[i] + R[j]) * 1.9;
        if (d < minGap) f += (minGap - d) * 0.25 * alpha; // collision
        px[i] -= dx * f; py[i] -= dy * f;
        px[j] += dx * f; py[j] += dy * f;
      }
    }
    for (const s of springs) {
      const dx = px[s.b] - px[s.a], dy = py[s.b] - py[s.a];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - s.len) / d) * 0.18 * alpha;
      px[s.a] += dx * f; py[s.a] += dy * f;
      px[s.b] -= dx * f; py[s.b] -= dy * f;
    }
    // weak centering keeps drifting components on canvas
    for (let i = 0; i < nodes.length; i++) {
      px[i] += (W / 2 - px[i]) * 0.004 * alpha;
      py[i] += (H / 2 - py[i]) * 0.004 * alpha;
    }
  }

  // Normalise to fractions of the W×H canvas: uniform world scale (shrink to
  // fit, never stretch a small cluster past 1.3×), centred, then clamped.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nodes.length; i++) {
    minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
    minY = Math.min(minY, py[i]); maxY = Math.max(maxY, py[i]);
  }
  const spanX = Math.max(maxX - minX, 1), spanY = Math.max(maxY - minY, 1);
  const s = Math.min((0.86 * W) / spanX, (0.76 * H) / spanY, 1.3);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  nodes.forEach((n, i) => {
    pos[n.id] = {
      x: Math.min(0.96, Math.max(0.04, (W / 2 + (px[i] - cx) * s) / W)),
      y: Math.min(0.92, Math.max(0.08, (H / 2 + (py[i] - cy) * s) / H)),
    };
  });
  return pos;
}
