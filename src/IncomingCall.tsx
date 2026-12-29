import { useEffect, useRef } from "react";
import { PhoneOff, Video } from "lucide-react";

// Full-screen incoming call (standard phone pattern): who is calling, then
// Decline on the left and Accept on the right. The ring itself plays in App.
export function IncomingCall({
  name,
  busy,
  onAccept,
  onDecline,
}: {
  name: string;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const accept = useRef<HTMLButtonElement>(null);
  useEffect(() => accept.current?.focus(), []);
  return (
    <div
      className="call-stage incoming"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="incoming-call-name"
      aria-describedby="incoming-call-kind"
    >
      <div className="call-waiting">
        <span className="call-avatar ringing" aria-hidden="true">
          {name.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <h2 id="incoming-call-name">{name}</h2>
        <p id="incoming-call-kind">Incoming video call</p>
      </div>
      <div className="call-answer">
        <button
          className="call-control call-end"
          disabled={busy}
          onClick={onDecline}
        >
          <PhoneOff size={26} />
          <span>Decline</span>
        </button>
        <button
          ref={accept}
          className="call-control call-accept"
          disabled={busy}
          onClick={onAccept}
        >
          <Video size={26} />
          <span>Accept</span>
        </button>
      </div>
    </div>
  );
}
