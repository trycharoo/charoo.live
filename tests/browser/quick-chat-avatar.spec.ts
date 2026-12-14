import { expect, test } from "@playwright/test";
import { visualFixture, visualIds } from "./visual-fixture";

const roomUrl = `/api/rooms/${visualIds.group}`;

test("the profile form lets a person pick a premade avatar or their own photo for quick chat", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  let saved: any;
  await page.route("**/api/me/profile", (route) => {
    saved = route.request().postDataJSON();
    return route.fulfill({
      json: {
        id: visualIds.user,
        displayName: "Cora Lane",
        verified: true,
        role: "ADMIN",
        status: "Online",
        profile: saved,
      },
    });
  });
  await page.goto("/");
  await expect(page.locator(".connection")).toHaveText("Online");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Your profile", exact: true })
    .click();
  const group = page.getByRole("group", { name: "Quick chat picture" });
  await expect(group.getByRole("radio", { name: "My photo" })).toBeChecked();
  await expect(group.getByRole("radio")).toHaveCount(9);
  await group
    .getByRole("radio", { name: "Sneaker Shark" })
    .check({ force: true });
  // Picking saves straight away; no need to press Save profile.
  await expect.poll(() => saved?.quickChatAvatar).toBe("sneaker-shark");
  await expect(
    group.getByRole("radio", { name: "Sneaker Shark" }),
  ).toBeChecked();
  await expect(page.getByText("Quick chat picture saved.")).toBeVisible();
  // The visibility select is gone; the note explains where ASL shows.
  await expect(
    page.getByText(
      "In group rooms you choose what to show each time you join.",
      {
        exact: false,
      },
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Age, sex and region visibility")).toHaveCount(
    0,
  );
});

test("the profile card shows the stranger's premade avatar instead of a photo, and says which of yours is visible", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const room = {
    id: visualIds.group,
    type: "STRANGER",
    title: "Quick chat",
    state: "OPEN",
    online: 2,
    asl_revealed: true,
    participants: [
      { id: visualIds.user, name: "Stranger", verified: true, asl: null },
      {
        id: visualIds.peer,
        name: "Alex Rivera",
        verified: true,
        asl: { age: 31, gender: "Woman", region: "Manila" },
      },
    ],
    aslProgress: [
      { id: visualIds.user, count: 10 },
      { id: visualIds.peer, count: 10 },
    ],
    pictureSharing: {
      eligible: true,
      self: { hasPicture: true, avatar: "banana-cat" },
      participants: [{ id: visualIds.peer, preset: "sneaker-shark" }],
    },
  };
  await page.route("**/api/match", (route) =>
    route.fulfill({ json: { roomId: room.id } }),
  );
  await page.route(`**${roomUrl}`, (route) => route.fulfill({ json: room }));
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  await page.getByRole("button", { name: "Start quick chat" }).click();
  const card = page.getByLabel("Their profile", { exact: true });
  await expect(
    card.getByRole("img", { name: "Alex Rivera’s avatar" }),
  ).toBeVisible();
  // Images only: the character's name is never shown as text.
  await expect(card).not.toContainText("Sneaker Shark");
  await expect(card).not.toContainText("avatar");
  await expect(card.locator("img")).toHaveCount(0);
  await expect(
    page.getByText("Your avatar is visible to them in this chat."),
  ).toBeVisible();
});

test("starting a quick chat first asks for photo or premade avatar and saves the choice", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const calls: string[] = [];
  let saved: any;
  await page.route("**/api/me/profile", (route) => {
    calls.push("profile");
    saved = route.request().postDataJSON();
    return route.fulfill({
      json: {
        id: visualIds.user,
        displayName: "Cora Lane",
        verified: true,
        role: "ADMIN",
        status: "Online",
        profile: saved,
      },
    });
  });
  await page.route("**/api/match", (route) => {
    calls.push("match");
    return route.fulfill({ json: { queued: true } });
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  const dialog = page.getByRole("dialog", {
    name: "How do you want to appear?",
  });
  await expect(dialog).toBeVisible();
  expect(calls).toEqual([]);
  const group = dialog.getByRole("group", { name: "Your quick chat picture" });
  await expect(group.getByRole("radio", { name: "My photo" })).toBeChecked();
  await group.getByRole("radio", { name: "Banana Cat" }).check({ force: true });
  await dialog.getByRole("button", { name: "Start quick chat" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => calls).toEqual(["profile", "match"]);
  expect(saved.quickChatAvatar).toBe("banana-cat");
});
