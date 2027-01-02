import { expect, test } from "@playwright/test";
import { visualFixture } from "./visual-fixture";

test("the distance picker has a No limit toggle and a radius map", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const tiles: string[] = [];
  await page.route("https://tile.openstreetmap.org/**", (route) => {
    tiles.push(route.request().url());
    return route.fulfill({ status: 204 });
  });
  let located = true;
  await page.route("**/api/match/location", (route) =>
    route.fulfill({
      json: { at: located ? { lat: 14.6, lon: 121 } : null },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  const noLimit = page.getByRole("button", { name: "No limit" });
  await expect(noLimit).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel(/Match distance/).fill("0.5");
  await expect(noLimit).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("charoo.maxKm"))).toBe(
    "71",
  );
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(
    page.getByRole("img", {
      name: "Map of a 71 km radius around your location",
    }),
  ).toBeVisible();
  expect(tiles.length).toBeGreaterThan(0);
  // Production sends Referrer-Policy: same-origin, which would strip the
  // Referer OSM requires; the dev server does not, so assert the override.
  await expect(page.locator(".distance-map img").first()).toHaveAttribute(
    "referrerpolicy",
    "strict-origin-when-cross-origin",
  );
  await noLimit.click();
  await expect(noLimit).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("img", { name: /no distance limit/ }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("charoo.maxKm"))).toBe(
    null,
  );
  // Switching No limit off returns to the last distance.
  await noLimit.click();
  await expect(page.getByText("Up to 71 km")).toBeVisible();
  await page.getByRole("button", { name: "Hide map" }).click();
  located = false;
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(
    page.getByText("Your approximate location isn't available right now"),
  ).toBeVisible();
});

test("the match age range warns and is ignored while too narrow", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  const from = page.getByRole("spinbutton", { name: "From" }),
    to = page.getByRole("spinbutton", { name: "To" });
  const stored = () =>
    page.evaluate(() => [
      localStorage.getItem("charoo.minAge"),
      localStorage.getItem("charoo.maxAge"),
    ]);
  await from.fill("17");
  await to.fill("30");
  await expect(page.getByRole("alert")).toContainText("ages 18–120");
  // An invalid range stores neither bound, so the search really ignores age.
  expect(await stored()).toEqual([null, null]);
  await from.fill("30");
  await to.fill("31");
  await expect(page.getByRole("alert")).toContainText("at least 5 years");
  await expect(from).toHaveAttribute("aria-invalid", "true");
  await to.fill("35");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored()).toEqual(["30", "35"]);
});

test("match age presets fill the range and toggle off", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Quick chat", exact: true })
    .click();
  await page.getByRole("button", { name: "Find a conversation" }).click();
  const from = page.getByRole("spinbutton", { name: "From" }),
    to = page.getByRole("spinbutton", { name: "To" });
  const stored = () =>
    page.evaluate(() => [
      localStorage.getItem("charoo.minAge"),
      localStorage.getItem("charoo.maxAge"),
    ]);
  await page.getByRole("button", { name: "26–33" }).click();
  await expect(page.getByRole("button", { name: "26–33" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(from).toHaveValue("26");
  await expect(to).toHaveValue("33");
  expect(await stored()).toEqual(["26", "33"]);
  await page.getByRole("button", { name: "34+" }).click();
  await expect(from).toHaveValue("34");
  await expect(to).toHaveValue("");
  expect(await stored()).toEqual(["34", null]);
  await page.getByRole("button", { name: "34+" }).click();
  await expect(from).toHaveValue("");
  expect(await stored()).toEqual([null, null]);
});
