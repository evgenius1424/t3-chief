import { createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

export async function fakeStream(t3Home, { status = 200, synchronize = true } = {}) {
  const sockets = new Set();
  const seen = { tokens: [], requests: [] };
  const server = createServer((request, response) => {
    seen.tokens.push(request.headers.authorization);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ ticket: "once" }));
  });
  server.on("upgrade", (request, socket) => {
    const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.unref();
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => sockets.delete(socket));
    socket.once("data", () => {
      seen.requests.push(request.url);
      if (synchronize) send(socket, chunk({ kind: "synchronized" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.unref();
  mkdirSync(join(t3Home, "userdata"), { recursive: true });
  writeFileSync(join(t3Home, "userdata", "server-runtime.json"), JSON.stringify({ origin: `http://127.0.0.1:${server.address().port}` }));
  return {
    seen,
    emit: (item) => sockets.forEach((socket) => send(socket, chunk(item))),
    drop: () => sockets.forEach((socket) => socket.destroy()),
    close: () => {
      sockets.forEach((socket) => socket.destroy());
      server.close();
    },
  };
}

function chunk(item) {
  return { _tag: "Chunk", requestId: "1", values: [item] };
}

function send(socket, frame) {
  const body = Buffer.from(JSON.stringify(frame));
  const header = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  socket.write(Buffer.concat([header, body]));
}
