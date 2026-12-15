import {
  createServer,
  type IncomingHttpHeaders,
  request,
  type Server,
} from "node:http";
import { type AddressInfo, connect } from "node:net";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { createScreenRelay } from "../computers/screen-relay.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createPreview } from "./preview.ts";

type Reply = { status: number; headers: IncomingHttpHeaders; body: string };

const page =
  "<!doctype html><html><head><title>App</title></head><body>hi</body></html>";
const bigPage = `<!doctype html><html><head></head><body>${"a".repeat(5 * 1024 * 1024 + 1)}</body></html>`;
const seen: IncomingHttpHeaders[] = [];
let upstream: Server;
let front: Server;
let sockets: WebSocketServer;
let upstreamPort = 0;
let frontPort = 0;
let preview: ReturnType<typeof createPreview>;
let database: Awaited<ReturnType<typeof createTestDatabase>>;

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

/** The dev server of the project: a page, a redirect and a WebSocket echo. */
function startUpstream(): Server {
  const server = createServer((req, res) => {
    seen.push(req.headers);
    if (req.url?.startsWith("/go")) {
      const to =
        new URL(req.url, "http://preview.local").searchParams.get("to") ??
        `http://localhost:${upstreamPort}/next`;
      res.writeHead(302, { location: to });
      res.end();
      return;
    }
    if (req.url === "/cookie") {
      res.writeHead(200, {
        "set-cookie": [
          "session=abc; Path=/; Domain=.localhost; HttpOnly",
          "theme=dark; Path=/; Domain=localhost",
        ],
      });
      res.end("ok");
      return;
    }
    if (req.url === "/big") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(bigPage);
      return;
    }
    if (req.url === "/broken") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": "1000",
      });
      res.write("<!doctype html><html><head></head><body>");
      setTimeout(() => res.destroy(), 10);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(page);
  });
  sockets = new WebSocketServer({ server });
  sockets.on("connection", (socket, req) => {
    seen.push(req.headers);
    socket.on("message", (data) => socket.send(`echo ${String(data)}`));
  });
  return server;
}

/** What the spawner does, without Docker: one TCP connection per session. */
const relay = createScreenRelay();
const links = {
  of: () => ({
    request: async (message: { sessionId: string; port: number }) => {
      const socket = connect(message.port, "127.0.0.1");
      relay.join(message.sessionId, {
        send: (data) => socket.write(data),
        close: () => socket.end(),
      });
      socket.on("data", (data: Buffer) =>
        relay.fromSpawner(message.sessionId, new Uint8Array(data)),
      );
      socket.on("close", () => relay.end(message.sessionId));
      return {};
    },
  }),
};

function get(path: string, host: string, cookie?: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host };
    if (cookie !== undefined) headers.cookie = cookie;
    const req = request(
      { host: "127.0.0.1", port: frontPort, path, headers },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => {
          body += chunk.toString();
        });
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function openUrl(to?: string): URL {
  const opened = preview.open({
    userId: "u1",
    workspaceId: "w1",
    projectId: "p1",
    machineId: "local",
    port: upstreamPort,
  });
  const url = new URL(opened.url);
  if (to !== undefined) url.searchParams.set("to", to);
  return url;
}

/** Opens a preview and goes through its entry address: the cookie it sets. */
async function enter(): Promise<{ host: string; cookie: string }> {
  const url = openUrl();
  const reply = await get(`${url.pathname}${url.search}`, url.host);
  expect(reply.status).toBe(302);
  const cookie = String(reply.headers["set-cookie"]).split(";")[0] ?? "";
  return { host: url.host, cookie };
}

beforeAll(async () => {
  database = await createTestDatabase();
  const now = new Date();
  database.db.run(
    `INSERT INTO user (id, display_name, email, handle, created_at, updated_at)
     VALUES ('u1', 'Teo', 'u1@users.felis.invalid', 'teo', ${now.getTime()}, ${now.getTime()})`,
  );
  database.db.run(
    `INSERT INTO workspace (id, name, icon, locale, timezone, created_at)
     VALUES ('w1', 'Maison', 'M', 'fr', 'Europe/Paris', ${now.getTime()})`,
  );
  database.db.run(
    `INSERT INTO machine (id, name, kind, state, created_at, updated_at)
     VALUES ('m1', 'local', 'local', 'online', ${now.getTime()}, ${now.getTime()})`,
  );
  database.db.run(
    `INSERT INTO member (id, workspace_id, user_id, role) VALUES ('mem1', 'w1', 'u1', 'owner')`,
  );
  database.db.run(
    `INSERT INTO project (id, workspace_id, machine_id, name, source, size, cpus, memory_bytes, disk_bytes, variables, state, created_at, updated_at)
     VALUES ('p1', 'w1', 'm1', 'kumo', '{"kind":"empty"}', 'small', 1, 1000, 1000, '{}', 'running', ${now.getTime()}, ${now.getTime()})`,
  );
  upstream = startUpstream();
  upstreamPort = await listen(upstream);
  front = createServer((_req, res) => res.end("felis"));
  frontPort = await listen(front);
  preview = createPreview({
    db: database.db,
    links,
    relay,
    logger: pino({ level: "silent" }),
    origin: new URL("http://localhost:3000"),
    domain: "localhost",
    port: frontPort,
  });
  preview.attach(front);
});

