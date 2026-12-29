import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ConnectionQuality,
  createLocalAudioTrack,
  createLocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  type LocalAudioTrack,
  type LocalVideoTrack,
  type RemoteTrack,
} from "livekit-client";
import {
  Mic,
  MicOff,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { api } from "./api";

export type CallEndReason = "declined" | "missed" | "ended";
type Corner = "tl" | "tr" | "bl" | "br";

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";
const duration = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// Standard 1:1 call screen (FaceTime/WhatsApp/Meet pattern): the caller sees
// their own preview and hears ringback until the other person accepts, then
// the call connects on its own. The other person fills the screen, your
// camera is a draggable picture-in-picture, and controls auto-hide.
export function VideoCall({
  callId,
  peerName,
  caller,
  accepted,
  endReason,
  onClose,
  onError,
}: {
  callId: string;
  peerName?: string;
  caller: boolean;
  // Server call state is ACCEPTED; the token can be issued.
  accepted: boolean;
  // Set when the server reports the call ended (declined, missed, ended).
  endReason?: CallEndReason;
  onClose: () => void;
  onError: (s: string) => void;
}) {
  const name = peerName || "Your contact";
  const remoteFeed = useRef<HTMLDivElement>(null),
    selfFeed = useRef<HTMLDivElement>(null),
    room = useRef<Room | null>(null),
    localVideo = useRef<LocalVideoTrack | null>(null),
    localAudio = useRef<LocalAudioTrack | null>(null),
    closing = useRef(false);
  const [tracksReady, setTracksReady] = useState(false),
    [connected, setConnected] = useState(false),
    [mic, setMic] = useState(false),
    [cam, setCam] = useState(false),
    [facing, setFacing] = useState<"user" | "environment">("user"),
    [canFlip, setCanFlip] = useState(false),
    [notice, setNotice] = useState("");
  // The other person's state, mirrored from LiveKit events.
  const [peerHere, setPeerHere] = useState(false),
    [peerVideo, setPeerVideo] = useState(false),
    [peerMic, setPeerMic] = useState(true),
    [weak, setWeak] = useState(false),
    [reconnecting, setReconnecting] = useState(false),
    [audioBlocked, setAudioBlocked] = useState(false);
  const [since, setSince] = useState<number | null>(null),
    [now, setNow] = useState(Date.now()),
    [ended, setEnded] = useState<string | null>(null);
  const [corner, setCorner] = useState<Corner>("tr"),
    [swapped, setSwapped] = useState(false),
    [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined),
    sinceRef = useRef<number | null>(null),
    peerSeen = useRef(false);
  const seconds = since === null ? 0 : Math.floor((now - since) / 1000);

  const stopLocal = () => {
    localVideo.current?.stop();
    localAudio.current?.stop();
  };
  // Show a short end screen (standard), then close. Idempotent.
  const finish = (message: string | null) => {
    if (closing.current) return;
    closing.current = true;
    stopLocal();
    void room.current?.disconnect();
    if (!message) return onClose();
    setEnded(message);
    setTimeout(onClose, 1800);
  };
  const endMessage = (reason: CallEndReason | "left") =>
    reason === "declined"
      ? `${name} declined`
      : reason === "missed"
        ? "No answer"
        : reason === "left"
          ? `${name} left the call`
          : sinceRef.current === null
            ? "Call ended"
            : `Call ended · ${duration(
                Math.floor((Date.now() - sinceRef.current) / 1000),
              )}`;

  // 1. Camera and microphone first, so the caller sees a preview while it rings.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [video, audio] = await Promise.all([
        createLocalVideoTrack({
          facingMode: "user",
          resolution: { width: 1280, height: 720, frameRate: 30 },
        }).catch(() => null),
        createLocalAudioTrack({
          echoCancellation: true,
          noiseSuppression: true,
        }).catch(() => null),
      ]);
      if (cancelled) {
        video?.stop();
        audio?.stop();
        return;
      }
      localVideo.current = video;
      localAudio.current = audio;
      if (!video && !audio) {
        await api(`/calls/${callId}/end`, "POST", {}).catch(() => {});
        onError(
          "Camera and microphone are blocked. Allow access in your browser settings, then call again.",
        );
        return finish(null);
      }
      if (video) {
        const element = video.attach() as HTMLVideoElement;
        element.playsInline = true;
        element.muted = true;
        selfFeed.current?.prepend(element);
      }
      setCam(!!video);
      setMic(!!audio);
      setNotice(
        !video
          ? "Camera unavailable, so you're on audio only."
          : !audio
            ? "Microphone unavailable, so they can see you but not hear you."
            : "",
      );
      const inputs = await navigator.mediaDevices
        ?.enumerateDevices()
        .catch(() => []);
      setCanFlip(
        (inputs || []).filter((d) => d.kind === "videoinput").length > 1,
      );
      setTracksReady(true);
    })();
    return () => {
      cancelled = true;
      stopLocal();
    };
  }, [callId]);

  // 2. Connect as soon as the call is accepted: no separate "Join" step.
  useEffect(() => {
    if (!accepted || !tracksReady || room.current) return;
    const r = new Room({ adaptiveStream: true, dynacast: true });
    room.current = r;
    const sync = () => {
      const peer = [...r.remoteParticipants.values()][0];
      const camera = peer?.getTrackPublication(Track.Source.Camera),
        microphone = peer?.getTrackPublication(Track.Source.Microphone);
      setPeerHere(!!peer);
      setPeerVideo(!!camera?.track && !camera.isMuted);
      setPeerMic(!!microphone && !microphone.isMuted);
      const poor = [ConnectionQuality.Poor, ConnectionQuality.Lost];
      setWeak(
        poor.includes(r.localParticipant.connectionQuality) ||
          (!!peer && poor.includes(peer.connectionQuality)),
      );
      if (peer && !peerSeen.current) {
        peerSeen.current = true;
        sinceRef.current = Date.now();
        setSince(sinceRef.current);
      }
    };
    r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      const element = track.attach();
      if (track.kind === Track.Kind.Video)
        (element as HTMLVideoElement).playsInline = true;
      remoteFeed.current?.prepend(element);
      sync();
    });
    r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((e) => e.remove());
      sync();
    });
    for (const event of [
      RoomEvent.ParticipantConnected,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.TrackPublished,
      RoomEvent.ConnectionQualityChanged,
    ])
      r.on(event, sync);
    // 1:1 call: when the other person leaves, the call is over for both.
    r.on(RoomEvent.ParticipantDisconnected, () => {
      void api(`/calls/${callId}/end`, "POST", {}).catch(() => {});
      finish(endMessage("left"));
    });
    r.on(RoomEvent.Reconnecting, () => setReconnecting(true));
    r.on(RoomEvent.Reconnected, () => setReconnecting(false));
    // Mobile Safari blocks audio until a tap; offer a button instead of silence.
    r.on(RoomEvent.AudioPlaybackStatusChanged, () =>
      setAudioBlocked(!r.canPlaybackAudio),
    );
    r.on(RoomEvent.Disconnected, () => finish(endMessage("ended")));
    (async () => {
      try {
        const value = await api(`/calls/${callId}/token`, "POST", {});
        if (closing.current) return;
        await r.connect(value.url, value.token);
        if (closing.current) return void r.disconnect();
        if (localVideo.current)
          await r.localParticipant.publishTrack(localVideo.current);
        if (localAudio.current)
          await r.localParticipant.publishTrack(localAudio.current);
        setConnected(true);
        setAudioBlocked(!r.canPlaybackAudio);
        sync();
      } catch (e) {
        onError((e as Error).message);
        finish(null);
      }
    })();
    return () => {
      // Unmount (or StrictMode re-run) is not a hang-up: drop listeners first.
      r.removeAllListeners();
      room.current = null;
      void r.disconnect();
    };
  }, [accepted, tracksReady, callId]);

  // The server ended the call (declined, missed, or hung up elsewhere).
  useEffect(() => {
    if (endReason) finish(endMessage(endReason));
  }, [endReason]);

  // Call clock.
  useEffect(() => {
    if (since === null || ended) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since, ended]);

  // Ringback for the caller while it rings (425 Hz, 1 s on / 3 s off).
  const ringing = caller && !accepted && !ended;
  useEffect(() => {
    if (!ringing) return;
    let audio: AudioContext | undefined;
    try {
      audio = new AudioContext();
    } catch {
      return;
    }
    const beep = () => {
      if (!audio || audio.state !== "running")
        return void audio?.resume().catch(() => {});
      const tone = audio.createOscillator(),
        gain = audio.createGain();
      tone.frequency.value = 425;
      gain.gain.setValueAtTime(0.06, audio.currentTime);
      gain.gain.setValueAtTime(0.06, audio.currentTime + 0.95);
      gain.gain.linearRampToValueAtTime(0, audio.currentTime + 1);
      tone.connect(gain).connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + 1);
    };
    beep();
    const t = setInterval(beep, 4000);
    return () => {
      clearInterval(t);
      audio?.close().catch(() => {});
    };
  }, [ringing]);

  // Keep the screen awake and the page from scrolling behind the call.
  useEffect(() => {
    const root = document.documentElement,
      overflow = root.style.overflow;
    root.style.overflow = "hidden";
    let lock: { release: () => Promise<void> } | undefined;
    const wakeLock = (navigator as any).wakeLock;
    const acquire = () => {
      if (document.visibilityState === "visible")
        wakeLock
          ?.request("screen")
          .then((l: typeof lock) => (lock = l))
          .catch(() => {});
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      root.style.overflow = overflow;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);

  // Controls fade after 4 s once the call is live; any tap or key brings them back.
  const live = connected && peerHere && !ended && !reconnecting;
  const wake = () => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    if (live) idleTimer.current = setTimeout(() => setIdle(true), 4000);
  };
  useEffect(() => {
    wake();
    return () => clearTimeout(idleTimer.current);
  }, [live]);

  // Picture-in-picture: drag to any corner, tap to swap with the main view.
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pipDown = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    wake();
  };
  const pipMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 6) d.moved = true;
    if (!d.moved) return;
    e.currentTarget.style.setProperty("--dx", `${dx}px`);
    e.currentTarget.style.setProperty("--dy", `${dy}px`);
    e.currentTarget.classList.add("dragging");
  };
  const pipUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    const el = e.currentTarget;
    if (!d) return;
    if (!d.moved) return setSwapped((s) => !s);
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2,
      cy = box.top + box.height / 2;
    setCorner(
      `${cy < innerHeight / 2 ? "t" : "b"}${cx < innerWidth / 2 ? "l" : "r"}` as Corner,
    );
    el.classList.remove("dragging");
    el.style.removeProperty("--dx");
    el.style.removeProperty("--dy");
  };

  const toggleMic = async () => {
    const t = localAudio.current;
    if (!t) return setNotice("Microphone unavailable.");
    await (mic ? t.mute() : t.unmute());
    setMic(!mic);
  };
  const toggleCam = async () => {
    const t = localVideo.current;
    if (!t) return setNotice("Camera unavailable.");
    await (cam ? t.mute() : t.unmute());
    setCam(!cam);
  };
  const flip = async () => {
    const next = facing === "user" ? "environment" : "user";
    await localVideo.current
      ?.restartTrack({ facingMode: next })
      .then(() => setFacing(next))
      .catch(() => setNotice("Couldn't switch camera."));
  };
  const hangUp = async () => {
    const wasRinging = !accepted;
    await api(`/calls/${callId}/end`, "POST", {}).catch(() => {});
    finish(wasRinging ? null : endMessage("ended"));
  };

  // While ringing or waiting, your own camera fills the screen.
  const selfMain = !peerHere || swapped;
  const pip = (main: boolean) =>
    main ? "call-feed main" : `call-feed pip ${corner}`;
  const status = ended
    ? ended
    : !accepted
      ? caller
        ? "Calling…"
        : "Connecting…"
      : reconnecting
        ? "Reconnecting…"
        : !connected
          ? "Connecting…"
          : !peerHere
            ? `Waiting for ${name}…`
            : duration(seconds);

  return (
    <div
      className={`call-stage${idle ? " idle" : ""}${ended ? " ended" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Video call with ${name}`}
      onPointerDown={() => (idle ? wake() : live && setIdle(true))}
      onKeyDown={wake}
      onFocus={wake}
    >
      <div
        ref={remoteFeed}
        className={`${pip(!selfMain)} remote${peerVideo ? "" : " off"}`}
        hidden={!peerHere}
        onPointerDown={selfMain ? pipDown : undefined}
        onPointerMove={selfMain ? pipMove : undefined}
        onPointerUp={selfMain ? pipUp : undefined}
        aria-label={`${name}'s camera`}
      >
        {!peerVideo && (
          <div className="call-feed-off">
            <span className={`call-avatar${selfMain ? " small" : ""}`}>
              {initial(name)}
            </span>
            {!selfMain && <p>{name} turned off their camera</p>}
          </div>
        )}
        {selfMain && <span className="call-feed-label">{name}</span>}
      </div>
      <div
        ref={selfFeed}
        className={`${pip(selfMain)} self${cam ? "" : " off"}${
          facing === "user" ? " mirrored" : ""
        }`}
        onPointerDown={selfMain ? undefined : pipDown}
        onPointerMove={selfMain ? undefined : pipMove}
        onPointerUp={selfMain ? undefined : pipUp}
        aria-label="Your camera"
      >
        {!cam && (
          <div className="call-feed-off">
            <VideoOff size={selfMain ? 32 : 22} aria-hidden="true" />
          </div>
        )}
        {!selfMain && <span className="call-feed-label">You</span>}
      </div>

      {/* Until the call is live (and after it ends) who you're calling is centre stage. */}
      {!peerHere || ended ? (
        <div className="call-waiting">
          <span
            className={`call-avatar${ringing ? " ringing" : ""}`}
            aria-hidden="true"
          >
            {initial(name)}
          </span>
          <h2>{name}</h2>
          <p role="status" aria-live="polite">
            {status}
          </p>
        </div>
      ) : (
        <header className="call-top">
          <span className="call-name">
            {name}
            {!peerMic && <MicOff size={16} aria-label={`${name} is muted`} />}
          </span>
          <span className="call-status" role="status" aria-live="polite">
            {status}
          </span>
          {weak && <span className="call-weak">Weak connection</span>}
        </header>
      )}

      {audioBlocked && !ended && (
        <button
          className="call-sound"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() =>
            room.current?.startAudio().then(() => setAudioBlocked(false))
          }
        >
          <Volume2 size={20} /> Tap to turn on sound
        </button>
      )}
      {notice && !ended && (
        <p className="call-notice" role="status">
          {notice}
        </p>
      )}

      {!ended && (
        <div
          className="call-dock"
          role="toolbar"
          aria-label="Call controls"
          onPointerDown={(e) => {
            e.stopPropagation();
            wake();
          }}
        >
          <button
            className="call-control"
            aria-pressed={!mic}
            aria-label={mic ? "Mute microphone" : "Unmute microphone"}
            disabled={!tracksReady || !localAudio.current}
            onClick={toggleMic}
          >
            {mic ? <Mic size={22} /> : <MicOff size={22} />}
            <span>{mic ? "Mute" : "Unmute"}</span>
          </button>
          <button
            className="call-control"
            aria-pressed={!cam}
            aria-label={cam ? "Turn camera off" : "Turn camera on"}
            disabled={!tracksReady || !localVideo.current}
            onClick={toggleCam}
          >
            {cam ? <Video size={22} /> : <VideoOff size={22} />}
            <span>{cam ? "Camera off" : "Camera on"}</span>
          </button>
          {canFlip && (
            <button
              className="call-control"
              aria-label="Switch camera"
              disabled={!cam}
              onClick={flip}
            >
              <SwitchCamera size={22} />
              <span>Flip</span>
            </button>
          )}
          <button
            className="call-control call-end"
            aria-label={accepted ? "End call" : "Cancel call"}
            onClick={hangUp}
          >
            <PhoneOff size={22} />
            <span>{accepted ? "End" : "Cancel"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
