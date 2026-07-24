import { useEffect, useRef, useState, useCallback } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";

const API = `http://${window.location.hostname}:3001`;

const pad2 = (n) => String(n).padStart(2, "0");
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const monthKey = (year, month) => `${year}-${pad2(month + 1)}`; // month: 0-11
const dateStr = (year, month, day) => `${year}-${pad2(month + 1)}-${pad2(day)}`;
const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
// A journal_entries row gets created just by opening a day to view it (see
// openDay), so row presence alone doesn't mean the user wrote anything —
// strip tags and check for real text.
const hasContent = (entry) => !!entry && !!(entry.content || "").replace(/<[^>]*>/g, "").trim();

// Themed via T tokens only, so Dark Cosmos / Frutiger Aero / Leather Journal
// each render correctly without any per-theme branching here (Stage 5).
export default function JournalCalendar({ themeTokens: T, onOpenRabbitHole, onRabbitHoleCreated }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-11
  const [entriesByDate, setEntriesByDate] = useState({});
  const [selectedEntry, setSelectedEntry] = useState(null); // null = calendar view
  const [allTags, setAllTags] = useState([]);
  const [activeTag, setActiveTag] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/journal/entries?month=${monthKey(year, month)}`)
      .then((r) => r.json())
      .then((rows) => {
        if (cancelled) return;
        const map = {};
        rows.forEach((row) => { map[row.date] = row; });
        setEntriesByDate(map);
      });
    return () => { cancelled = true; };
  }, [year, month]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/journal/tags`)
      .then((r) => r.json())
      .then((tags) => { if (!cancelled) setAllTags(tags); });
    return () => { cancelled = true; };
  }, []);

  const goPrevMonth = () => {
    if (month === 0) { setYear((y) => y - 1); setMonth(11); }
    else setMonth((m) => m - 1);
  };
  const goNextMonth = () => {
    if (month === 11) { setYear((y) => y + 1); setMonth(0); }
    else setMonth((m) => m + 1);
  };

  const openDay = async (date) => {
    const entry = await fetch(`${API}/journal/entries/${date}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }).then((r) => r.json());
    setEntriesByDate((prev) => ({ ...prev, [date]: entry }));
    setSelectedEntry(entry);
  };

  if (selectedEntry) {
    return (
      <DayEditor
        entry={selectedEntry}
        T={T}
        onBack={() => setSelectedEntry(null)}
        onSaved={(updated) => setEntriesByDate((prev) => ({ ...prev, [updated.date]: updated }))}
        onOpenRabbitHole={onOpenRabbitHole}
        onRabbitHoleCreated={onRabbitHoleCreated}
      />
    );
  }

  const firstWeekday = new Date(year, month, 1).getDay();
  const total = daysInMonth(year, month);
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= total; day++) cells.push(day);

  const today = todayStr();

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "24px 20px 100px" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
        <div style={{ fontFamily: "'Newsreader',serif", fontStyle: "italic", fontSize: 26, color: T.titleAccent }}>
          {MONTH_NAMES[month]} {year}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={goPrevMonth} style={navBtnStyle(T)}>‹ Prev</button>
          <button onClick={goNextMonth} style={navBtnStyle(T)}>Next ›</button>
        </div>
      </div>

      {allTags.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
          {allTags.map((tag) => (
            <button
              key={tag}
              onClick={() => setActiveTag((prev) => (prev === tag ? null : tag))}
              style={{
                fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: "0.03em",
                padding: "3px 10px", borderRadius: 999, cursor: "pointer",
                border: `1px solid ${activeTag === tag ? T.navActiveBorder : T.borderSoft}`,
                background: activeTag === tag ? T.navActiveBg : "transparent",
                color: activeTag === tag ? T.navActiveText : T.textFaint,
              }}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, marginBottom: 8 }}>
        {WEEKDAYS.map((w) => (
          <div key={w} style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase", color: T.textFaint, textAlign: "center", padding: "4px 0" }}>
            {w}
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
        {cells.map((day, i) => {
          if (day === null) return <div key={`blank-${i}`} />;
          const date = dateStr(year, month, day);
          const entry = entriesByDate[date];
          const filled = hasContent(entry);
          const isToday = date === today;
          const tags = entry?.tags || [];
          const dimmed = activeTag && !tags.includes(activeTag);
          return (
            <div
              key={date}
              onClick={() => openDay(date)}
              title={filled ? (entry.summary || "Has an entry") : "No entry yet"}
              style={{
                position: "relative", minHeight: 76, borderRadius: 8, padding: "8px 10px", cursor: "pointer",
                border: `1px ${filled ? "solid" : "dashed"} ${isToday ? T.navActiveBorder : filled ? T.moss : T.borderSoft}`,
                background: isToday ? T.navActiveBg : filled ? `${T.moss}1a` : T.panel,
                opacity: dimmed ? 0.55 : filled || isToday ? 1 : 0.55,
                backdropFilter: T.panelBackdrop, boxShadow: T.panelShadow,
                display: "flex", flexDirection: "column", gap: 4,
              }}
              onMouseEnter={(e) => { if (!isToday) e.currentTarget.style.background = T.stoneHi; }}
              onMouseLeave={(e) => { if (!isToday) e.currentTarget.style.background = isToday ? T.navActiveBg : filled ? `${T.moss}1a` : T.panel; }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 12, color: isToday ? T.navActiveText : T.textMute }}>
                  {day}
                </span>
                {isToday && (
                  <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 8, letterSpacing: "0.06em", textTransform: "uppercase", color: T.navActiveText, background: T.navActiveBg, border: `1px solid ${T.navActiveBorder}`, borderRadius: 3, padding: "1px 4px" }}>
                    Today
                  </span>
                )}
                {filled && (
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.moss, flexShrink: 0 }} />
                )}
              </div>
              {filled && entry?.title && (
                <div style={{ fontFamily: "'Newsreader',serif", fontSize: 12, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {entry.title}
                </div>
              )}
              {filled && tags.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                  {tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontFamily: "'JetBrains Mono',monospace", fontSize: 8, letterSpacing: "0.02em",
                        padding: "1px 5px", borderRadius: 999, color: T.textFaint,
                        border: `1px solid ${T.borderSoft}`, whiteSpace: "nowrap",
                      }}
                    >
                      #{tag}
                    </span>
                  ))}
                  {tags.length > 2 && (
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 8, color: T.textFaint }}>
                      +{tags.length - 2}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const navBtnStyle = (T) => ({
  fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase",
  padding: "5px 12px", borderRadius: 5, cursor: "pointer",
  border: `1px solid ${T.navActiveBorder}`, background: T.panel, color: T.titleAccent,
});

// TipTap editor day view. Bold/italic/highlight, plus rabbit hole spawning
// from a text selection (Stage 4). No other themes.
function DayEditor({ entry, T, onBack, onSaved, onOpenRabbitHole, onRabbitHoleCreated }) {
  const [saveState, setSaveState] = useState("idle"); // idle | dirty | saving | saved
  const [rabbitHoles, setRabbitHoles] = useState([]);
  const dirtyRef = useRef(false);
  const debounceRef = useRef(null);
  const editorBoxRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/journal/entries/${entry.date}/rabbit-holes`)
      .then((r) => r.json())
      .then((rows) => { if (!cancelled) setRabbitHoles(rows); });
    return () => { cancelled = true; };
  }, [entry.date]);

  const editor = useEditor({
    extensions: [StarterKit, Highlight],
    content: entry.content || "",
    editorProps: {
      attributes: { class: "journal-prose" },
    },
    onUpdate: () => {
      dirtyRef.current = true;
      setSaveState("dirty");
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => save(), 1500);
    },
  });

  const save = useCallback(async () => {
    if (!dirtyRef.current || !editor || editor.isDestroyed) return;
    dirtyRef.current = false;
    setSaveState("saving");
    const updated = await fetch(`${API}/journal/entries/${entry.date}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: editor.getHTML() }),
    }).then((r) => r.json());
    setSaveState("saved");
    onSaved(updated);
  }, [editor, entry.date, onSaved]);

  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

  const flushSave = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    save();
  };

  // Uses the same creation flow as the rest of the app (POST /rabbit-holes/save),
  // seeded with the selected text as the root question, then links it to the
  // entry as a whole (no anchor tracking — see journal_entry_rabbit_holes).
  const handleStartRabbitHole = async () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to, " ").trim();
    if (!selectedText) return;
    const holeId = crypto.randomUUID();
    const title = selectedText.slice(0, 80);
    try {
      await fetch(`${API}/rabbit-holes/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: holeId, folder_id: null, title, description: `Spawned from journal entry ${entry.date}` }),
      });
      await fetch(`${API}/journal/entries/${entry.date}/rabbit-holes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rabbit_hole_id: holeId }),
      });
      setRabbitHoles((prev) => [{ id: holeId, title }, ...prev]);
      onRabbitHoleCreated?.();
      onOpenRabbitHole?.(holeId);
    } catch (err) {
      console.error("failed to start rabbit hole", err);
    }
  };

  // Pins the menu to the right edge of the editor box, vertically centered
  // on the selection's line — never overlaps the text, regardless of where
  // the selection falls within a line.
  const getReferencedVirtualElement = () => {
    if (!editor || !editorBoxRef.current) return null;
    const { from, to } = editor.state.selection;
    if (from === to) return null;
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    const y = (Math.min(start.top, end.top) + Math.max(start.bottom, end.bottom)) / 2;
    const x = editorBoxRef.current.getBoundingClientRect().right;
    return { getBoundingClientRect: () => ({ x, y, top: y, bottom: y, left: x, right: x, width: 0, height: 0 }) };
  };

  if (!editor) return null;

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "24px 20px 100px" }}>
      <style>{`
        .journal-prose { outline: none; min-height: 400px; }
        .journal-prose p { margin: 0 0 1em; }
        .journal-prose mark { background: ${T.moss}44; color: inherit; border-radius: 3px; padding: 0 2px; }
      `}</style>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
        <div style={{ fontFamily: "'Newsreader',serif", fontStyle: "italic", fontSize: 26, color: T.titleAccent }}>
          {entry.date}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
          <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: "0.08em", color: T.textFaint, textTransform: "uppercase" }}>
            {saveState === "saving" && "saving…"}
            {saveState === "saved" && "saved"}
            {saveState === "dirty" && "unsaved"}
          </div>
          <button onClick={() => { flushSave(); onBack(); }} style={navBtnStyle(T)}>
            ‹ Calendar
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 16, width: "fit-content" }}>
        {[
          ["bold", "B", () => editor.chain().focus().toggleBold().run()],
          ["italic", "I", () => editor.chain().focus().toggleItalic().run()],
          ["highlight", "H", () => editor.chain().focus().toggleHighlight().run()],
        ].map(([mark, label, run]) => (
          <button
            key={mark}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
            style={{
              width: 30, height: 30, borderRadius: 5, cursor: "pointer",
              fontFamily: mark === "italic" ? "'Newsreader',serif" : "'JetBrains Mono',monospace",
              fontStyle: mark === "italic" ? "italic" : "normal",
              fontWeight: mark === "bold" ? 700 : 400,
              fontSize: 13,
              border: `1px solid ${editor.isActive(mark) ? T.navActiveBorder : T.borderSoft}`,
              background: editor.isActive(mark) ? T.navActiveBg : "transparent",
              color: editor.isActive(mark) ? T.navActiveText : T.textFaint,
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {rabbitHoles.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 16 }}>
          <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: "0.03em", color: T.textFaint }}>
            {rabbitHoles.length} rabbit hole{rabbitHoles.length === 1 ? "" : "s"} from this entry:
          </span>
          {rabbitHoles.map((h) => (
            <button
              key={h.id}
              onClick={() => onOpenRabbitHole?.(h.id)}
              style={{
                fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: "0.03em",
                padding: "3px 10px", borderRadius: 999, cursor: "pointer",
                border: `1px solid ${T.navActiveBorder}`, background: "transparent", color: T.titleAccent,
              }}
            >
              {h.title}
            </button>
          ))}
        </div>
      )}

      <BubbleMenu
        editor={editor}
        shouldShow={({ state }) => !state.selection.empty}
        getReferencedVirtualElement={getReferencedVirtualElement}
        options={{ placement: "right", offset: 12 }}
      >
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleStartRabbitHole}
          style={{
            fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: "0.03em",
            padding: "6px 12px", borderRadius: 999, cursor: "pointer",
            border: `1px solid ${T.navActiveBorder}`, background: T.navActiveBg, color: T.navActiveText,
            boxShadow: T.inputShadow,
          }}
        >
          ✦ Start rabbit hole
        </button>
      </BubbleMenu>

      <div
        ref={editorBoxRef}
        onBlur={flushSave}
        style={{
          fontFamily: "'Newsreader',serif", fontSize: 17, lineHeight: 1.7, color: T.text,
          background: T.panel, border: `1px solid ${T.borderSoft}`, borderRadius: 8, padding: 20,
          backdropFilter: T.panelBackdrop, boxShadow: T.panelShadow,
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
