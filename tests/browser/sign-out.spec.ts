import { expect, test } from "@playwright/test";
import { visualFixture } from "./visual-fixture";

test("sidebar account row signs the person out", async ({ page, context }) => {
  await visualFixture(context);
  let loggedOut = false;
  await page.route("**/api/auth/logout", (route) => {
    loggedOut = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  const out = page.getByRole("button", { name: "Sign out" });
  await expect(out).toBeVisible();
  await out.click();
  await expect.poll(() => loggedOut).toBe(true);
  await expect(out).toHaveCount(0);
});
