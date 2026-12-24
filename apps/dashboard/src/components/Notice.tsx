import { useEffect, useState } from "react";
import type { NoticeState } from "../types";

interface NoticeProps extends NoticeState {
  floating?: boolean;
  durationMs?: number;
  onDismiss?: () => void;
}

export default function Notice({
  type,
  message,
  floating = false,
  durationMs = 4000,
  onDismiss
}: NoticeProps) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!floating || !onDismiss) return;
    setLeaving(false);
    const fadeTimer = setTimeout(() => setLeaving(true), Math.max(400, durationMs - 240));
    const closeTimer = setTimeout(onDismiss, durationMs);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(closeTimer);
    };
  }, [floating, onDismiss, durationMs, message, type]);

  const icon =
    type === "warning" ? "⚠" : type === "error" ? "!" : type === "success" ? "✓" : "i";

  if (floating) {
    return (
      <div
        className={`toast-notice ${type} ${leaving ? "leaving" : ""}`}
        role={type === "error" ? "alert" : "status"}
      >
        <span className={`toast-dot ${type}`} aria-hidden="true">
          {icon}
        </span>
        <span className="toast-msg">{message}</span>
        {onDismiss && (
          <button
            type="button"
            className="toast-close"
            onClick={onDismiss}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`notice ${type}`} role={type === "error" ? "alert" : "status"}>
      <span className="notice-icon">{icon}</span>
      <span>{message}</span>
    </div>
  );
}
