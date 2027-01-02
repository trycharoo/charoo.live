import { test, expect, type Browser, type Locator } from "@playwright/test";
import { crc32, deflateSync } from "node:zlib";
import { nativeRuntimePort } from "../../celld/scripts/ports";

// FR-12 end to end on workerd (real D1, R2 and Durable Objects, no API mocks):
// the reveal photo is framed like the profile picture, and a replaced picture
// never lingers anywhere in the app.
const base =
  process.env.BROWSER_BASE_URL || `http://127.0.0.1:${nativeRuntimePort()}`;
const RED = [220, 30, 30],
  BLUE = [30, 60, 220];

// A solid-colour RGB PNG, so the test can tell which picture the page shows.
function png(width: number, height: number, rgb: number[]) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]),
      out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  const row = Buffer.from([0, ...Array(width).fill(rgb).flat()]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array(height).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function person(
  browser: Browser,
  asl: { displayName: string; age: number; gender: string; region: string },
) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const session = await (
    await context.request.post(`${base}/__test/session`, {
      headers: { "X-Test-Key": "charoo-native-fixture" },
      data: {},
    })
  ).json();
  const api = (path: string, method = "GET", data?: unknown) =>
    context.request.fetch(`${base}/api${path}`, {
      method,
      data,
      headers: { Origin: base, "X-CSRF-Token": session.csrf },
    });
  await api("/presence", "POST", { status: "Online" });
  const saved = await api("/me/profile", "PATCH", {
    ...asl,
    bio: "",
    interests: [],
  });
  expect(saved.status()).toBe(200);
  return { context, session, api, page: await context.newPage() };
}
type Person = Awaited<ReturnType<typeof person>>;

// Straight through the API, as pictures saved before the client crop were: not square.
async function uploadPicture(who: Person, bytes: Buffer) {
  const init = await who.api("/profile/picture/init", "POST", {
    mime: "image/png",
    size: bytes.length,
  });
  expect(init.status()).toBe(201);
  const picture = await init.json();
  const put = await who.context.request.put(`${base}${picture.url}`, {
    data: bytes,
    headers: {
      Origin: base,
      "X-CSRF-Token": who.session.csrf,
      "Content-Type": "image/png",
    },
  });
  expect(put.status()).toBe(204);
  const done = await who.api(`/profile/picture/${picture.id}/complete`, "POST");
  expect(done.status()).toBe(200);
}

const say = (who: Person, roomId: string, text: string) =>
  who
    .api(`/rooms/${roomId}/messages`, "POST", {
      text,
      clientMessageId: crypto.randomUUID(),
    })
    .then((r) => expect(r.status()).toBe(201));

// Each turn switch is one exchange, so n + 1 alternating messages make n.
async function exchange(
  a: Person,
  b: Person,
  roomId: string,
  from: number,
  to: number,
) {
  for (let i = from; i <= to; i++)
    await say(i % 2 ? b : a, roomId, `Message ${i}`);
}

// The colour the browser is actually painting for this image right now.
const shownColour = (img: Locator) =>
  img.evaluate((el: HTMLImageElement) => {
    if (!el.complete || !el.naturalWidth) return null;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(el, 0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
  });
const looksLike = (img: Locator, rgb: number[]) =>
  expect
    .poll(async () => {
      const got = await shownColour(img);
      return !!got && got.every((v, i) => Math.abs(v - rgb[i]) < 40);
    })
    .toBe(true);

// `ratio` is the file's own shape; a 2:1 legacy picture proves the frame crops it.
async function framedLikeAvatar(img: Locator, ratio: number) {
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate((e: HTMLImageElement) => e.naturalWidth / e.naturalHeight),
    )
    .toBe(ratio);
  const box = (await img.boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(1);
  expect(box.width).toBeGreaterThan(60);
  expect(await img.evaluate((e) => getComputedStyle(e).objectFit)).toBe(
    "cover",
  );
}

const nav = (who: Person, name: string) =>
  who.page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name, exact: true })
    .click();

