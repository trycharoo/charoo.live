// Workers WebSockets permit close code 1000 and application codes (4000-4999).
export const revoked = 4001;
export function closeSocket(
  ws: WebSocket,
  code = revoked,
  reason = "Session unavailable",
) {
  try {
    ws.close(code, reason);
  } catch {}
}
export function sendSocket(ws: WebSocket, event: unknown) {
  if (
    ((ws as WebSocket & { bufferedAmount?: number }).bufferedAmount || 0) >
    256000
  ) {
    closeSocket(ws, 4003, "Reconnect to load history");
    return;
  }
  ws.send(JSON.stringify(event));
}
