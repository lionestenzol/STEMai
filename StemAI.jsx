import { useState, useRef, useEffect, useCallback } from "react";

const ACCENT = "#00ff9f";
const BG = "#0a0a0f";
const SURFACE = "#111118";
const BORDER = "#1e1e2e";

const styles = {
  app: {
    minHeight: "100vh",
    background: BG,
    color: "#e0e0f0",
    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    borderBottom: `1px solid ${BORDER}`,
    padding: "16px 24px",
    display: "flex",
    alignItems: "center",
    gap: 16,
    background: SURFACE,
  },
  logo: {
    fontSize: 13,
    color: ACCENT,
    letterSpacing: "0.2em",
    fontWeight: 700,
    textTransform: "uppercase",
  },
  pill: {
    fontSize: 10,
    padding: "2px 8px",
    borderRadius: 99,
    background: "#1a1a2e",
    border: `1px solid ${BORDER}`,
    color: "#666",
    letterSpacing: "0.1em",
  },
  main: {
    flex: 1,
    display: "flex",
    gap: 0,
    overflow: "hidden",
    height: "calc(100vh - 57px)",
  },
  sidebar: {
    width: 300,
    borderRight: `1px solid ${BORDER}`,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: SURFACE,
  },
  sidebarSection: {
    padding: "12px 16px",
    borderBottom: `1px solid ${BORDER}`,
  },
  sectionLabel: {
    fontSize: 9,
    letterSpacing: "0.2em",
    color: "#444",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  stemList: {
    flex: 1,
    overflowY: "auto",
    padding: 8,
  },
  stemCard: (active) => ({
    padding: "10px 12px",
    borderRadius: 6,
    border: `1px solid ${active ? ACCENT + "44" : BORDER}`,
    background: active ? "#00ff9f08" : "transparent",
    cursor: "pointer",
    marginBottom: 6,
    transition: "all 0.15s",
  }),
  stemName: {
    fontSize: 12,
    color: "#ccc",
    marginBottom: 4,
  },
  stemMeta: {
    fontSize: 10,
    color: "#555",
  },
  chat: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  messages: {
    flex: 1,
    overflowY: "auto",
    padding: "24px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  msg: (role) => ({
    display: "flex",
    flexDirection: "column",
    alignItems: role === "user" ? "flex-end" : "flex-start",
    maxWidth: "75%",
    alignSelf: role === "user" ? "flex-end" : "flex-start",
  }),
  bubble: (role) => ({
    padding: "10px 14px",
    borderRadius: role === "user" ? "12px 12px 2px 12px" : "12px 12px 12px 2px",
    background: role === "user" ? "#1a1a3e" : "#13131f",
    border: `1px solid ${role === "user" ? "#2a2a5e" : BORDER}`,
    fontSize: 13,
    lineHeight: 1.6,
    color: "#d0d0e8",
    whiteSpace: "pre-wrap",
  }),
  roleLabel: {
    fontSize: 9,
    color: "#444",
    letterSpacing: "0.15em",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  inputRow: {
    padding: 16,
    borderTop: `1px solid ${BORDER}`,
    display: "flex",
    gap: 8,
    background: SURFACE,
  },
  input: {
    flex: 1,
    background: BG,
    border: `1px solid ${BORDER}`,
    borderRadius: 6,
    padding: "10px 14px",
    color: "#e0e0f0",
    fontSize: 13,
    fontFamily: "inherit",
    outline: "none",
    resize: "none",
  },
  sendBtn: (loading) => ({
    padding: "10px 20px",
    background: loading ? "#1a1a2e" : ACCENT,
    color: loading ? "#444" : "#000",
    border: "none",
    borderRadius: 6,
    cursor: loading ? "not-allowed" : "pointer",
    fontSize: 12,
    fontWeight: 700,
    fontFamily: "inherit",
    letterSpacing: "0.1em",
    transition: "all 0.15s",
  }),
  patternGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: 2,
    padding: "10px 0",
  },
  step: (hit) => ({
    width: 10,
    height: 10,
    borderRadius: 2,
    background: hit ? ACCENT : "#1a1a2e",
    border: `1px solid ${hit ? ACCENT + "88" : "#222"}`,
  }),
  uploadArea: {
    border: `1px dashed ${BORDER}`,
    borderRadius: 8,
    padding: "20px",
    textAlign: "center",
    cursor: "pointer",
    margin: 8,
    color: "#444",
    fontSize: 11,
    letterSpacing: "0.1em",
    transition: "all 0.2s",
  },
  tag: {
    display: "inline-block",
    padding: "2px 6px",
    borderRadius: 4,
    background: "#00ff9f18",
    border: `1px solid ${ACCENT}44`,
    color: ACCENT,
    fontSize: 10,
    marginRight: 4,
    marginTop: 4,
  },
  strudelBox: {
    background: "#0a0a14",
    border: `1px solid ${BORDER}`,
    borderRadius: 6,
    padding: "10px 12px",
    fontSize: 10,
    color: "#666",
    overflowX: "auto",
    fontFamily: "'JetBrains Mono', monospace",
    marginTop: 6,
    maxHeight: 80,
    overflowY: "auto",
  },
  copyBtn: {
    fontSize: 9,
    padding: "3px 8px",
    borderRadius: 4,
    background: "transparent",
    border: `1px solid ${BORDER}`,
    color: "#666",
    cursor: "pointer",
    fontFamily: "inherit",
    letterSpacing: "0.1em",
    marginTop: 4,
  },
};

