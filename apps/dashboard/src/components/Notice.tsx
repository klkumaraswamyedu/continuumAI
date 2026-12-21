import { useEffect } from "react";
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
  durationMs = 5500,
  onDismiss
}: NoticeProps) {
  useEffect(() => {
    if (!floating || !onDismiss) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [floating, onDismiss, durationMs, message, type]);

  const icon =
    type === "warning" ? "⚠" : type === "error" ? "!" : type === "success" ? "✓" : "i";
  const label =
    type === "warning"
      ? "Caution"
      : type === "error"
        ? "Error"
        : type === "success"
          ? "Done"
          : "Info";

  if (floating) {
    return (
      <div className={`toast-notice ${type}`} role={type === "error" ? "alert" : "status"}>
        <div className="toast-content">
          <span className={`toast-icon ${type}`}>{icon}</span>
          <div className="toast-text">
            <strong>{label}</strong>
            <span>{message}</span>
          </div>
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
        <div
          className={`toast-progress ${type}`}
          style={{ animationDuration: `${durationMs}ms` }}
        />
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
