import { useState } from "react";
import type { DeleteTarget } from "../types";
import { DatabaseIcon, TrashIcon } from "./Icons";

interface DeleteConfirmModalProps {
  target: DeleteTarget;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (deleteMemory: boolean) => void;
}

export default function DeleteConfirmModal({
  target,
  busy = false,
  onCancel,
  onConfirm
}: DeleteConfirmModalProps) {
  const [deleteMemory, setDeleteMemory] = useState(false);
  const label = target.type === "project" ? "project" : "conversation";

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onCancel}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className={`modal-icon ${deleteMemory ? "danger" : "info"}`}>
            {deleteMemory ? <TrashIcon size={18} /> : <DatabaseIcon size={18} />}
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              Delete {label} “{target.title}”?
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
              Choose whether to also remove its persistent memory &amp; extracted facts from PostgreSQL.
            </p>
          </div>
        </div>

        <div className="modal-choices">
          <button
            type="button"
            className={`choice-card ${!deleteMemory ? "selected" : ""}`}
            onClick={() => setDeleteMemory(false)}
          >
            <div className="choice-radio">{!deleteMemory && <span />}</div>
            <div>
              <div className="choice-title">Remove from chats, keep persistent memory</div>
              <div className="choice-desc">
                Archives this {label} so it leaves your active list, while preserving stored{" "}
                <code>MemoryChunk</code>, <code>MemoryFact</code>, and context history.
              </div>
            </div>
          </button>

          <button
            type="button"
            className={`choice-card danger ${deleteMemory ? "selected" : ""}`}
            onClick={() => setDeleteMemory(true)}
          >
            <div className="choice-radio danger">{deleteMemory && <span />}</div>
            <div>
              <div className="choice-title">Permanently delete including persistent memory</div>
              <div className="choice-desc">
                Irreversibly erases this {label}, every message, all embedded chunks, and extracted
                facts from the database.
              </div>
            </div>
          </button>
        </div>

        <div className="modal-footer">
          <button className="btn secondary" type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            className={`btn ${deleteMemory ? "danger-solid" : ""}`}
            type="button"
            disabled={busy}
            onClick={() => onConfirm(deleteMemory)}
          >
            {busy
              ? "Processing…"
              : deleteMemory
                ? `Delete ${label} & memory`
                : "Archive & keep memory"}
          </button>
        </div>
      </div>
    </div>
  );
}