function PatternViz({ grid, subdivisions = 16 }) {
  const bars = [];
  for (let i = 0; i < Math.min(grid.length, 64); i += subdivisions) {
    bars.push(grid.slice(i, i + subdivisions));
  }
  return (
    <div>
      {bars.map((bar, bi) => (
        <div key={bi} style={{ display: "flex", gap: 2, marginBottom: 3 }}>
          <span style={{ fontSize: 9, color: "#333", width: 16, lineHeight: "10px" }}>
            {bi + 1}
          </span>
          {bar.map((step, si) => {
            const active = Array.isArray(step) ? step.length > 0 : !!step;
            const count = Array.isArray(step) ? step.length : (step ? 1 : 0);
            return (
              <div key={si} style={{
                ...styles.step(active ? 1 : 0),
                position: count > 1 ? "relative" : undefined,
              }}>
                {count > 1 && (
                  <span style={{
                    fontSize: 7, position: "absolute", top: 0, right: 0,
                    color: "#0a0a0f", fontWeight: 700, lineHeight: "10px"
                  }}>{count}</span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function StemCard({ stem, active, onClick }) {
  return (
    <div style={styles.stemCard(active)} onClick={onClick}>
      <div style={styles.stemName}>{stem.stem_name}</div>
      <div style={styles.stemMeta}>
        {stem.meta?.bpm} BPM · {stem.meta?.key} · {stem.meta?.onset_count} hits
      </div>
      <div style={styles.stemMeta}>density {(stem.pattern?.density * 100).toFixed(0)}%</div>
    </div>
  );
}

function buildSystemPrompt(session) {
  if (!session) {
    return `You are a music production AI assistant specialized in analyzing drum patterns, stems, and Strudel live coding. Help users understand their audio data and generate Strudel patterns.`;
  }

  const stemSummaries = session.stems
    .map(
      (s) =>
        `  - ${s.stem_name}: ${s.meta.bpm?.toFixed?.(2) ?? s.meta.bpm} BPM, key=${s.meta.key}, onsets=${s.meta.onset_count}, density=${(s.pattern.density * 100).toFixed(0)}%, dominant_note=${s.spectral.dominant_note}, grid=[${s.pattern.hits.slice(0, 32).map(step => Array.isArray(step) ? (step.length > 0 ? step.length : '0') : step).join("")}...]`
    )
    .join("\n");

  return `You are a music production AI specialized in pattern analysis, Strudel live coding, and beat design.

The user has uploaded a stem analysis session called "${session.session}" with ${session.stem_count} stems.

STEM DATA:
${stemSummaries}

PATTERN FORMAT: Binary arrays — 1=hit, 0=rest — at ${session.stems[0]?.grid?.subdivisions || 16}th-note resolution.
STRUDEL: Mini-notation uses 'x' for hits, '~' for rests.

You can:
- Analyze patterns and suggest variations
- Generate Strudel code from the data
- Explain rhythmic relationships between stems
- Suggest edits to hit patterns
- Help the user remix or extend their patterns
- Answer questions about BPM, key, density, and spectral data

Be concise and technical. When generating Strudel code, use proper mini-notation syntax.
The combined Strudel stack for this session is:
${session.strudel_combined || ""}`;
}

export default function StemAI() {
  const [session, setSession] = useState(null);
  const [activeStem, setActiveStem] = useState(null);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Upload your session JSON to get started.\n\nRun stem_pipeline.py on your audio files to generate a session file, then drag it in here to analyze patterns, get Strudel code, and chat about your stems.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const loadSession = useCallback((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        setSession(data);
        setActiveStem(data.stems?.[0] || null);
        setMessages([
          {
            role: "assistant",
            content: `Session loaded: "${data.session}"\n${data.stem_count} stems detected.\n\n${data.ai_context || ""}\n\nWhat do you want to do with these patterns?`,
          },
        ]);
      } catch {
        alert("Invalid JSON session file.");
      }
    };
    reader.readAsText(file);
  }, []);

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.name.endsWith(".json")) loadSession(file);
  };

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: userMsg }]);
    setLoading(true);

    try {
      const history = [...messages, { role: "user", content: userMsg }].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: buildSystemPrompt(session),
          messages: history,
        }),
      });

      const data = await res.json();
      const reply = data.content?.find((b) => b.type === "text")?.text || "No response.";
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: `Error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const copyStrudel = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const stem = activeStem;

  return (
    <div style={styles.app}>
      {/* Header */}
      <div style={styles.header}>
        <span style={styles.logo}>⬡ StemAI</span>
        <span style={styles.pill}>STEM → JSON → STRUDEL</span>
        {session && (
          <span style={{ ...styles.pill, color: ACCENT, borderColor: ACCENT + "44" }}>
            {session.session} · {session.stem_count} stems
          </span>
        )}
      </div>

      <div style={styles.main}>
        {/* Sidebar */}
        <div style={styles.sidebar}>
          {/* Upload */}
          <div style={styles.sidebarSection}>
            <div style={styles.sectionLabel}>Session File</div>
            <div
              style={styles.uploadArea}
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
            >
              Drop session .json here
              <br />
              or click to browse
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              style={{ display: "none" }}
              onChange={(e) => e.target.files[0] && loadSession(e.target.files[0])}
            />
          </div>

          {/* Stems */}
          {session?.stems?.length > 0 && (
            <div style={styles.sidebarSection}>
              <div style={styles.sectionLabel}>Stems</div>
            </div>
          )}
          <div style={styles.stemList}>
            {session?.stems?.map((s, i) => (
              <StemCard
                key={i}
                stem={s}
                active={activeStem?.stem_name === s.stem_name}
                onClick={() => setActiveStem(s)}
              />
            ))}
          </div>

          {/* Active stem detail */}
          {stem && (
            <div
              style={{
                borderTop: `1px solid ${BORDER}`,
                padding: 12,
                overflowY: "auto",
                maxHeight: 280,
              }}
            >
              <div style={styles.sectionLabel}>Pattern — {stem.stem_name}</div>
              <PatternViz
                grid={stem.pattern?.hits || []}
                subdivisions={stem.grid?.subdivisions || 16}
              />
              <div style={{ marginTop: 8 }}>
                <span style={styles.tag}>{stem.meta?.bpm} BPM</span>
                <span style={styles.tag}>{stem.meta?.key}</span>
                <span style={styles.tag}>{stem.spectral?.dominant_note}</span>
                <span style={styles.tag}>
                  {(stem.pattern?.density * 100).toFixed(0)}% density
                </span>
              </div>
              {stem.pattern?.strudel && (
                <>
                  <div style={styles.strudelBox}>{stem.pattern.mini_notation}</div>
                  <button
                    style={styles.copyBtn}
                    onClick={() => copyStrudel(stem.pattern.strudel)}
                  >
                    {copied ? "COPIED ✓" : "COPY STRUDEL"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Chat */}
        <div style={styles.chat}>
          <div style={styles.messages}>
            {messages.map((m, i) => (
              <div key={i} style={styles.msg(m.role)}>
                <div style={styles.roleLabel}>
                  {m.role === "user" ? "you" : "stem ai"}
                </div>
                <div style={styles.bubble(m.role)}>{m.content}</div>
              </div>
            ))}
            {loading && (
              <div style={styles.msg("assistant")}>
                <div style={styles.roleLabel}>stem ai</div>
                <div style={{ ...styles.bubble("assistant"), color: "#444" }}>
                  analyzing...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div style={styles.inputRow}>
            <textarea
              style={styles.input}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder={
                session
                  ? "Ask about your patterns, get Strudel code, suggest variations..."
                  : "Load a session file first..."
              }
              rows={2}
              disabled={loading}
            />
            <button
              style={styles.sendBtn(loading)}
              onClick={sendMessage}
              disabled={loading}
            >
              SEND
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
