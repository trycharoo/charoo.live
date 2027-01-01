import { Eye, ImageOff, UserPlus } from "lucide-react";

export interface PictureSharing {
  eligible: boolean;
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
  const shared = sharing?.eligible
    ? sharing.participants.find((person) => person.id !== userId)
    : undefined;
  if (!rows.length && !shared && !sharing?.eligible) return null;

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
        {/* FR-12: no hints before the reveal; the picture slot appears only at it. */}
        {sharing?.eligible && (
          <figure className="shared-profile-picture">
            {shared ? (
              <>
                <img src={shared.url} alt={`${peerName}’s profile picture`} />
                <figcaption role="status">
                  {peerName} is showing you their profile picture.
                </figcaption>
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
      {sharing?.eligible && sharing.self.hasPicture && (
        <p className="picture-sharing-milestone" role="status">
          <Eye size={17} aria-hidden="true" />
          <span>Your profile picture is visible to them in this chat.</span>
        </p>
      )}
    </div>
  );
}
