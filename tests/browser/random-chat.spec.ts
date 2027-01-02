import { expect, test } from "@playwright/test";
import { visualFixture, visualIds } from "./visual-fixture";

test("Next leaves the current random chat and queues a new match", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const operations: string[] = [];
  let matches = 0;
  await page.route("**/api/match", (route) => {
    operations.push("match");
    return route.fulfill({
      json: ++matches === 1 ? { roomId: visualIds.group } : { queued: true },
    });
  });
  await page.route(`**/api/rooms/${visualIds.group}/leave`, (route) => {
    operations.push("leave");
    return route.fulfill({ status: 204 });
  });
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({
      json: {
        id: visualIds.group,
        type: "STRANGER",
        title: "Random conversation",
        description: "",
        state: "OPEN",
        creator_id: null,
        online: 2,
        slow_mode: 1,
        asl_revealed: false,
        participants: [
          { id: visualIds.user, name: "Cora Lane", verified: true },
          { id: visualIds.peer, name: "Milo Hart", verified: true },
        ],
      },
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
  // Quick chat has no host role, but a stranger can be blocked.
  await expect(page.getByText("Host · moderator")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Block Milo Hart", exact: true }),
  ).toBeVisible();
  await page.locator(".room-leave-button").click();
  await expect(
    page.getByRole("heading", { name: "Finding a conversation…", exact: true }),
  ).toBeVisible();
  expect(operations).toEqual(["match", "leave", "match"]);
  await expect(page.locator(".chat")).toHaveCount(0);
});

test("quick-chat cancels its queue after two minutes", async ({
  page,
  context,
}) => {
  await page.clock.install({ time: new Date("2026-11-16T00:00:00Z") });
  await visualFixture(context);
  const operations: string[] = [];
  await page.route("**/api/match", (route) => {
    if (route.request().method() === "DELETE") {
      operations.push("cancel");
      return route.fulfill({ status: 204 });
    }
    operations.push("match");
    return route.fulfill({ json: { queued: true } });
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(
    page.getByRole("heading", { name: "Finding a conversation…", exact: true }),
  ).toBeVisible();

  await page.clock.fastForward(125_000);

  await expect(
    page.getByText("No one was available this time. You can try again."),
  ).toBeVisible();
  expect(operations).toContain("cancel");
});

function strangerRoom(peerOnline: boolean) {
  return {
    id: visualIds.group,
    type: "STRANGER",
    title: "Random conversation",
    description: "",
    state: "OPEN",
    creator_id: null,
    online: peerOnline ? 2 : 1,
    slow_mode: 0,
    asl_revealed: false,
    aslProgress: [],
    participants: [
      { id: visualIds.user, name: "Cora Lane", verified: true, online: true },
      {
        id: visualIds.peer,
        name: "Stranger",
        verified: true,
        online: peerOnline,
      },
    ],
  };
}
async function openQuickChat(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
}

test("a found match shows a connecting state until the room loads", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  let release!: () => void;
  const loaded = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: visualIds.group } }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, async (route) => {
    await loaded;
    return route.fulfill({ json: strangerRoom(true) });
  });
  await openQuickChat(page);
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(
    page.getByRole("heading", { name: "Found someone! Connecting…" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Connecting to your match" }),
  ).toBeDisabled();
  release();
  await expect(page.locator(".chat")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Found someone! Connecting…" }),
  ).toHaveCount(0);
});

test("a transient room-load failure retries while connecting", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  let attempts = 0;
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: visualIds.group } }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 500, json: { error: "Unavailable" } })
      : route.fulfill({ json: strangerRoom(true) });
  });
  await openQuickChat(page);
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(page.locator(".chat")).toBeVisible();
  expect(attempts).toBeGreaterThanOrEqual(2);
});

test("a match that cannot load surfaces the error and clears connecting", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: visualIds.group } }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({
      status: 403,
      json: { error: "Conversation unavailable" },
    }),
  );
  await openQuickChat(page);
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(
    page
      .locator(".toast.error")
      .filter({ hasText: "Conversation unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Ready for a quick chat?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Found someone! Connecting…" }),
  ).toHaveCount(0);
});

test("an away partner is announced without ending the quick chat", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  let peerOnline = false;
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: visualIds.group } }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({ json: strangerRoom(peerOnline) }),
  );
  await openQuickChat(page);
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  const notice = page.getByRole("status").filter({
    hasText: "Stranger is away.",
  });
  await expect(notice).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toBeEnabled();
  // Returning to the tab re-reads presence immediately.
  peerOnline = true;
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(notice).toHaveCount(0);
});

