// Bold first sentence, quieter follow-up: "Request sent." / "They decide…".
export function splitToast(text: string) {
  const m = /^(.+?[.!?…])\s+(\S[\s\S]*)$/.exec(text);
  return m ? { lead: m[1], rest: m[2] } : { lead: text, rest: "" };
}
