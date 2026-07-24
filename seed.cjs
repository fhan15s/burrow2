const Database = require("better-sqlite3");
const path = require("path");
const os = require("os");

const db = new Database(path.join(os.homedir(), "burrow-data.db"));

let _id = 0;
const uid = () => `n${++_id}${Date.now().toString(36)}`;

const insertShelf = db.prepare(
  `INSERT OR IGNORE INTO shelf (id, title, note, status, tags, created_at, updated_at)
   VALUES (?, ?, ?, 'unexplored', '[]', ?, ?)`
);

const insertThought = db.prepare(
  `INSERT OR IGNORE INTO thoughts (id, type, content, tags, messages, created_at, updated_at)
   VALUES (?, 'thought', ?, '[]', '[]', ?, ?)`
);

const shelfItems = [
  ["The Witness Hypothesis", "If thoughts arise before awareness, is consciousness just observing decisions already made? Libet experiments, Buddhist no-self, predictive processing"],
  ["The Hard Problem of Consciousness", "Why does subjective experience exist at all? Everything could happen without an inner felt sense — so why is there one? Chalmers, panpsychism, IIT"],
  ["Designing a Post-Supernatural Religion", "What would it look like built from scratch around evidence, consciousness, and community? De Botton, Comte's Religion of Humanity"],
  ["Psychedelic Universals", "Why do people across cultures independently report similar entities and experiences? Psychological architecture or something stranger?"],
  ["Rarity as Sacred", "If conscious life is cosmically improbable, does that alone create moral weight? Longtermism, value of experience"],
  ["Consciousness as Emergent Pattern", "The brain as resonance system rather than machine. Emergence, integrated information, whether substrate matters"],
  ["Evolutionary Mismatch and Belonging", "Humans evolved in tribes of 150. What does modern isolation cost us, and can community be intentionally designed? Dunbar's number"],
  ["Cognitive Limits on Reality", "Are there truths humans are structurally incapable of understanding, the way animals can't grasp calculus?"],
];

const thoughts = [
  "The self may be a story the brain tells after decisions have already been made",
  "Most people experience themselves as authors of thoughts — what if they're witnesses instead",
  "The feeling of being an independent chooser may be evolutionarily useful rather than true",
  "Consciousness may exist on a spectrum — animals, humans, AI, future minds all on the same continuum",
  "Language creates a fundamentally different layer of awareness, even if consciousness is shared",
  "The fact that anything exists at all is stranger than any religious claim",
  "Meaning does not need to be invented if existence itself is already extraordinary",
  "The improbability of our existence may be the strongest foundation for meaning",
  "Community may be the most valuable product religions create",
  "Rituals can be meaningful even when participants know they are symbolic",
  "People may need shared myths regardless of whether those myths are literally true",
  "Most beliefs are inherited before they are examined",
  "The strongest beliefs are the ones least exposed to criticism",
  "Intellectual honesty requires treating your own beliefs as hypotheses",
  "Small repeated acts of connection may matter more than grand achievements",
  "The universe becoming aware of itself through conscious beings may be one of the most significant events in existence",
  "Understanding our place in the universe is a moral question as much as a scientific one",
  "A thought journal should not store conclusions — it should store evolving questions",
  "The most valuable ideas are often unfinished ones",
];

const seedShelf = db.transaction(() => {
  for (const [title, note] of shelfItems) {
    const now = Date.now();
    insertShelf.run(uid(), title, note, now, now);
  }
});

const seedThoughts = db.transaction(() => {
  for (const content of thoughts) {
    const now = Date.now();
    insertThought.run(uid(), content, now, now);
  }
});

seedShelf();
seedThoughts();

console.log(`Seeded ${shelfItems.length} shelf items and ${thoughts.length} thoughts.`);
db.close();
