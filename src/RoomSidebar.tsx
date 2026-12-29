import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Flag,
  Link,
  Search,
  Shield,
  Shuffle,
  UserCheck,
  UserPlus,
  UserX,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { Room, User } from "@charoo/contracts";
import { PersonAvatar } from "./PresetAvatar";
import { GamesPanel } from "./Games";

interface Member {
  id: string;
  name: string;
  verified: boolean;
  online?: boolean;
  mutedUntil?: string | null;
  asl: { age: number | null; gender: string; region: string } | null;
  picture?: { url?: string; preset?: string } | null;
}
export interface JoinRequestItem {
  id: string;
  userId: string;
  displayName: string;
  verified: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reason?: string | null;
  createdAt: string;
  decidedAt?: string | null;
}
export function RoomSidebar({
  room,
  user,
  isOwner,
  busy,
  blocks,
  onBack,
  onClose,
  onInvite,
  onCopyInvite,
  onRequest,
  requested,
  onModerate,
  onToggleBlock,
  onNext,
  onVideoInvite,
  onEditRoom,
  onReportRoom,
  joinRequests = [],
  rejectReasons = {},
  onRejectReasonChange,
  onRespondJoin,
  onGameMessage,
}: {
  room: Room & {
    participants: Member[];
    pendingJoinCount?: number;
    asl_revealed?: boolean;
  };
  user: User | null;
  isOwner: boolean;
  busy: boolean;
  blocks: { id: string }[];
  onBack: () => void;
  onClose: () => void;
  onInvite: () => void;
  onCopyInvite: (url: string, input: HTMLInputElement | null) => void;
  onRequest: (id: string, kind: string) => void;
  requested?: Set<string>;
  onModerate: (action: string, id?: string, reason?: string) => void;
  onToggleBlock: (id: string) => void;
  onNext?: () => void;
  onVideoInvite: (id: string) => void;
  onEditRoom: () => void;
  onReportRoom: () => void;
  joinRequests?: JoinRequestItem[];
  rejectReasons?: Record<string, string>;
  onRejectReasonChange?: (id: string, value: string) => void;
  onRespondJoin?: (requestId: string, accept: boolean) => void;
  onGameMessage?: (text: string) => void;
}) {
  const inviteLink = useRef<HTMLInputElement>(null);
  const [memberQuery, setMemberQuery] = useState("");
  useEffect(() => {
    setMemberQuery("");
  }, [room.id]);
  const pending = joinRequests.filter((r) => r.status === "PENDING");
  const decided = joinRequests.filter((r) => r.status !== "PENDING").slice(-3);
  const sortedMembers = useMemo(() => {
    return [...room.participants].sort((a, b) => {
      const aSelf = a.id === user?.id ? 0 : 1;
      const bSelf = b.id === user?.id ? 0 : 1;
      if (aSelf !== bSelf) return aSelf - bSelf;
      const aOnline = a.online ? 0 : 1;
      const bOnline = b.online ? 0 : 1;
      return aOnline - bOnline;
    });
  }, [room.participants, user?.id]);
  const showMemberSearch = room.participants.length > 5;
  const activeQuery = showMemberSearch ? memberQuery.trim() : "";
  const visibleMembers = useMemo(() => {
    if (!activeQuery) return sortedMembers;
    const needle = activeQuery.toLowerCase();
    return sortedMembers.filter((m) => m.name.toLowerCase().includes(needle));
  }, [sortedMembers, activeQuery]);
  return (
    <>
      <div className="room-sidebar-heading">
        <button className="button secondary" onClick={onBack}>
          <ChevronLeft size={18} /> Back to menu
        </button>
        <button
          className="icon-button sidebar-close"
          onClick={onClose}
          aria-label="Close room sidebar"
        >
          <X size={20} />
        </button>
      </div>
      <div className="room-sidebar-title">
        <span className="eyebrow">YOUR ROOM</span>
        <p className="room-sidebar-name">
          {room.type === "STRANGER" ? "Your next hello" : room.title}
        </p>
        <p>
          {room.participants.length} members · {room.online} online
        </p>
        {room.type === "STRANGER" && (
          <button
            className="button small stranger-next"
            disabled={busy}
            onClick={() => onNext?.()}
          >
            <Shuffle size={16} /> Next
          </button>
        )}
      </div>
      {isOwner && room.type === "SHARED_GROUP" && (
        <section className="room-invite-panel" aria-label="Room invitation">
          <button className="button small" disabled={busy} onClick={onInvite}>
            <Link size={16} /> Invite people
          </button>
          {room.shareUrl && (
            <div className="invite-link-field">
              <input
                ref={inviteLink}
                readOnly
                value={room.shareUrl}
                aria-label="Room invite link"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                className="icon-button"
                aria-label="Copy room invite link"
                title="Copy room invite link"
                onClick={() => onCopyInvite(room.shareUrl!, inviteLink.current)}
              >
                <Copy size={17} />
              </button>
            </div>
          )}
          <p>
            {room.verified_only
              ? "People with this link need to sign in before joining."
              : "Anyone with the link can request to join. You approve each request."}
          </p>
        </section>
      )}
      {isOwner && onGameMessage && (
        <GamesPanel
          key={room.id}
          members={room.participants.filter((m) => m.id !== user?.id)}
          busy={busy}
          onSend={onGameMessage}
        />
      )}
      {room.type === "SHARED_GROUP" && (
        <section
          className="join-queue"
          aria-label="Join requests"
          aria-live="polite"
        >
          <h3>
            Join requests{" "}
            <span>{pending.length ? `${pending.length} pending` : "none"}</span>
          </h3>
          {isOwner ? (
            <>
              {!pending.length && (
                <p className="member-help">
                  New link visitors will appear here. Accept, decline, or ignore
                  them — ignoring leaves them pending.
                </p>
              )}
              {pending.length > 0 && (
                <div className="join-queue-list">
                  {pending.map((r) => (
                    <article key={r.id} className="join-request">
                      <div>
                        <span className="avatar">
                          {r.displayName[0] || "?"}
                        </span>
                        <div className="member-identity">
                          <strong>
                            {r.displayName}
                            {r.verified && (
                              <Check size={13} aria-label="Verified" />
                            )}
                          </strong>
                          <span className="member-presence">
                            <Clock size={12} /> requested{" "}
                            {new Date(r.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="join-request-actions">
                        <button
                          className="button small"
                          disabled={busy}
                          onClick={() => onRespondJoin?.(r.id, true)}
                        >
                          Accept
                        </button>
                        <button
                          className="member-action"
                          disabled={busy}
                          onClick={() => onRespondJoin?.(r.id, false)}
                        >
                          Decline
                        </button>
                      </div>
                      <label>
                        <span>
                          Reason for declining (optional, shown to them)
                        </span>
                        <input
                          placeholder="e.g. Room is full right now"
                          maxLength={300}
                          value={rejectReasons[r.id] || ""}
                          onChange={(e) =>
                            onRejectReasonChange?.(r.id, e.target.value)
                          }
                        />
                      </label>
                    </article>
                  ))}
                </div>
              )}
              {decided.length > 0 && (
                <details className="member-more-actions">
                  <summary>Recent decisions</summary>
                  {decided.map((r) => (
                    <p key={r.id} className="member-help">
                      {r.displayName} · {r.status.toLowerCase()}
                      {r.reason ? `: ${r.reason}` : ""}
                    </p>
                  ))}
                </details>
              )}
            </>
          ) : (
            <p className="member-help">
              {pending.length
                ? `${pending.length} request${pending.length > 1 ? "s" : ""} waiting for host approval.`
                : "No pending requests. New link visitors need host approval."}
            </p>
          )}
          {(room.pendingJoinCount || 0) > 0 && !isOwner && (
            <p className="pending-note" role="status">
              Pending approval — the host has been notified.
            </p>
          )}
        </section>
      )}
      <section className="room-members" aria-label="Room members">
        <h3>
          Members <span>{room.participants.length}</span>
        </h3>
        {showMemberSearch && (
          <div className="room-members-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder={`Filter ${room.participants.length} members…`}
              aria-label="Filter members"
            />
            {memberQuery && (
              <button
                type="button"
                className="icon-button room-members-clear"
                aria-label="Clear member filter"
                onClick={() => setMemberQuery("")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
        {activeQuery && visibleMembers.length > 0 && (
          <p className="member-help room-members-status" role="status">
            Showing {visibleMembers.length} of {room.participants.length}
          </p>
        )}
        {visibleMembers.length ? (
          <div className="room-members-list">
            {visibleMembers.map((member) => {
              const muted = Boolean(
                member.mutedUntil && Date.parse(member.mutedUntil) > Date.now(),
              );
              const blocked = blocks.some((b) => b.id === member.id);
              const showBadges =
                member.id === room.creator_id || muted || blocked;
              const aslText =
                member.asl &&
                !(room.type === "STRANGER" && member.id === user?.id)
                  ? [
                      member.asl.age ? `Age ${member.asl.age}` : "",
                      member.asl.gender,
                      member.asl.region,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "";
              return (
                <article
                  className="participant"
                  key={member.id}
                  aria-label={`Member ${member.name}`}
                >
                  <div>
                    <PersonAvatar name={member.name} picture={member.picture} />
                    <div className="member-identity">
                      <strong>
                        {member.name}
                        {member.id === user?.id && " (you)"}
                        {member.verified && (
                          <Check size={13} aria-label="Verified" />
                        )}
                      </strong>
                      <span className="member-presence">
                        <i className={member.online ? "online" : ""} />
                        {member.online ? "Online" : "Away"}
                      </span>
                    </div>
                  </div>
                  {showBadges && (
                    <div className="member-badges">
                      {member.id === room.creator_id && (
                        <span className="host-badge">
                          <Shield size={11} /> Host · moderator
                        </span>
                      )}
                      {muted && <span className="muted-badge">Muted</span>}
                      {blocked && (
                        <span className="blocked-badge">Blocked by you</span>
                      )}
                    </div>
                  )}
                  {aslText && <p className="member-profile">{aslText}</p>}
                  {member.id !== user?.id && (
                    <>
                      {(isOwner || room.type !== "STRANGER") && (
                        <div className="participant-actions">
                          {isOwner && (
                            <button
                              className={
                                muted ? "member-action active" : "member-action"
                              }
                              disabled={busy}
                              aria-label={`${muted ? "Unmute" : "Mute"} ${member.name}`}
                              title={
                                muted ? "Unmute member" : "Mute for 30 minutes"
                              }
                              onClick={() =>
                                onModerate(muted ? "UNMUTE" : "MUTE", member.id)
                              }
                            >
                              {muted ? (
                                <Volume2 size={14} />
                              ) : (
                                <VolumeX size={14} />
                              )}
                              {muted ? "Unmute" : "Mute"}
                            </button>
                          )}
                          {["SHARED_GROUP", "AVAILABLE_TONIGHT"].includes(
                            room.type,
                          ) && (
                            <button
                              className="member-action"
                              disabled={
                                busy ||
                                blocked ||
                                requested?.has(`${member.id}:CONTACT`) ||
                                !user?.verified ||
                                !member.verified
                              }
                              title={
                                blocked
                                  ? "Unblock them to add as a contact"
                                  : requested?.has(`${member.id}:CONTACT`)
                                    ? "Contact request already sent"
                                    : user?.verified && member.verified
                                      ? "Send a contact request"
                                      : "Both of you need a verified email to add contacts"
                              }
                              aria-label={`Add ${member.name} as contact`}
                              onClick={() => onRequest(member.id, "CONTACT")}
                            >
                              <UserPlus size={14} />
                              {requested?.has(`${member.id}:CONTACT`)
                                ? "Requested"
                                : "Add"}
                            </button>
                          )}
                          {room.type !== "STRANGER" && (
                            <button
                              className={
                                blocked
                                  ? "member-action active"
                                  : "member-action"
                              }
                              disabled={busy}
                              aria-label={`${blocked ? "Unblock" : "Block"} ${member.name}`}
                              onClick={() => onToggleBlock(member.id)}
                            >
                              {blocked ? (
                                <UserCheck size={14} />
                              ) : (
                                <UserX size={14} />
                              )}
                              {blocked ? "Unblock" : "Block"}
                            </button>
                          )}
                        </div>
                      )}
                      {["SHARED_GROUP", "AVAILABLE_TONIGHT"].includes(
                        room.type,
                      ) &&
                        (!user?.verified || !member.verified) && (
                          <p className="member-help">
                            {user?.verified
                              ? "They haven't verified their email yet, so they can't be added."
                              : "Verify your email to add contacts."}
                          </p>
                        )}
                      {muted && isOwner && (
                        <p className="member-help">
                          Cannot send messages until you unmute them or 30
                          minutes pass.
                        </p>
                      )}
                      {blocked && (
                        <p className="member-help">
                          Their messages are hidden from you. Unblock to see
                          them again.
                        </p>
                      )}
                      {(isOwner ||
                        (user?.verified &&
                          member.verified &&
                          (room.type !== "STRANGER" || room.asl_revealed)) ||
                        ["PRIVATE", "CONTACT"].includes(room.type)) && (
                        <details className="member-more-actions">
                          <summary>More actions</summary>
                          {user?.verified &&
                            member.verified &&
                            (room.type !== "STRANGER" || room.asl_revealed) && (
                              <>
                                <button
                                  disabled={busy || blocked}
                                  onClick={() =>
                                    onRequest(member.id, "PRIVATE")
                                  }
                                >
                                  Request private chat
                                </button>
                                {/* Quick chat adds from the profile card instead. */}
                                {![
                                  "SHARED_GROUP",
                                  "AVAILABLE_TONIGHT",
                                  "STRANGER",
                                ].includes(room.type) && (
                                  <button
                                    disabled={busy || blocked}
                                    onClick={() =>
                                      onRequest(member.id, "CONTACT")
                                    }
                                  >
                                    Request to add contact
                                  </button>
                                )}
                              </>
                            )}
                          {/* No video calls in quick chat. */}
                          {["PRIVATE", "CONTACT"].includes(room.type) && (
                            <button
                              disabled={busy || blocked}
                              onClick={() => onVideoInvite(member.id)}
                            >
                              <Video size={15} /> Invite to video call
                            </button>
                          )}
                          {isOwner && (
                            <button
                              className="danger"
                              disabled={busy}
                              onClick={() => onModerate("REMOVE", member.id)}
                            >
                              Remove from room
                            </button>
                          )}
                        </details>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="member-help room-members-status" role="status">
            No members match “{activeQuery}”.
          </p>
        )}
        {room.participants.length >= 100 && (
          <p className="muted room-members-cap">
            Showing the first 100 members.
          </p>
        )}
      </section>
      {isOwner && (
        <section className="owner-controls" aria-label="Host controls">
          <h3>Host controls</h3>
          <p className="form-note">
            Mute stops a member from chatting. Removing asks for a reason so
            they understand why. Block hides their messages from you.
          </p>
          <button
            className="button secondary small"
            disabled={busy}
            onClick={onEditRoom}
          >
            Edit room & message pace
          </button>
          <button
            className="danger"
            disabled={busy}
            onClick={() => onModerate("CLOSE")}
          >
            Close room
          </button>
        </section>
      )}
      <button className="room-report-button" onClick={onReportRoom}>
        <Flag size={16} /> Report room
      </button>
    </>
  );
}