test("closing the page marks the user away in the current quick chat", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const leaving: any[] = [];
  await context.route("**/api/presence", (route) => {
    const body = route.request().postDataJSON();
    if (body?.leaving) leaving.push(body);
    return route.fulfill({
      json: { status: "Online", availableExpires: false },
    });
  });
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: visualIds.group } }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({ json: strangerRoom(true) }),
  );
  await openQuickChat(page);
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  await expect(page.locator(".chat")).toBeVisible();
  // Playwright cannot reliably route requests from an unloading document, so
  // fire the page lifecycle event the browser sends on close/navigation.
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pagehide")),
  );
  await expect.poll(() => leaving.length).toBeGreaterThan(0);
  expect(leaving[0]).toMatchObject({
    leaving: true,
    roomId: visualIds.group,
  });
});

test("the partner left behind by Next can request a reconnect and the peer can accept it", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const reconnectId = "30000000-0000-4000-8000-000000000009";
  let sent = false;
  const posted: any[] = [];
  await page.route("**/api/requests", (route) => {
    if (route.request().method() === "POST") {
      posted.push(route.request().postDataJSON());
      sent = true;
      return route.fulfill({ json: { id: reconnectId } });
    }
    return route.fulfill({
      json: [
        {
          id: reconnectId,
          requester_id: visualIds.peer,
          display_name: "Milo Hart",
          kind: "RECONNECT",
          state: "PENDING",
          created_at: "2026-11-01T08:00:00.000Z",
          expires_at: "2026-11-01T08:10:00.000Z",
        },
      ],
    });
  });
  await page.route("**/api/quick-chat-history", (route) =>
    route.fulfill({
      json: [
        {
          archive_id: "20000000-0000-4000-8000-000000000004",
          id: visualIds.peer,
          display_name: "Milo Hart",
          last_chatted_at: "2026-11-01T08:00:00.000Z",
          archived_at: "2026-11-01T08:00:00.000Z",
          expires_at: "2026-11-01T08:10:00.000Z",
          grace_over: 0,
          reconnect_state: sent ? "PENDING" : null,
        },
      ],
    }),
  );
  const responses: any[] = [];
  await page.route(`**/api/requests/${reconnectId}/respond`, (route) => {
    responses.push(route.request().postDataJSON());
    return route.fulfill({
      json: { roomId: null, requesterId: visualIds.peer },
    });
  });
  await page.goto("/");
  await page.getByText("Past quick chats", { exact: true }).click();
  const button = page.locator(".past-chat-reconnect");
  await expect(button).toHaveText("Reconnect");
  await expect(button).toBeEnabled();
  await page.screenshot({ path: ".context/reconnect-before.png" });
  await button.click();
  await expect(button).toHaveText("Request sent");
  await expect(button).toBeDisabled();
  expect(posted).toEqual([{ targetId: visualIds.peer, kind: "RECONNECT" }]);
  const notice = page.locator(".reconnect-notice");
  await expect(notice).toContainText("Milo Hart wants to reconnect");
  await page.screenshot({ path: ".context/reconnect-after.png" });
  await notice.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => responses).toEqual([{ accept: true }]);
});

test("a guest is asked to verify to reconnect, and an archived chat asks for payment", async ({
  page,
  context,
}) => {
  await visualFixture(context, true, false);
  await page.route("**/api/requests", (route) =>
    route.fulfill({
      json: [
        {
          id: "30000000-0000-4000-8000-000000000010",
          requester_id: visualIds.peer,
          display_name: "Milo Hart",
          kind: "RECONNECT",
          state: "PENDING",
          created_at: "2026-11-01T08:00:00.000Z",
          expires_at: "9999-12-31T23:59:59.999Z",
        },
      ],
    }),
  );
  const row = (n: number, name: string, graceOver: number) => ({
    archive_id: `20000000-0000-4000-8000-00000000001${n}`,
    id: `10000000-0000-4000-8000-00000000001${n}`,
    display_name: name,
    last_chatted_at: "2026-11-01T08:00:00.000Z",
    archived_at: "2026-11-01T08:00:00.000Z",
    expires_at: "2026-11-02T08:00:00.000Z",
    grace_over: graceOver,
    reconnect_state: null,
  });
  await page.route("**/api/quick-chat-history", (route) =>
    route.fulfill({ json: [row(1, "Ana Cruz", 0), row(2, "Ben Sy", 1)] }),
  );
  await page.goto("/");
  await page.getByText("Past quick chats", { exact: true }).click();
  const [fresh, archived] = [
    page.locator(".past-chat-row", { hasText: "Ana Cruz" }),
    page.locator(".past-chat-row", { hasText: "Ben Sy" }),
  ];
  await expect(archived.locator(".past-chat-reconnect")).toHaveText(
    "Pay to reconnect",
  );
  await expect(archived.locator(".past-chat-reconnect")).toBeDisabled();
  await expect(archived).toContainText("Archived");
  await expect(
    page.locator(".reconnect-notice").getByRole("button", {
      name: "Verify to accept",
    }),
  ).toBeVisible();
  await page.screenshot({ path: ".context/reconnect-guest.png" });
  const verify = fresh.locator(".past-chat-reconnect");
  await expect(verify).toHaveText("Verify to reconnect");
  await verify.click();
  await expect(
    page.getByRole("dialog", { name: "Sign in to Charoo" }),
  ).toBeVisible();
});

