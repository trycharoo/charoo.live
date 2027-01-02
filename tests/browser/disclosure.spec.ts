import { expect, test, type Page } from "@playwright/test";
import { visualFixture, visualIds } from "./visual-fixture";

const roomUrl = `/api/rooms/${visualIds.group}`;
function snapshot(options: { count?: number; hasPicture?: boolean } = {}) {
  const count = options.count ?? 10;
  return {
    id: visualIds.group,
    type: "STRANGER",
    title: "Quick chat",
    state: "OPEN",
    online: 2,
    asl_revealed: count >= 5,
    participants: [
      { id: visualIds.user, name: "Stranger", verified: true, asl: null },
      {
        id: visualIds.peer,
        name: "Stranger",
        verified: true,
        asl: count >= 5 ? { age: 31, gender: "Woman", region: "Manila" } : null,
      },
    ],
    aslProgress: [
      { id: visualIds.user, count },
      { id: visualIds.peer, count },
    ],
    pictureSharing: {
      eligible: count >= 10,
      self: { hasPicture: options.hasPicture ?? true },
      participants: [] as { id: string; url: string }[],
    },
  };
}

async function openQuickChat(page: Page) {
  await page.route("**/api/profile/picture/content*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="16" fill="#e8dbca"/><circle cx="64" cy="46" r="20" fill="#8d765d"/><path d="M25 120c0-46 78-46 78 0" fill="#8d765d"/></svg>',
    }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(page.locator(".chat")).toBeVisible();
}

test("a count-free keep-chatting banner shows until the reveal, then ASL appears", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 0 });
  room.asl_revealed = false;
  room.aslProgress[0].count = 1;
  room.aslProgress[1].count = 1;
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await openQuickChat(page);
  const hint = page.getByText("Keep on chatting to reveal profile", {
    exact: true,
  });
  // From the first message the banner is there, with no bar and no counts.
  await expect(page.getByLabel("ASL reveal progress")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(hint).toBeVisible();
  await expect(page.locator(".chat-main")).not.toContainText(
    /\d+\s*(more|left|\/\s*5)/i,
  );
  room.aslProgress[1].count = 2;
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Another hello for you");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText("Another hello for you")).toBeVisible();
  await expect(hint).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  // The blurred placeholder card sits in the stream; no real profile yet.
  await expect(
    page.getByLabel("Hidden profile", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Their profile", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator(".messages .quick-chat-disclosure")).toHaveCount(1);
  // Opened before the reveal: the card sits above the history, not after a message.
  await expect(
    page.locator(".messages .message + .quick-chat-disclosure"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Show my profile picture" }),
  ).toHaveCount(0);
  // Five exchanges: the banner goes away and the permitted ASL is shown.
  room.aslProgress[0].count = 3;
  room.asl_revealed = true;
  room.participants[0].asl = { age: 27, gender: "Man", region: "Cebu" };
  room.participants[1].name = "Alex Rivera";
  room.participants[1].asl = { age: 31, gender: "Woman", region: "Manila" };
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("A new hello for you");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(hint).toHaveCount(0);
  // A reveal seen live moves the card to just after the latest message.
  await expect(
    page.locator(
      ".messages .message:has-text('Count me in!') + .quick-chat-disclosure",
    ),
  ).toHaveCount(1);
  const sharing = page.getByLabel("Quick chat sharing", { exact: true });
  const card = sharing.getByLabel("Their profile", { exact: true });
  await expect(card).toContainText(/Name:\s*Alex Rivera/);
  await expect(card).toContainText(/Age:\s*31/);
  await expect(card).toContainText(/Sex:\s*Woman/);
  await expect(card).toContainText(/Location:\s*Manila/);
  // Before the picture reveal the slot is a blurred lock, never an image.
  await expect(card.locator("figure.locked")).toHaveCount(1);
  await expect(card.locator("img")).toHaveCount(0);
  // Your own ASL is never echoed back to you, in the card or the member list.
  await expect(page.getByText("Age 27")).toHaveCount(0);
  await expect(sharing).not.toContainText("Cebu");
  await expect(sharing).not.toContainText(/\d\/5/);
  await expect(
    page.getByRole("button", { name: "Show my profile picture" }),
  ).toHaveCount(0);
});

test("at the profile reveal quick chat offers no Add and no video call yet", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 5 });
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await openQuickChat(page);
  await expect(page.getByLabel("Their profile", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /as contact$/ })).toHaveCount(
    0,
  );
  await page.locator("details.member-more-actions summary").first().click();
  await expect(
    page.getByRole("button", { name: "Request private chat" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Invite to video call/ }),
  ).toHaveCount(0);
});

