import { Realtime } from "./realtime";
import { RoomSidebar } from "./RoomSidebar";
import { JoinRoomForm } from "./JoinRoomForm";
import { ThemeSettings } from "./ThemeSettings";
import { ProfilePicture } from "./ProfilePicture";
import { isPresetAvatar, PersonAvatar } from "./PresetAvatar";
import { DistanceMap } from "./DistanceMap";
import { QuickChatAvatarPicker } from "./QuickChatAvatarPicker";
import { QuickChatDisclosure } from "./QuickChatDisclosure";
import { useTheme } from "./useTheme";
import { Toast, type ToastMessage, type ToastTone } from "./Toast";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Sparkles,
  Compass,
  Shuffle,
  Users,
  Link,
  Copy,
  MessageCircle,
  MessageSquare,
  Plus,
  ArrowUpRight,
  ArrowRight,
  Search,
  Shield,
  UserRound,
  LogOut,
  Menu,
  X,
  Send,
  Paperclip,
  Video,
  Flag,
  Clock,
  CircleAlert,
  Bell,
  MapPin,
  ChevronDown,
  ChevronLeft,
  Check,
  Download,
  Globe,
  Radio,
  Palette,
  Archive,
  Coffee,
  Smile,
  Trash2,
} from "lucide-react";
import {
  categories,
  QUICK_CHAT_SEARCH_TIMEOUT_MS,
  MATCH_AGE_MIN_SPAN,
  matchAgeRangeOk,
  type User,
  type Room,
  type Message,
  type Settings as AppSettings,
  type Profile,
} from "@charoo/contracts";
import { api, setCsrf, getCsrf, randomUUID, isTransientError } from "./api";
import { mergeLatest, prependOlder, type MessagePage } from "./message-pages";
// Shown in random order while a quick chat is searching or connecting.
const MATCH_PHRASES = [
  "Connecting…",
  "Finding the right person for you…",
  "Almost there…",
  "The one is coming…",
];
const MATCH_PHRASE_MS = 2400;
const nextMatchPhrase = (current: number) => {
  const pick = Math.floor(Math.random() * (MATCH_PHRASES.length - 1));
  return pick >= current ? pick + 1 : pick;
};
// Chat traffic shaping: keep realtime chat well under the per-IP HTTP limit.
const REFRESH_BATCH_MS = 150;
const REFRESH_RETRY_MS = 5000;
const TYPING_SEND_INTERVAL_MS = 3000;
const TYPING_DISPLAY_MS = 4500;
import { IncomingCall } from "./IncomingCall";
import type { CallEndReason } from "./Call";
const VideoCall = lazy(() =>
  import("./Call").then((m) => ({ default: m.VideoCall })),
);
type Page =
  | "tonight"
  | "strangers"
  | "groups"
  | "contacts"
  | "profile"
  | "admin";
