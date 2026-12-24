import { FormEvent, useState } from "react";
import type { Conversation, MemoryData, RetrieveResponse } from "../types";
import Notice from "./Notice";

interface MemoryInspectorProps {
  conversations: Conversation[];
  selectedConversationId: string;
  onSelectConversation: (id: string) => void;
  memory: MemoryData | null;
  retrieveData: RetrieveResponse | null;
  retrieveQuery: string;
  onChangeQuery: (q: string) => void;
  onLoadMemory: () => void;
  onRebuildMemory: () => void;
  onRunRetrieve: (e: FormEvent) => void;
}

export default function MemoryInspector({
  conversations,
  selectedConversationId,
  onSelectConversation,
  memory,
  retrieveData,
  retrieveQuery,
  onChangeQuery,
  onLoadMemory,
  onRebuildMemory,
  onRunRetrieve
}: MemoryInspectorProps) {
  const [showRawPrompt, setShowRawPrompt] = useState(false);

  return (
    <>
      <div className="card stack-sm">
        <div>
          <h3>Context Continuity Lab</h3>
          <p className="card-subtitle" style={{ marginBottom: 0 }}>
            Step 1: Choose a chat · Step 2: Rebuild its memory index · Step 3: Test what context
            transfers to Gemini &amp; Groq.
          </p>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select
            className="input"
            style={{ flex: "1 1 260px" }}
            value={selectedConversationId}
            onChange={(e) => onSelectConversation(e.target.value)}
          >
            <option value="">Select conversation…</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
                {c.project?.name ? ` (${c.project.name})` : ""}
              </option>
            ))}
          </select>
          <button className="btn secondary" onClick={onLoadMemory}>
            Load memory
          </button>
          <button className="btn" onClick={onRebuildMemory}>
            Rebuild index
          </button>
        </div>
        {conversations.length === 0 && (
          <Notice
            type="warning"
            message="No active conversations found. Create one in Projects & Chats first."
          />
        )}
      </div>

      {memory && (
        <div className="memory-stats">
          <div className="memory-stat">
            <div className="metric-label">Active Facts</div>
            <div className="memory-stat-val" style={{ color: "var(--ok)" }}>
              {memory.activeFacts.length}
            </div>
          </div>
          <div className="memory-stat">
            <div className="metric-label">Replaced Decisions</div>
            <div className="memory-stat-val" style={{ color: "var(--text-secondary)" }}>
              {memory.supersededFacts.length}
            </div>
          </div>
          <div className="memory-stat">
            <div className="metric-label">Indexed Chunks</div>
            <div className="memory-stat-val" style={{ color: "var(--accent)" }}>
              {memory.chunks.length}
            </div>
          </div>
          <div className="memory-stat">
            <div className="metric-label">State Version</div>
            <div className="memory-stat-val">
              {memory.sessionState ? `v${memory.sessionState.version}` : "—"}
            </div>
          </div>
        </div>
      )}

      <div className="card stack-sm">
        <h3>Test Hybrid RAG Retrieval</h3>
        <p className="card-subtitle">
          See the exact facts and ranked message chunks Continuum injects before calling Gemini or Groq.
        </p>
        <form className="row" onSubmit={onRunRetrieve} style={{ flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ flex: "1 1 280px" }}
            placeholder="Try: 'who am i' or 'what database did we choose?'"
            value={retrieveQuery}
            onChange={(e) => onChangeQuery(e.target.value)}
          />
          <button className="btn" type="submit">
            Run retrieval test
          </button>
          {retrieveQuery.trim() && (
            <button
              className="btn secondary"
              type="button"
              onClick={() => onChangeQuery("")}
            >
              Cancel
            </button>
          )}
        </form>

        {retrieveData && (
          <div className="stack-sm" style={{ marginTop: 8 }}>
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong style={{ fontSize: 13 }}>
                Matched {retrieveData.chunks.length} chunk(s) · {retrieveData.activeFacts.length} active fact(s)
              </strong>
              <button
                className="btn ghost sm"
                type="button"
                onClick={() => setShowRawPrompt((v) => !v)}
              >
                {showRawPrompt ? "Hide exact injected prompt" : "Show exact injected prompt"}
              </button>
            </div>

            {retrieveData.activeFacts.map((f) => (
              <div className="fact-card active" key={f.id}>
                <div>
                  <span className="badge ok" style={{ marginRight: 8 }}>
                    CURRENT FACT
                  </span>
                  <strong>{f.key}</strong>: {f.value}
                </div>
                {f.sourceSequence && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    msg #{f.sourceSequence}
                  </span>
                )}
              </div>
            ))}

            {retrieveData.chunks.length > 0 ? (
              retrieveData.chunks.map((c, idx) => {
                const matchPct = Math.min(100, Math.round(c.combinedScore * 100));
                const semPct = Math.round(c.semanticScore * 100);
                const kwPct = Math.round(c.keywordScore * 100);
                return (
                  <div className="chunk-card" key={c.id}>
                    <div className="chunk-card-header">
                      <div className="row" style={{ gap: 8 }}>
                        <span className="badge info">Rank #{idx + 1}</span>
                        <span className="badge warn">{c.topic}</span>
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          messages #{c.startSequence}–{c.endSequence}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 6, fontSize: 12 }}>
                        <span className="badge ok">Match {matchPct}%</span>
                        <span style={{ color: "var(--text-muted)" }}>
                          Semantic {semPct}% · Keyword {kwPct}%
                        </span>
                      </div>
                    </div>
                    <div className="score-bar-track">
                      <div className="score-bar-fill" style={{ width: `${matchPct}%` }} />
                    </div>
                    <div style={{ whiteSpace: "pre-wrap", fontSize: 13.5, lineHeight: 1.6 }}>
                      {c.content}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="empty-state">
                No chunks matched. Click <strong>Rebuild index</strong> first if you added new messages.
              </div>
            )}

            {showRawPrompt && (
              <pre className="code-block" style={{ whiteSpace: "pre-wrap" }}>
                {retrieveData.formattedContext || "(empty context)"}
              </pre>
            )}
          </div>
        )}
      </div>

      {memory && (
        <div className="grid-2">
          <div className="card stack-sm">
            <h3>Stored Facts History</h3>
            <p className="card-subtitle">
              Structured profile facts &amp; decisions persisted across provider switches.
            </p>
            {memory.activeFacts.length === 0 && memory.supersededFacts.length === 0 ? (
              <div className="empty-state">No facts extracted yet. Click Rebuild index above.</div>
            ) : (
              <>
                {memory.activeFacts.map((f) => (
                  <div className="fact-card active" key={f.id}>
                    <div>
                      <span className="badge ok" style={{ marginRight: 8 }}>
                        CURRENT
                      </span>
                      <strong>{f.key}</strong>: {f.value}
                    </div>
                    {f.sourceSequence && (
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        msg #{f.sourceSequence}
                      </span>
                    )}
                  </div>
                ))}
                {memory.supersededFacts.map((f) => (
                  <div className="fact-card superseded" key={f.id}>
                    <div>
                      <span className="badge warn" style={{ marginRight: 8 }}>
                        REPLACED
                      </span>
                      <strong>{f.key}</strong>: {f.value}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="card stack-sm">
            <h3>Indexed Chunks ({memory.chunks.length})</h3>
            <p className="card-subtitle">Message windows stored and embedded for recall.</p>
            {memory.chunks.length === 0 ? (
              <div className="empty-state">No chunks indexed yet. Click Rebuild index above.</div>
            ) : (
              memory.chunks.map((chunk) => (
                <div key={chunk.id} className="chunk-card">
                  <div className="chunk-card-header">
                    <span className="badge warn">{chunk.topic}</span>
                    <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
                      messages #{chunk.startSequence}–{chunk.endSequence}
                    </span>
                  </div>
                  <div style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{chunk.content}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