test("quick chat adds a contact from the profile card, not the sidebar dropdown", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 10 });
  room.participants[1].name = "Alex Rivera";
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  const sent: unknown[] = [];
  await page.route("**/api/requests", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { id: "request-1" } });
  });
  await openQuickChat(page);
  const card = page.getByLabel("Their profile", { exact: true });
  const add = card.getByRole("button", { name: "Add Alex Rivera as contact" });
  await expect(add).toBeEnabled();
  await expect(add).toHaveText("Add contact");
  // The sidebar dropdown no longer duplicates it in quick chat.
  await page.locator("details.member-more-actions summary").first().click();
  await expect(
    page.getByRole("button", { name: "Request to add contact" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Request private chat" }),
  ).toBeVisible();
  await add.click();
  await expect(add).toHaveText("Requested");
  await expect(add).toBeDisabled();
  expect(sent).toEqual([
    { targetId: visualIds.peer, kind: "CONTACT", roomId: room.id },
  ]);
});

test("the profile card Add is disabled with a hint when the peer is unverified", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 10 });
  room.participants[1].verified = false;
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await openQuickChat(page);
  const card = page.getByLabel("Their profile", { exact: true });
  await expect(
    card.getByRole("button", { name: "Add Stranger as contact" }),
  ).toBeDisabled();
  await expect(card).toContainText(
    "They haven't signed in with Google yet, so they can't be added.",
  );
});

test("a sent message is reconciled in its room after navigating away", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const messageText = "A message sent before switching rooms";
  const room = snapshot({ count: 0 });
  let committed = false;
  let releasePost!: () => void;
  let markPostStarted!: () => void;
  const postPaused = new Promise<void>((resolve) => (releasePost = resolve));
  const postStarted = new Promise<void>(
    (resolve) => (markPostStarted = resolve),
  );
  let sentMessage: any;

  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await page.route(`**/api/rooms/${room.id}/messages`, async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      sentMessage = {
        id: "40000000-0000-4000-8000-000000000003",
        roomId: room.id,
        senderId: visualIds.user,
        name: "You",
        text: body.text,
        createdAt: "2026-11-17T00:00:00.000Z",
        clientMessageId: body.clientMessageId,
        replyTo: null,
        attachmentId: null,
        reactions: {},
      };
      markPostStarted();
      await postPaused;
      committed = true;
      return route.fulfill({ json: { id: sentMessage.id } });
    }
    return route.fulfill({
      json: { messages: committed ? [sentMessage] : [], next: null },
    });
  });

  await openQuickChat(page);
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill(messageText);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await postStarted;
  await page
    .getByRole("button", { name: "Back to rooms", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Chats", exact: true })
    .click();
  await page
    .locator(".sidebar-rooms")
    .getByRole("button", { name: "Private conversation", exact: true })
    .click();
  await expect(page.locator(".chat")).toBeVisible();
  releasePost();

  await page
    .getByRole("button", { name: "Back to rooms", exact: true })
    .click();
  await page
    .locator(".sidebar-rooms")
    .getByRole("button", { name: "Coffee with friends", exact: true })
    .click();
  await expect(
    page.locator(".messages .message").filter({ hasText: messageText }),
  ).toHaveCount(1);
});

