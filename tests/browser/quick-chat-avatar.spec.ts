import { expect, test } from "@playwright/test";
import { visualFixture, visualIds } from "./visual-fixture";

const roomUrl = `/api/rooms/${visualIds.group}`;

test("the profile form picks the default group room picture and says quick chat uses the photo", async ({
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
  const group = page.getByRole("group", { name: "Group room picture" });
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
  await expect(page.getByText("Group room picture saved.")).toBeVisible();
  await expect(
    group.getByText("Quick chat always uses your profile picture."),
  ).toBeVisible();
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

test("starting a quick chat says the profile picture is used and saves no avatar", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const calls: string[] = [];
  await page.route("**/api/me/profile", (route) => {
    calls.push("profile");
    return route.fallback();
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
  const dialog = page.getByRole("dialog", { name: "Your profile picture" });
  await expect(dialog).toBeVisible();
  expect(calls).toEqual([]);
  await expect(
    dialog.getByText("Quick chat uses your profile picture."),
  ).toBeVisible();
  // Premade avatars are only for group rooms.
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Start quick chat" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => calls).toEqual(["match"]);
});

test("quick chat cannot start without a profile picture", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.route("**/api/profile/picture", (route) =>
    route.fulfill({ json: { picture: null, uploadAvailable: true } }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  const dialog = page.getByRole("dialog", { name: "Your profile picture" });
  await expect(
    dialog.getByText("Add a profile picture to use quick chat."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Start quick chat" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Add one" }).click();
  await expect(dialog).toHaveCount(0);
});