test("quick-chat reveal crops like the profile picture and replaced pictures never go stale", async ({
  browser,
}) => {
  test.setTimeout(120000);
  const a = await person(browser, {
      displayName: "Maya",
      age: 27,
      gender: "Woman",
      region: "Quezon City",
    }),
    b = await person(browser, {
      displayName: "Rafael",
      age: 31,
      gender: "Man",
      region: "Cebu",
    });
  try {
    await uploadPicture(a, png(240, 120, RED));
    await uploadPicture(b, png(240, 120, RED));
    await a.page.goto(base);
    await expect(a.page.locator(".connection")).toHaveText("Online");

    // The sidebar account chip is the profile picture component: a square the photo fills.
    const chip = a.page.locator(".user-mini .avatar img");
    await looksLike(chip, RED);
    const chipBox = (await chip.boundingBox())!;
    expect(Math.abs(chipBox.width - chipBox.height)).toBeLessThan(1);
    expect(await chip.evaluate((e) => getComputedStyle(e).objectFit)).toBe(
      "cover",
    );

    // A replaces the photo through the real profile UI (client crop + upload).
    await nav(a, "Your profile");
    await a.page.getByLabel("Replace profile picture").setInputFiles({
      name: "blue.png",
      mimeType: "image/png",
      buffer: png(300, 200, BLUE),
    });
    await expect(a.page.getByText("Profile picture saved.")).toBeVisible();
    await looksLike(a.page.getByAltText("Your private profile picture"), BLUE);
    // Every other copy in the same page must follow without a reload:
    // the chip that was already showing it...
    await looksLike(chip, BLUE);
    // ...and a freshly mounted one, the quick-chat dialog's photo notice.
    await nav(a, "Quick chat");
    await a.page.getByRole("button", { name: "Find a conversation" }).click();
    await looksLike(
      a.page.locator(".quick-chat-photo-notice .avatar img"),
      BLUE,
    );
    await a.page.getByRole("button", { name: "Start quick chat" }).click();
    await expect(
      a.page.getByRole("button", { name: "Cancel search" }),
    ).toBeVisible();
    const { roomId } = await (await b.api("/match", "POST", {})).json();
    expect(roomId).toBeTruthy();
    await expect(
      a.page.getByText("Keep on chatting to reveal profile"),
    ).toBeVisible();
    await b.page.goto(base);
    await b.page
      .locator(".sidebar-rooms")
      .getByRole("button", { name: "Quick chat", exact: true })
      .click();
    await expect(
      b.page.getByText("Keep on chatting to reveal profile"),
    ).toBeVisible();

    // Five exchanges: each sees the other's real photo blurred, in the same square frame.
    await exchange(a, b, roomId, 0, 5);
    // The other person's ASL comes into focus beside the photo (never your own).
    const card = (who: Person) =>
      who.page.getByRole("region", { name: "Their profile" });
    for (const value of ["Rafael", "31", "Man", "Cebu"])
      await expect(card(a)).toContainText(value);
    for (const value of ["Maya", "27", "Woman", "Quezon City"])
      await expect(card(b)).toContainText(value);
    await expect(card(a)).not.toContainText("Quezon City");
    const blurred = (who: Person) =>
      who.page.locator(".quick-chat-disclosure .blurred-picture");
    await framedLikeAvatar(blurred(a), 2); // B's legacy 2:1 picture
    await framedLikeAvatar(blurred(b), 1); // A's client-cropped picture
    await looksLike(blurred(b), BLUE);

    // Fifteen exchanges: the sharp reveal, still cropped, never letterboxed.
    await exchange(a, b, roomId, 6, 15);
    const revealed = (who: Person) =>
      who.page.locator(
        ".quick-chat-disclosure .shared-profile-picture.revealed > button img",
      );
    await framedLikeAvatar(revealed(a), 2);
    await looksLike(revealed(a), RED);
    await framedLikeAvatar(revealed(b), 1);
    await looksLike(revealed(b), BLUE);

    // B replaces their photo mid-chat; their next message brings A the new one.
    await uploadPicture(b, png(240, 120, BLUE));
    await say(b, roomId, "New photo");
    await expect(a.page.getByText("New photo")).toBeVisible();
    await looksLike(revealed(a), BLUE);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