test("the picture slot stays blurred until the reveal, then shows the stranger's picture automatically with no consent controls", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 5 });
  room.participants[1].name = "Alex Rivera";
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await openQuickChat(page);
  const card = page.getByLabel("Their profile", { exact: true });
  await expect(card).toBeVisible();
  await expect(card.locator("figure.locked")).toHaveCount(1);
  await expect(card.locator("img")).toHaveCount(0);
  // Reveal reached, but the stranger has no picture.
  room.pictureSharing.eligible = true;
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Another message for you");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(card).toContainText("They don’t have a profile picture.");
  // The stranger's picture is shown automatically.
  room.pictureSharing.participants.push({
    id: visualIds.peer,
    url: `${roomUrl}/pictures/${visualIds.peer}`,
  });
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Yet another message");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  // No helper captions under the picture.
  await expect(
    page.getByText(/is showing you their profile picture/),
  ).toHaveCount(0);
  await expect(
    page.getByAltText("Alex Rivera’s profile picture"),
  ).toHaveAttribute("src", `${roomUrl}/pictures/${visualIds.peer}`);
  await expect(
    page.getByText("Your profile picture is visible to them in this chat."),
  ).toBeVisible();
  // No consent step remains.
  await expect(
    page.getByRole("button", { name: "Show my profile picture" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Not now" })).toHaveCount(0);
});

test("profile picture upload waits for approval and restores the private preview", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const pictureId = "60000000-0000-4000-8000-000000000001";
  let saved = false;
  const operations: string[] = [];
  await page.route("**/api/profile/picture", (route) =>
    route.fulfill({
      json: {
        picture: saved
          ? {
              id: pictureId,
              url: `/api/profile/picture/content?pictureId=${pictureId}`,
            }
          : null,
        uploadAvailable: true,
      },
    }),
  );
  await page.route("**/api/profile/picture/init", (route) => {
    operations.push("init");
    expect(route.request().postDataJSON()).toEqual({
      mime: "image/png",
      size: 4,
    });
    return route.fulfill({
      json: { id: pictureId, url: `/api/profile/picture/${pictureId}/upload` },
    });
  });
  await page.route(`**/api/profile/picture/${pictureId}/upload`, (route) => {
    operations.push("upload");
    expect(route.request().headers()["x-csrf-token"]).toBe("visual-csrf");
    expect(route.request().headers()["content-type"]).toBe("image/png");
    return route.fulfill({ status: 204 });
  });
  await page.route(`**/api/profile/picture/${pictureId}/complete`, (route) => {
    operations.push("approve");
    saved = true;
    return route.fulfill({ json: { id: pictureId, state: "APPROVED" } });
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Your profile", exact: true })
    .click();
  await page.getByLabel("Add profile picture").setInputFiles({
    name: "picture.png",
    mimeType: "image/png",
    buffer: Buffer.from([1, 2, 3, 4]),
  });
  await expect(
    page.getByText("Profile picture saved.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByAltText("Your private profile picture"),
  ).toHaveAttribute(
    "src",
    `/api/profile/picture/content?pictureId=${pictureId}`,
  );
  expect(operations).toEqual(["init", "upload", "approve"]);
});

test("a rejected picture upload keeps the existing picture and allows retry", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const pictureId = "60000000-0000-4000-8000-000000000001";
  await page.route("**/api/profile/picture", (route) =>
    route.fulfill({
      json: {
        picture: {
          id: pictureId,
          url: `/api/profile/picture/content?pictureId=${pictureId}`,
        },
        uploadAvailable: true,
      },
    }),
  );
  await page.route("**/api/profile/picture/init", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Picture upload is temporarily unavailable" },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Your profile", exact: true })
    .click();
  await page.getByLabel("Replace profile picture").setInputFiles({
    name: "picture.png",
    mimeType: "image/png",
    buffer: Buffer.from([1, 2, 3, 4]),
  });
  await expect(page.getByRole("alert")).toHaveText(
    "Picture upload is temporarily unavailable",
  );
  await expect(page.getByAltText("Your private profile picture")).toBeVisible();
  await expect(page.getByLabel("Replace profile picture")).toBeEnabled();
});

test("message history displays the quoted sender and reply text", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.route(`**/api/rooms/${visualIds.group}/messages`, (route) =>
    route.fulfill({
      json: {
        messages: [
          {
            id: "40000000-0000-4000-8000-000000000004",
            roomId: visualIds.group,
            senderId: visualIds.user,
            name: "Cora Lane",
            text: "That sounds good to me.",
            createdAt: "2026-11-17T00:00:00.000Z",
            clientMessageId: "50000000-0000-4000-8000-000000000004",
            replyTo: "40000000-0000-4000-8000-000000000003",
            replyPreview: {
              id: "40000000-0000-4000-8000-000000000003",
              senderId: visualIds.peer,
              name: "Milo Hart",
              text: "Would you like to meet at the coffee shop?",
            },
            attachmentId: null,
            reactions: {},
          },
        ],
        next: null,
      },
    }),
  );
  await page.goto("/");
  await page
    .locator(".sidebar-rooms")
    .getByRole("button", { name: "Coffee with friends", exact: true })
    .click();

  const message = page
    .locator(".messages .message")
    .filter({ hasText: "That sounds good to me." });
  await expect(message.locator(".message-quote strong")).toHaveText(
    "Milo Hart",
  );
  await expect(message.locator(".message-quote span")).toHaveText(
    "Would you like to meet at the coffee shop?",
  );
});

