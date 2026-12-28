import { expect, test } from "@playwright/test";
import { visualFixture, visualIds } from "./visual-fixture";

function makeParticipants(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const num = index + 1;
    const isSelf = num === count;
    return {
      id: isSelf
        ? visualIds.user
        : `10000000-0000-4000-8000-${String(num + 10).padStart(12, "0")}`,
      name: isSelf ? "Cora Lane" : `Member ${String(num).padStart(2, "0")}`,
      verified: true,
      online: isSelf || num % 2 === 0,
      asl: { age: 20 + (num % 15), gender: "", region: "Manila" },
    };
  });
}

test("room sidebar bounds member list scrolling, filters large rooms, and keeps host controls reachable", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  const participants = makeParticipants(15);
  await page.route(`**/api/rooms/${visualIds.group}`, (route) =>
    route.fulfill({
      json: {
        id: visualIds.group,
        type: "SHARED_GROUP",
        title: "Busy group room",
        description: "More than ten people chatting.",
        category: "Conversation",
        region: "Manila",
        tags: ["coffee"],
        creator_id: visualIds.user,
        expires_at: "2026-10-08T23:00:00.000Z",
        state: "OPEN",
        online: 8,
        verified_only: false,
        slow_mode: 2,
        created_at: "2026-10-08T08:00:00.000Z",
        last_activity: "2026-10-08T08:10:00.000Z",
        asl_revealed: false,
        shareUrl: `https://charoo.example/#room=${"a".repeat(43)}`,
        participants,
        joinRequests: [],
      },
    }),
  );

  await page.goto("/");
  await page
    .getByRole("button", { name: "Coffee with friends", exact: true })
    .click();

  const membersRegion = page.getByRole("region", {
    name: "Room members",
    exact: true,
  });
  await expect(membersRegion).toBeVisible();

  const listMetrics = await page
    .locator(".room-members-list")
    .evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
    }));
  expect(listMetrics.scrollHeight).toBeGreaterThan(listMetrics.clientHeight);
  expect(listMetrics.clientHeight).toBeLessThanOrEqual(370);

  // Current user appears first, then online members before away members.
  const cardNames = await page
    .locator(".room-members-list .participant strong")
    .allTextContents();
  expect(cardNames[0]).toContain("Cora Lane (you)");
  expect(
    cardNames.slice(1, 8).every((n) => Number(n.match(/\d+/)?.[0]) % 2 === 0),
  ).toBe(true);

  // Action buttons fit cleanly without clipping text or icons, sharing rows cleanly.
  const firstPeer = page.locator(".room-members-list .participant").nth(1);
  const muteBtn = firstPeer.getByRole("button", { name: /^Mute / });
  const addBtn = firstPeer.getByRole("button", { name: /^Add / });
  const blockBtn = firstPeer.getByRole("button", { name: /^Block / });
  const muteBox = (await muteBtn.boundingBox())!;
  const addBox = (await addBtn.boundingBox())!;
  expect(muteBox && addBox).toBeTruthy();
  expect(Math.abs(muteBox.y - addBox.y)).toBeLessThanOrEqual(2);
  for (const btn of [muteBtn, addBtn, blockBtn]) {
    const clipped = await btn.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(clipped).toBe(false);
  }

  // Host controls stay right below the bounded members box rather than thousands of px down.
  const membersBox = (await membersRegion.boundingBox())!;
  const hostBox = (await page
    .getByRole("region", { name: "Host controls", exact: true })
    .boundingBox())!;
  expect(hostBox.y - (membersBox.y + membersBox.height)).toBeLessThan(80);
  await expect(
    page.getByRole("button", { name: "Close room", exact: true }),
  ).toBeAttached();

  // Filter finds a specific member and can be cleared.
  const filter = page.getByRole("searchbox", {
    name: "Filter members",
    exact: true,
  });
  await filter.fill("Member 12");
  await expect(page.locator(".room-members-list .participant")).toHaveCount(1);
  await expect(page.getByText("Showing 1 of 15")).toBeVisible();

  await filter.fill("nobody");
  await expect(page.locator(".room-members-list .participant")).toHaveCount(0);
  await expect(page.getByText("No members match “nobody”.")).toBeVisible();

  await page
    .getByRole("button", { name: "Clear member filter", exact: true })
    .click();
  await expect(page.locator(".room-members-list .participant")).toHaveCount(15);

  // Mobile drawer keeps single-row compact buttons with >=44px touch targets and no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Show room members", exact: true })
    .click();
  await expect(page.locator(".room-sidebar.visible")).toBeVisible();
  const mobileMute = await muteBtn.boundingBox();
  const mobileBlock = await blockBtn.boundingBox();
  expect(mobileMute && mobileBlock).toBeTruthy();
  expect(mobileMute!.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(mobileMute!.y - mobileBlock!.y)).toBeLessThanOrEqual(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("small rooms omit the member filter and do not force an inner scrollbar", async ({
  page,
  context,
}) => {
  await visualFixture(context);
  await page.goto("/");
  await page
    .getByRole("button", { name: "Coffee with friends", exact: true })
    .click();

  await expect(
    page.getByRole("region", { name: "Room members", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("searchbox", { name: "Filter members", exact: true }),
  ).toHaveCount(0);
  const metrics = await page.locator(".room-members-list").evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }));
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 2);
});
