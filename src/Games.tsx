import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Dices,
  Flame,
  Layers,
  MessageCircleQuestion,
  Send,
  Shuffle,
  Users,
  Video,
} from "lucide-react";
import {
  dareCards,
  decks,
  drawPrompt,
  levels,
  modes,
  wheelRotation,
  type Kind,
  type Level,
  type Mode,
} from "./truthOrDareDecks";

type Member = { id: string; name: string };
type GameProps = {
  level: Level;
  members: Member[];
  busy: boolean;
  onSend: (text: string) => void;
};
const games: {
  id: string;
  name: string;
  blurb: string;
  icon: ReactNode;
  Play: (props: GameProps) => ReactNode;
}[] = [
  {
    id: "truth-or-dare",
    name: "Truth or Dare",
    blurb: "Spin the wheel, then ask a truth or a dare.",
    icon: <Dices size={18} />,
    Play: TruthOrDare,
  },
  {
    id: "dare-cards",
    name: "Dare Cards",
    blurb: "Spin the wheel and deal a ready-made dare.",
    icon: <Layers size={18} />,
    Play: DareCards,
  },
];
const SPIN_MS = 3500; // matches .name-wheel transition in style.css
const slices = [
  "var(--accent)",
  "var(--pop-lilac)",
  "var(--pop-mint)",
  "var(--pop-pink)",
];

// Slice colour that never matches its neighbours, including the wrap-around.
function sliceColor(i: number, count: number) {
  const c = slices.length;
  return slices[i === count - 1 && count > 1 && i % c === 0 ? 1 : i % c];
}

export function GamesPanel({
  members,
  busy,
  onSend,
}: Omit<GameProps, "level">) {
  const [level, setLevel] = useState<Level>("easy");
  const [game, setGame] = useState<string | null>(null);
  return (
    <section className="games-panel" aria-label="Games">
      <h3>
        Games <span>Host</span>
      </h3>
      <div className="game-levels" role="radiogroup" aria-label="Game level">
        {(Object.keys(levels) as Level[]).map((l) => (
          <button
            key={l}
            role="radio"
            aria-checked={level === l}
            className={`level-${l}`}
            onClick={() => setLevel(l)}
          >
            {l === "spicy" && <Flame size={13} aria-hidden="true" />}
            {levels[l]}
          </button>
        ))}
      </div>
      {level === "spicy" && (
        <p className="game-warning">
          Adults only. Check everyone in the room is up for it.
        </p>
      )}
      <p className="game-rules">
        Playing is optional and anyone can skip or say no. No nudes, nothing
        illegal or unsafe, and no contact without a yes.{" "}
        <a href="/terms.html#games" target="_blank" rel="noopener">
          Game rules
        </a>
      </p>
      {games.map(({ id, name, blurb, icon, Play }) => {
        const open = game === id;
        return (
          <article
            key={id}
            className={`game-card game-${id}${open ? " open" : ""}`}
          >
            <button
              className="game-card-head"
              aria-expanded={open}
              onClick={() => setGame(open ? null : id)}
            >
              <span className="game-icon" aria-hidden="true">
                {icon}
              </span>
              <span className="game-title">
                <strong>{name}</strong>
                <small>{blurb}</small>
              </span>
              <ChevronDown size={18} aria-hidden="true" className="chevron" />
            </button>
            {open &&
              (members.length ? (
                <Play
                  level={level}
                  members={members}
                  busy={busy}
                  onSend={onSend}
                />
              ) : (
                <p className="game-empty">
                  Invite people to the room to start playing.
                </p>
              ))}
          </article>
        );
      })}
    </section>
  );
}

// The spinning name wheel both games share. Calls onLanded with the pick.
function NameWheel({
  members,
  busy,
  lastId,
  onSpin,
  onLanded,
}: {
  members: Member[];
  busy: boolean;
  lastId: string | null;
  onSpin: () => void;
  onLanded: (member: Member) => void;
}) {
  const [spinning, setSpinning] = useState(false);
  const [angle, setAngle] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  // Collapsing the game mid-spin cancels the pick instead of posting an orphan.
  useEffect(() => () => clearTimeout(timer.current), []);
  function spin() {
    if (spinning) return;
    // Avoid landing on the same person twice in a row when possible.
    const choices =
      members.length > 1 ? members.filter((m) => m.id !== lastId) : members;
    const next = choices[Math.floor(Math.random() * choices.length)];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSpinning(true);
    onSpin();
    setAngle((a) => wheelRotation(a, members.indexOf(next), members.length));
    timer.current = window.setTimeout(
      () => {
        setSpinning(false);
        onLanded(next);
      },
      reduced ? 0 : SPIN_MS,
    );
  }
  const slice = 360 / members.length;
  return (
    <>
      <div className="name-wheel-frame">
        <span className="name-wheel-pointer" aria-hidden="true" />
        <div
          className="name-wheel"
          aria-hidden="true"
          style={{
            transform: `rotate(${angle}deg)`,
            background:
              members.length === 1
                ? slices[0]
                : `conic-gradient(${members
                    .map(
                      (_, i) =>
                        `${sliceColor(i, members.length)} ${i * slice}deg ${(i + 1) * slice}deg`,
                    )
                    .join(", ")})`,
          }}
        >
          {members.length > 1 &&
            members.map((_, i) => (
              <i
                key={i}
                className="name-wheel-divider"
                style={{ transform: `rotate(${i * slice}deg)` }}
              />
            ))}
          {members.map((m, i) => (
            <span
              key={m.id}
              style={{
                transform: `rotate(${(i + 0.5) * slice - 90}deg)`,
                color:
                  sliceColor(i, members.length) === slices[0]
                    ? "var(--on-accent)"
                    : undefined,
              }}
            >
              {m.name.length > 10 ? `${m.name.slice(0, 9)}…` : m.name}
            </span>
          ))}
        </div>
        <span className="name-wheel-hub" aria-hidden="true">
          <Dices size={18} />
        </span>
      </div>
      <button
        className="button small game-spin"
        disabled={busy || spinning}
        onClick={spin}
      >
        {spinning ? "Spinning…" : lastId ? "Spin again" : "Spin the wheel"}
      </button>
    </>
  );
}

