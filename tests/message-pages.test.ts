import { describe, expect, it } from "vitest";
import type { Message } from "@charoo/contracts";
import { mergeLatest, prependOlder } from "../src/message-pages";

const m = (id: string) => ({ id }) as Message;
const ids = (page: { messages: Message[] }) => page.messages.map((x) => x.id);

describe("message pages", () => {
  it("keeps loaded older pages and their cursor across a refresh", () => {
    const shown = { messages: ["1", "2", "3", "4"].map(m), next: "c1" };
    const merged = mergeLatest(shown, {
      messages: ["3", "4", "5"].map(m),
      next: "c3",
    });
    expect(ids(merged)).toEqual(["1", "2", "3", "4", "5"]);
    expect(merged.next).toBe("c1");
  });
  it("uses the newest page when it holds the whole history or leaves a gap", () => {
    const shown = { messages: ["1", "2"].map(m), next: "c1" };
    expect(
      mergeLatest(shown, { messages: ["1", "2", "3"].map(m), next: null }).next,
    ).toBeNull();
    const gap = mergeLatest(shown, { messages: ["8", "9"].map(m), next: "c8" });
    expect(ids(gap)).toEqual(["8", "9"]);
    expect(gap.next).toBe("c8");
  });
  it("prepends an older page once", () => {
    const shown = { messages: ["3", "4"].map(m), next: "c3" };
    const older = { messages: ["1", "2"].map(m), next: null };
    const once = prependOlder(shown, older);
    expect(ids(prependOlder(once, older))).toEqual(["1", "2", "3", "4"]);
    expect(once.next).toBeNull();
  });
});
