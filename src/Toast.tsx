import { useEffect, useState } from "react";
import { Bell, Check, CircleAlert, Hourglass, Info, X } from "lucide-react";
import { splitToast } from "./toast-text";

// done: the user's action finished. wait: it now depends on someone else.
// news: something arrived for the user. info: neutral fact. error: it failed.
export type ToastTone = "done" | "wait" | "news" | "info" | "error";
export type ToastMessage = { id: number; text: string; tone: ToastTone };

const icons = {
  done: Check,
  wait: Hourglass,
  news: Bell,
  info: Info,
  error: CircleAlert,
};

export function Toast({
  toast,
  onClose,
}: {
  toast: ToastMessage;
  onClose: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const ms = toast.tone === "error" ? 9000 : 6500;
  // Hover/focus pauses the countdown; leaving restarts it in full.
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(onClose, ms);
    return () => clearTimeout(t);
  }, [toast.id, paused]);
  const Icon = icons[toast.tone];
  const { lead, rest } = splitToast(toast.text);
  return (
    <div
      className={`toast ${toast.tone}`}
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={2.25} />
      </span>
      <p className="toast-text">
        <strong>{lead}</strong>
        {/* The space keeps the text readable as one sentence pair. */}
        {rest && (
          <>
            {" "}
            <span>{rest}</span>
          </>
        )}
      </p>
      <button className="toast-close" onClick={onClose} aria-label="Dismiss">
        <X size={16} />
      </button>
      {!paused && (
        <span
          key={toast.id}
          className="toast-fuse"
          style={{ animationDuration: `${ms}ms` }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