function TruthOrDare({ level, members, busy, onSend }: GameProps) {
  const [player, setPlayer] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ kind: Kind; text: string } | null>(null);
  const used = useRef(new Set<string>());
  const current = members.find((m) => m.id === player);
  // The deck only suggests; the host edits or replaces it before sending.
  function suggest(kind: Kind) {
    setDraft({ kind, text: drawPrompt(decks[level][kind], used.current) });
  }
  function send() {
    const text = draft?.text.trim();
    if (!current || !draft || !text) return;
    onSend(
      `${draft.kind === "truth" ? "🗣️ Truth" : "🔥 Dare"} for ${current.name} (${levels[level]}): ${text}`,
    );
    setDraft(null);
  }
  return (
    <div className="game-play">
      <NameWheel
        members={members}
        busy={busy}
        lastId={player}
        onSpin={() => {
          setPlayer(null);
          setDraft(null);
        }}
        onLanded={(next) => {
          setPlayer(next.id);
          onSend(
            `🎡 Truth or Dare · ${levels[level]} — the wheel picked ${next.name}! Truth or dare?`,
          );
        }}
      />
      <p className="sr-only" aria-live="polite">
        {current ? `${current.name} is up.` : ""}
      </p>
      {current && (
        <div className="game-turn">
          <p>
            <strong>{current.name}</strong> is up — pick truth or dare
          </p>
          {(["truth", "dare"] as Kind[]).map((kind) => (
            <button
              key={kind}
              className={`game-choice ${kind}`}
              aria-pressed={draft?.kind === kind}
              disabled={busy}
              onClick={() => suggest(kind)}
            >
              {kind === "truth" ? (
                <MessageCircleQuestion size={16} aria-hidden="true" />
              ) : (
                <Flame size={16} aria-hidden="true" />
              )}
              {kind === "truth" ? "Truth" : "Dare"}
            </button>
          ))}
          {draft && (
            <form
              className={`game-draft ${draft.kind}`}
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <label htmlFor="game-draft-text">
                {draft.kind === "truth" ? "Truth" : "Dare"} for {current.name}
              </label>
              <textarea
                id="game-draft-text"
                rows={3}
                maxLength={300}
                value={draft.text}
                placeholder={`Write a ${draft.kind} for ${current.name}…`}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              />
              <div className="game-draft-actions">
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => suggest(draft.kind)}
                >
                  <Shuffle size={14} aria-hidden="true" /> Suggest another
                </button>
                <button
                  className="button small"
                  disabled={busy || !draft.text.trim()}
                >
                  <Send size={14} aria-hidden="true" /> Send
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {!current && (
        <p className="game-hint">The pick is announced in the chat.</p>
      )}
    </div>
  );
}

// Spin, and the chosen person is dealt a preset dare card straight away.
function DareCards({ level, members, busy, onSend }: GameProps) {
  const [card, setCard] = useState<{
    member: Member;
    text: string;
    level: Level;
    mode: Mode;
  } | null>(null);
  const [dealt, setDealt] = useState(0);
  const [mode, setMode] = useState<Mode>("remote");
  const used = useRef(new Set<string>());
  const tag = `${levels[level]} · ${modes[mode]}`;
  function deal(member: Member, again = false) {
    const text = drawPrompt(dareCards[mode][level], used.current);
    setCard({ member, text, level, mode });
    setDealt((n) => n + 1);
    onSend(
      `🃏 ${again ? "New dare card" : "Dare card"} for ${member.name} (${tag}): ${text}`,
    );
  }
  return (
    <div className="game-play">
      <div
        className="game-levels game-modes"
        role="radiogroup"
        aria-label="Where are you playing?"
      >
        {(Object.keys(modes) as Mode[]).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
          >
            {m === "remote" ? (
              <Video size={13} aria-hidden="true" />
            ) : (
              <Users size={13} aria-hidden="true" />
            )}
            {modes[m]}
          </button>
        ))}
      </div>
      <p className="game-hint">
        {mode === "remote"
          ? "Everyone on their own phone. Dares are done on video, voice or photo."
          : "Everyone in the same place. Cards with other people need their yes."}
      </p>
      <NameWheel
        members={members}
        busy={busy}
        lastId={card?.member.id ?? null}
        onSpin={() => setCard(null)}
        onLanded={(m) => deal(m)}
      />
      <p className="sr-only" aria-live="polite">
        {card ? `Dare card for ${card.member.name}: ${card.text}` : ""}
      </p>
      {card ? (
        <>
          <figure key={dealt} className={`dare-card level-${card.level}`}>
            <figcaption>
              <span>Dare card</span>
              <span>{levels[card.level]}</span>
            </figcaption>
            <p className="dare-card-for">
              For {card.member.name} · {modes[card.mode]}
            </p>
            <blockquote>{card.text}</blockquote>
            {card.mode === "inPerson" && (
              <p className="dare-card-consent">Anyone can say no.</p>
            )}
            <Layers size={16} aria-hidden="true" className="dare-card-mark" />
          </figure>
          <button
            className="button small secondary game-spin"
            disabled={busy}
            onClick={() => deal(card.member, true)}
          >
            <Shuffle size={14} aria-hidden="true" /> Deal another card
          </button>
        </>
      ) : (
        <p className="game-hint">The card is posted in the chat.</p>
      )}
    </div>
  );
}
