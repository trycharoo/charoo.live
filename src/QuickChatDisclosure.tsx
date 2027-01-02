import { useRef } from "react";
import { Eye, ImageOff, Lock, UserPlus, X } from "lucide-react";

export interface PictureSharing {
  eligible: boolean;
  lighter?: boolean;
  self: { hasPicture: boolean };
  participants: { id: string; url: string }[];
}

export function QuickChatDisclosure({
  userId,
  aslRevealed,
  participants,
  sharing,
  add,
}: {
  userId: string;
  // Omitted when the peer is blocked; hint explains a disabled button.
  add?: {
    requested: boolean;
    disabled: boolean;
    hint?: string;
    onClick: () => void;
  };
  aslRevealed: boolean;
  participants: {
    id: string;
    name?: string;
    asl?: { age: number | null; gender: string; region: string } | null;
  }[];
  sharing?: PictureSharing;
}) {
  // Only the other person's profile is shown; your own ASL is never echoed back.
  const other = participants.find((person) => person.id !== userId);
  const peer = aslRevealed && other?.asl ? other : undefined;
  const rows = peer?.asl
    ? [
        ["Name", peer.name || "Stranger"],
        ["Age", peer.asl.age ? String(peer.asl.age) : ""],
        ["Sex", peer.asl.gender],
        ["Location", peer.asl.region],
      ].filter(([, value]) => Boolean(value))
    : [];
  const peerName = other?.name || "Stranger";
  // Delivered from 5 exchanges; shown blurred until `eligible` (15).
  const shared = sharing?.participants.find((person) => person.id !== userId);
  const viewer = useRef<HTMLDialogElement>(null);
  // FR-12 stage 1: nothing is delivered yet, so the blur is decorative placeholder text only.
  if (!aslRevealed)
    return (
      <div
        className="quick-chat-disclosure locked"
        aria-label="Quick chat sharing"
      >
        <section className="stranger-profile-card" aria-label="Hidden profile">
          <dl className="stranger-profile-fields" aria-hidden="true">
            {["Name", "Age", "Sex", "Location"].map((label) => (
              <div key={label}>
                <dt>{label}:</dt>
                <dd className="blurred-value">••••••</dd>
              </div>
            ))}
          </dl>
          <span
            className="profile-picture-placeholder locked"
            aria-hidden="true"
          >
            <Lock size={22} />
          </span>
        </section>
        <p className="quick-chat-keep-chatting" role="status">
          Keep on chatting to reveal profile
        </p>
      </div>
    );

  return (
    <div className="quick-chat-disclosure" aria-label="Quick chat sharing">
      <section className="stranger-profile-card" aria-label="Their profile">
        {rows.length > 0 && (
          <div className="stranger-profile-main">
            <dl className="stranger-profile-fields">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}:</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {/* Adding unlocks with the picture reveal (15 exchanges). */}
            {add && sharing?.eligible && (
              <div className="stranger-profile-add">
                <button
                  className="button small"
                  disabled={add.disabled || add.requested}
                  aria-label={`Add ${peerName} as contact`}
                  onClick={add.onClick}
                >
                  <UserPlus size={16} aria-hidden="true" />
                  {add.requested ? "Requested" : "Add contact"}
                </button>
                {add.hint && <p className="member-help">{add.hint}</p>}
              </div>
            )}
          </div>
        )}
        {/* FR-12 stage 2: their real photo, blurred (lighter at 10), until 15 exchanges.
            shortcut: CSS blur only, the sharp file is in the browser from 5 exchanges
            (accepted 2027-01-02); serve a server-made tiny preview if that must change. */}
        {!sharing?.eligible && (
          <figure className="shared-profile-picture locked">
            {shared ? (
              <img
                className={`blurred-picture${sharing?.lighter ? " lighter" : ""}`}
                src={shared.url}
                alt="Blurred profile picture"
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
              />
            ) : (
              <span
                className="profile-picture-placeholder locked"
                aria-hidden="true"
              >
                <Lock size={22} />
              </span>
            )}
          </figure>
        )}
        {sharing?.eligible && (
          <figure className="shared-profile-picture revealed">
            {shared ? (
              <>
                <button
                  type="button"
                  className="picture-view-button"
                  aria-label={`View ${peerName}’s profile picture`}
                  onClick={() => viewer.current?.showModal()}
                >
                  <img src={shared.url} alt={`${peerName}’s profile picture`} />
                </button>
                {/* Backdrop click closes: the dialog itself has no padding, so only the backdrop hits it. */}
                <dialog
                  ref={viewer}
                  className="picture-viewer"
                  aria-label={`${peerName}’s profile picture`}
                  onClick={(e) =>
                    e.target === e.currentTarget && e.currentTarget.close()
                  }
                >
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Close"
                    onClick={() => viewer.current?.close()}
                  >
                    <X size={20} />
                  </button>
                  <img src={shared.url} alt="" />
                </dialog>
              </>
            ) : (
              <>
                <span
                  className="profile-picture-placeholder"
                  aria-hidden="true"
                >
                  <ImageOff size={22} />
                </span>
                <figcaption role="status">
                  They don’t have a profile picture.
                </figcaption>
              </>
            )}
          </figure>
        )}
      </section>
      {/* From 5 exchanges your real photo is delivered to them (blurred until 15). */}
      {sharing?.self.hasPicture && sharing.participants.length > 0 && (
        <p className="picture-sharing-milestone" role="status">
          <Eye size={17} aria-hidden="true" />
          <span>
            {sharing.eligible
              ? "Your profile picture is visible to them in this chat."
              : "Your profile picture is shown to them blurred in this chat."}
          </span>
        </p>
      )}
    </div>
  );
}
