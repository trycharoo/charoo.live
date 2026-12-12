// resume() on return to a visible page (FR-06): closed sockets reconnect
// at once; an apparently-open socket that never answers the resume ping is
// a zombie half-open connection and must be closed into the reconnect path.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Realtime } from "../src/realtime";

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = FakeSocket.CONNECTING;
  readonly sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(
    readonly url: string,
    readonly created: FakeSocket[],
  ) {
    created.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code: 1006 });
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  receive(data: string) {
    this.onmessage?.({ data });
  }
}

let sockets: FakeSocket[];

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeSocket {
      constructor(url: string) {
        super(url, sockets);
      }
    },
  );
  vi.stubGlobal("location", { protocol: "http:", host: "charoo.test" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function started() {
  const realtime = new Realtime(),
    socket = sockets[0];
  socket.open();
  return { realtime, socket };
}

describe("Realtime.resume", () => {
  it("reconnects a closed socket immediately instead of waiting out backoff", () => {
    const { realtime, socket } = started();
    socket.close();
    // onclose scheduled a backoff reconnect; resume must not wait for it.
    realtime.resume();
    expect(sockets).toHaveLength(2);
    expect(sockets[1].url).toBe(socket.url);
    realtime.close();
  });

  it("closes an open socket that never answers the resume ping", () => {
    const { realtime, socket } = started();
    realtime.resume();
    expect(socket.sent).toContain(JSON.stringify({ type: "ping" }));
    vi.advanceTimersByTime(5000);
    expect(socket.readyState).toBe(FakeSocket.CLOSED);
    realtime.close();
  });

  it("keeps an open socket that answers the resume ping", () => {
    const { realtime, socket } = started();
    realtime.resume();
    socket.receive(JSON.stringify({ type: "pong" }));
    vi.advanceTimersByTime(10000);
    expect(socket.readyState).toBe(FakeSocket.OPEN);
    realtime.close();
  });
});
