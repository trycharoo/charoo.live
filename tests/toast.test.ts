import { describe, expect, it } from "vitest";
import { splitToast } from "../src/toast-text";

describe("toast copy", () => {
  it("bolds the first sentence and keeps the rest as detail", () => {
    expect(
      splitToast("Reconnect request sent. They decide whether to accept."),
    ).toEqual({
      lead: "Reconnect request sent.",
      rest: "They decide whether to accept.",
    });
  });
  it("keeps single sentences and server errors whole", () => {
    expect(splitToast("Profile saved.")).toEqual({
      lead: "Profile saved.",
      rest: "",
    });
    expect(splitToast("Conversation unavailable")).toEqual({
      lead: "Conversation unavailable",
      rest: "",
    });
  });
});
