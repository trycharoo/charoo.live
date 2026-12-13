import type { ReactNode } from "react";
import { presetAvatarIds as contractAvatarIds } from "@charoo/contracts";

// Original absurd "brainrot"-style characters. The server only stores the id
// (see `presetAvatarIds` in @charoo/contracts); the artwork lives here, so it
// can be replaced with real image assets without a backend change.
export type PresetAvatarId = (typeof contractAvatarIds)[number];

const ink = "#2b2118";
const eye = (x: number, y: number, r = 5) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#fff" stroke={ink} strokeWidth="2" />
    <circle cx={x + 1} cy={y + 1} r={r / 2.2} fill={ink} />
  </>
);
const sneaker = (x: number) => (
  <g transform={`translate(${x} 96)`}>
    <rect
      width="26"
      height="14"
      rx="7"
      fill="#fff"
      stroke={ink}
      strokeWidth="2.5"
    />
    <rect x="3" y="8" width="20" height="4" rx="2" fill="#e8403c" />
  </g>
);

type Art = { label: string; bg: string; body: ReactNode };
const art: Record<PresetAvatarId, Art> = {
  "sneaker-shark": {
    label: "Sneaker Shark",
    bg: "#cfe8ff",
    body: (
      <>
        <path
          d="M56 22l16 18H48z"
          fill="#4f82ad"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <ellipse
          cx="60"
          cy="62"
          rx="38"
          ry="32"
          fill="#5b8fb9"
          stroke={ink}
          strokeWidth="2.5"
        />
        <ellipse cx="60" cy="74" rx="28" ry="18" fill="#eef6fc" />
        {eye(46, 54, 6)}
        {eye(74, 54, 6)}
        <path
          d="M42 74l5 7 5-7 5 7 5-7 5 7 5-7 5 7 5-7"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinejoin="round"
        />
        {sneaker(26)}
        {sneaker(68)}
      </>
    ),
  },
  "cappuccino-ballerina": {
    label: "Cappuccino Ballerina",
    bg: "#fde3ec",
    body: (
      <>
        <path
          d="M30 92q30 -14 60 0l-6 8H36z"
          fill="#f78fb3"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M34 34h52l-6 50H40z"
          fill="#fff"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <ellipse
          cx="60"
          cy="34"
          rx="26"
          ry="8"
          fill="#7a4a2b"
          stroke={ink}
          strokeWidth="2.5"
        />
        <path
          d="M86 44q16 2 12 16t-18 12"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
        />
        {eye(50, 56, 5)}
        {eye(70, 56, 5)}
        <path
          d="M52 70q8 6 16 0"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M48 100l-4 12M72 100l4 12"
          stroke={ink}
          strokeWidth="3"
          strokeLinecap="round"
        />
      </>
    ),
  },
  "bomber-croc": {
    label: "Bomber Croc",
    bg: "#e3f2d0",
    body: (
      <>
        <path
          d="M6 70l30-12v24z"
          fill="#9aa7b4"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M114 70L84 58v24z"
          fill="#9aa7b4"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect
          x="30"
          y="32"
          width="60"
          height="62"
          rx="26"
          fill="#6fae4a"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect
          x="36"
          y="62"
          width="48"
          height="26"
          rx="12"
          fill="#8fc965"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="44"
          cy="36"
          r="8"
          fill="#6fae4a"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="76"
          cy="36"
          r="8"
          fill="#6fae4a"
          stroke={ink}
          strokeWidth="2.5"
        />
        {eye(44, 36, 4.5)}
        {eye(76, 36, 4.5)}
        <path
          d="M42 76l4 6 4-6 4 6 4-6 4 6 4-6 4 6"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinejoin="round"
        />
        <circle cx="52" cy="62" r="2" fill={ink} />
        <circle cx="68" cy="62" r="2" fill={ink} />
      </>
    ),
  },
  "drum-log": {
    label: "Drum Log",
    bg: "#f3e6d3",
    body: (
      <>
        <rect
          x="32"
          y="16"
          width="56"
          height="86"
          rx="14"
          fill="#b07a45"
          stroke={ink}
          strokeWidth="2.5"
        />
        <ellipse
          cx="60"
          cy="20"
          rx="24"
          ry="8"
          fill="#d9a56b"
          stroke={ink}
          strokeWidth="2.5"
        />
        <path d="M54 20q6 -4 12 0" stroke={ink} strokeWidth="2" fill="none" />
        {eye(48, 52, 6)}
        {eye(72, 52, 6)}
        <path
          d="M50 74q10 8 20 0"
          stroke={ink}
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        <rect
          x="86"
          y="50"
          width="10"
          height="56"
          rx="5"
          transform="rotate(18 91 78)"
          fill="#8a5a2c"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect
          x="24"
          y="70"
          width="12"
          height="8"
          rx="4"
          fill="#b07a45"
          stroke={ink}
          strokeWidth="2.5"
        />
      </>
    ),
  },
  "banana-cat": {
    label: "Banana Cat",
    bg: "#fff3b8",
    body: (
      <>
        <path
          d="M30 98q-14 -50 22 -78 40 -6 44 28 4 36 -28 54z"
          fill="#ffd93b"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M44 38l4-14 12 8zM86 40l-2-14-12 8z"
          fill="#e8923a"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <circle
          cx="64"
          cy="54"
          r="24"
          fill="#f0a54d"
          stroke={ink}
          strokeWidth="2.5"
        />
        {eye(55, 50, 5)}
        {eye(73, 50, 5)}
        <path d="M60 60h8l-4 5z" fill="#e8403c" />
        <path
          d="M58 68q6 4 12 0"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  "toast-frog": {
    label: "Toast Frog",
    bg: "#e8f5d2",
    body: (
      <>
        <path
          d="M28 40q-6 -22 18 -20h28q24 -2 18 20 8 8 0 16v38H28V56q-8 -8 0 -16z"
          fill="#f2cf8f"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect x="36" y="38" width="48" height="52" rx="12" fill="#fbe9bf" />
        <circle
          cx="46"
          cy="46"
          r="10"
          fill="#6fb34a"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="74"
          cy="46"
          r="10"
          fill="#6fb34a"
          stroke={ink}
          strokeWidth="2.5"
        />
        {eye(46, 46, 5)}
        {eye(74, 46, 5)}
        <ellipse
          cx="60"
          cy="68"
          rx="24"
          ry="16"
          fill="#6fb34a"
          stroke={ink}
          strokeWidth="2.5"
        />
        <path
          d="M48 70q12 9 24 0"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <rect x="50" y="82" width="20" height="6" rx="3" fill="#f6c453" />
      </>
    ),
  },
  "noodle-owl": {
    label: "Noodle Owl",
    bg: "#e8e0f7",
    body: (
      <>
        <path
          d="M34 36l4-16 14 10zM86 36l-4-16-14 10z"
          fill="#8b6f4e"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <ellipse
          cx="60"
          cy="56"
          rx="34"
          ry="32"
          fill="#8b6f4e"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="46"
          cy="52"
          r="13"
          fill="#f5efe4"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="74"
          cy="52"
          r="13"
          fill="#f5efe4"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle cx="47" cy="53" r="5.5" fill={ink} />
        <circle cx="73" cy="53" r="5.5" fill={ink} />
        <path
          d="M55 64h10l-5 9z"
          fill="#f2a32d"
          stroke={ink}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M30 80q6 8 0 16t0 14M46 86q6 8 0 16t0 10M62 88q6 8 0 16t0 8M78 86q6 8 0 16t0 10M94 80q6 8 0 16t0 14"
          stroke="#f3d36b"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  "cactus-bear": {
    label: "Cactus Bear",
    bg: "#ffe6d0",
    body: (
      <>
        <circle
          cx="38"
          cy="30"
          r="11"
          fill="#a9744f"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="82"
          cy="30"
          r="11"
          fill="#a9744f"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect
          x="30"
          y="26"
          width="60"
          height="78"
          rx="28"
          fill="#5fae6b"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect
          x="10"
          y="54"
          width="22"
          height="12"
          rx="6"
          fill="#5fae6b"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect
          x="88"
          y="62"
          width="22"
          height="12"
          rx="6"
          fill="#5fae6b"
          stroke={ink}
          strokeWidth="2.5"
        />
        <circle
          cx="60"
          cy="20"
          r="7"
          fill="#f78fb3"
          stroke={ink}
          strokeWidth="2.5"
        />
        {eye(48, 52, 5)}
        {eye(72, 52, 5)}
        <ellipse cx="60" cy="66" rx="5" ry="4" fill={ink} />
        <path
          d="M54 74q6 5 12 0"
          stroke={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M40 84l-4 -2M80 84l4 -2M42 94l-4 0M78 94l4 0"
          stroke={ink}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </>
    ),
  },
};

export const presetAvatarIds: readonly PresetAvatarId[] = contractAvatarIds;
export const isPresetAvatar = (value: unknown): value is PresetAvatarId =>
  typeof value === "string" && Object.hasOwn(art, value);
export const presetAvatarLabel = (id: PresetAvatarId) => art[id].label;

export function PresetAvatar({
  id,
  className,
  title,
}: {
  id: PresetAvatarId;
  className?: string;
  title?: string;
}) {
  const a = art[id];
  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="120" height="120" rx="18" fill={a.bg} />
      {a.body}
    </svg>
  );
}
// A member's picture in lists: premade avatar, shared photo, or initial.
export function PersonAvatar({
  name,
  picture,
}: {
  name: string;
  picture?: { url?: string; preset?: string } | null;
}) {
  return (
    <span className="avatar">
      {isPresetAvatar(picture?.preset) ? (
        <PresetAvatar
          id={picture.preset}
          title={presetAvatarLabel(picture.preset)}
        />
      ) : picture?.url ? (
        <img src={picture.url} alt="" />
      ) : (
        name[0] || "?"
      )}
    </span>
  );
}
