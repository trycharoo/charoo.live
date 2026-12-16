export type Level = "easy" | "medium" | "spicy";
export type Kind = "truth" | "dare";

export const levels: Record<Level, string> = {
  easy: "Easy",
  medium: "Medium",
  spicy: "Spicy 18+",
};

// Dares are things people can do from inside the chat.
export const decks: Record<Level, Record<Kind, string[]>> = {
  easy: {
    truth: [
      "What's the last song you had on repeat?",
      "What's your most-used emoji?",
      "What's the weirdest food combo you secretly love?",
      "What was your childhood dream job?",
      "What's a show you've rewatched way too many times?",
      "What's your go-to karaoke song?",
      "What's the best trip you've ever taken?",
      "What's one thing on your bucket list?",
      "Cats or dogs, and why?",
      "What's the most useless talent you have?",
    ],
    dare: [
      "Describe your day using only emojis.",
      "Type the next message with your eyes closed.",
      "Share the 3rd photo in your camera roll (if it's safe to share!).",
      "Write a two-line poem about the person above you.",
      "Send your best dad joke.",
      "Talk like a pirate for your next 3 messages.",
      "Give everyone in the room a nickname.",
      "Share your current phone wallpaper.",
      "Describe your outfit like a fashion runway host.",
      "Type the alphabet backwards as fast as you can.",
    ],
  },
  medium: {
    truth: [
      "What's the most embarrassing thing you've done on a date?",
      "Who was your first crush?",
      "What's a secret you've never told your parents?",
      "What's the worst lie you've ever told?",
      "Have you ever stalked an ex online? Be honest.",
      "What's the most childish thing you still do?",
      "What's your biggest red flag?",
      "What's the cringiest message you've ever sent?",
      "Who in this room would you trust with your phone unlocked?",
      "What's the pettiest reason you've stopped talking to someone?",
    ],
    dare: [
      "Send the last message you sent to your best friend (blur names).",
      "Let the room pick your profile status for the next 10 minutes.",
      "Confess something you've never told anyone here.",
      "Give a genuine compliment to everyone in the room.",
      "Share your most recent search history item.",
      "Write a dramatic breakup text to your favorite snack.",
      "Rate everyone's vibe in this room out of 10.",
      "Send a voice-style message typed in ALL CAPS for 2 minutes.",
      "Share the oldest selfie you're willing to show.",
      "Let the person above you choose your next emoji reaction everywhere.",
    ],
  },
  spicy: {
    truth: [
      "What's your biggest turn-on?",
      "What's the most daring place you've ever kissed someone?",
      "What's your wildest fantasy you're willing to admit here?",
      "Who in this room would you most want to go on a date with?",
      "What's the boldest thing you've done to get someone's attention?",
      "What's your guilty-pleasure type?",
      "Have you ever had a one-night stand? How was it?",
      "What's the most flirty message you've ever sent?",
      "What's one thing that instantly makes someone more attractive to you?",
      "What's the spiciest dream you remember?",
    ],
    dare: [
      "Send your best pickup line to someone in the room.",
      "Describe your perfect date night in detail.",
      "Flirt with the person above you for your next 3 messages.",
      "Tell the room what you find attractive about someone here.",
      "Write a steamy (but classy) one-line movie title about this room.",
      "Rate your own flirting skills and prove it.",
      "Describe your type without using any physical traits.",
      "Send the most seductive emoji combo you can think of.",
      "Confess your most recent crush (no names needed).",
      "Give the room your best smooth voice-over line, typed out.",
    ],
  },
};

