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
  await expect(page.locator(".chat")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Block Milo Hart", exact: true }),
  ).toHaveCount(0);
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