test("the chat jumps to the newest message even when the history page is full", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 0 });
  const message = (n: number, text = `Message number ${n}`) => ({
    id: `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    roomId: room.id,
    senderId: n % 2 ? visualIds.peer : visualIds.user,
    name: "Stranger",
    text,
    createdAt: new Date(Date.UTC(2026, 10, 17, 0, 0, n)).toISOString(),
    clientMessageId: `50000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    replyTo: null,
    attachmentId: null,
    reactions: {},
  });
  // The endpoint returns a fixed-size page: sending keeps the count at 50.
  let history = Array.from({ length: 50 }, (_, i) => message(i + 1));
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await page.route(`**/api/rooms/${room.id}/messages`, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      const sent = { ...message(51, body.text), senderId: visualIds.user };
      sent.clientMessageId = body.clientMessageId;
      history = [...history.slice(1), sent];
      return route.fulfill({ json: { id: sent.id } });
    }
    return route.fulfill({ json: { messages: history, next: "older" } });
  });
  const distanceFromBottom = () =>
    page
      .locator(".messages")
      .evaluate((box) => box.scrollHeight - box.scrollTop - box.clientHeight);

  await openQuickChat(page);
  await expect(page.locator(".messages .message")).toHaveCount(50);
  await expect.poll(distanceFromBottom).toBeLessThan(2);

  await page.locator(".messages").evaluate((box) => (box.scrollTop = 0));
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("The newest message");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(
    page.locator(".messages .message:not(.pending)").last(),
  ).toContainText("The newest message");
  // The refresh keeps the message that slid out of the newest page (IMP-07).
  await expect(page.locator(".messages .message:not(.pending)")).toHaveCount(
    51,
  );
  await expect.poll(distanceFromBottom).toBeLessThan(2);
});

test("a new message while scrolled up shows a floating pill that jumps down", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  // A group room refreshes when the tab becomes visible, which lets the test
  // deliver an incoming message without a live socket.
  const room = { ...snapshot({ count: 0 }), type: "SHARED_GROUP" };
  const message = (n: number) => ({
    id: `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    roomId: room.id,
    senderId: visualIds.peer,
    name: "Milo",
    text: `Message number ${n}`,
    createdAt: new Date(Date.UTC(2026, 10, 17, 0, 0, n)).toISOString(),
    clientMessageId: `50000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    replyTo: null,
    attachmentId: null,
    reactions: {},
  });
  let history = Array.from({ length: 50 }, (_, i) => message(i + 1));
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await page.route(`**/api/rooms/${room.id}/messages`, (route) =>
    route.fulfill({ json: { messages: history, next: "older" } }),
  );
  const box = page.locator(".messages");
  const distanceFromBottom = () =>
    box.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
  const pill = page.getByRole("button", { name: "New message" });

  await openQuickChat(page);
  await expect.poll(distanceFromBottom).toBeLessThan(2);
  await box.evaluate((el) => (el.scrollTop = 0));
  history = [...history.slice(1), message(51)];
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByText("Message number 51")).toBeAttached();
  await expect(pill).toBeVisible();
  expect(await box.evaluate((el) => el.scrollTop)).toBe(0);
  await pill.click();
  await expect.poll(distanceFromBottom).toBeLessThan(2);
  await expect(pill).toHaveCount(0);
});

test("at the profile reveal their picture shows blurred, lighter at 10, then sharp at 15 exchanges", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = snapshot({ count: 5 });
  room.pictureSharing.participants.push({
    id: visualIds.peer,
    url: `${roomUrl}/pictures/${visualIds.peer}`,
  });
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await openQuickChat(page);
  const card = page.getByLabel("Their profile", { exact: true });
  await expect(card.locator("img.blurred-picture")).toBeVisible();
  await expect(card.locator("img.blurred-picture.lighter")).toHaveCount(0);
  await expect(card.locator("figcaption")).toHaveCount(0);
  await expect(
    page.getByText(
      "Your profile picture is shown to them blurred in this chat.",
    ),
  ).toBeVisible();
  // Ten exchanges: the same photo with a lighter blur.
  Object.assign(room.pictureSharing, { lighter: true });
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Halfway there");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(card.locator("img.blurred-picture.lighter")).toBeVisible();
  room.pictureSharing.eligible = true;
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Reveal time");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(card.getByAltText("Stranger’s profile picture")).toBeVisible();
  await expect(card.locator("img.blurred-picture")).toHaveCount(0);
  // The revealed picture opens full size and closes again.
  await card
    .getByRole("button", { name: "View Stranger’s profile picture" })
    .click();
  const viewer = page.getByRole("dialog", {
    name: "Stranger’s profile picture",
  });
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();
  await expect(viewer).toBeHidden();
  await expect(
    page.getByText("Your profile picture is visible to them in this chat."),
  ).toBeVisible();
});