// Dare Cards: ready-made things to do, dealt straight to whoever the wheel picks.
// Remote players are on their own phones; in-person players share a room, so
// anything involving another person asks for their consent on the card.
export type Mode = "remote" | "inPerson";
export const modes: Record<Mode, string> = {
  remote: "Remote",
  inPerson: "In person",
};
export const dareCards: Record<Mode, Record<Level, string[]>> = {
  remote: {
    easy: [
      "Describe yourself in exactly 3 emojis.",
      "Send a GIF that sums up your week.",
      "Write a haiku about the last thing you ate.",
      "Hype up the person who spoke before you like a sports commentator.",
      "Share a fun fact nobody here knows about you.",
      "Type your next message using only song lyrics.",
      "Name 5 things within arm's reach right now.",
      "Invent a new holiday and explain how we celebrate it.",
      "Give the room a 3-word motivational speech.",
      "Do your best impression of a customer-service bot.",
      "Recommend one movie everyone here must watch, and sell it.",
      "Describe your dream house in one message.",
    ],
    medium: [
      "Show the last photo you took (if it's safe to share).",
      "Let the room choose a word you must use in every message for 5 minutes.",
      "Tell the story of your most awkward moment in 3 sentences.",
      "Reveal your screen time for today.",
      "Send the 5th emoji in your recents and explain why you use it.",
      "Write an honest one-line review of your own texting style.",
      "Admit the last thing you lied about (small lies count).",
      "Give your most unpopular opinion and defend it.",
      "Do a dramatic reading of your last sent text.",
      "Pick someone here and guess their go-to coffee order.",
      "Describe your ex in 3 words — no names.",
      "Let the host pick a nickname you must use for the rest of the game.",
    ],
    spicy: [
      "Kiss your screen and send proof 💋",
      "Give the room your best bedroom eyes on video for 5 seconds.",
      "Do a 10-second slow dance to a song the host picks.",
      "Send a pic of your lips — nothing else.",
      "Whisper something flirty in a voice message.",
      "Do 10 push-ups or squats on video while the room watches.",
      "Bite your lip on camera and hold eye contact for 3 seconds.",
      "Let the room pick the outfit you wear for your next video moment.",
      "Put on your best perfume or cologne and describe the scent seductively.",
      "Show off your best flirty walk on camera.",
      "Send a voice note saying the host's chosen pickup line as smoothly as you can.",
      "Do your most seductive wink on video, three times in a row.",
    ],
  },
  inPerson: {
    easy: [
      "Do your best dance move for 10 seconds.",
      "Swap seats with the person the host picks.",
      "Talk in a robot voice until your next turn.",
      "Do 10 jumping jacks right now.",
      "Let the person on your right draw a tiny doodle on your hand (if you're okay with it).",
      "Balance a spoon on your nose for 10 seconds.",
      "Do an impression of someone in the room — they guess who.",
      "Sing the chorus of the last song you listened to.",
      "Give a high five to everyone in the room.",
      "Walk like a runway model across the room.",
      "Speak only in questions until your next turn.",
      "Strike a statue pose and hold it for 20 seconds.",
    ],
    medium: [
      "Let the person on your left post a harmless status from your phone (with you watching).",
      "Give the person the host picks a 20-second compliment speech.",
      "Swap one item of clothing (jacket, hat, socks) with someone willing.",
      "Let someone in the room style your hair however they like (if you're okay with it).",
      "Do a dramatic slow-motion fall onto the nearest sofa or bed.",
      "Eat a spoonful of a condiment the room picks.",
      "Show the room the last 3 photos in your camera roll.",
      "Arm-wrestle the person across from you.",
      "Hold a plank until your next turn comes around (or as long as you can).",
      "Serenade someone of your choice for 15 seconds.",
      "Let the group choose a silly nickname everyone must use for you tonight.",
      "Tell the person on your right what you first thought of them.",
    ],
    spicy: [
      "Kiss the person on your left on the cheek (if they say yes).",
      "Give someone a 30-second shoulder massage (their choice to accept).",
      "Sit on the lap of the person the host picks for one round (if they're up for it).",
      "Slow dance with someone for 30 seconds (if they agree).",
      "Whisper something flirty in someone's ear (if they're okay with it).",
      "Hold hands with the person across from you until your next turn (if they agree).",
      "Feed someone a snack, no hands (if they're up for it).",
      "Kiss someone of your choice — they can say no, no penalty.",
      "Give the person on your right your best smouldering stare for 10 seconds (if they're up for it).",
      "Give someone of your choice a kiss on the neck (only if you both want to).",
      "Dance seductively for someone the host picks for 20 seconds (if they're comfortable).",
      "Trade a piece of clothing with someone willing — your choice which.",
    ],
  },
};

// Draws a prompt not in `used`; resets the pool once every prompt was drawn.
export function drawPrompt(pool: string[], used: Set<string>, random = Math) {
  let left = pool.filter((p) => !used.has(p));
  if (!left.length) {
    pool.forEach((p) => used.delete(p));
    left = pool;
  }
  const prompt = left[Math.floor(random.random() * left.length)];
  used.add(prompt);
  return prompt;
}

// Wheel angle (degrees, clockwise) that lands slice `index` under the top
// pointer after at least `turns` full spins from `from`.
export function wheelRotation(
  from: number,
  index: number,
  count: number,
  turns = 5,
) {
  const target = 360 - ((index + 0.5) * 360) / count;
  return from - (from % 360) + turns * 360 + target;
}
