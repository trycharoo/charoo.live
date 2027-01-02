import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { api, getCsrf } from "./api";

type PictureStatus = {
  picture: { id: string; url: string } | null;
  uploadAvailable: boolean;
};

// Center-crops to a square JPEG so the picture fits every round/square avatar frame.
async function cropSquare(file: File) {
  // Undecodable files go up unchanged so the server's validation names the problem.
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const side = Math.min(bitmap.width, bitmap.height),
    size = Math.min(side, 1024),
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  // JPEG has no alpha; paint white so transparent areas don't turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/jpeg", 0.9),
  );
  if (!blob) throw new Error("Could not prepare this picture.");
  return new File([blob], "profile.jpg", { type: "image/jpeg" });
}

export function ProfilePicture({
  displayName,
  children,
  onUploaded,
  prompt = false,
}: {
  displayName: string;
  children: ReactNode;
  onUploaded?: (url: string) => void;
  // Quick chat sent them here: a picture is required before it can start.
  prompt?: boolean;
}) {
  const [status, setStatus] = useState<PictureStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mounted = useRef(true);
  const picker = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const helpId = useId();
  async function load() {
    const next = await api<PictureStatus>("/profile/picture");
    if (mounted.current) setStatus(next);
    return next;
  }
  useEffect(() => {
    mounted.current = true;
    load()
      .catch((e: Error) => {
        if (mounted.current) setError(e.message);
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
    return () => {
      mounted.current = false;
    };
  }, []);

  // Bring the upload button into view once it can be used.
  useEffect(() => {
    if (!prompt || loading) return;
    button.current?.scrollIntoView({ block: "center" });
    button.current?.focus();
  }, [prompt, loading]);

  async function upload(original: File) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(original.type))
        throw new Error("Choose a JPEG, PNG or WebP picture.");
      const file = await cropSquare(original);
      if (!file.size || file.size > 5 * 1048576)
        throw new Error("Choose a picture up to 5 MB.");
      const initial = await api<{ id: string; url: string }>(
        "/profile/picture/init",
        "POST",
        { mime: file.type, size: file.size },
      );
      const response = await fetch(initial.url, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": file.type,
          "X-CSRF-Token": getCsrf(),
        },
        body: file,
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(
          result.error || "Picture upload failed. Please try again.",
        );
      }
      const completed = await api<{ id: string; state: string }>(
        `/profile/picture/${initial.id}/complete`,
        "POST",
        {},
      );
      if (completed.id !== initial.id || completed.state !== "APPROVED")
        throw new Error("Your picture could not be saved. Please try again.");
      const next = await load();
      if (mounted.current) setNotice("Profile picture saved.");
      if (next.picture) onUploaded?.(next.picture.url);
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <div className="profile-status">
      <div
        className="profile-avatar-editor"
        role="group"
        aria-label="Your profile picture"
      >
        <button
          ref={button}
          type="button"
          className="avatar large profile-avatar-button"
          aria-label={
            status?.picture
              ? "Change profile picture"
              : "Upload profile picture"
          }
          aria-describedby={helpId}
          aria-busy={busy}
          disabled={loading || busy || !status?.uploadAvailable}
          onClick={() => picker.current?.click()}
        >
          {status?.picture ? (
            <img
              className="profile-picture-preview"
              src={`${status.picture.url}?v=${encodeURIComponent(status.picture.id)}`}
              alt="Your private profile picture"
            />
          ) : (
            <span aria-hidden="true">
              {displayName[0]?.toUpperCase() || "?"}
            </span>
          )}
          {busy && (
            <span className="profile-avatar-uploading" aria-hidden="true">
              <LoaderCircle size={26} />
            </span>
          )}
          <span className="profile-avatar-camera" aria-hidden="true">
            <Camera size={14} />
          </span>
        </button>
        <span className="profile-avatar-caption" aria-hidden="true">
          {busy ? "Uploading…" : status?.picture ? "Change photo" : "Add photo"}
        </span>
        {status?.uploadAvailable && (
          <input
            ref={picker}
            type="file"
            hidden
            tabIndex={-1}
            aria-label={
              status.picture ? "Replace profile picture" : "Add profile picture"
            }
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void upload(file);
            }}
          />
        )}
      </div>
      {children}
      <div className="profile-picture-feedback">
        <p id={helpId} className="muted">
          Click your photo to upload or replace it. JPEG, PNG or WebP, up to 5
          MB. Your photo stays private until you choose to share it.
        </p>
        {prompt && !status?.picture && (
          <p className="profile-picture-required" role="alert">
            Add a profile picture to start a quick chat. Click your photo to
            upload one.
          </p>
        )}
        {loading && <p role="status">Loading your picture…</p>}
        {status && !status.uploadAvailable && (
          <p className="muted">Picture uploads are currently unavailable.</p>
        )}
        {busy && <p role="status">Uploading your picture…</p>}
        {error && <p role="alert">{error}</p>}
        {error && !status && (
          <button
            type="button"
            className="button secondary small"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              setError("");
              try {
                await load();
              } catch (e) {
                if (mounted.current) setError((e as Error).message);
              } finally {
                if (mounted.current) setLoading(false);
              }
            }}
          >
            Retry loading picture
          </button>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  );
}
