import { useEffect, useState } from "react";
import { api } from "./api";
import {
  PresetAvatar,
  isPresetAvatar,
  presetAvatarIds,
  presetAvatarLabel,
} from "./PresetAvatar";

type PictureStatus = { picture: { id: string; url: string } | null };

// The picture a person shows in a group room: their own profile photo or one of
// the premade avatars (quick chat always uses the photo). Controlled; the caller
// decides when to save the choice.
export function QuickChatAvatarPicker({
  displayName,
  value,
  onChange,
  disabled,
  legend = "Group room picture",
  note = "Members of the room see this.",
  photoVersion = 0,
}: {
  displayName: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  legend?: string;
  note?: string;
  // Bump after an upload so "My photo" shows the new picture.
  photoVersion?: number;
}) {
  const [photo, setPhoto] = useState<PictureStatus["picture"] | undefined>();
  useEffect(() => {
    let live = true;
    api<PictureStatus>("/profile/picture")
      .then((status) => live && setPhoto(status.picture))
      .catch(() => live && setPhoto(null));
    return () => {
      live = false;
    };
  }, [photoVersion]);
  const selected = isPresetAvatar(value) ? value : "photo";
  return (
    <fieldset className="avatar-choice" disabled={disabled}>
      <legend>{legend}</legend>
      {note && <p className="form-note">{note}</p>}
      <div className="avatar-choice-grid">
        {["photo", ...presetAvatarIds].map((id) => (
          <label className="avatar-choice-option" key={id}>
            <input
              type="radio"
              name="quickChatAvatar"
              value={id}
              aria-label={
                isPresetAvatar(id) ? presetAvatarLabel(id) : "My photo"
              }
              checked={selected === id}
              onChange={() => onChange(id)}
            />
            {isPresetAvatar(id) ? (
              <PresetAvatar id={id} />
            ) : photo ? (
              <img
                className="avatar avatar-choice-photo"
                src={`${photo.url}?v=${encodeURIComponent(photo.id)}`}
                alt=""
              />
            ) : (
              <span className="avatar">
                {displayName[0]?.toUpperCase() || "?"}
              </span>
            )}
            {!isPresetAvatar(id) && <span>My photo</span>}
          </label>
        ))}
      </div>
      {selected === "photo" && photo === null && (
        <p className="form-note">
          You haven’t added a photo yet, so they’ll see your initial. Add one
          from your profile, or pick an avatar.
        </p>
      )}
    </fieldset>
  );
}
