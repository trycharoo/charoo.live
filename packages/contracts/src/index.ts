import { z } from "zod";
export const QUICK_CHAT_SEARCH_TIMEOUT_MS = 2 * 60 * 1000;
export const roomTypes = [
  "AVAILABLE_TONIGHT",
  "SHARED_GROUP",
  "STRANGER",
  "PRIVATE",
  "CONTACT",
] as const;
export type RoomType = (typeof roomTypes)[number];
export const categories = [
  "Conversation",
  "Hangout",
  "Food & Drinks",
  "Gaming",
  "Events",
  "Music",
  "Study",
  "Sports",
  "Random",
  "Other",
] as const;
export const visibility = z.enum(["public", "contacts_only", "private"]);
// Premade avatars a person can show in quick chat instead of their own photo.
// The artwork lives in the client; the server only stores an allowlisted id.
export const presetAvatarIds = [
  "sneaker-shark",
  "cappuccino-ballerina",
  "bomber-croc",
  "drum-log",
  "banana-cat",
  "toast-frog",
  "noodle-owl",
  "cactus-bear",
] as const;
export const quickChatAvatar = z.enum(["photo", ...presetAvatarIds]);
export const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(40),
  age: z.number().int().min(18).max(120).nullable(),
  gender: z.string().trim().max(40),
  region: z.string().trim().max(80),
  bio: z.string().trim().max(300),
  interests: z.array(z.string().trim().min(1).max(30)).max(10),
  // Legacy: no longer shown or enforced; kept so stored profiles still parse.
  aslVisibility: visibility.optional(),
  quickChatAvatar: quickChatAvatar.default("photo"),
});
// How a person appears inside one group room, chosen when they join it.
export const roomPersonaSchema = z.object({
  avatar: quickChatAvatar,
  age: z.number().int().min(18).max(120).nullable(),
  region: z.string().trim().max(80),
});
export type RoomPersona = z.infer<typeof roomPersonaSchema>;
// Quick-chat distance limit in km; null means anywhere.
// Optional age range: null bound means open-ended (18 or 120). A range narrower
// than MATCH_AGE_MIN_SPAN years would tell a match the other person's age
// before the FR-12 five-exchange reveal, so it is rejected.
export const MATCH_AGE_MIN_SPAN = 5;
export const matchAgeRangeOk = (min: number | null, max: number | null) =>
  (min == null && max == null) ||
  (max ?? 120) - (min ?? 18) >= MATCH_AGE_MIN_SPAN;
const matchAge = z.number().int().min(18).max(120).nullable().default(null);
export const matchSchema = z
  .object({
    maxKm: z.number().int().min(5).max(20000).nullable().default(null),
    minAge: matchAge,
    maxAge: matchAge,
  })
  .refine((m) => matchAgeRangeOk(m.minAge, m.maxAge), {
    message: `The age range must span at least ${MATCH_AGE_MIN_SPAN} years`,
  });
// Bump when /terms.html or /privacy.html change materially; recorded with each consent.
export const LEGAL_VERSION = "2026-12-16";
// Sign-up must confirm 18+ and accept the Terms and Privacy Notice (Data Privacy Act of 2012).
const consentSchema = z.object({
  adultConsent: z.literal(true),
  privacyConsent: z.literal(true),
});
export const guestSchema = z
  .object({ profile: profileSchema.optional() })
  .and(consentSchema);
export const roomSchema = z.object({
  clientOperationId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase())
    .optional(),
  type: z.enum(["AVAILABLE_TONIGHT", "SHARED_GROUP"]),
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().max(500).default(""),
  category: z.enum(categories).default("Conversation"),
  region: z.string().trim().max(80).default(""),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  verifiedOnly: z.boolean().default(false),
  noTimeLimit: z.boolean().default(false),
  durationHours: z.number().int().min(1).max(24).optional(),
  // How the creator appears in their own room, like "Join as" for members.
  persona: roomPersonaSchema.optional(),
});
export const messageSchema = z.object({
  clientMessageId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
  text: z.string().trim().min(1).max(4000),
  replyTo: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase())
    .nullable()
    .optional(),
  attachmentId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase())
    .nullable()
    .optional(),
});
export const requestSchema = z.object({
  targetId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
  kind: z.enum(["PRIVATE", "CONTACT", "RECONNECT"]),
  roomId: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase())
    .optional(),
});
export const reportSchema = z
  .object({
    targetId: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
    roomId: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
    messageId: z
      .string()
      .uuid()
      .transform((value) => value.toLowerCase())
      .optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .refine(
    (v) => !!(v.targetId || v.roomId || v.messageId),
    "A report needs a target",
  );
export type Profile = z.infer<typeof profileSchema>;
export interface User {
  id: string;
  displayName: string;
  verified: boolean;
  role: "USER" | "SUPPORT" | "MODERATOR" | "ADMIN";
  profile: Profile;
  status: string;
}
export interface Room {
  id: string;
  type: RoomType;
  title: string;
  description: string;
  category: string;
  region: string;
  tags: string[];
  creator_id: string;
  expires_at: string | null;
  state: string;
  online: number;
  verified_only: boolean;
  slow_mode: number;
  shareUrl?: string | null;
}
export interface Message {
  id: string;
  roomId: string;
  senderId: string;
  name: string;
  text: string;
  createdAt: string;
  clientMessageId: string;
  replyTo: string | null;
  replyPreview?: {
    id: string;
    senderId: string;
    name: string;
    text: string;
  } | null;
  attachmentId: string | null;
  attachmentMime?: string | null;
  reactions: Record<string, string[]>;
  readBy?: string[];
}
export interface Event {
  type: string;
  roomId?: string;
  userIds?: string[];
  payload?: unknown;
}
export const defaultSettings = {
  guest_access_enabled: true,
  available_tonight_enabled: true,
  available_tonight_duration_hours: 6,
  available_room_retention_hours: 12,
  shared_room_retention_hours: 24,
  conversation_retention_hours: 24,
  available_room_creation_limit: 3,
  asl_reveal_threshold: 10,
  minimum_messages_per_user: 5,
  asl_minimum_duration_seconds: 120,
  available_room_slow_mode: 2,
  upload_size_limit_mb: 10,
  available_room_media_enabled: false,
  video_enabled: false,
  AI_assistant_enabled: false,
  quickchat_rematch_cooldown_minutes: 5,
  reconnect_price: 0,
};
export const settingsSchema = z.object({
  guest_access_enabled: z.boolean(),
  available_tonight_enabled: z.boolean(),
  available_tonight_duration_hours: z.number().int().min(1).max(24),
  available_room_retention_hours: z.number().int().min(1).max(24),
  shared_room_retention_hours: z.number().int().min(1).max(168),
  conversation_retention_hours: z.number().int().min(1).max(168),
  available_room_creation_limit: z.number().int().min(1).max(20),
  asl_reveal_threshold: z.number().int().min(2).max(200),
  minimum_messages_per_user: z.number().int().min(1).max(100),
  asl_minimum_duration_seconds: z.number().int().min(30).max(3600),
  available_room_slow_mode: z.number().int().min(0).max(60),
  upload_size_limit_mb: z.number().int().min(1).max(25),
  available_room_media_enabled: z.boolean(),
  video_enabled: z.boolean(),
  AI_assistant_enabled: z.boolean(),
  quickchat_rematch_cooldown_minutes: z.number().int().min(0).max(1440),
  reconnect_price: z.literal(0),
});
export type Settings = typeof defaultSettings;
export { z };