afterAll(async () => {
  sockets.close();
  upstream.close();
  front.close();
  await database.cleanup();
});

describe("project preview", () => {
  it("serves the project's page with the bridge, on its own host", async () => {
    const { host, cookie } = await enter();
    const reply = await get("/", host, `${cookie}; theme=dark`);
    expect(reply.status).toBe(200);
    expect(reply.body).toContain('<script src="/__felis/bridge.js"');
    expect(reply.body).toContain("<body>hi</body>");
    expect(reply.headers["content-security-policy"]).toBe(
      "frame-ancestors http://localhost:3000",
    );
    const headers = seen.at(-1);
    expect(headers?.host).toBe(`localhost:${upstreamPort}`);
    expect(headers?.cookie).toBe("theme=dark");
  });

  it("refuses a request without the cookie or with a used entry", async () => {
    const opened = preview.open({
      userId: "u2",
      workspaceId: "w1",
      projectId: "p1",
      machineId: "local",
      port: upstreamPort,
    });
    const url = new URL(opened.url);
    expect((await get("/", url.host)).status).toBe(403);
    await get(`${url.pathname}${url.search}`, url.host);
    const again = await get(`${url.pathname}${url.search}`, url.host);
    expect(again.status).toBe(403);
  });

  it("leaves other hosts to felis and serves the bridge for felis only", async () => {
    expect((await get("/", `localhost:${frontPort}`)).body).toBe("felis");
    const { host, cookie } = await enter();
    const bridge = await get("/__felis/bridge.js", host, cookie);
    expect(bridge.body).toContain('"http://localhost:3000"');
  });

  it("turns a redirect to the dev server into a local one", async () => {
    const { host, cookie } = await enter();
    const reply = await get("/go", host, cookie);
    expect(reply.status).toBe(302);
    expect(reply.headers.location).toBe("/next");
  });

  it("relays WebSockets, as the dev server's origin", async () => {
    const { host, cookie } = await enter();
    const socket = new WebSocket(`ws://127.0.0.1:${frontPort}/hmr`, {
      headers: { host, cookie, origin: `http://${host}` },
    });
    const answer = await new Promise<string>((resolve, reject) => {
      socket.on("open", () => socket.send("ping"));
      socket.on("message", (data) => resolve(String(data)));
      socket.on("error", reject);
    });
    socket.close();
    expect(answer).toBe("echo ping");
    expect(seen.at(-1)?.origin).toBe(`http://localhost:${upstreamPort}`);
  });
});

describe("project preview protections", () => {
  it("strips Domain from relayed cookies and refuses foreign redirects", async () => {
    const { host, cookie } = await enter();
    const cookies = await get("/cookie", host, cookie);
    expect(cookies.headers["set-cookie"]).toEqual([
      "session=abc; Path=/; HttpOnly",
      "theme=dark; Path=/",
    ]);
    const bad = openUrl("/\\evil.example");
    const redirect = await get(`${bad.pathname}${bad.search}`, bad.host);
    expect(redirect.status).toBe(302);
    expect(redirect.headers.location).toBe("/");
    const good = openUrl("/next?ok=1");
    const safe = await get(`${good.pathname}${good.search}`, good.host);
    expect(safe.status).toBe(302);
    expect(safe.headers.location).toBe("/next?ok=1");
  });

  it("handles oversized and broken HTML responses", async () => {
    const { host, cookie } = await enter();
    const big = await get("/big", host, cookie);
    expect(big.status).toBe(200);
    expect(big.body).not.toContain("/__felis/bridge.js");
    expect(big.body.length).toBeGreaterThan(5 * 1024 * 1024);
    expect((await get("/broken", host, cookie)).status).toBe(502);
  });

  it("stops serving a preview as soon as the member is removed", async () => {
    const { host, cookie } = await enter();
    expect((await get("/", host, cookie)).status).toBe(200);
    database.db.run("DELETE FROM member WHERE id = 'mem1'");
    try {
      expect((await get("/", host, cookie)).status).toBe(403);
    } finally {
      database.db.run(
        "INSERT INTO member (id, workspace_id, user_id, role) VALUES ('mem1', 'w1', 'u1', 'owner')",
      );
    }
  });
});

it("the pages of felis are told which origins they may frame: any preview, on the serving port", () => {
  expect(preview.frameSource()).toBe(`http://*.localhost:${frontPort}`);
});