function Modal({
  title,
  children,
  onClose,
  className,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      className={className}
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
const field = (form: HTMLFormElement, name: string) =>
  String(new FormData(form).get(name) || "");
function ConversationPreview() {
  return (
    <div className="conversation-preview" aria-hidden="true">
      <div className="preview-room-heading">
        <span className="preview-room-icon">
          <Coffee size={20} />
        </span>
        <div>
          <strong>The little coffee corner</strong>
          <small>A room for a good catch-up</small>
        </div>
        <span className="preview-online">
          <i /> Live
        </span>
      </div>
      <div className="preview-chat-line">
        <span className="preview-person peach">J</span>
        <div>
          <small>Jamie</small>
          <p>Anyone else taking a coffee break?</p>
        </div>
      </div>
      <div className="preview-chat-line reply">
        <div>
          <small>You</small>
          <p>
            Perfect timing. Just made a cup <Coffee size={14} />
          </p>
        </div>
      </div>
      <div className="preview-chat-line">
        <span className="preview-person lilac">A</span>
        <div>
          <small>Alex</small>
          <p>Okay, this is my kind of room.</p>
        </div>
      </div>
      <div className="preview-room-footer">
        <span className="preview-typing">
          <i />
          <i />
          <i />
        </span>{" "}
        A new conversation is just a hello away.
      </div>
    </div>
  );
}
const profileFromForm = (
  form: HTMLFormElement,
  previous?: Profile,
): Profile => ({
  bio: "",
  interests: [],
  aslVisibility: "private",
  quickChatAvatar: "photo",
  ...previous,
  displayName: field(form, "displayName").trim(),
  age: field(form, "age") ? Number(field(form, "age")) : null,
  gender: field(form, "gender"),
  region: field(form, "region").trim(),
});
function JoinProfileFields({ profile }: { profile?: Profile }) {
  const sexes = ["Male", "Female", "Other"];
  return (
    <>
      <label>
        Nickname
        <input
          name="displayName"
          required
          minLength={2}
          maxLength={40}
          autoComplete="nickname"
          placeholder="What should we call you?"
          defaultValue={profile?.displayName || ""}
        />
      </label>
      <div className="form-grid">
        <label>
          Age (optional)
          <input
            type="number"
            name="age"
            min={18}
            max={120}
            step={1}
            placeholder="Optional"
            defaultValue={profile?.age ?? ""}
          />
        </label>
        <label>
          Sex (optional)
          <select
            name="gender"
            aria-label="Sex (optional)"
            defaultValue={profile?.gender || ""}
          >
            <option value="">Prefer not to say</option>
            {profile?.gender && !sexes.includes(profile.gender) && (
              <option value={profile.gender}>{profile.gender}</option>
            )}
            {sexes.map((sex) => (
              <option key={sex}>{sex}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Location (optional)
        <input
          name="region"
          maxLength={80}
          autoComplete="address-level2"
          placeholder="City or region only"
          defaultValue={profile?.region || ""}
        />
      </label>
    </>
  );
}
// "Join as": how a person appears inside one group room.
function JoinAsFields({
  user,
  avatar,
  onAvatar,
  photoVersion,
  disabled,
}: {
  user: User;
  avatar: string;
  onAvatar: (id: string) => void;
  photoVersion: number;
  disabled: boolean;
}) {
  return (
    <>
      <QuickChatAvatarPicker
        displayName={user.displayName}
        value={avatar}
        onChange={onAvatar}
        photoVersion={photoVersion}
        disabled={disabled}
        legend="Join as"
        note="Members of this room see this picture."
      />
      <div className="form-grid">
        <label>
          Age (optional)
          <input
            type="number"
            name="personaAge"
            min={18}
            max={120}
            step={1}
            placeholder="Optional"
            defaultValue={user.profile.age ?? ""}
          />
        </label>
        <label>
          Location (optional)
          <input
            name="personaRegion"
            maxLength={80}
            placeholder="City or region"
            defaultValue={user.profile.region}
          />
        </label>
      </div>
    </>
  );
}
const personaFromForm = (form: HTMLFormElement, avatar: string) => ({
  avatar,
  age: field(form, "personaAge") ? Number(field(form, "personaAge")) : null,
  region: field(form, "personaRegion").trim(),
});
// Quick-chat distance limit, kept on this device. null means anywhere.
// The slider is continuous on a log scale so short distances get fine control.
const KM_MIN = 5,
  KM_MAX = 1000;
const kmAt = (t: number) =>
  Math.round(KM_MIN * (KM_MAX / KM_MIN) ** Math.min(1, Math.max(0, t)));
const positionOf = (km: number) =>
  Math.log(km / KM_MIN) / Math.log(KM_MAX / KM_MIN);
const savedMaxKm = (): number | null => {
  const v = Number(localStorage.getItem("charoo.maxKm"));
  return Number.isInteger(v) && v >= KM_MIN && v <= 20000
    ? Math.min(v, KM_MAX)
    : null;
};
// Quick-chat age range, kept on this device. Empty bound means open-ended.
const savedAge = (key: "minAge" | "maxAge"): number | null => {
  const v = Number(localStorage.getItem(`charoo.${key}`));
  return Number.isInteger(v) && v >= 18 && v <= 120 ? v : null;
};
const matchSearch = () => {
  const minAge = savedAge("minAge"),
    maxAge = savedAge("maxAge");
  // The server rejects a too-narrow range; AgeRange warns, and the search
  // runs without an age limit meanwhile.
  const ok = matchAgeRangeOk(minAge, maxAge);
  return {
    maxKm: savedMaxKm(),
    minAge: ok ? minAge : null,
    maxAge: ok ? maxAge : null,
  };
};
// One-tap ranges; each spans at least MATCH_AGE_MIN_SPAN years.
const AGE_PRESETS: [number, number | null][] = [
  [18, 25],
  [26, 33],
  [34, null],
];
function AgeRange() {
  const [ages, setAges] = useState(() => ({
    minAge: savedAge("minAge"),
    maxAge: savedAge("maxAge"),
  }));
  const inRange = (v: number | null) =>
    v == null || (Number.isInteger(v) && v >= 18 && v <= 120);
  const valid = (a: typeof ages) =>
    inRange(a.minAge) &&
    inRange(a.maxAge) &&
    matchAgeRangeOk(a.minAge, a.maxAge);
  const ok = valid(ages);
  const save = (next: typeof ages) => {
    setAges(next);
    // Store both bounds or neither, so the search matches the warning.
    const store = valid(next);
    for (const k of ["minAge", "maxAge"] as const) {
      const n = next[k];
      if (store && n != null) localStorage.setItem(`charoo.${k}`, String(n));
      else localStorage.removeItem(`charoo.${k}`);
    }
  };
  const bound = (key: "minAge" | "maxAge", label: string) => (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={18}
        max={120}
        placeholder="Any"
        aria-invalid={!ok}
        aria-describedby={ok ? undefined : "age-range-error"}
        value={ages[key] ?? ""}
        onChange={(e) => {
          const v = e.target.value === "" ? null : Number(e.target.value);
          save({ ...ages, [key]: v });
        }}
      />
    </label>
  );
  return (
    <fieldset className="age-range">
      <legend>Match age</legend>
      <div className="distance-controls">
        {AGE_PRESETS.map(([minAge, maxAge]) => {
          const on = ages.minAge === minAge && ages.maxAge === maxAge;
          return (
            <button
              key={minAge}
              type="button"
              className="button small secondary"
              aria-pressed={on}
              // Pressing the active preset clears the range.
              onClick={() =>
                save(on ? { minAge: null, maxAge: null } : { minAge, maxAge })
              }
            >
              {maxAge ? `${minAge}–${maxAge}` : `${minAge}+`}
            </button>
          );
        })}
      </div>
      <div className="age-range-inputs">
        {bound("minAge", "From")}
        {bound("maxAge", "To")}
      </div>
      {!ok && (
        <small id="age-range-error" className="form-error" role="alert">
          Make the range at least {MATCH_AGE_MIN_SPAN} years wide (ages 18–120).
          Until then quick chat ignores age.
        </small>
      )}
      <small className="form-note">
        Both people's ranges apply. While a range is set, people who haven't
        added their age are skipped. Ages are self-reported.
      </small>
    </fieldset>
  );
}
// One-time device position for the map; falls back to the network estimate.
const deviceLocation = () =>
  new Promise<{ lat: number; lon: number } | null>((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { maximumAge: 5 * 60000, timeout: 8000 },
    );
  });
function DistanceSlider() {
  const mapRequest = useRef(0);
  const [km, setKm] = useState(savedMaxKm),
    // Where "No limit" returns to when switched off.
    [lastKm, setLastKm] = useState(() => savedMaxKm() ?? 50),
    [map, setMap] = useState<
      "closed" | "loading" | "none" | { lat: number; lon: number }
    >("closed");
  const choose = (next: number | null) => {
    setKm(next);
    if (next) {
      setLastKm(next);
      localStorage.setItem("charoo.maxKm", String(next));
    } else localStorage.removeItem("charoo.maxKm");
  };
  const label = km ? `Up to ${km} km` : "No limit";
  // Thumb position is local state so dragging stays fluid; the saved km is
  // rounded from it.
  const [pos, setPos] = useState(() => positionOf(savedMaxKm() ?? 50));
  useEffect(() => {
    // Only follow external changes (e.g. "No limit" toggled back on).
    if (km && kmAt(pos) !== km) setPos(positionOf(Math.min(KM_MAX, km)));
  }, [km]);
  return (
    <div className="distance-slider">
      <label htmlFor="match-distance">
        <span>
          Match distance <strong>{label}</strong>
        </span>
      </label>
      <input
        id="match-distance"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={pos}
        aria-valuetext={label}
        onChange={(e) => {
          const t = Number(e.target.value);
          setPos(t);
          choose(kmAt(t));
        }}
      />
      <div className="distance-controls">
        <button
          type="button"
          className="button small secondary"
          aria-pressed={km === null}
          onClick={() => choose(km === null ? lastKm : null)}
        >
          No limit
        </button>
        <button
          type="button"
          className="button small secondary"
          aria-expanded={map !== "closed"}
          onClick={async () => {
            // A newer click (or Hide) makes any lookup still in flight stale.
            const mine = ++mapRequest.current;
            if (map !== "closed") return setMap("closed");
            setMap("loading");
            try {
              // The device's real position beats the IP estimate, which can land
              // in the wrong province. Only map tiles (area-level) go to OSM.
              const here = await deviceLocation();
              if (mine !== mapRequest.current) return;
              if (here) return setMap(here);
              const r = await api<{ at: { lat: number; lon: number } | null }>(
                "/match/location",
              );
              if (mine === mapRequest.current) setMap(r.at ?? "none");
            } catch {
              if (mine === mapRequest.current) setMap("none");
            }
          }}
        >
          <MapPin size={14} /> {map === "closed" ? "Show on map" : "Hide map"}
        </button>
      </div>
      {map === "loading" && <p className="form-note">Finding your area…</p>}
      {map === "none" && (
        <p className="form-note">
          Your approximate location isn't available right now, so no map can be
          shown. Matching ignores the limit until it is.
        </p>
      )}
      {typeof map === "object" && <DistanceMap at={map} km={km} />}
      <small className="form-note">
        The map uses your device location if you allow it; matching uses your
        approximate network location. Both people's limits apply.
      </small>
    </div>
  );
}
export function App() {
  const {
    preferences: themePreferences,
    update: updateTheme,
    theme,
    saved: themeSaved,
  } = useTheme();
  const [themeOpen, setThemeOpen] = useState(false);
  const bootstrapped = useRef(false);
  const [online, setOnline] = useState<{
    count: number;
    users: { displayName: string; verified: boolean; self: boolean }[];
  } | null>(null);
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [page, setPage] = useState<Page>(
      location.pathname.startsWith("/admin") ? "admin" : "groups",
    ),
    [settings, setSettings] = useState<AppSettings | null>(null),
    [rooms, setRooms] = useState<Room[]>([]),
    [conversations, setConversations] = useState<Room[]>([]),
    [active, setActive] = useState<any>(null),
    [messages, setMessages] = useState<Message[]>([]),
    [draft, setDraft] = useState(""),
    [status, setStatus] = useState("Online"),
    [queue, setQueue] = useState(false),
    [modal, setModal] = useState<string | null>(null),
    [joinProfilePending, setJoinProfilePending] = useState(() =>
      Boolean(new URLSearchParams(location.hash.slice(1)).get("room")),
    ),
    [toast, setToast] = useState<ToastMessage | null>(null),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [requests, setRequests] = useState<any[]>([]),
    [contacts, setContacts] = useState<any[]>([]),
    [history, setHistory] = useState<any[]>([]),
    [sentRequests, setSentRequests] = useState<any[]>([]),
    [blocks, setBlocks] = useState<any[]>([]),
    [shareUrl, setShareUrl] = useState(""),
    [inviteCopyMessage, setInviteCopyMessage] = useState(""),
    [connected, setConnected] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [createAfterGuest, setCreateAfterGuest] = useState(false),
    [avatarDraft, setAvatarDraft] = useState("photo"),
    [photoVersion, setPhotoVersion] = useState(0),
    [myPhotoUrl, setMyPhotoUrl] = useState<string | null>(null),
    [joinRoomId, setJoinRoomId] = useState<string | null>(null),
    [avatarSaving, setAvatarSaving] = useState<string | null>(null),
    [unseenMessage, setUnseenMessage] = useState(false),
    [pending, setPending] = useState<any[]>([]),
    [reply, setReply] = useState<Message | null>(null),
    [typing, setTyping] = useState(false),
    [admin, setAdmin] = useState<any>(null),
    [adminReports, setAdminReports] = useState<any[]>([]),
    [adminRooms, setAdminRooms] = useState<any[]>([]),
    [audit, setAudit] = useState<any[]>([]),
    [adminUsers, setAdminUsers] = useState<any[]>([]),
    [adminTab, setAdminTab] = useState<
      "reports" | "rooms" | "users" | "settings"
    >("reports"),
    [adminLoading, setAdminLoading] = useState(false),
    [userSearch, setUserSearch] = useState(""),
    [calls, setCalls] = useState<any[]>([]),
    [callId, setCallId] = useState<string | null>(null),
    [callEnd, setCallEnd] = useState<{
      id: string;
      reason: CallEndReason;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [googleEnabled, setGoogleEnabled] = useState(false),
    [feedNext, setFeedNext] = useState<string | null>(null),
    [messageNext, setMessageNext] = useState<string | null>(null),
    [install, setInstall] = useState<any>(
      () => (window as any).deferredInstall ?? null,
    ),
    [installHelp, setInstallHelp] = useState(false),
    [deleteOpen, setDeleteOpen] = useState(false),
    // iOS has no install event, so offer the button whenever we're not already running installed
    [installed, setInstalled] = useState(
      () =>
        matchMedia("(display-mode: standalone)").matches ||
        (navigator as any).standalone === true,
    ),
    [adultOk, setAdultOk] = useState(false),
    [privacyOk, setPrivacyOk] = useState(false),
    [kicked, setKicked] = useState<{
      title: string;
      reason: string;
      by?: string;
    } | null>(null),
    [pendingJoin, setPendingJoin] = useState<{
      roomId: string;
      title: string;
      requestId: string;
      reason?: string | null;
      rejected?: boolean;
    } | null>(null),
    [kickTarget, setKickTarget] = useState<{
      id: string;
      name: string;
    } | null>(null),
    [kickReason, setKickReason] = useState(""),
    [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  // True from the moment a quick-chat match is found until its room loads.
  const [connecting, setConnecting] = useState(false);
  const [matchPhrase, setMatchPhrase] = useState(0);
  const ws = useRef<Realtime | null>(null),
    activeRef = useRef<any>(null),
    userRef = useRef<User | null>(null),
    callIdRef = useRef<string | null>(null),
    // The "Join as" choice for the invited room, sent with the join.
    joinPersona = useRef<ReturnType<typeof personaFromForm> | null>(null),
    queueStartedAt = useRef<number | null>(null),
    statusRef = useRef(status),
    actionRef = useRef<(e: any) => void>(() => {}),
    acks = useRef(
      new Map<string, { resolve: () => void; reject: () => void }>(),
    ),
    chatEnd = useRef<HTMLDivElement>(null),
    messagesBox = useRef<HTMLDivElement>(null),
    chatPinned = useRef(true),
    lastChatTail = useRef({ roomId: "", tail: "" }),
    shareLinkInput = useRef<HTMLInputElement>(null),
    typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    typingSentAt = useRef(0),
    refreshes = useRef(
      new Map<
        string,
        { promise: Promise<void>; again: boolean; loading: boolean }
      >(),
    ),
    refreshRetry = useRef(new Map<string, ReturnType<typeof setTimeout>>()),
    connectingRun = useRef(0),
    readMarked = useRef(new Map<string, string>()),
    opening = useRef<{
      id: string;
      intent: number;
      promise: Promise<void>;
    } | null>(null),
    // Bumped on every room open and every exit from a room; a response whose
    // intent is no longer current belongs to an abandoned navigation.
    roomIntent = useRef(0),
    // Mirrors the shown page synchronously so back-to-back updates compose.
    shownPage = useRef<MessagePage>({ messages: [], next: null });
  activeRef.current = active;
  userRef.current = user;
  callIdRef.current = callId;
  statusRef.current = status;
  const notify = (text: string, tone: ToastTone = "done") =>
    setToast((t) => ({ id: (t?.id ?? 0) + 1, text, tone }));
  const act = async (fn: () => Promise<any>) => {
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      notify((e as Error).message, "error");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const background = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message, "error");
    }
  };
  async function me() {
    const result = await api("/me");
    setUser(result.user);
    userRef.current = result.user;
    setCsrf(result.csrf);
    setSettings(result.settings);
    return result;
  }
  async function loadRooms(more = false) {
    if (!userRef.current?.verified) return;
    const result = await api(
      `/rooms?q=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}${more && feedNext ? `&before=${encodeURIComponent(feedNext)}` : ""}`,
    );
    setRooms((prev) =>
      more
        ? [
            ...prev,
            ...result.rooms.filter(
              (r: Room) => !prev.some((p) => p.id === r.id),
            ),
          ]
        : result.rooms,
    );
    setFeedNext(result.next);
  }
  async function loadSocial() {
    const [cs, rs, cts, hs, bs, vs, ss] = await Promise.all([
      api("/conversations"),
      api("/requests"),
      api("/contacts"),
      api("/quick-chat-history"),
      api("/blocks"),
      api("/calls"),
      api("/requests/sent"),
    ]);
    setConversations(cs);
    setRequests(rs);
    setContacts(cts);
    setHistory(hs);
    setSentRequests(ss);
    setBlocks(bs);
    setCalls(vs);
  }
  // Concurrent callers (search poll, "matched" event, Next) share one load.
  function openRoom(id: string): Promise<void> {
    if (
      opening.current?.id === id &&
      opening.current.intent === roomIntent.current
    )
      return opening.current.promise;
    const intent = ++roomIntent.current;
    const promise = loadRoom(id, intent).finally(() => {
      if (opening.current?.promise === promise) opening.current = null;
    });
    opening.current = { id, intent, promise };
    return promise;
  }
  function showPage(page: MessagePage) {
    shownPage.current = page;
    setMessages(page.messages);
    setMessageNext(page.next);
  }
  // A match was found: show "Connecting" immediately while the room loads.
  // A failed load must not strand the match silently (the search poll's
  // error path cannot see it once the queue is cleared): transient failures
  // retry while Connecting stays up, and a final failure surfaces the
  // server's message here, once, instead of throwing to each caller.
  async function connectMatch(id: string) {
    if (activeRef.current?.id === id) return;
    queueStartedAt.current = null;
    setQueue(false);
    setConnecting(true);
    const run = ++connectingRun.current;
    for (let attempt = 0; ; attempt++) {
      try {
        await openRoom(id);
        break;
      } catch (e) {
        if (connectingRun.current !== run) return;
        if (activeRef.current?.id === id) break;
        if (!isTransientError(e) || attempt >= 2) {
          notify((e as Error).message, "error");
          break;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, 800 * (attempt + 1)),
        );
        if (connectingRun.current !== run) return;
      }
    }
    if (connectingRun.current === run) setConnecting(false);
  }
  async function loadRoom(id: string, intent: number) {
    setMobileNav(false);
    let room, result;
    try {
      [room, result] = await Promise.all([
        api(`/rooms/${id}`),
        api(`/rooms/${id}/messages`),
      ]);
    } catch (e) {
      if (roomIntent.current !== intent) return;
      throw e;
    }
    reconcilePending(id, result.messages);
    if (roomIntent.current !== intent) return;
    setActive(room);
    activeRef.current = room;
    showPage({ messages: result.messages, next: result.next });
    queueStartedAt.current = null;
    setQueue(false);
    setDraft("");
    setReply(null);
    setTyping(false);
    typingSentAt.current = 0;
    if (ws.current?.readyState === 1)
      ws.current.send(JSON.stringify({ type: "subscribe", roomId: id }));
    await markRead(id, result.messages);
  }
  function reconcilePending(roomId: string, messages: Message[]) {
    const confirmedIds = new Set(
      messages.map((message) => message.clientMessageId),
    );
    setPending((items) =>
      items.filter(
        (item) =>
          item.roomId !== roomId || !confirmedIds.has(item.clientMessageId),
      ),
    );
  }
  // Many triggers (socket events, own sends, read receipts, polling) ask for a
  // refresh at once. Collapse them: one load per room in flight, plus at most
  // one follow-up load if more requests arrived while it ran.
  function refreshChat(roomId?: string): Promise<void> {
    const id = roomId || activeRef.current?.id;
    if (!id) return Promise.resolve();
    const running = refreshes.current.get(id);
    if (running) {
      // A load that has not started yet will already see the latest state.
      if (running.loading) running.again = true;
      return running.promise;
    }
    const entry = { again: false, loading: false, promise: Promise.resolve() };
    entry.promise = (async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, REFRESH_BATCH_MS));
        entry.loading = true;
        do {
          entry.again = false;
          await loadChat(id);
        } while (entry.again && activeRef.current?.id === id);
      } finally {
        refreshes.current.delete(id);
      }
    })();
    refreshes.current.set(id, entry);
    return entry.promise;
  }
  async function loadChat(roomId: string) {
    const room =
      activeRef.current?.id === roomId ? activeRef.current : { id: roomId };
    try {
      const [data, meta] = await Promise.all([
        api(`/rooms/${roomId}/messages`),
        api(`/rooms/${roomId}`),
      ]);
      reconcilePending(roomId, data.messages);
      if (activeRef.current?.id !== roomId) return;
      showPage(mergeLatest(shownPage.current, data));
      setActive(meta);
      await markRead(roomId, data.messages);
      const retry = refreshRetry.current.get(roomId);
      if (retry) {
        clearTimeout(retry);
        refreshRetry.current.delete(roomId);
      }
    } catch (e) {
      if (activeRef.current?.id !== roomId) return;
      const message = (e as Error).message;
      if (isTransientError(e)) {
        // Keep the conversation open; try again once things calm down.
        // Tracked per room so switching rooms cannot strand this retry.
        if (!refreshRetry.current.has(roomId))
          refreshRetry.current.set(
            roomId,
            setTimeout(() => {
              refreshRetry.current.delete(roomId);
              if (activeRef.current?.id === roomId) void refreshChat(roomId);
            }, REFRESH_RETRY_MS),
          );
        return;
      }
      setActive(null);
      activeRef.current = null;
      roomIntent.current++;
      if (/removed from this room/i.test(message)) {
        setKicked({
          title: room.title || "This room",
          reason:
            message.replace(/^.*?removed from this room:?\s*/i, "") || message,
        });
      } else {
        notify(message, "error");
      }
    }
  }
  // Only send a read receipt when someone else's newer message is unread.
  async function markRead(roomId: string, list: any[]) {
    const me = userRef.current?.id;
    const latest = [...list].reverse().find((m) => m.senderId !== me);
    if (!latest || (me && latest.readBy?.includes(me))) return;
    if (readMarked.current.get(roomId) === latest.id) return;
    readMarked.current.set(roomId, latest.id);
    try {
      await api(`/rooms/${roomId}/read`, "POST", {});
    } catch (e) {
      readMarked.current.delete(roomId);
      if (!isTransientError(e)) throw e;
    }
  }
  async function heartbeat() {
    if (!userRef.current) return;
    const value = await api("/presence", "POST", {
      status: statusRef.current,
      roomId: activeRef.current?.id,
      heartbeat: true,
    });
    setStatus(value.status);
    // A partner whose phone died sends nothing; re-read presence periodically.
    if (activeRef.current?.type === "STRANGER") void refreshChat();
  }
  async function loadAdmin(searchUsers = userSearch) {
    setAdminLoading(true);
    try {
      const [d, r, rs, us] = await Promise.all([
        api("/admin/dashboard"),
        api("/admin/reports"),
        api("/admin/rooms"),
        api(`/admin/users?q=${encodeURIComponent(searchUsers)}&limit=30`),
      ]);
      setAdmin(d);
      setAdminReports(r);
      setAdminRooms(rs);
      setAdminUsers(us);
      if (userRef.current?.role === "ADMIN")
        setAudit(await api("/admin/audit"));
    } finally {
      setAdminLoading(false);
    }
  }
  async function joinShared() {
    if (joinProfilePending) return;
    const t = new URLSearchParams(location.hash.slice(1)).get("room");
    if (t) {
      try {
        const result = await api("/shared/join", "POST", {
          token: t,
          persona: joinPersona.current ?? undefined,
        });
        if (result.pending) {
          setPendingJoin({
            roomId: result.roomId,
            title: result.title || "This room",
            requestId: result.requestId,
          });
          notify("Request sent. The host will review it shortly.", "wait");
          return;
        }
        await openRoom(result.id);
        await loadSocial();
        const params = new URLSearchParams(location.hash.slice(1));
        if (params.get("room") === t) {
          params.delete("room");
          window.history.replaceState(
            null,
            "",
            `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
          );
        }
      } catch (e) {
        setJoinProfilePending(true);
        throw e;
      }
    }
  }
  async function checkPendingJoin() {
    if (!pendingJoin || pendingJoin.rejected) return;
    try {
      const s = await api(`/rooms/${pendingJoin.roomId}/join-status`);
      if (s.status === "APPROVED") {
        setPendingJoin(null);
        await openRoom(pendingJoin.roomId);
        await loadSocial();
        const params = new URLSearchParams(location.hash.slice(1));
        params.delete("room");
        window.history.replaceState(
          null,
          "",
          `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
        );
        notify("Your request was accepted. Welcome in.");
      } else if (s.status === "REJECTED") {
        setPendingJoin((p) =>
          p ? { ...p, rejected: true, reason: s.reason } : p,
        );
      } else if (s.status === "REMOVED") {
        setPendingJoin(null);
        setKicked({
          title: s.title || pendingJoin.title,
          reason: s.reason || "You were removed from this room",
        });
      }
    } catch {}
  }
  // Incoming call: a two-beep ring every 2 s plus vibration until it is
  // answered, declined, times out or the call window opens.
  const incomingCall = calls.find(
      (c) => c.state === "RINGING" && c.target_id === user?.id,
    ),
    bannerCall = calls.find((c) => c !== incomingCall),
    openCall = calls.find((c) => c.id === callId),
    // Right after dialing the record may not be loaded yet: that is our call.
    callIsMine = !openCall || openCall.caller_id === user?.id;
  const ringingId = !callId && incomingCall ? incomingCall.id : null;
  useEffect(() => {
    if (!ringingId) return;
    let audio: AudioContext | undefined;
    try {
      audio = new AudioContext();
    } catch {}
    const ring = () => {
      navigator.vibrate?.([400, 200, 400]);
      if (!audio || audio.state !== "running")
        return void audio?.resume().catch(() => {});
      for (const at of [0, 0.5]) {
        const tone = audio.createOscillator(),
          gain = audio.createGain();
        tone.frequency.value = 660;
        gain.gain.setValueAtTime(0.12, audio.currentTime + at);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + at + 0.4,
        );
        tone.connect(gain).connect(audio.destination);
        tone.start(audio.currentTime + at);
        tone.stop(audio.currentTime + at + 0.4);
      }
    };
    ring();
    const timer = setInterval(ring, 2000);
    return () => {
      clearInterval(timer);
      navigator.vibrate?.(0);
      audio?.close().catch(() => {});
    };
  }, [ringingId]);
  // Consent is per sign-in: never leave the boxes pre-ticked for the next person on this device.
  useEffect(() => {
    if (modal !== "guest" && modal !== "signIn") {
      setAdultOk(false);
      setPrivacyOk(false);
    }
  }, [modal]);
  // Everyone online, pushed by SSE only when the list changes. The stream
  // closes while the tab is hidden so idle tabs hold no server connection.
  useEffect(() => {
    if (!user?.id) return setOnline(null);
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(retry);
      if (document.visibilityState === "visible") {
        if (source) return;
        const s = (source = new EventSource("/api/online/stream", {
          withCredentials: true,
        }));
        s.addEventListener("online", (e) =>
          setOnline(JSON.parse((e as MessageEvent).data)),
        );
        // A non-200 reply (429 stream cap, 401 expired session) makes the
        // browser give up for good; reopen later instead of staying dead.
        s.onerror = () => {
          if (s.readyState !== EventSource.CLOSED) return;
          source = null;
          setOnline(null);
          retry = setTimeout(sync, 30000);
        };
      } else {
        source?.close();
        source = null;
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", sync);
      source?.close();
    };
  }, [user?.id]);
  // Sidebar account chip shows the signed-in person's own profile photo.
  useEffect(() => {
    if (!user?.id) return setMyPhotoUrl(null);
    let live = true;
    api<{ picture: { url: string } | null }>("/profile/picture")
      .then((s) => live && setMyPhotoUrl(s.picture?.url ?? null))
      .catch(() => live && setMyPhotoUrl(null));
    return () => {
      live = false;
    };
  }, [user?.id, photoVersion]);
  useEffect(() => {
    if (!bootstrapped.current) {
      bootstrapped.current = true;
      api("/auth/providers")
        .then((providers) => setGoogleEnabled(providers.google))
        .catch(() => {});
      (async () => {
        try {
          const params = new URLSearchParams(location.hash.slice(1));
          const googleResult = params.get("auth");
          const authError = params.get("authError");
          const createAfterSignIn = params.get("create") === "1";
          if (googleResult || authError) {
            params.delete("auth");
            params.delete("authError");
            params.delete("create");
            window.history.replaceState(
              null,
              "",
              `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
            );
            if (authError) {
              const messages: Record<string, string> = {
                cancelled:
                  "Google sign-in was cancelled. You can try again or continue as a guest.",
                expired: "Google sign-in expired. Please try again.",
                session_changed:
                  "Your sign-in changed in another tab. Please try again.",
                account_conflict:
                  "That Google account belongs to a different identity. Sign out before switching accounts.",
                email_required:
                  "Use a Gmail or Google Workspace account to sign in with Google.",
              };
              notify(
                messages[authError] ||
                  "Google sign-in didn’t complete. Please try again.",
                "error",
              );
            } else if (googleResult === "google") {
              notify("Signed in with Google. Welcome to Charoo.");
            }
          }
          await me();
          if (params.has("room")) setModal("joinProfile");
          if (
            googleResult === "google" &&
            createAfterSignIn &&
            !params.has("room")
          )
            setModal("shared");
        } catch (e) {
          if (!String((e as Error).message).includes("Sign in"))
            notify((e as Error).message, "error");
          if (new URLSearchParams(location.hash.slice(1)).has("room"))
            setModal("guest");
        } finally {
          setLoading(false);
        }
      })();
    }
    const listener = (e: Event) => {
      e.preventDefault();
      setInstall(e);
    };
    const done = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", listener);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", listener);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  useEffect(() => {
    const invitationChanged = () => {
      if (!new URLSearchParams(location.hash.slice(1)).get("room")) return;
      setJoinProfilePending(true);
      setCreateAfterGuest(false);
      setModal(userRef.current ? "joinProfile" : "guest");
    };
    window.addEventListener("hashchange", invitationChanged);
    return () => window.removeEventListener("hashchange", invitationChanged);
  }, []);
  useEffect(() => {
    if (!mobileNav) return;
    const closeMenu = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNav(false);
    };
    window.addEventListener("keydown", closeMenu);
    return () => window.removeEventListener("keydown", closeMenu);
  }, [mobileNav]);
  useEffect(() => {
    if (!user || loading) return;
    background(async () => {
      await heartbeat();
      await loadSocial();
      await joinShared();
    });
    const t = setInterval(() => heartbeat().catch(() => {}), 25000);
    return () => clearInterval(t);
  }, [user?.id, loading, joinProfilePending]);
  useEffect(() => {
    if (!user) return;
    // Returning to a hidden/suspended tab or PWA: catch up immediately instead
    // of waiting for the next heartbeat, poll or reconnect backoff.
    const resume = () => {
      if (document.visibilityState !== "visible") return;
      ws.current?.resume();
      heartbeat().catch(() => {});
      if (activeRef.current?.type !== "STRANGER") void refreshChat();
    };
    // Closing or navigating away: tell the room right away so a quick-chat
    // partner sees "away" instead of waiting for the heartbeat lease to lapse.
    const leave = () => {
      const room = activeRef.current;
      if (!room && queueStartedAt.current === null) return;
      fetch("/api/presence", {
        method: "POST",
        keepalive: true,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrf(),
        },
        body: JSON.stringify({
          status: statusRef.current,
          heartbeat: true,
          leaving: true,
          roomId: room?.id,
        }),
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("pagehide", leave);
    };
  }, [user?.id]);
  const matching = queue || connecting;
  useEffect(() => {
    if (!matching) return;
    setMatchPhrase((current) => nextMatchPhrase(current));
    const t = setInterval(
      () => setMatchPhrase((current) => nextMatchPhrase(current)),
      MATCH_PHRASE_MS,
    );
    return () => clearInterval(t);
  }, [matching]);
  useEffect(() => {
    if (!user?.verified || page !== "tonight") return;
    const t = setTimeout(() => background(() => loadRooms()), 250);
    return () => clearTimeout(t);
  }, [search, category, page, user?.verified]);
  useEffect(() => {
    if (page === "admin" && user && user.role !== "USER") background(loadAdmin);
  }, [page, user?.id]);
  useEffect(() => {
    if (ws.current?.readyState === 1 && user?.verified)
      ws.current.send(
        JSON.stringify({
          type: "discovery",
          payload: page === "tonight" && !active,
        }),
      );
  }, [page, active?.id, connected, user?.verified]);
  useEffect(() => {
    if (!active || connected) return;
    const t = setInterval(() => refreshChat().catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [active?.id, connected]);
  useEffect(() => {
    if (!queue) return;
    const startedAt = (queueStartedAt.current ??= Date.now());
    let polling = false;
    const timeoutSearch = async () => {
      if (queueStartedAt.current !== startedAt) return;
      queueStartedAt.current = null;
      setQueue(false);
      try {
        await api("/match", "DELETE");
      } catch {}
      if (!activeRef.current)
        notify("No one was available this time. You can try again.", "info");
    };
    const poll = async () => {
      if (polling || queueStartedAt.current !== startedAt) return;
      polling = true;
      try {
        if (Date.now() - startedAt >= QUICK_CHAT_SEARCH_TIMEOUT_MS) {
          await timeoutSearch();
          return;
        }
        const result = await api("/match", "POST", matchSearch());
        if (queueStartedAt.current !== startedAt) return;
        if (result.roomId) await connectMatch(result.roomId);
        else if (result.timedOut) await timeoutSearch();
      } catch (e) {
        if (queueStartedAt.current === startedAt)
          notify((e as Error).message, "error");
      } finally {
        polling = false;
      }
    };
    const t = setInterval(() => void poll(), 5000);
    return () => clearInterval(t);
  }, [queue]);
  useEffect(() => {
    if (!pendingJoin || pendingJoin.rejected) return;
    const t = setInterval(() => checkPendingJoin().catch(() => {}), 4000);
    return () => clearInterval(t);
  }, [pendingJoin?.roomId, pendingJoin?.rejected]);
  actionRef.current = (event: any) => {
    if (event.type === "ack") {
      const ack = acks.current.get(event.payload.clientMessageId);
      if (ack) ack.resolve();
    }
    if (
      event.type === "read" &&
      event.roomId === activeRef.current?.id &&
      event.payload?.userId !== userRef.current?.id
    )
      void refreshChat(event.roomId);
    if (event.type === "matched")
      background(async () => {
        await connectMatch(event.payload.roomId);
        await loadSocial();
      });
    if (event.type === "room.removed") {
      if (ws.current?.readyState === 1 && event.roomId)
        try {
          ws.current.send(
            JSON.stringify({ type: "unsubscribe", roomId: event.roomId }),
          );
        } catch {}
      if (activeRef.current?.id === event.roomId) {
        setActive(null);
        activeRef.current = null;
        roomIntent.current++;
      }
      setKicked({
        title: event.payload?.title || "This room",
        reason: event.payload?.reason || "The host removed you from the room.",
        by: event.payload?.removedBy,
      });
      background(loadSocial);
      return;
    }
    if (event.type === "room.join_approved") {
      background(async () => {
        setPendingJoin(null);
        await openRoom(event.roomId);
        await loadSocial();
        const params = new URLSearchParams(location.hash.slice(1));
        if (params.has("room")) {
          params.delete("room");
          window.history.replaceState(
            null,
            "",
            `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
          );
        }
        notify(
          `Your request to join ${event.payload?.title || "the room"} was accepted. Welcome in.`,
          "news",
        );
      });
      return;
    }
    if (event.type === "room.join_rejected") {
      setPendingJoin((p) =>
        p && p.roomId === event.roomId
          ? {
              ...p,
              rejected: true,
              reason: event.payload?.reason || null,
              title: event.payload?.title || p.title,
            }
          : p,
      );
      notify(
        event.payload?.reason
          ? `Your request was declined: ${event.payload.reason}`
          : "Your request to join was declined.",
        "info",
      );
      return;
    }
    if (
      ["room.join_requested", "message", "room.changed"].includes(event.type) &&
      (!event.roomId || event.roomId === activeRef.current?.id)
    ) {
      if (event.type === "room.join_requested" && !activeRef.current)
        background(loadSocial);
      else background(refreshChat);
      if (event.type === "room.join_requested")
        notify(
          event.payload?.title
            ? `A new request to join “${event.payload.title}” is waiting for review.`
            : "A new request to join is waiting for review.",
          "news",
        );
      return;
    }
    if (event.type === "room.changed" && event.roomId === activeRef.current?.id)
      background(refreshChat);
    if (
      event.type === "room.closed" &&
      event.roomId === activeRef.current?.id
    ) {
      setActive(null);
      activeRef.current = null;
      roomIntent.current++;
      notify("This room has closed.", "info");
      background(loadSocial);
    }
    if (
      event.type === "discovery.changed" &&
      userRef.current?.verified &&
      page === "tonight" &&
      !activeRef.current
    ) {
      background(() => loadRooms());
    }
    if (
      event.type === "request.responded" &&
      event.payload?.roomId &&
      event.payload?.requesterId === userRef.current?.id
    )
      notify("Your request was accepted. Find the chat in Chats.", "news");
    if (event.type === "call.changed" && event.payload?.reason) {
      // The open call screen shows the outcome itself; otherwise a toast.
      if (event.payload.id === callIdRef.current)
        setCallEnd({ id: event.payload.id, reason: event.payload.reason });
      else if (event.payload.callerId === userRef.current?.id) {
        if (["declined", "missed"].includes(event.payload.reason))
          notify(
            event.payload.reason === "declined"
              ? "Call declined."
              : "No answer.",
            "info",
          );
      } else if (event.payload.reason === "missed")
        notify("You missed a video call.", "info");
    }
    if (event.type === "request" && event.payload?.kind === "RECONNECT")
      notify(
        `${event.payload.requesterName || "Someone"} wants to reconnect with you.`,
        "news",
      );
    if (
      ["request", "call.request"].includes(event.type) &&
      "Notification" in window &&
      Notification.permission === "granted" &&
      document.hidden
    )
      new Notification("A new hello on Charoo", {
        body:
          event.type === "request"
            ? event.payload?.kind === "RECONNECT"
              ? `${event.payload.requesterName || "Someone"} wants to reconnect with you.`
              : "You have a new connection request."
            : "You have a video invitation.",
        icon: "/icon-192.png",
      });
    if (
      [
        "request",
        "request.responded",
        "request.cancelled",
        "call.request",
        "call.changed",
        "blocked",
        "unblocked",
      ].includes(event.type)
    ) {
      background(async () => {
        await loadSocial();
        if (activeRef.current) await refreshChat();
      });
    }
    if (
      event.type === "typing" &&
      event.payload.userId !== userRef.current?.id
    ) {
      setTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(
        () => setTyping(false),
        TYPING_DISPLAY_MS,
      );
    }
    if (event.type === "session.revoked") {
      setUser(null);
      setActive(null);
      notify("Your session is no longer available.", "error");
    }
  };
  useEffect(() => {
    if (!user) return;

    function connect() {
      const socket = new Realtime();
      ws.current = socket;
      socket.onopen = () => {
        setConnected(true);
        if (userRef.current?.verified)
          socket.send(
            JSON.stringify({ type: "discovery", payload: page === "tonight" }),
          );
        if (activeRef.current)
          socket.send(
            JSON.stringify({ type: "subscribe", roomId: activeRef.current.id }),
          );
        background(async () => {
          await loadSocial();
          if (activeRef.current) await refreshChat();
        });
      };
      socket.onmessage = (e) => {
        try {
          actionRef.current(JSON.parse(e.data));
        } catch {}
      };
      socket.onclose = () => {
        setConnected(false);
      };
      socket.onerror = () => socket.close();
    }
    connect();
    return () => {
      ws.current?.close();
    };
  }, [user?.id, getCsrf()]);
  // Jump to the newest message. Keyed on the last message (not the count):
  // the history endpoint returns a fixed-size page, so the count stops
  // changing once a chat is long, and older pages are prepended.
  const activePending = active
    ? pending.filter((p) => p.roomId === active.id)
    : [];
  const chatTail = [
    messages[messages.length - 1]?.id || "",
    activePending.length,
    activePending[activePending.length - 1]?.clientMessageId || "",
    typing ? "typing" : "",
  ].join("|");
  useLayoutEffect(() => {
    const roomId = active?.id || "";
    const box = messagesBox.current;
    if (!roomId || !box) return;
    const previous = lastChatTail.current;
    lastChatTail.current = { roomId, tail: chatTail };
    const switched = previous.roomId !== roomId;
    if (!switched && previous.tail === chatTail) return;
    const last = messages[messages.length - 1],
      // Only a newly arrived own message counts; a typing-indicator change
      // must not drag a reader who scrolled up back down.
      newLast = !previous.tail.startsWith(`${last?.id}|`),
      ownNew =
        activePending.length > 0 || (newLast && last?.senderId === user?.id);
    // Follow new messages unless the person scrolled up to read history;
    // their own sends always bring them back down. Jump instantly so rapid
    // messages cannot interrupt a smooth scroll halfway.
    if (!switched && !ownNew && !chatPinned.current) {
      // Scrolled up: flag a new incoming message instead of jumping.
      if (!previous.tail.startsWith(`${messages[messages.length - 1]?.id}|`))
        setUnseenMessage(true);
      return;
    }
    chatPinned.current = true;
    setUnseenMessage(false);
    box.scrollTop = box.scrollHeight;
  }, [active?.id, chatTail]);
  const jumpToNewest = () => {
    const box = messagesBox.current;
    if (!box) return;
    chatPinned.current = true;
    setUnseenMessage(false);
    box.scrollTop = box.scrollHeight;
  };
  function installApp() {
    if (!install) return setInstallHelp(true);
    install.prompt();
    setInstall(null); // the prompt event is single-use
    delete (window as any).deferredInstall; // else a remount revives the spent event
  }
  async function startGuest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    await act(async () => {
      const value = await api("/auth/guest", "POST", {
        adultConsent: adultOk,
        privacyConsent: privacyOk,
        profile: profileFromForm(form),
      });
      setCsrf(value.csrf);
      setUser(value.user);
      userRef.current = value.user;
      // Invited guests still choose how they appear in the room.
      if (hasRoomInvite) setModal("joinProfile");
      else {
        setJoinProfilePending(false);
        setModal(createAfterGuest ? "shared" : null);
      }
      setCreateAfterGuest(false);
    });
  }
  async function completeJoinProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    await act(async () => {
      const previous = userRef.current!.profile,
        displayName = field(form, "displayName").trim();
      joinPersona.current = personaFromForm(form, avatarDraft);
      // Only a changed nickname needs a profile write.
      if (displayName !== previous.displayName) {
        const value = await api("/me/profile", "PATCH", {
          ...previous,
          displayName,
        });
        setUser(value);
        userRef.current = value;
      }
      setModal(null);
      setJoinProfilePending(false);
    });
  }
  async function signInWithGoogle() {
    await act(async () => {
      const roomToken =
        new URLSearchParams(location.hash.slice(1)).get("room") || undefined;
      const result = await api("/auth/google", "POST", {
        adultConsent: adultOk,
        privacyConsent: privacyOk,
        roomToken,
        createRoom: createAfterGuest,
      });
      location.assign(result.url);
    });
  }
  async function createRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const noTimeLimit = field(form, "duration") === "none";
    await act(async () => {
      const r = await api("/rooms", "POST", {
        clientOperationId: (form.dataset.operationId ||= randomUUID()),
        type: modal === "public" ? "AVAILABLE_TONIGHT" : "SHARED_GROUP",
        title: field(form, "title"),
        description: field(form, "description"),
        category: field(form, "category") || "Conversation",
        region: field(form, "region"),
        tags: field(form, "tags")
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
        verifiedOnly: new FormData(form).has("verified"),
        noTimeLimit,
        durationHours: noTimeLimit
          ? undefined
          : Number(field(form, "duration") || 12),
        persona: personaFromForm(form, avatarDraft),
      });
      setShareUrl(r.shareUrl || "");
      setInviteCopyMessage("");
      setModal(r.shareUrl ? "share" : null);
      await openRoom(r.id);
      await loadSocial();
    });
  }
  async function openInvite() {
    const room = activeRef.current;
    if (!room) return;
    await act(async () => {
      const url =
        room.shareUrl ||
        (await api(`/rooms/${room.id}/invite`, "POST", {})).shareUrl;
      if (activeRef.current?.id !== room.id) return;
      setActive((current: any) => ({ ...current, shareUrl: url }));
      setShareUrl(url);
      setInviteCopyMessage("");
      setModal("invite");
    });
  }
  async function copyInvite(url: string, input: HTMLInputElement | null) {
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopyMessage("Invite link copied.");
      notify("Invite link copied.");
    } catch {
      input?.focus();
      input?.select();
      setInviteCopyMessage("Link selected. Copy it manually.");
      notify("Link selected. Copy it manually.", "info");
    }
  }
  async function submitMessage(payload: any) {
    const roomId = payload.roomId || activeRef.current?.id;
    if (!roomId) return;
    if (
      activeRef.current?.id === roomId &&
      activeRef.current?.mutedUntil &&
      Date.parse(activeRef.current.mutedUntil) > Date.now()
    )
      throw new Error(
        "The host muted you. You can send messages after you are unmuted.",
      );
    setPending((prev) =>
      prev.map((item) =>
        item.clientMessageId === payload.clientMessageId
          ? { ...item, status: "sending" }
          : item,
      ),
    );
    const {
      roomId: _roomId,
      replyPreview: _replyPreview,
      status: _status,
      ...body
    } = payload;
    await api(`/rooms/${roomId}/messages`, "POST", body);
    setPending((prev) =>
      prev.map((item) =>
        item.clientMessageId === payload.clientMessageId
          ? { ...item, status: "sent" }
          : item,
      ),
    );
    background(() => refreshChat(roomId));
  }
  async function retryPendingMessage(message: any) {
    try {
      await submitMessage(message);
    } catch (e) {
      setPending((prev) =>
        prev.map((item) =>
          item.clientMessageId === message.clientMessageId
            ? { ...item, status: "failed" }
            : item,
        ),
      );
      notify(`${(e as Error).message} — tap to retry.`, "error");
    }
  }
  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !active || isMuted) return;
    const replyPreview = reply
      ? {
          id: reply.id,
          senderId: reply.senderId,
          name: reply.name,
          text: reply.text,
        }
      : null;
    setDraft("");
    setReply(null);
    await queueMessage(draft.trim(), reply?.id, replyPreview);
  }
  async function queueMessage(
    text: string,
    replyTo?: string,
    replyPreview: object | null = null,
  ) {
    if (!active) return;
    const payload = { clientMessageId: randomUUID(), text, replyTo };
    setPending((p) => [
      ...p,
      { ...payload, replyPreview, roomId: active.id, status: "sending" },
    ]);
    try {
      await submitMessage({ ...payload, roomId: active.id });
    } catch (e) {
      setPending((prev) =>
        prev.map((item) =>
          item.clientMessageId === payload.clientMessageId
            ? { ...item, status: "failed" }
            : item,
        ),
      );
      notify(`${(e as Error).message} — tap to retry.`, "error");
    }
  }
  // Re-encoding drops EXIF/GPS metadata, applies camera orientation and keeps photos under the 5 MB server limit.
  async function reencodeImage(file: File) {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error(
        "This picture format isn't supported. Choose a JPEG, PNG or WebP picture.",
      );
    });
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)),
      canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    // JPEG has no alpha; paint white so transparent areas don't turn black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.85),
    );
    if (!blob) throw new Error("Could not prepare this picture.");
    return new File(
      [blob],
      `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`,
      {
        type: "image/jpeg",
      },
    );
  }
  async function attach(original: File) {
    await act(async () => {
      const room = activeRef.current;
      if (!room) return;
      if (room.mutedUntil && Date.parse(room.mutedUntil) > Date.now())
        throw new Error("You cannot send attachments while muted.");
      const file = original.type.startsWith("image/")
        ? await reencodeImage(original)
        : original;
      const init = await api("/media/init", "POST", {
        roomId: room.id,
        name: file.name,
        mime: file.type,
        size: file.size,
      });
      const response = await fetch(init.url, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": file.type, "X-CSRF-Token": getCsrf() },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed");
      await api(`/media/${init.id}/complete`, "POST", {});
      await submitMessage({
        clientMessageId: randomUUID(),
        // Images render inline, so the text only shows in previews and notifications.
        text: file.type.startsWith("image/")
          ? "📷 Photo"
          : `Attachment: ${file.name}`,
        attachmentId: init.id,
      });
    });
  }
  const nav: [Page, string, ReactNode][] = [
    ["groups", "Chats", <MessageCircle size={20} />],
    ["tonight", "Discover rooms", <Compass size={20} />],
    ["strangers", "Quick chat", <MessageSquare size={20} />],
    ["contacts", "Your connections", <Users size={20} />],
    ["profile", "Your profile", <UserRound size={20} />],
  ];
  const reconnectRequests = requests.filter(
    (request) => request.kind === "RECONNECT",
  );
  const sentReconnects = sentRequests.filter(
    (request) => request.kind === "RECONNECT",
  );
  const mobileTabs: { id: Page; label: string; icon: ReactNode }[] = [
    { id: "groups", label: "Chats", icon: <MessageCircle size={20} /> },
    { id: "tonight", label: "Discover", icon: <Compass size={20} /> },
    { id: "strangers", label: "Quick", icon: <Shuffle size={20} /> },
    { id: "contacts", label: "Contacts", icon: <Users size={20} /> },
    { id: "profile", label: "Profile", icon: <UserRound size={20} /> },
  ];
  if (user && user.role !== "USER")
    nav.push(["admin", "Moderation", <Shield size={20} />]);
  const choosePage = (p: Page, resumeMatch = true) => {
    setPage(p);
    if (p === "strangers" && resumeMatch) {
      // An open quick-chat match persists until someone presses Next, so
      // Quick chat returns to it instead of showing a fresh search.
      if (activeRef.current?.type === "STRANGER") {
        setMobileNav(false);
        return;
      }
      const match = conversations.find(
        (room) => room.type === "STRANGER" && room.state === "OPEN",
      );
      if (match) {
        if (activeRef.current && ws.current?.readyState === 1)
          ws.current.send(
            JSON.stringify({
              type: "unsubscribe",
              roomId: activeRef.current.id,
            }),
          );
        activeRef.current = null;
        roomIntent.current++;
        setActive(null);
        setMobileNav(false);
        // A stale list entry (peer already pressed Next) falls back to the
        // search page with refreshed conversations.
        openRoom(match.id).catch(() => background(loadSocial));
        return;
      }
    }
    if (activeRef.current && ws.current?.readyState === 1)
      ws.current.send(
        JSON.stringify({ type: "unsubscribe", roomId: activeRef.current.id }),
      );
    setActive(null);
    activeRef.current = null;
    roomIntent.current++;
    setMobileNav(false);
  };
  const startSharedRoom = () => {
    if (user) setModal("shared");
    else {
      setCreateAfterGuest(true);
      setModal("guest");
    }
  };
  const hasRoomInvite = new URLSearchParams(location.hash.slice(1)).has("room");
  const openJoinRoom = () => {
    setCreateAfterGuest(false);
    setMobileNav(false);
    setModal("joinUrl");
  };
  const joinRoomFromUrl = (token: string) => {
    window.history.replaceState(
      null,
      "",
      `${location.pathname}${location.search}#${new URLSearchParams({ room: token })}`,
    );
    setJoinProfilePending(true);
    setCreateAfterGuest(false);
    choosePage("groups");
    setModal(userRef.current ? "joinProfile" : "guest");
  };
  // Requests sent this session, so Add can show "Requested" instead of re-sending.
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const request = (targetId: string, kind: string) =>
    act(async () => {
      await api("/requests", "POST", {
        targetId,
        kind,
        roomId: activeRef.current?.id,
      });
      setRequested((r) => new Set(r).add(`${targetId}:${kind}`));
      notify("Request sent. They decide whether to accept.", "wait");
    });
  const reconnect = (targetId: string) =>
    act(async () => {
      await api("/requests", "POST", { targetId, kind: "RECONNECT" });
      await loadSocial();
      notify("Reconnect request sent. They decide whether to accept.", "wait");
    });
  const cancelRequest = (id: string) =>
    act(async () => {
      await api(`/requests/${id}`, "DELETE");
      await loadSocial();
      notify("Reconnect request cancelled.");
    });
  const respondRequest = (id: string, accept: boolean) =>
    act(async () => {
      const result = await api(`/requests/${id}/respond`, "POST", { accept });
      await loadSocial();
      if (accept && result.roomId) await openRoom(result.roomId);
    });
  const moderation = (action: string, targetId?: string, reason?: string) =>
    act(async () => {
      if (action === "REMOVE" && !reason) {
        const peer = active?.participants?.find((p: any) => p.id === targetId);
        setKickTarget({ id: targetId!, name: peer?.name || "this member" });
        setKickReason("");
        setModal("kick");
        return;
      }
      await api(`/rooms/${active.id}/moderate`, "POST", {
        action,
        targetId,
        reason,
      });
      if (action === "CLOSE") {
        choosePage(page, false);
      } else {
        if (action === "REMOVE") {
          setKickTarget(null);
          setKickReason("");
          setModal(null);
        }
        await refreshChat();
        if (action === "MUTE")
          notify(
            "Member muted for 30 minutes. Click Unmute to let them chat again.",
          );
        if (action === "UNMUTE")
          notify("Member unmuted. They can send messages again.");
        if (action === "REMOVE")
          notify(
            reason
              ? `Member removed: ${reason}`
              : "Member removed from this room.",
          );
      }
    });
  const respondJoinRequest = (requestId: string, accept: boolean) =>
    act(async () => {
      const reason = (rejectReasons[requestId] || "").trim();
      if (!accept && reason && (reason.length < 3 || reason.length > 300))
        throw new Error(
          "Add a short reason (3-300 characters) or leave it empty",
        );
      await api(
        `/rooms/${active.id}/join-requests/${requestId}/respond`,
        "POST",
        {
          accept,
          reason,
        },
      );
      setRejectReasons((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
      await refreshChat();
      notify(
        accept
          ? "Request accepted. They are in the room now."
          : "Request declined. They will see your reason.",
      );
    });
  const toggleBlock = (targetId: string) =>
    act(async () => {
      const blocked = blocks.some((b) => b.id === targetId);
      if (blocked) await api(`/blocks/${targetId}`, "DELETE");
      else await api("/blocks", "POST", { targetId });
      // Blocking a quick-chat partner ends that chat and finds someone new.
      if (!blocked && activeRef.current?.type === "STRANGER") {
        return nextStranger("Blocked. You won't be matched again.");
      }
      await loadSocial();
      notify(
        blocked
          ? "Member unblocked. Their messages are visible again."
          : "Member blocked. Their messages are hidden from you.",
      );
      await refreshChat();
    });
  // `notice` leads the follow-up toast so it isn't replaced by "Looking…".
  const nextStranger = (notice?: string) =>
    act(async () => {
      const room = activeRef.current;
      if (!room || room.type !== "STRANGER") return;
      try {
        await api(`/rooms/${room.id}/leave`, "POST", { next: true });
      } catch {}
      if (ws.current?.readyState === 1)
        try {
          ws.current.send(
            JSON.stringify({ type: "unsubscribe", roomId: room.id }),
          );
        } catch {}
      setActive(null);
      activeRef.current = null;
      roomIntent.current++;
      setMobileNav(false);
      await loadSocial();
      await heartbeat();
      queueStartedAt.current = Date.now();
      const r = await api("/match", "POST", matchSearch());
      const lead = notice ? `${notice} ` : "";
      if (r.roomId) {
        if (notice) notify(notice);
        await connectMatch(r.roomId);
      } else if (r.timedOut) {
        queueStartedAt.current = null;
        notify(
          `${lead}No one was available this time. You can try again.`,
          "info",
        );
      } else {
        setQueue(true);
        notify(`${lead}Looking for someone new…`, "wait");
      }
    });
  // Saves the quick-chat picture right away, keeping the rest of the profile.
  async function saveQuickChatAvatar(id: string) {
    const current = userRef.current || user;
    if (!current) return false;
    // Profiles saved before avatars existed have no value: that means photo.
    const previous = isPresetAvatar(current.profile.quickChatAvatar)
      ? current.profile.quickChatAvatar
      : "photo";
    if (previous === id) return true;
    let saved = false;
    setAvatarSaving(id);
    await act(async () => {
      const r = await api("/me/profile", "PATCH", {
        ...current.profile,
        quickChatAvatar: id,
      });
      setUser(r);
      userRef.current = r;
      saved = true;
    });
    setAvatarSaving(null);
    return saved;
  }
  const defaultAvatar = () =>
    isPresetAvatar(userRef.current?.profile.quickChatAvatar)
      ? userRef.current!.profile.quickChatAvatar!
      : "photo";
  useEffect(() => {
    if (modal === "joinProfile" || modal === "shared" || modal === "public")
      setAvatarDraft(defaultAvatar());
  }, [modal]);
  const openJoinAs = (roomId: string) => {
    setAvatarDraft(defaultAvatar());
    setJoinRoomId(roomId);
    setModal("joinAs");
  };
  async function joinPublicRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      roomId = joinRoomId;
    if (!roomId) return;
    await act(async () => {
      await api(`/rooms/${roomId}/join`, "POST", {
        persona: personaFromForm(form, avatarDraft),
      });
      setModal(null);
      await openRoom(roomId);
      await loadSocial();
    });
  }
  // The cached photo may still be loading, so ask the server before prompting.
  const hasPhoto = async () =>
    Boolean(
      myPhotoUrl ||
        (await api<{ picture: { url: string } | null }>("/profile/picture")
          .then((s) => {
            setMyPhotoUrl(s.picture?.url ?? null);
            return s.picture;
          })
          .catch(() => null)),
    );
  const toggleQuickChat = async () => {
    if (!user) {
      setModal("guest");
      return;
    }
    if (queue) {
      act(async () => {
        queueStartedAt.current = null;
        setQueue(false);
        await api("/match", "DELETE");
      });
      return;
    }
    await hasPhoto();
    // FR-12: the dialog shows their picture, or lets them upload the required one.
    setModal("quickAvatar");
  };
  const startQuickChat = async () => {
    if (!(await hasPhoto())) {
      notify("Add a profile picture first to start a quick chat.", "info");
      return;
    }
    setModal(null);
    act(async () => {
      await heartbeat();
      queueStartedAt.current = Date.now();
      const result = await api("/match", "POST", matchSearch());
      if (result.roomId) await connectMatch(result.roomId);
      else if (result.timedOut) {
        queueStartedAt.current = null;
        notify("No one was available this time. You can try again.", "info");
      } else setQueue(true);
    });
  };
  const isOwner =
    active?.creator_id === user?.id &&
    ["AVAILABLE_TONIGHT", "SHARED_GROUP"].includes(active?.type);
  const peers =
    active?.participants?.filter((p: any) => p.id !== user?.id) || [];
  const isMuted = Boolean(
    active?.mutedUntil && Date.parse(active.mutedUntil) > Date.now(),
  );
  const revealStage =
    active?.type === "STRANGER"
      ? active.pictureSharing?.eligible
        ? 3
        : active.pictureSharing?.lighter
          ? 2
          : active.asl_revealed
            ? 1
            : 0
      : -1;
  const seenStage = useRef<Record<string, number>>({});
  const [revealAnchor, setRevealAnchor] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!active || revealStage < 0) return;
    const before = seenStage.current[active.id];
    seenStage.current[active.id] = revealStage;
    // Only a reveal seen live moves the card down; a reopened room keeps it at the top.
    const last = messages[messages.length - 1];
    if (before !== undefined && revealStage > before && last)
      setRevealAnchor((r) => ({ ...r, [active.id]: last.id }));
  }, [active?.id, revealStage]);
  // Quick chat: pictures unlock with the profile card (server enforces too).
  const picturesLocked = active?.type === "STRANGER" && !active.asl_revealed;
  useEffect(() => {
    if (!active) return;
    const deadlines = [
      active.mutedUntil,
      ...active.participants.map((p: any) => p.mutedUntil),
    ]
      .filter(Boolean)
      .map((until: string) => Date.parse(until) - Date.now())
      .filter((delay: number) => delay > 0);
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => background(refreshChat),
      Math.min(...deadlines) + 50,
    );
    return () => clearTimeout(timer);
  }, [active?.id, active?.mutedUntil, active?.participants]);
  if (loading)
    return (
      <div className="loading">
        <Sparkles />
        <p>Getting your room ready…</p>
      </div>
    );
  // FR-12: the card lives in the message stream (at the top until the reveal, then
  // where the reveal happened) so it scrolls away like a message instead of covering it.
  const disclosureCard =
    active?.type === "STRANGER" && user ? (
      <QuickChatDisclosure
        key={active.id}
        userId={user.id}
        aslRevealed={Boolean(active.asl_revealed)}
        participants={active.participants || []}
        sharing={active.pictureSharing}
        add={
          peers[0] && !blocks.some((b) => b.id === peers[0].id)
            ? {
                requested: requested.has(`${peers[0].id}:CONTACT`),
                disabled: busy || !user.verified || !peers[0].verified,
                hint: !user.verified
                  ? "Sign in with Google to add contacts."
                  : !peers[0].verified
                    ? "They haven't signed in with Google yet, so they can't be added."
                    : undefined,
                onClick: () => request(peers[0].id, "CONTACT"),
              }
            : undefined
        }
      />
    ) : null;
  const disclosureAnchor = active && revealAnchor[active.id];
  const disclosureInline = Boolean(
    disclosureAnchor && messages.some((m) => m.id === disclosureAnchor),
  );

  return (
    <div className={`app ${active ? "in-chat" : ""}`}>
      {mobileNav && (
        <button
          className="nav-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        id="primary-sidebar"
        className={`sidebar ${active ? "room-sidebar" : ""} ${mobileNav ? "visible" : ""}`}
        aria-label={active ? "Room sidebar" : "Main sidebar"}
      >
        {active ? (
          <RoomSidebar
            room={active}
            user={user}
            isOwner={isOwner}
            busy={busy}
            blocks={blocks}
            onBack={() => choosePage(page, false)}
            onClose={() => setMobileNav(false)}
            onInvite={openInvite}
            onCopyInvite={copyInvite}
            onRequest={request}
            requested={requested}
            onModerate={moderation}
            onToggleBlock={toggleBlock}
            onNext={() => nextStranger()}
            joinRequests={active.joinRequests || []}
            rejectReasons={rejectReasons}
            onRejectReasonChange={(id, value) =>
              setRejectReasons((prev) => ({ ...prev, [id]: value }))
            }
            onRespondJoin={respondJoinRequest}
            onGameMessage={(text) => background(() => queueMessage(text))}
            onVideoInvite={(targetId) =>
              act(async () => {
                const { id } = await api("/calls", "POST", {
                  roomId: active.id,
                  targetId,
                });
                setCallEnd(null);
                setCallId(id);
                await loadSocial();
              })
            }
            onEditRoom={() => setModal("editRoom")}
            onReportRoom={() => setModal("report")}
          />
        ) : (
          <>
            <a className="brand" href="/" aria-label="Charoo home">
              <img
                className="wordmark wordmark-light"
                src="/wordmark.svg"
                alt=""
              />
              <img
                className="wordmark wordmark-dark"
                src="/wordmark-dark.svg"
                alt=""
              />
            </a>
            <div className="sidebar-caption">
              A little space for good company.
            </div>
            <nav aria-label="Main navigation">
              {nav.map(([p, label, icon]) => (
                <button
                  key={p}
                  className={page === p && !active ? "selected" : ""}
                  aria-current={page === p && !active ? "page" : undefined}
                  onClick={() => choosePage(p)}
                >
                  {icon}
                  <span>{label}</span>
                  {p === "contacts" && requests.length > 0 && (
                    <b className="count">{requests.length}</b>
                  )}
                  {p === "groups" && reconnectRequests.length > 0 && (
                    <b className="count">{reconnectRequests.length}</b>
                  )}
                </button>
              ))}
              <button onClick={openJoinRoom}>
                <Link size={20} /> <span>Join a room</span>
              </button>
            </nav>
            <div className="sidebar-rooms">
              <div className="eyebrow">YOUR CONVERSATIONS</div>
              {conversations.slice(0, 7).map((r) => (
                <button
                  key={r.id}
                  className={active?.id === r.id ? "selected" : ""}
                  onClick={() => act(() => openRoom(r.id))}
                >
                  <MessageCircle size={16} />
                  {/* Quick chats share the server title with private rooms. */}
                  <span>{r.type === "STRANGER" ? "Quick chat" : r.title}</span>
                </button>
              ))}
              {!conversations.length && (
                <p>Your next group chat is just a link away.</p>
              )}
            </div>
            {online && (
              <section className="sidebar-online" aria-label="Online now">
                <div className="eyebrow">ONLINE NOW · {online.count}</div>
                <ul>
                  {online.users.map((u, i) => (
                    <li key={i}>
                      <span className="online-dot" aria-hidden="true" />
                      <span className="online-name">{u.displayName}</span>
                      {u.verified && <Check size={12} aria-label="Verified" />}
                      {u.self && <small>you</small>}
                    </li>
                  ))}
                </ul>
                {online.count > online.users.length && (
                  <p>+{online.count - online.users.length} more</p>
                )}
              </section>
            )}
            <div className="sidebar-bottom">
              <button
                onClick={() => {
                  setThemeOpen(true);
                  setMobileNav(false);
                }}
              >
                <Palette size={17} /> Appearance
                <span className="theme-current-swatch" aria-hidden="true" />
              </button>
              <div className="safety">
                <Shield size={17} />
                <span>
                  Here for the moment
                  <br />
                  <small>Temporary rooms. Real conversations.</small>
                </span>
              </div>
              {!installed && (
                <button onClick={installApp}>
                  <Download size={16} />
                  Install Charoo
                </button>
              )}
              {user ? (
                <>
                  <div className="account-row">
                    <button
                      className="user-mini"
                      onClick={() => choosePage("profile")}
                    >
                      <PersonAvatar
                        name={user.displayName}
                        picture={myPhotoUrl ? { url: myPhotoUrl } : null}
                      />
                      <span>
                        {user.displayName}
                        <small>
                          {user.verified
                            ? "Verified member"
                            : "Guest · temporary identity"}
                        </small>
                      </span>
                    </button>
                    <button
                      className="sign-out-icon"
                      aria-label="Sign out"
                      title="Sign out"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          await api("/auth/logout", "POST", {});
                          setUser(null);
                          setCsrf("");
                          setActive(null);
                          setConversations([]);
                          setPending([]);
                        })
                      }
                    >
                      <LogOut size={17} />
                    </button>
                  </div>
                </>
              ) : (
                <button onClick={() => setModal("guest")}>
                  Join the conversation <ArrowRight size={16} />
                </button>
              )}
            </div>
          </>
        )}
      </aside>
      <main>
        <header className="topbar">
          <div className="mobile-header">
            <button
              className="icon-button"
              onClick={() => setMobileNav(!mobileNav)}
              aria-label={active ? "Show room members" : "Toggle menu"}
              aria-expanded={mobileNav}
              aria-controls="primary-sidebar"
            >
              <Menu size={21} />
              <span>{active ? "Members" : "Menu"}</span>
            </button>
            <a className="mobile-brand" href="/" aria-label="Charoo home">
              <img
                className="wordmark wordmark-light"
                src="/wordmark.svg"
                alt=""
              />
              <img
                className="wordmark wordmark-dark"
                src="/wordmark-dark.svg"
                alt=""
              />
            </a>
          </div>
          <div className="breadcrumb">
            <MessageCircle size={17} /> <span>Your space</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {active
                ? "Conversation"
                : nav.find(([p]) => p === page)?.[1] || "Charoo"}
            </strong>
          </div>
          <div className="header-actions">
            <button
              className="new-chat-trigger"
              onClick={() => setModal("newChat")}
            >
              <Plus size={16} /> New chat
            </button>
            {!installed && (
              // Phones hide the sidebar behind the menu, so offer install in the header too.
              <button
                className="theme-trigger install-trigger"
                aria-label="Install Charoo"
                title="Install Charoo"
                onClick={installApp}
              >
                <Download size={18} /> <span>Install</span>
              </button>
            )}
            <button
              className="theme-trigger"
              aria-label="Customize theme"
              title="Customize theme"
              onClick={() => setThemeOpen(true)}
            >
              <Palette size={18} /> <span>Appearance</span>
              <i className="theme-current-swatch" aria-hidden="true" />
            </button>
            {user && (
              <span
                className={`connection ${connected ? "on" : ""}`}
                role="status"
                aria-label={connected ? "Online" : "Reconnecting"}
              >
                {connected ? "Online" : "Reconnecting"}
              </span>
            )}
            {!user && (
              <button
                className="button small"
                onClick={() => setModal("signIn")}
              >
                Sign in <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </header>
        {pendingJoin && (
          <section
            className={`pending-banner ${pendingJoin.rejected ? "rejected" : ""}`}
            role="status"
            aria-live="polite"
          >
            {pendingJoin.rejected ? (
              <CircleAlert size={18} />
            ) : (
              <Clock size={18} />
            )}
            <div>
              <strong>
                {pendingJoin.rejected
                  ? `Request to join “${pendingJoin.title}” was declined`
                  : `Request to join “${pendingJoin.title}” is pending`}
              </strong>
              <span>
                {pendingJoin.rejected
                  ? pendingJoin.reason
                    ? `Reason: ${pendingJoin.reason}`
                    : "The host declined your request. You can try another room."
                  : "The host has been notified. You will join automatically once accepted. You can wait here or come back later."}
              </span>
            </div>
            {!pendingJoin.rejected ? (
              <>
                <button
                  className="text-button"
                  onClick={() => act(checkPendingJoin)}
                >
                  Check again
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    act(async () => {
                      await api(
                        `/rooms/${pendingJoin.roomId}/join-requests/cancel`,
                        "POST",
                        {},
                      );
                      setPendingJoin(null);
                      notify("Join request cancelled.");
                    })
                  }
                >
                  Cancel request
                </button>
              </>
            ) : (
              <button
                className="button small secondary"
                onClick={() => {
                  setPendingJoin(null);
                  const params = new URLSearchParams(location.hash.slice(1));
                  params.delete("room");
                  window.history.replaceState(
                    null,
                    "",
                    `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
                  );
                }}
              >
                Dismiss
              </button>
            )}
          </section>
        )}
        {!active && page === "tonight" && (
          <section className="hero">
            <div className="hero-copy">
              <span className="pill">
                <span className="live-dot" /> GROUP CHAT, WITHOUT THE SETUP
              </span>
              <h1>
                Chat,
                <br />
                <em>Ready.. Go!</em>
              </h1>
              <p>
                Skip picking participants. Just share a URL.
                <br />
                Anyone with the link can join your temporary room.
              </p>
              <div className="hero-actions">
                <button
                  className="button"
                  onClick={
                    hasRoomInvite
                      ? () => setModal(user ? "joinProfile" : "guest")
                      : startSharedRoom
                  }
                >
                  <Plus size={18} />
                  {hasRoomInvite ? "Join this room" : "Start a room"}
                </button>
                <button className="button secondary" onClick={openJoinRoom}>
                  <Link size={17} /> Join a room
                </button>
                <span>You host. You moderate. The room expires.</span>
              </div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <div className="bubble bubble-one">
                made a room. here’s the link ✦
              </div>
              <div className="bubble bubble-two">
                I’m in! sending it to the others ☕
              </div>
              <div className="bubble bubble-three">
                <Users size={20} /> everyone’s here. let’s chat.
              </div>
              <div className="art-star">✳</div>
            </div>
          </section>
        )}
        {!active && page === "tonight" && (
          <>
            <section className="discovery">
              <div className="section-title">
                <div>
                  <span className="eyebrow">FIND A CONVERSATION</span>
                  <h2>
                    Open rooms <span className="live-dot" />
                  </h2>
                </div>
                <button
                  className="text-button"
                  onClick={() =>
                    user?.verified ? setModal("public") : setModal("signIn")
                  }
                >
                  Create a room <Plus size={16} />
                </button>
              </div>
              {!user?.verified ? (
                <div className="gate">
                  <span className="gate-icon">
                    <Globe size={28} />
                  </span>
                  <h3>A room for every conversation.</h3>
                  <p>
                    Sign in with Google to discover public topic rooms and meet
                    other verified members. You can create or join a room by
                    link as a guest.
                  </p>
                  <button className="button" onClick={() => setModal("signIn")}>
                    Explore with a verified account <ArrowRight size={16} />
                  </button>
                  <button className="text-button" onClick={startSharedRoom}>
                    Or start a room with a link
                  </button>
                </div>
              ) : (
                <>
                  <div className="filters">
                    <label className="search">
                      <Search size={18} />
                      <input
                        placeholder="Find a topic, tag or conversation…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      <option value="">All categories</option>
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="chips">
                    {[
                      "",
                      "Conversation",
                      "Hangout",
                      "Gaming",
                      "Food & Drinks",
                      "Study",
                    ].map((c) => (
                      <button
                        key={c}
                        className={category === c ? "active" : ""}
                        onClick={() => setCategory(c)}
                      >
                        {c || "All rooms"}
                      </button>
                    ))}
                  </div>
                  <div className="room-grid">
                    {rooms.map((r, i) => (
                      <article className={`room-card tone-${i % 4}`} key={r.id}>
                        <div className="room-card-top">
                          <span className="room-symbol">
                            {r.category === "Gaming"
                              ? "↗"
                              : r.category === "Food & Drinks"
                                ? "☕"
                                : r.category === "Study"
                                  ? "✎"
                                  : "✳"}
                          </span>
                          <span className="category">{r.category}</span>
                        </div>
                        <h3>{r.title}</h3>
                        <p>
                          {r.description ||
                            "A new room, a new conversation. Come say hello."}
                        </p>
                        <div className="tags">
                          {r.tags.slice(0, 3).map((t) => (
                            <span key={t}>#{t}</span>
                          ))}
                        </div>
                        <div className="room-meta">
                          <span>
                            <Radio size={14} />
                            {r.online} active
                          </span>
                          <span>
                            <Clock size={13} />
                            {r.region || "Anywhere"}
                          </span>
                        </div>
                        <button
                          className="join-button"
                          onClick={() => openJoinAs(r.id)}
                        >
                          Join the conversation <ArrowUpRight size={18} />
                        </button>
                      </article>
                    ))}
                  </div>
                  {!rooms.length && (
                    <div className="empty">
                      <Sparkles size={32} />
                      <h3>Start the conversation.</h3>
                      <p>
                        No rooms match right now. Create a room around a topic
                        you’d like to chat about.
                      </p>
                    </div>
                  )}
                  {feedNext && (
                    <button
                      className="button secondary"
                      onClick={() => act(() => loadRooms(true))}
                    >
                      More rooms
                    </button>
                  )}
                </>
              )}
            </section>
            <footer className="page-footer">
              <span>A room for right now.</span>
              <span>Temporary rooms · Hosted by you</span>
            </footer>
          </>
        )}
        {!active && page === "strangers" && (
          <section className="focus-page">
            <span className="pill">A FRESH START, EVERY TIME</span>
            <h1>
              Someone new.
              <br />
              <em>Something unexpected.</em>
            </h1>
            <p>
              Start a spontaneous one-to-one conversation. Your profile stays
              private until you choose to share. Conversations expire after they
              end.
            </p>
            <button
              type="button"
              className={`match-orb ${connecting ? "connecting" : queue ? "searching" : ""}`}
              aria-label={
                connecting
                  ? "Connecting to your match"
                  : queue
                    ? "Cancel search"
                    : "Find a conversation"
              }
              aria-pressed={queue}
              disabled={busy || connecting}
              onClick={toggleQuickChat}
            >
              {connecting ? (
                <span className="match-connecting-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              ) : queue ? (
                <div className="match-search-scene" aria-hidden="true">
                  <div className="match-globe">
                    <svg
                      className="match-globe-map"
                      viewBox="0 0 720 180"
                      aria-hidden="true"
                    >
                      <defs>
                        <g id="match-landmasses">
                          <path d="M18 54 28 43 42 39 49 31 66 34 73 43 84 44 89 53 82 61 72 61 68 70 58 73 53 84 42 88 38 99 29 97 28 84 20 78 24 69 16 64Z" />
                          <path d="m74 91 12 4 7 10-2 13-8 9-2 16-8 14-9-4-2-15-8-12 2-13 8-7 2-10Z" />
                          <path d="m104 43 10-8 17 1 7 7 14-2 14 9 17 2 6 8-12 5-10-4-10 7-11-1-9 8-12-5-8 4-8-9-11 1-3-10-9-2Z" />
                          <path d="m121 79 13-4 11 7 5 14-5 11-8 8-3 14-8 11-8-5-2-13-9-10 1-15 7-7Z" />
                          <path d="m166 35 16-6 15 3 10-5 15 8 4 10-12 5-15-2-8 6-11-4-10 2-8-8Z" />
                          <path d="m183 57 13-4 16 5 8 11 12 2 5 10-9 7-12-4-8 9-12-3-6-10-13-4-4-11Z" />
                          <path d="m194 103 12-5 15 3 10 9-6 10-12 1-9 8-12-4-7-10Z" />
                        </g>
                      </defs>
                      <use href="#match-landmasses" />
                      <use href="#match-landmasses" x="360" />
                    </svg>
                    <span className="match-globe-grid match-globe-latitude one" />
                    <span className="match-globe-grid match-globe-latitude two" />
                    <span className="match-globe-grid match-globe-meridian one" />
                    <span className="match-globe-grid match-globe-meridian two" />
                    <span className="match-globe-shine" />
                    <span className="match-location one" />
                    <span className="match-location two" />
                    <span className="match-location three" />
                  </div>
                  <span className="match-search-glass">
                    <Search size={27} strokeWidth={2.2} />
                  </span>
                </div>
              ) : (
                <Shuffle size={50} />
              )}
              <span className="match-orb-label">
                {connecting
                  ? "MATCHED"
                  : queue
                    ? "TAP TO CANCEL"
                    : "TAP TO START"}
              </span>
            </button>
            <div role="status" aria-live="polite">
              <h2>
                {matching ? (
                  <>
                    {/* Stable text for assistive tech; the rotating phrase is
                        decorative so screen readers are not re-announced. */}
                    <span className="sr-only">
                      {connecting
                        ? "Found someone! Connecting…"
                        : "Finding a conversation…"}
                    </span>
                    <span
                      key={matchPhrase}
                      className="match-phrase"
                      aria-hidden="true"
                    >
                      {MATCH_PHRASES[matchPhrase]}
                    </span>
                  </>
                ) : (
                  "Ready for a quick chat?"
                )}
              </h2>
              <p>
                {connecting
                  ? "Opening your conversation. This only takes a moment."
                  : queue
                    ? "Tap the globe to stop your search."
                    : "No pressure. You can leave or report whenever you need to."}
              </p>
            </div>
          </section>
        )}
        {!active && page === "groups" && (
          <section className="chat-home">
            <div className="inbox-heading">
              <div>
                <span className="eyebrow">
                  {user
                    ? `WELCOME BACK, ${user.displayName.split(" ")[0]}`
                    : "MAKE YOURSELF AT HOME"}
                </span>
                <h1>
                  Your chats<span className="accent">.</span>
                </h1>
                <p>A familiar face. A fresh hello. It all starts here.</p>
              </div>
              <button
                className="button secondary small inbox-create"
                onClick={() => setModal("newChat")}
              >
                <Plus size={16} /> New chat
              </button>
            </div>
            <section className="welcome-card" aria-label="Start a conversation">
              <div className="welcome-copy">
                <span className="welcome-label">
                  <span className="live-dot" /> GOOD COMPANY IS ONE LINK AWAY
                </span>
                <h2>
                  Small talk.
                  <br />
                  <em>Real connection.</em>
                </h2>
                <p>
                  A room for your people, or someone you haven’t met yet. Drop
                  in, be yourself, and see where it goes.
                </p>
                <button
                  className="button"
                  onClick={
                    hasRoomInvite
                      ? () => setModal(user ? "joinProfile" : "guest")
                      : startSharedRoom
                  }
                >
                  <Plus size={17} />
                  {hasRoomInvite ? "Join this room" : "Start a room"}
                  <ArrowUpRight size={17} />
                </button>
                <span className="welcome-note">
                  <Shield size={13} /> Your room. Your people. Your pace.
                </span>
              </div>
              <ConversationPreview />
            </section>
            <div className="chat-shortcuts" aria-label="Ways to connect">
              <button onClick={() => choosePage("strangers")}>
                <span className="shortcut-icon">
                  <Shuffle size={20} />
                </span>
                <span>
                  <strong>Meet someone new</strong>
                  <small>One hello can go a long way.</small>
                </span>
                <ArrowUpRight size={18} />
              </button>
              <button onClick={openJoinRoom}>
                <span className="shortcut-icon warm">
                  <Link size={20} />
                </span>
                <span>
                  <strong>Have an invite?</strong>
                  <small>Join your people with a link.</small>
                </span>
                <ArrowUpRight size={18} />
              </button>
              <button onClick={() => choosePage("tonight")}>
                <span className="shortcut-icon lavender">
                  <Compass size={20} />
                </span>
                <span>
                  <strong>Find your crowd</strong>
                  <small>Explore a shared interest.</small>
                </span>
                <ArrowUpRight size={18} />
              </button>
            </div>
            <div className="inbox-section-heading">
              <h2>
                Conversations{" "}
                <span className="conversation-total">
                  {conversations.length}
                </span>
              </h2>
              <span className="inbox-section-note">
                <Smile size={14} /> Pick up where you left off
              </span>
            </div>
            {conversations.length ? (
              <div className="conversation-list">
                {conversations.map((room) => (
                  <button
                    className="conversation-row"
                    key={room.id}
                    onClick={() => act(() => openRoom(room.id))}
                  >
                    <span
                      className={`conversation-avatar ${room.type.toLowerCase()}`}
                      aria-hidden="true"
                    >
                      {room.type === "STRANGER" ? (
                        <Shuffle size={20} />
                      ) : room.type === "AVAILABLE_TONIGHT" ? (
                        <Sparkles size={20} />
                      ) : (
                        <MessageCircle size={20} />
                      )}
                    </span>
                    <span className="conversation-copy">
                      <strong>{room.title || "Conversation"}</strong>
                      <small>
                        {room.type === "STRANGER"
                          ? "Quick chat · temporary"
                          : `${room.category || "Room"} · ${room.online} here`}
                      </small>
                    </span>
                    <span className="conversation-presence">
                      <i className={room.online > 0 ? "online" : ""} />
                      {room.online} online
                    </span>
                    <ArrowUpRight size={17} className="conversation-open" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="inbox-empty">
                <span className="inbox-empty-icon">
                  <MessageCircle size={23} />
                </span>
                <div>
                  <h3>A little quiet. A lot of possibility.</h3>
                  <p>
                    Start a room or say hello to someone new. Your chats will
                    live here.
                  </p>
                </div>
                <button
                  className="text-button"
                  onClick={() => setModal("newChat")}
                >
                  Start a chat <ArrowRight size={16} />
                </button>
              </div>
            )}

            {user && reconnectRequests.length > 0 && (
              <section
                className="reconnect-notices"
                aria-live="polite"
                aria-label="Reconnect requests"
              >
                <div className="inbox-section-heading">
                  <h2>Reconnect requests</h2>
                  <span className="count">{reconnectRequests.length}</span>
                </div>
                <div className="reconnect-notice-list">
                  {reconnectRequests.map((request) => (
                    <article className="reconnect-notice" key={request.id}>
                      <span className="reconnect-notice-icon">
                        <Bell size={19} />
                      </span>
                      <span>
                        <strong>
                          {request.display_name} wants to reconnect
                        </strong>
                        <small>
                          Sent{" "}
                          {new Date(request.created_at).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </small>
                      </span>
                      <span className="reconnect-notice-actions">
                        <button
                          className="button small"
                          onClick={() =>
                            user.verified
                              ? respondRequest(request.id, true)
                              : setModal("signIn")
                          }
                        >
                          {user.verified ? "Accept" : "Verify to accept"}
                        </button>
                        <button
                          className="text-button"
                          onClick={() => respondRequest(request.id, false)}
                        >
                          Decline
                        </button>
                      </span>
                    </article>
                  ))}
                </div>
              </section>
            )}
            {user && sentReconnects.length > 0 && (
              <section
                className="reconnect-notices"
                aria-label="Sent reconnect requests"
              >
                <div className="inbox-section-heading">
                  <h2>Sent reconnect requests</h2>
                  <span className="count">{sentReconnects.length}</span>
                </div>
                <div className="reconnect-notice-list">
                  {sentReconnects.map((request) => (
                    <article className="reconnect-notice" key={request.id}>
                      <span className="reconnect-notice-icon">
                        <Clock size={19} />
                      </span>
                      <span>
                        <strong>Waiting for {request.display_name}</strong>
                        <small>
                          Sent{" "}
                          {new Date(request.created_at).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </small>
                      </span>
                      <span className="reconnect-notice-actions">
                        <button
                          className="text-button"
                          aria-label={`Cancel reconnect request to ${request.display_name}`}
                          onClick={() => cancelRequest(request.id)}
                        >
                          Cancel request
                        </button>
                      </span>
                    </article>
                  ))}
                </div>
              </section>
            )}
            {user && (
              <details className="past-chat-details">
                <summary>
                  <Archive className="archive-icon" aria-hidden="true" />
                  <span>Past quick chats</span>
                  <span className="count">{history.length}</span>
                  <ChevronDown size={17} aria-hidden="true" />
                </summary>
                <div className="conversation-list past-chat-list">
                  {history.length ? (
                    history.map((match) => (
                      <article
                        className="conversation-row past-chat-row"
                        key={match.archive_id}
                      >
                        <span
                          className="conversation-avatar stranger"
                          aria-hidden="true"
                        >
                          <Archive className="archive-icon" />
                        </span>
                        <span className="conversation-copy">
                          <strong>{match.display_name}</strong>
                          <small>
                            {match.grace_over
                              ? "Archived"
                              : `Free reconnect until ${new Date(
                                  match.expires_at,
                                ).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}`}
                          </small>
                        </span>
                        <button
                          className="button secondary small past-chat-reconnect"
                          disabled={
                            Boolean(match.reconnect_state) ||
                            Boolean(match.grace_over)
                          }
                          title={
                            match.reconnect_state === "PENDING"
                              ? "Waiting for them to accept"
                              : match.reconnect_state
                                ? "This reconnect request is closed"
                                : match.grace_over
                                  ? "The free 24-hour reconnect has ended. Paid reconnect is coming soon."
                                  : !user.verified
                                    ? "Verify your account with Google to reconnect"
                                    : `Ask ${match.display_name} to chat again`
                          }
                          onClick={() =>
                            user.verified
                              ? reconnect(match.id)
                              : setModal("signIn")
                          }
                        >
                          {match.reconnect_state === "PENDING"
                            ? "Request sent"
                            : match.reconnect_state === "ACCEPTED"
                              ? "Reconnected"
                              : match.reconnect_state
                                ? "Declined"
                                : match.grace_over
                                  ? "Pay to reconnect"
                                  : !user.verified
                                    ? "Verify to reconnect"
                                    : "Reconnect"}
                        </button>
                      </article>
                    ))
                  ) : (
                    <p className="muted past-chat-empty">
                      No past quick chats yet.
                    </p>
                  )}
                </div>
              </details>
            )}
          </section>
        )}
        {!active && page === "contacts" && (
          <section className="content-page">
            <span className="eyebrow">MAKE THE HELLO LAST</span>
            <h1>
              Your connections<span className="accent">.</span>
            </h1>
            {!user?.verified ? (
              <div className="empty">
                <p>
                  Sign in with Google to save contacts and accept private chat
                  requests.
                </p>
                <button className="button" onClick={() => setModal("signIn")}>
                  Sign in with Google
                </button>
              </div>
            ) : (
              <>
                <h2>
                  Requests <span className="count">{requests.length}</span>
                </h2>
                <div className="list">
                  {requests.map((r) => (
                    <div key={r.id}>
                      <span className="avatar">{r.display_name[0]}</span>
                      <span>
                        {r.display_name}
                        <small>{r.kind.toLowerCase()} request</small>
                      </span>
                      <button
                        className="button small"
                        onClick={() => respondRequest(r.id, true)}
                      >
                        Accept
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          act(async () => {
                            await api(`/requests/${r.id}/respond`, "POST", {
                              accept: false,
                            });
                            await loadSocial();
                          })
                        }
                      >
                        Decline
                      </button>
                    </div>
                  ))}
                </div>
                <h2>Saved contacts</h2>
                <div className="list">
                  {contacts.map((c) => (
                    <div key={c.id}>
                      <PersonAvatar
                        name={c.display_name}
                        picture={
                          c.picture_id
                            ? {
                                url: `/api/rooms/${c.room_id}/pictures/${c.id}/content?pictureId=${c.picture_id}`,
                              }
                            : null
                        }
                      />
                      <span>
                        {c.display_name}
                        <small className="contact-profile">
                          {[c.age ? `Age ${c.age}` : "", c.gender, c.region]
                            .filter(Boolean)
                            .join(" · ") || "Mutually connected"}
                        </small>
                        {c.bio && (
                          <small className="contact-profile">{c.bio}</small>
                        )}
                      </span>
                      <button
                        className="text-button"
                        onClick={() => act(() => openRoom(c.room_id))}
                      >
                        Chat <MessageCircle size={16} />
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          act(async () => {
                            await api(`/contacts/${c.id}`, "DELETE");
                            await loadSocial();
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                {!contacts.length && (
                  <p className="muted">
                    Save someone after you’ve shared a conversation. They’ll
                    need to accept.
                  </p>
                )}
              </>
            )}
          </section>
        )}
        {!active && page === "profile" && (
          <section className="content-page profile-page">
            <span className="eyebrow">YOU CHOOSE WHAT TO SHARE</span>
            <h1>
              Your little corner<span className="accent">.</span>
            </h1>
            {user ? (
              <>
                <ProfilePicture
                  key={user.id}
                  displayName={user.displayName}
                  onUploaded={(url) => {
                    setPhotoVersion((v) => v + 1);
                    setMyPhotoUrl(url);
                  }}
                >
                  <div className="profile-status-copy">
                    <h2>{user.displayName}</h2>
                    <p>
                      {user.verified
                        ? "✓ Email verified"
                        : "Guest identity · temporary"}
                    </p>
                    {user.profile.bio && (
                      <p className="profile-bio">{user.profile.bio}</p>
                    )}
                  </div>
                  {(!user.verified || googleEnabled) && (
                    <div className="profile-status-actions">
                      {!user.verified && (
                        <button
                          className="text-button"
                          onClick={() => setModal("signIn")}
                        >
                          Verify & keep this identity
                        </button>
                      )}
                      {googleEnabled && (
                        <button
                          className="text-button"
                          onClick={() => setModal("signIn")}
                        >
                          Connect Google
                        </button>
                      )}
                    </div>
                  )}
                </ProfilePicture>
                <form
                  className="profile-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    act(async () => {
                      const r = await api("/me/profile", "PATCH", {
                        ...profileFromForm(f, user.profile),
                        bio: field(f, "bio"),
                        interests: field(f, "interests")
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                        quickChatAvatar: field(f, "quickChatAvatar") || "photo",
                      });
                      setUser(r);
                      notify("Profile saved.");
                    });
                  }}
                >
                  <JoinProfileFields profile={user.profile} />
                  <label htmlFor="profile-bio">
                    Bio
                    <textarea
                      id="profile-bio"
                      name="bio"
                      rows={3}
                      maxLength={300}
                      placeholder="Tell us a little about yourself."
                      aria-describedby="profile-bio-help"
                      defaultValue={user.profile.bio}
                    />
                  </label>
                  <p className="form-note" id="profile-bio-help">
                    A short introduction, up to 300 characters.
                  </p>
                  <label>
                    Interests, separated by commas
                    <input
                      name="interests"
                      defaultValue={user.profile.interests.join(", ")}
                    />
                  </label>
                  <p className="form-note">
                    Quick chat reveals your name, age, sex and location, then
                    your profile picture, as the conversation goes on. Contacts
                    always see them. In group rooms you choose what to show each
                    time you join.
                  </p>
                  <QuickChatAvatarPicker
                    displayName={user.displayName}
                    value={avatarSaving ?? user.profile.quickChatAvatar}
                    photoVersion={photoVersion}
                    disabled={busy}
                    legend="Group room picture"
                    note="Your default when you join a group room. Quick chat always uses your profile picture."
                    onChange={(id) =>
                      saveQuickChatAvatar(id).then(
                        (saved) => saved && notify("Group room picture saved."),
                      )
                    }
                  />
                  <p className="form-note">
                    Your email is never shown to other members. Share only an
                    approximate region.
                  </p>
                  <button className="button" disabled={busy}>
                    Save profile <Check size={16} />
                  </button>
                </form>
                <button
                  className="button secondary notification-button"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      if (!("Notification" in window))
                        throw new Error(
                          "Notifications are not supported in this browser",
                        );
                      const result = await Notification.requestPermission();
                      notify(
                        result === "granted"
                          ? "Notifications enabled while Charoo is open."
                          : "Notifications were not enabled.",
                      );
                    })
                  }
                >
                  <Bell size={16} /> Enable browser notifications
                </button>
                <button
                  className="button secondary danger"
                  disabled={busy}
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={16} /> Delete my account
                </button>
                <h2>Blocked members</h2>
                <div className="list">
                  {blocks.map((b) => (
                    <div key={b.id}>
                      <span>{b.display_name}</span>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            await api(`/blocks/${b.id}`, "DELETE");
                            await loadSocial();
                            notify("Member unblocked.");
                          })
                        }
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <button className="button" onClick={() => setModal("guest")}>
                Start as a guest
              </button>
            )}
          </section>
        )}
        {active && (
          <section className="chat">
            <div className="chat-head">
              <button
                className="button secondary small chat-back-button"
                aria-label="Back to rooms"
                onClick={() => choosePage(page, false)}
              >
                <ChevronLeft size={18} /> <span>Back</span>
              </button>
              <div>
                <h2>
                  {active.type === "STRANGER"
                    ? "Your next hello"
                    : active.title}
                </h2>
                {active.type !== "STRANGER" && (
                  <p>
                    {`${active.online} active · ${active.type === "SHARED_GROUP" ? "Room joined by link" : "Verified community"}`}
                    {isOwner && <span className="label">YOU’RE THE HOST</span>}
                  </p>
                )}
              </div>
              {isOwner && active.type === "SHARED_GROUP" && (
                <button
                  className="button secondary small room-invite-button"
                  aria-label="Invite people to room"
                  title="Invite people to room"
                  disabled={busy}
                  onClick={openInvite}
                >
                  <Link size={18} />
                  <span>Invite people</span>
                </button>
              )}
              <button
                className="button secondary small room-leave-button"
                onClick={() =>
                  active.type === "STRANGER"
                    ? nextStranger()
                    : act(async () => {
                        await api(`/rooms/${active.id}/leave`, "POST", {});
                        setActive(null);
                        activeRef.current = null;
                        roomIntent.current++;
                        setMobileNav(false);
                        await loadSocial();
                      })
                }
              >
                {active.type === "STRANGER" ? (
                  <>
                    <Shuffle size={16} /> Next
                  </>
                ) : (
                  "Leave room"
                )}
              </button>
            </div>
            <div className="chat-layout">
              <div className="chat-main">
                {active.type === "STRANGER" &&
                  peers.length > 0 &&
                  peers.every((p: any) => p.online === false) && (
                    <div className="mute-notice partner-away" role="status">
                      <Clock size={18} />
                      <div>
                        <strong>Stranger is away.</strong>
                        <span>
                          They may have closed Charoo or lost connection. Your
                          messages will be waiting if they come back, or tap
                          Next to meet someone new.
                        </span>
                      </div>
                    </div>
                  )}
                <div
                  className="messages"
                  aria-live="polite"
                  ref={messagesBox}
                  onScroll={(e) => {
                    const box = e.currentTarget;
                    chatPinned.current =
                      box.scrollHeight - box.scrollTop - box.clientHeight < 120;
                    if (chatPinned.current) setUnseenMessage(false);
                  }}
                >
                  {messageNext && (
                    <button
                      className="text-button"
                      onClick={() =>
                        act(async () => {
                          const intent = roomIntent.current;
                          const r = await api(
                            `/rooms/${active.id}/messages?before=${encodeURIComponent(messageNext)}`,
                          );
                          // The user may have left or switched rooms meanwhile.
                          if (roomIntent.current !== intent) return;
                          showPage(prependOlder(shownPage.current, r));
                        })
                      }
                    >
                      Earlier messages
                    </button>
                  )}
                  <div className="chat-welcome">
                    <span className="room-symbol">✳</span>
                    <h3>You’re in. Make yourself at home.</h3>
                    <p>
                      {active.type === "SHARED_GROUP"
                        ? "One link brought you together. This room is here for the moment."
                        : "Say hello, be kind, and enjoy the conversation."}
                    </p>
                  </div>
                  {!disclosureInline && disclosureCard}

                  {messages.map((m) => (
                    <Fragment key={m.id}>
                      <div
                        className={`message ${m.senderId === user?.id ? "own" : ""}`}
                      >
                        <span className="message-name">
                          {m.senderId === user?.id ? "You" : m.name}{" "}
                          <small>
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </small>
                        </span>
                        <div className="message-bubble">
                          {m.replyTo && (
                            <div className="message-quote">
                              <strong>
                                {m.replyPreview?.name || "Original message"}
                              </strong>
                              <span>
                                {m.replyPreview?.text ||
                                  "Original message unavailable."}
                              </span>
                            </div>
                          )}
                          {m.attachmentMime?.startsWith("image/") ? (
                            <a
                              className="message-image"
                              href={`/api/media/${m.attachmentId}/content`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <img
                                src={`/api/media/${m.attachmentId}/content`}
                                alt={`Picture from ${m.name}`}
                                loading="lazy"
                              />
                            </a>
                          ) : (
                            m.text
                          )}
                          {m.attachmentId &&
                            !m.attachmentMime?.startsWith("image/") && (
                              <button
                                className="text-button"
                                onClick={() =>
                                  act(async () => {
                                    const r = await api(
                                      `/media/${m.attachmentId}/download`,
                                    );
                                    window.open(
                                      r.url,
                                      "_blank",
                                      "noopener,noreferrer",
                                    );
                                  })
                                }
                              >
                                <Download size={15} />
                                Download attachment
                              </button>
                            )}
                        </div>
                        <div className="message-tools">
                          {m.senderId === user?.id && (
                            <small>{m.readBy?.length ? "Seen" : "Sent"}</small>
                          )}
                          <button
                            disabled={isMuted}
                            onClick={() => setReply(m)}
                          >
                            Reply
                          </button>
                          <button
                            disabled={isMuted}
                            onClick={() =>
                              act(async () => {
                                await api(
                                  `/rooms/${active.id}/reactions`,
                                  "POST",
                                  {
                                    messageId: m.id,
                                    emoji: "❤️",
                                    remove:
                                      m.reactions["❤️"]?.includes(user!.id) ||
                                      false,
                                  },
                                );
                                await refreshChat();
                              })
                            }
                          >
                            ♡ {m.reactions["❤️"]?.length || ""}
                          </button>
                          <button
                            onClick={() => {
                              setReply(m);
                              setModal("report");
                            }}
                          >
                            Report
                          </button>
                        </div>
                      </div>
                      {disclosureInline &&
                        m.id === disclosureAnchor &&
                        disclosureCard}
                    </Fragment>
                  ))}
                  {pending
                    .filter((p) => p.roomId === active.id)
                    .map((p) => (
                      <div
                        className={`message own pending ${p.status || "sending"}`}
                        key={p.clientMessageId}
                      >
                        <div className="message-bubble">
                          {p.replyTo && (
                            <div className="message-quote">
                              <strong>
                                {p.replyPreview?.name || "Original message"}
                              </strong>
                              <span>
                                {p.replyPreview?.text ||
                                  "Original message unavailable."}
                              </span>
                            </div>
                          )}
                          {p.text}
                        </div>
                        {p.status === "failed" ? (
                          <button
                            className="text-button pending-status"
                            disabled={isMuted}
                            onClick={() => retryPendingMessage(p)}
                          >
                            Couldn’t send · tap to retry
                          </button>
                        ) : (
                          <small className="pending-status">
                            {p.status === "sent" ? "Sent" : "Sending…"}
                          </small>
                        )}
                      </div>
                    ))}
                  {typing && <p className="typing">Someone is typing…</p>}
                  <div ref={chatEnd} />
                  {unseenMessage && (
                    <button
                      type="button"
                      className="new-message-pill"
                      onClick={jumpToNewest}
                    >
                      New message <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <form className="composer" onSubmit={sendMessage}>
                  {isMuted && (
                    <div
                      className="mute-notice"
                      id="room-mute-notice"
                      role="status"
                    >
                      <Shield size={18} />
                      <div>
                        <strong>You’re muted by the host.</strong>
                        <span>
                          You can read the chat. You can send messages once the
                          host unmutes you or after{" "}
                          {new Date(active.mutedUntil).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          .
                        </span>
                      </div>
                    </div>
                  )}
                  {reply && (
                    <div className="reply-bar">
                      Replying to{" "}
                      {reply.senderId === user?.id
                        ? "your message"
                        : reply.name}
                      : {reply.text.slice(0, 80)}
                      <button
                        type="button"
                        onClick={() => setReply(null)}
                        aria-label="Cancel reply"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                  <div className="composer-row">
                    <label
                      className="icon-button attachment"
                      aria-disabled={isMuted || picturesLocked}
                      title={
                        isMuted
                          ? "Pictures are disabled while muted"
                          : picturesLocked
                            ? "Keep chatting — pictures unlock once your profiles are shown"
                            : "Send a picture"
                      }
                    >
                      <Paperclip size={20} />
                      <input
                        type="file"
                        aria-label="Send a picture"
                        disabled={isMuted || picturesLocked}
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => {
                          if (e.target.files?.[0]) attach(e.target.files[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <input
                      aria-label="Message"
                      placeholder={
                        isMuted
                          ? "You are muted by the host"
                          : "Type a message…"
                      }
                      disabled={isMuted}
                      aria-describedby={
                        isMuted ? "room-mute-notice" : undefined
                      }
                      maxLength={4000}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        const now = Date.now();
                        if (
                          ws.current?.readyState === 1 &&
                          e.target.value &&
                          now - typingSentAt.current >= TYPING_SEND_INTERVAL_MS
                        ) {
                          typingSentAt.current = now;
                          ws.current.send(
                            JSON.stringify({
                              type: "typing",
                              roomId: active.id,
                            }),
                          );
                        }
                      }}
                    />
                    <button
                      className="send"
                      aria-label="Send message"
                      disabled={isMuted || !draft.trim()}
                    >
                      <Send size={19} />
                      <span>Send</span>
                    </button>
                  </div>
                  <div className="composer-note">
                    <span>
                      {isMuted
                        ? "You can still read the conversation."
                        : "Press Enter to send."}
                    </span>
                    <button
                      type="button"
                      disabled={isMuted}
                      onClick={() =>
                        act(async () => {
                          const r = await api("/assistant", "POST", {
                            roomId: active.id,
                            style: "icebreaker",
                          });
                          setDraft(r.suggestion);
                        })
                      }
                    >
                      <Sparkles size={13} />
                      Need an icebreaker?
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </section>
        )}
        {!active && page === "admin" && user && user.role !== "USER" && (
          <section className="content-page admin-page">
            <span className="eyebrow">CHAROO OPERATIONS</span>
            <h1>
              Community care<span className="accent">.</span>
            </h1>
            <div className="admin-bar">
              <button
                className="button secondary small"
                disabled={adminLoading}
                onClick={() => act(() => loadAdmin())}
              >
                {adminLoading ? "Refreshing…" : "Refresh"}
              </button>
              {admin && (
                <span className="muted">
                  {admin.reports} open reports · {adminRooms.length} rooms
                  listed · {adminUsers.length} users listed
                </span>
              )}
            </div>
            {!admin && adminLoading && <p className="muted">Loading…</p>}
            {admin && (
              <>
                <div className="stats">
                  {[
                    ["Accounts", admin.users],
                    ["Public rooms", admin.public_rooms],
                    ["Shared rooms", admin.shared_rooms],
                    ["Open reports", admin.reports],
                    ["Match queue", admin.queue],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
                <div className="chips admin-tabs" role="tablist">
                  {(
                    [
                      [
                        "reports",
                        `Reports (${adminReports.filter((r) => r.state === "OPEN").length})`,
                      ],
                      ["rooms", `Rooms (${adminRooms.length})`],
                      ["users", `Users (${adminUsers.length})`],
                      ...(user.role === "ADMIN"
                        ? [["settings", "Settings & audit"] as const]
                        : []),
                    ] as const
                  ).map(([tab, label]) => (
                    <button
                      key={tab}
                      role="tab"
                      aria-selected={adminTab === tab}
                      className={adminTab === tab ? "active" : ""}
                      onClick={() => setAdminTab(tab)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {adminTab === "reports" && (
                  <>
                    <h2>Reports</h2>
                    <div className="list">
                      {adminReports.map((r) => (
                        <div key={r.id}>
                          <span>
                            {r.reason}
                            <small>
                              {r.state} ·{" "}
                              {new Date(r.created_at).toLocaleString()}
                              <br />
                              User: {r.target_id || "—"} · Room:{" "}
                              {r.room_id || "—"}
                            </small>
                          </span>
                          {user.role !== "SUPPORT" && r.message_id && (
                            <button
                              className="text-button"
                              onClick={() =>
                                act(async () => {
                                  const evidence = await api(
                                    `/admin/reports/${r.id}/evidence`,
                                  );
                                  notify(
                                    evidence.text ||
                                      "Reported content has expired.",
                                  );
                                })
                              }
                            >
                              View reported message
                            </button>
                          )}
                          {user.role !== "SUPPORT" && r.state === "OPEN" && (
                            <button
                              className="text-button"
                              onClick={() =>
                                act(async () => {
                                  await api("/admin/actions", "POST", {
                                    action: "RESOLVE_REPORT",
                                    targetId: r.id,
                                  });
                                  await loadAdmin();
                                })
                              }
                            >
                              Resolve
                            </button>
                          )}
                          {user.role !== "SUPPORT" && r.target_id && (
                            <>
                              <button
                                className="text-button"
                                onClick={() =>
                                  act(async () => {
                                    await api("/admin/actions", "POST", {
                                      action: "SUSPEND",
                                      targetId: r.target_id,
                                    });
                                    await loadAdmin();
                                  })
                                }
                              >
                                Suspend 24h
                              </button>
                              <button
                                className="danger small"
                                onClick={() =>
                                  act(async () => {
                                    await api("/admin/actions", "POST", {
                                      action: "BAN",
                                      targetId: r.target_id,
                                    });
                                    await loadAdmin();
                                  })
                                }
                              >
                                Ban
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                    {!adminReports.length && (
                      <p className="muted">No reports. Queue is clear.</p>
                    )}
                  </>
                )}
                {adminTab === "rooms" && (
                  <>
                    <h2>Rooms</h2>
                    <div className="list">
                      {adminRooms.map((r) => (
                        <div key={r.id}>
                          <span>
                            {r.title || "(untitled room)"}
                            <small>
                              {r.type} · {r.state} ·{" "}
                              {new Date(r.created_at).toLocaleString()}
                            </small>
                          </span>
                          {user.role !== "SUPPORT" && r.state === "OPEN" && (
                            <button
                              className="text-button"
                              onClick={() =>
                                act(async () => {
                                  await api("/admin/actions", "POST", {
                                    action: "CLOSE_ROOM",
                                    targetId: r.id,
                                  });
                                  await loadAdmin();
                                })
                              }
                            >
                              Close
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {!adminRooms.length && (
                      <p className="muted">No rooms found.</p>
                    )}
                  </>
                )}
                {adminTab === "users" && (
                  <>
                    <h2>Users</h2>
                    <form
                      className="filters"
                      onSubmit={(e) => {
                        e.preventDefault();
                        act(() => loadAdmin(userSearch));
                      }}
                    >
                      <label className="search">
                        <Search size={18} />
                        <input
                          placeholder="Search name or email…"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                        />
                      </label>
                      <button className="button secondary small" type="submit">
                        Search
                      </button>
                    </form>
                    <div className="list">
                      {adminUsers.map((u) => (
                        <div key={u.id}>
                          <span>
                            {u.display_name}
                            <small>
                              {u.email || "no email"} · {u.role}
                              {u.verified ? " · verified" : " · guest"} ·{" "}
                              {new Date(u.created_at).toLocaleDateString()}
                              {u.banned ? " · BANNED" : ""}
                              {u.suspended_until &&
                              Date.parse(u.suspended_until) > Date.now()
                                ? ` · suspended until ${new Date(u.suspended_until).toLocaleString()}`
                                : ""}
                            </small>
                          </span>
                          {user.role !== "SUPPORT" &&
                            u.id !== user.id &&
                            u.role === "USER" && (
                              <>
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    act(async () => {
                                      await api("/admin/actions", "POST", {
                                        action: "SUSPEND",
                                        targetId: u.id,
                                      });
                                      await loadAdmin();
                                    })
                                  }
                                >
                                  Suspend 24h
                                </button>
                                <button
                                  className="danger small"
                                  onClick={() =>
                                    act(async () => {
                                      await api("/admin/actions", "POST", {
                                        action: "BAN",
                                        targetId: u.id,
                                      });
                                      await loadAdmin();
                                    })
                                  }
                                >
                                  Ban
                                </button>
                              </>
                            )}
                        </div>
                      ))}
                    </div>
                    {!adminUsers.length && (
                      <p className="muted">No users match this search.</p>
                    )}
                    <p className="form-note">
                      Staff roles are granted via CLI:{" "}
                      <code>pnpm admin:grant &lt;userId&gt; MODERATOR</code>
                    </p>
                  </>
                )}
                {adminTab === "settings" && user.role === "ADMIN" && (
                  <>
                    <h2>System settings</h2>
                    <form
                      className="settings-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        act(async () => {
                          const data = new FormData(e.currentTarget);
                          const cfg = Object.fromEntries(
                            Object.entries(admin.settings).map(([k, v]) => [
                              k,
                              typeof v === "boolean"
                                ? data.has(k)
                                : Number(data.get(k)),
                            ]),
                          );
                          await api("/admin/settings", "PATCH", cfg);
                          notify("Settings updated.");
                          await loadAdmin();
                        });
                      }}
                    >
                      {Object.entries(admin.settings).map(([k, v]) => (
                        <label key={k}>
                          {k.replaceAll("_", " ")}
                          {typeof v === "boolean" ? (
                            <input
                              type="checkbox"
                              name={k}
                              defaultChecked={v}
                            />
                          ) : (
                            <input
                              type="number"
                              name={k}
                              defaultValue={Number(v)}
                              readOnly={k === "reconnect_price"}
                            />
                          )}
                        </label>
                      ))}
                      <button className="button">Save settings</button>
                    </form>
                    <h2>Audit trail</h2>
                    <div className="list">
                      {audit.map((a) => (
                        <div key={a.id}>
                          <span>
                            {a.action}
                            <small>
                              target {a.target_id || "—"} · actor{" "}
                              {a.actor_id || "—"} ·{" "}
                              {new Date(a.created_at).toLocaleString()}
                              {a.details?.reason
                                ? ` · reason: ${a.details.reason}`
                                : ""}
                            </small>
                          </span>
                        </div>
                      ))}
                    </div>
                    {!audit.length && (
                      <p className="muted">No audit entries yet.</p>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        )}
        {!active && page === "admin" && user && user.role === "USER" && (
          <section className="content-page">
            <span className="eyebrow">CHAROO OPERATIONS</span>
            <h1>
              Moderators only<span className="accent">.</span>
            </h1>
            <p>Your account does not have staff access.</p>
          </section>
        )}
      </main>
      {!active && (
        <nav className="mobile-nav" aria-label="Mobile navigation">
          {mobileTabs.map((tab) => (
            <button
              key={tab.id}
              className={page === tab.id ? "selected" : ""}
              aria-current={page === tab.id ? "page" : undefined}
              onClick={() => choosePage(tab.id)}
            >
              <span className="mobile-nav-icon">
                {tab.icon}
                {tab.id === "groups" && reconnectRequests.length > 0 && (
                  <b className="mobile-nav-count">{reconnectRequests.length}</b>
                )}
                {tab.id === "contacts" && requests.length > 0 && (
                  <b className="mobile-nav-count">{requests.length}</b>
                )}
              </span>
              <span className="mobile-nav-label">{tab.label}</span>
            </button>
          ))}
        </nav>
      )}
      {incomingCall && !callId && (
        <IncomingCall
          name={incomingCall.display_name}
          busy={busy}
          onAccept={() =>
            act(async () => {
              await api(`/calls/${incomingCall.id}/respond`, "POST", {
                accept: true,
              });
              setCallEnd(null);
              setCallId(incomingCall.id);
              await loadSocial();
            })
          }
          onDecline={() =>
            act(async () => {
              await api(`/calls/${incomingCall.id}/respond`, "POST", {
                accept: false,
              });
              await loadSocial();
            })
          }
        />
      )}
      {/* After a reload: rejoin an accepted call or reopen your outgoing one. */}
      {bannerCall && !incomingCall && !callId && (
        <div className="call-invite">
          <span className="call-invite-icon">
            <Video />
          </span>
          <div role="status" aria-live="polite">
            {bannerCall.state === "ACCEPTED"
              ? "Your video call is still on"
              : `Calling ${bannerCall.target_name || "them"}…`}
          </div>
          <button
            className="button small"
            onClick={() => {
              setCallEnd(null);
              setCallId(bannerCall.id);
            }}
          >
            {bannerCall.state === "ACCEPTED" ? "Rejoin" : "Open"}
          </button>
        </div>
      )}
      {deleteOpen && (
        <Modal
          title="Delete your account?"
          onClose={() => setDeleteOpen(false)}
        >
          <p>
            This signs you out everywhere and erases your profile, email and
            picture. Rooms you host are closed for everyone. Messages already
            sent in other people's rooms disappear when those rooms expire. This
            cannot be undone.
          </p>
          <button
            className="button danger"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api("/me", "DELETE");
                setDeleteOpen(false);
                setUser(null);
                setCsrf("");
                setActive(null);
                setConversations([]);
                setPending([]);
                notify("Your account was deleted.");
              })
            }
          >
            Delete forever
          </button>
        </Modal>
      )}
      {installHelp && (
        <Modal title="Install Charoo" onClose={() => setInstallHelp(false)}>
          {/iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.maxTouchPoints > 1 &&
            /Macintosh/.test(navigator.userAgent)) ? (
            <ol>
              <li>Open this page in Safari (or Chrome on iOS 16.4+).</li>
              <li>Tap the Share button.</li>
              <li>Choose “Add to Home Screen”, then “Add”.</li>
            </ol>
          ) : (
            <ol>
              <li>Open your browser menu (⋮ or ☰).</li>
              <li>Choose “Install app” or “Add to Home screen”.</li>
            </ol>
          )}
        </Modal>
      )}
      {themeOpen && (
        <Modal
          title="Make it yours"
          className="theme-dialog"
          onClose={() => setThemeOpen(false)}
        >
          <ThemeSettings
            preferences={themePreferences}
            mode={theme.mode}
            colors={theme.colors}
            onChange={updateTheme}
            onDone={() => setThemeOpen(false)}
            saved={themeSaved}
          />
        </Modal>
      )}
      {callId && (
        <>
          <Suspense
            fallback={
              <div className="call-stage" role="status">
                <div className="call-waiting">
                  <p>Starting your call…</p>
                </div>
              </div>
            }
          >
            <VideoCall
              key={callId}
              callId={callId}
              caller={callIsMine}
              accepted={!callIsMine || openCall?.state === "ACCEPTED"}
              endReason={callEnd?.id === callId ? callEnd.reason : undefined}
              peerName={
                callIsMine
                  ? openCall?.target_name ||
                    active?.participants?.find((p: any) => p.id !== user?.id)
                      ?.name
                  : openCall?.display_name
              }
              onClose={() => {
                setCallId(null);
                setCallEnd(null);
                act(loadSocial);
              }}
              onError={(s) => notify(s, "error")}
            />
          </Suspense>
        </>
      )}
      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
      {kicked && (
        <Modal title="You were removed" onClose={() => setKicked(null)}>
          <p>
            The host removed you from “{kicked.title}”
            {kicked.by ? ` (by ${kicked.by})` : ""}.
          </p>
          <div className="kicked-reason" role="status">
            <strong>Reason from the host</strong>
            <p>{kicked.reason}</p>
          </div>
          <p className="form-note">
            You can no longer rejoin this room with the same link. Contact the
            host if you think this was a mistake.
          </p>
          <button
            className="button"
            onClick={() => {
              setKicked(null);
              const params = new URLSearchParams(location.hash.slice(1));
              params.delete("room");
              window.history.replaceState(
                null,
                "",
                `${location.pathname}${location.search}${params.size ? `#${params}` : ""}`,
              );
              choosePage("groups");
            }}
          >
            Back to rooms
          </button>
        </Modal>
      )}
      {modal && (
        <Modal
          title={
            modal === "joinUrl"
              ? "Join a room"
              : modal === "guest"
                ? hasRoomInvite
                  ? "Join this room"
                  : "A room starts with you"
                : modal === "newChat"
                  ? "Start a conversation"
                  : modal === "quickAvatar"
                    ? "Your profile picture"
                    : modal === "signIn"
                      ? "Sign in to Charoo"
                      : modal === "joinProfile" || modal === "joinAs"
                        ? "Join this room"
                        : modal === "share"
                          ? "Your room is ready"
                          : modal === "invite"
                            ? "Invite people to your room"
                            : modal === "report"
                              ? "Help keep Charoo safe"
                              : modal === "editRoom"
                                ? "Your room, your topic"
                                : modal === "public"
                                  ? "Start a public conversation"
                                  : modal === "kick"
                                    ? `Remove ${kickTarget?.name || "member"}`
                                    : "Create your room"
          }
          onClose={() => {
            setModal(null);
            setCreateAfterGuest(false);
            if (modal === "report") setReply(null);
            if (modal === "kick") {
              setKickTarget(null);
              setKickReason("");
            }
          }}
          className={modal === "newChat" ? "new-chat-dialog" : undefined}
        >
          {modal === "newChat" ? (
            <div className="new-chat-actions">
              <button
                onClick={() => {
                  setModal(null);
                  choosePage("strangers");
                }}
              >
                <span className="new-chat-action-icon featured">
                  <Shuffle size={19} />
                </span>
                <span>
                  <strong>Quick chat</strong>
                  <small>Start a one-to-one conversation</small>
                </span>
                <ArrowRight size={17} />
              </button>
              <button onClick={startSharedRoom}>
                <span className="new-chat-action-icon">
                  <Plus size={19} />
                </span>
                <span>
                  <strong>Create a room</strong>
                  <small>Bring your people together with a link</small>
                </span>
                <ArrowRight size={17} />
              </button>
              <button onClick={openJoinRoom}>
                <span className="new-chat-action-icon">
                  <Link size={19} />
                </span>
                <span>
                  <strong>Join a room</strong>
                  <small>Enter an invitation link</small>
                </span>
                <ArrowRight size={17} />
              </button>
            </div>
          ) : null}
          {["guest", "signIn"].includes(modal) && (
            <fieldset className="legal-consent">
              <legend>Before you continue</legend>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={adultOk}
                  onChange={(e) => setAdultOk(e.target.checked)}
                />
                I confirm I am 18 years old or older.
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={privacyOk}
                  onChange={(e) => setPrivacyOk(e.target.checked)}
                />
                <span>
                  I agree to the{" "}
                  <a href="/terms.html" target="_blank" rel="noopener">
                    Terms of Use
                  </a>{" "}
                  and{" "}
                  <a href="/privacy.html" target="_blank" rel="noopener">
                    Privacy Notice
                  </a>
                  , and I consent to Charoo collecting and processing the
                  personal data I provide as described there, under the Data
                  Privacy Act of 2012 (RA 10173).
                </span>
              </label>
            </fieldset>
          )}
          {googleEnabled && ["guest", "signIn"].includes(modal) && (
            <div className="google-sign-in">
              <button
                type="button"
                className="google-button"
                disabled={busy || !adultOk || !privacyOk}
                onClick={signInWithGoogle}
              >
                <img src="/google-g.png" width={20} height={20} alt="" />
                Continue with Google
              </button>
              {modal === "guest" && (
                <div className="auth-divider">
                  <span>or</span>
                </div>
              )}
            </div>
          )}
          {modal === "newChat" ? null : modal === "quickAvatar" && user ? (
            <form
              className="quick-avatar-form"
              onSubmit={(e) => {
                e.preventDefault();
                void startQuickChat();
              }}
            >
              {/* FR-12: quick chat always shows the real profile picture; premade avatars are for group rooms. */}
              {myPhotoUrl ? (
                <div className="quick-chat-photo-notice" role="status">
                  <PersonAvatar
                    name={user.displayName}
                    picture={{ url: myPhotoUrl }}
                  />
                  <p>
                    <strong>Quick chat uses your profile picture.</strong> The
                    other person sees it as your conversation goes on. Premade
                    avatars are only for group rooms.
                  </p>
                </div>
              ) : (
                <ProfilePicture
                  displayName={user.displayName}
                  prompt
                  onUploaded={(url) => {
                    setPhotoVersion((v) => v + 1);
                    setMyPhotoUrl(url);
                  }}
                >
                  <p>
                    <strong>Quick chat uses your profile picture.</strong> Add
                    one here to start. Premade avatars are only for group rooms.
                  </p>
                </ProfilePicture>
              )}
              <DistanceSlider />
              <AgeRange />
              <button className="button" disabled={busy}>
                Start quick chat <ArrowRight size={16} />
              </button>
            </form>
          ) : modal === "joinUrl" ? (
            <JoinRoomForm onJoin={joinRoomFromUrl} />
          ) : modal === "guest" ? (
            <form onSubmit={startGuest}>
              <p>
                {hasRoomInvite
                  ? "Choose a nickname to join the invited room. You can sign in with Google to keep your identity."
                  : "Choose a nickname for your temporary guest identity. You can sign in with Google later to keep it."}
              </p>
              <JoinProfileFields />
              <p className="form-note">
                Age, sex and location are optional. Quick chat reveals them as
                the conversation goes on; in group rooms you choose what to
                show.
              </p>
              <button
                className="button"
                disabled={busy || !adultOk || !privacyOk}
              >
                Continue as guest <ArrowRight size={16} />
              </button>
            </form>
          ) : modal === "joinProfile" ? (
            <form className="quick-avatar-form" onSubmit={completeJoinProfile}>
              <p>
                Confirm your nickname and choose how members of this room see
                you.
              </p>
              <label>
                Nickname
                <input
                  name="displayName"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="nickname"
                  defaultValue={user?.profile.displayName || ""}
                />
              </label>
              {user && (
                <JoinAsFields
                  user={user}
                  avatar={avatarDraft}
                  onAvatar={setAvatarDraft}
                  photoVersion={photoVersion}
                  disabled={busy}
                />
              )}
              <button className="button" disabled={busy}>
                Join room <ArrowRight size={16} />
              </button>
            </form>
          ) : modal === "joinAs" && user ? (
            <form className="quick-avatar-form" onSubmit={joinPublicRoom}>
              <p>Choose how members of this room see you.</p>
              <JoinAsFields
                user={user}
                avatar={avatarDraft}
                onAvatar={setAvatarDraft}
                photoVersion={photoVersion}
                disabled={busy}
              />
              <button className="button" disabled={busy}>
                Join room <ArrowRight size={16} />
              </button>
            </form>
          ) : modal === "signIn" ? (
            <div className="sign-in-options">
              <p>
                {googleEnabled
                  ? "Sign in with Google to keep your name and connections across visits, with no password to remember."
                  : "Google sign-in isn’t available right now. You can still continue as a guest."}
              </p>
              {!user && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setModal("guest")}
                >
                  Continue as guest instead
                </button>
              )}
            </div>
          ) : ["share", "invite"].includes(modal) ? (
            <>
              <p>
                Send this URL to bring everyone together. Visitors request to
                join and you approve each one unless you enabled email
                verification (verified guests still request approval).
              </p>
              <input
                ref={shareLinkInput}
                readOnly
                value={shareUrl}
                aria-label="Secure room link"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                className="button"
                onClick={() => copyInvite(shareUrl, shareLinkInput.current)}
              >
                Copy invite link <Link size={16} />
              </button>
              <p className="invite-copy-feedback" role="status">
                {inviteCopyMessage}
              </p>
              <p className="form-note">
                You’re the host and moderator. Save the link to invite more
                people before the room expires.
              </p>
            </>
          ) : modal === "report" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                act(async () => {
                  const r = await api("/reports", "POST", {
                    roomId: active?.id,
                    messageId: reply?.id,
                    targetId: reply?.senderId || peers[0]?.id,
                    reason: field(f, "reason"),
                  });
                  notify(r.message);
                  setModal(null);
                  setReply(null);
                });
              }}
            >
              <label>
                What happened?
                <textarea
                  name="reason"
                  required
                  minLength={5}
                  maxLength={1000}
                />
              </label>
              <button className="button">
                Send report <Flag size={16} />
              </button>
            </form>
          ) : modal === "editRoom" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                act(async () => {
                  await api(`/rooms/${active.id}`, "PATCH", {
                    title: field(f, "title"),
                    description: field(f, "description"),
                    slowMode: Number(field(f, "slow")),
                  });
                  await refreshChat();
                  setModal(null);
                });
              }}
            >
              <label>
                Topic
                <input
                  name="title"
                  defaultValue={active.title}
                  required
                  minLength={3}
                  maxLength={100}
                />
              </label>
              <label>
                Description
                <textarea
                  name="description"
                  defaultValue={active.description}
                  maxLength={500}
                />
              </label>
              <label>
                Seconds between messages
                <input
                  type="number"
                  name="slow"
                  min={0}
                  max={60}
                  defaultValue={active.slow_mode}
                />
              </label>
              <button className="button">Save changes</button>
            </form>
          ) : modal === "kick" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  kickReason.trim().length < 3 ||
                  kickReason.trim().length > 300
                ) {
                  notify(
                    "Add a short reason (3-300 characters) so they understand why.",
                    "error",
                  );
                  return;
                }
                moderation("REMOVE", kickTarget?.id, kickReason.trim());
              }}
            >
              <p>
                {kickTarget?.name} will be removed immediately and will see your
                reason. They cannot rejoin with the same link.
              </p>
              <label>
                Why are you removing them? (shown to them)
                <textarea
                  value={kickReason}
                  onChange={(e) => setKickReason(e.target.value)}
                  required
                  minLength={3}
                  maxLength={300}
                  placeholder="e.g. Repeated spam after a warning"
                />
              </label>
              <button className="button danger" disabled={busy}>
                Remove from room
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setModal(null);
                  setKickTarget(null);
                  setKickReason("");
                }}
              >
                Keep them in the room
              </button>
            </form>
          ) : (
            <form onSubmit={createRoom}>
              <p>
                {modal === "public"
                  ? "Start a temporary public room around a topic you’d like to chat about."
                  : "Name your room, get a link, and send it around. You’ll be the host and moderator."}
              </p>
              <label>
                Room title
                <input
                  name="title"
                  placeholder="Weekend plans, study crew, quick catch-up…"
                  required
                  minLength={3}
                  maxLength={100}
                />
              </label>
              <label>
                A little more context (optional)
                <textarea
                  name="description"
                  placeholder="What’s the plan?"
                  maxLength={500}
                />
              </label>
              <div className="form-grid">
                {modal === "public" && (
                  <label>
                    Category
                    <select name="category">
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Ends in
                  <select name="duration" defaultValue="12">
                    <option value={3}>3 hours</option>
                    <option value={6}>6 hours</option>
                    <option value={12}>12 hours</option>
                    <option value={24}>24 hours</option>
                    <option value="none">No time limit</option>
                  </select>
                </label>
              </div>
              <details className="optional-settings">
                <summary>Optional room settings</summary>
                <label>
                  Approximate area (optional)
                  <input
                    name="region"
                    maxLength={80}
                    placeholder="Iloilo, or anywhere"
                  />
                </label>
                <label>
                  Tags (comma separated)
                  <input
                    name="tags"
                    placeholder="coffee, chill, conversation"
                  />
                </label>
                {modal === "shared" && (
                  <label className="checkbox">
                    <input type="checkbox" name="verified" />
                    Require email verification to join
                  </label>
                )}
              </details>
              {/* The host chooses how they appear, like everyone who joins. */}
              {user && (
                <JoinAsFields
                  user={user}
                  avatar={avatarDraft}
                  onAvatar={setAvatarDraft}
                  photoVersion={photoVersion}
                  disabled={busy}
                />
              )}
              <button className="button" disabled={busy}>
                {modal === "public" ? "Publish room" : "Create & get a link"}{" "}
                <ArrowUpRight size={17} />
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