test("Quick chat returns to an open match instead of starting a new search", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const stranger = {
    id: visualIds.group,
    type: "STRANGER",
    title: "Random conversation",
    description: "",
    state: "OPEN",
    creator_id: null,
    online: 2,
    slow_mode: 1,
    asl_revealed: false,
    participants: [
      { id: visualIds.user, name: "Cora Lane", verified: true },
      { id: visualIds.peer, name: "Milo Hart", verified: true },
    ],
  };
  let matchCalls = 0;
  await page.route("**/api/match", (route) => {
    matchCalls++;
    return route.fulfill({ json: { queued: true } });
  });
  await page.route("**/api/conversations", (route) =>
    route.fulfill({ json: [stranger] }),
  );
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({ json: stranger }),
  );
  await page.goto("/");
  const nav = page.getByRole("navigation", {
    name: "Main navigation",
    exact: true,
  });
  await nav.getByRole("button", { name: "Quick chat", exact: true }).click();
  await expect(page.locator(".chat")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find a conversation" }),
  ).toHaveCount(0);
  // Back leaves the chat view without resuming it.
  await page
    .getByRole("button", { name: "Back to rooms", exact: true })
    .click();
  await expect(page.locator(".chat")).toHaveCount(0);
  // Visiting another page and choosing Quick chat resumes the same match.
  await nav.getByRole("button", { name: "Chats", exact: true }).click();
  await nav.getByRole("button", { name: "Quick chat", exact: true }).click();
  await expect(page.locator(".chat")).toBeVisible();
  expect(matchCalls).toBe(0);
});

test("the sender sees a pending reconnect and can cancel it", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const requestId = "30000000-0000-4000-8000-000000000010";
  let cancelled = false;
  await page.route("**/api/requests/sent", (route) =>
    route.fulfill({
      json: cancelled
        ? []
        : [
            {
              id: requestId,
              kind: "RECONNECT",
              target_id: visualIds.peer,
              display_name: "Milo Hart",
              created_at: "2026-11-01T08:00:00.000Z",
            },
          ],
    }),
  );
  await page.route(`**/api/requests/${requestId}`, (route) => {
    expect(route.request().method()).toBe("DELETE");
    cancelled = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  const sent = page.getByRole("region", { name: "Sent reconnect requests" });
  await expect(sent).toContainText("Waiting for Milo Hart");
  await expect(sent.getByRole("button")).toHaveText("Cancel request");
  await sent.screenshot({ path: ".context/reconnect-sent.png" });
  await sent
    .getByRole("button", { name: "Cancel reconnect request to Milo Hart" })
    .click();
  await expect(sent).toHaveCount(0);
  expect(cancelled).toBe(true);
});

test("blocking a quick-chat partner ends the chat and searches again", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const operations: string[] = [];
  let matches = 0;
  await page.route("**/api/match", (route) => {
    operations.push("match");
    return route.fulfill({
      json: ++matches === 1 ? { roomId: visualIds.group } : { queued: true },
    });
  });
  await page.route("**/api/blocks", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    operations.push("block");
    expect(route.request().postDataJSON()).toEqual({
      targetId: visualIds.peer,
    });
    return route.fulfill({ status: 204 });
  });
  await page.route(`**/api/rooms/${visualIds.group}/leave`, (route) => {
    operations.push("leave");
    return route.fulfill({ status: 204 });
  });
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({
      json: {
        id: visualIds.group,
        type: "STRANGER",
        title: "Random conversation",
        description: "",
        state: "OPEN",
        creator_id: visualIds.peer,
        online: 2,
        slow_mode: 0,
        asl_revealed: false,
        participants: [
          { id: visualIds.user, name: "Cora Lane", verified: true },
          { id: visualIds.peer, name: "Milo Hart", verified: true },
        ],
      },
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
  await expect(page.getByText("Host · moderator")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Block Milo Hart", exact: true })
    .click();
  await expect(
    page.getByText("Blocked. You won't be matched again."),
  ).toBeVisible();
  await expect(page.locator(".chat")).toHaveCount(0);
  expect(operations).toEqual(["match", "block", "leave", "match"]);
});
