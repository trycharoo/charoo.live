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
  await page.getByLabel(/Match distance/).fill("3");
  await expect(noLimit).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("charoo.maxKm"))).toBe(
    "50",
  );
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(
    page.getByRole("img", {
      name: "Map of a 50 km radius around your approximate location",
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
  await expect(page.getByText("Up to 50 km")).toBeVisible();
  await page.getByRole("button", { name: "Hide map" }).click();
  located = false;
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(
    page.getByText("Your approximate location isn't available right now"),
  ).toBeVisible();
});
