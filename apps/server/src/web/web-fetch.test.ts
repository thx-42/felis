import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Agent } from "undici";
import { afterAll, beforeAll, expect, test } from "vitest";
import { fetchPage } from "./web-fetch.ts";

const articleHtml = `<!doctype html>
<html><head><title>Site title</title></head>
<body>
<nav><a href="/menu">Menu</a></nav>
<article>
<h1>Article Title</h1>
<p>First paragraph with <a href="/relative">a link</a> and enough words for the reader.</p>
<script>window.tracker = "SECRET_SCRIPT";</script>
</article>
</body></html>`;

const textRoutes: Record<string, { type: string; body: string }> = {
  "/api": {
    type: "application/json",
    body: '{\n  "a": [1, 2],\n  "b": { "c": "d e" }\n}',
  },
  "/broken-json": { type: "application/problem+json", body: "{ oops" },
  "/long": { type: "text/plain; charset=utf-8", body: "x".repeat(200) },
};

let server: Server;
let baseUrl: string;
let dispatcher: Agent;
let lastUserAgent: string | undefined;
let lastAccept: string | undefined;

beforeAll(async () => {
  dispatcher = new Agent();
  server = createServer((request, response) => {
    lastUserAgent = request.headers["user-agent"];
    lastAccept = request.headers.accept;
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/article") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(articleHtml);
      return;
    }
    if (path === "/bare") {
      // Valid HTML without <html> or <body>, in Latin-1 named by a <meta>.
      response.writeHead(200, { "content-type": "text/html" });
      response.end(
        Buffer.from(
          '<!doctype html><meta charset="iso-8859-1"><title>Bare</title><p>Café crème</p>',
          "latin1",
        ),
      );
      return;
    }
    if (path === "/empty") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end();
      return;
    }
    if (path === "/redirect") {
      response.writeHead(302, { location: "/article?final=yes" });
      response.end();
      return;
    }
    if (path === "/image") {
      response.writeHead(200, {
        "content-type": "image/png",
        "content-length": String(10 * 1024 * 1024),
      });
      response.end("not really a png");
      return;
    }
    if (path === "/huge-text") {
      response.writeHead(200, {
        "content-type": "text/plain",
        "content-length": String(6 * 1024 * 1024),
      });
      response.end("short");
      return;
    }
    if (path === "/loop") {
      response.writeHead(302, { location: "/loop" });
      response.end();
      return;
    }
    if (path === "/missing") {
      response.writeHead(404, { "content-type": "text/html" });
      response.end("<p>Not found</p>");
      return;
    }
    const route = textRoutes[path];
    if (route) {
      response.writeHead(200, { "content-type": route.type });
      response.end(route.body);
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await dispatcher.close();
  await new Promise<void>((done) => server.close(() => done()));
});

test("reads an article as markdown without menus or scripts", async () => {
  const page = await fetchPage(`${baseUrl}/article#section`, { dispatcher });
  expect(page.title).toBe("Site title");
  expect(page.url).toBe(`${baseUrl}/article`);
  expect(page.contentType).toBe("text/html");
  expect(page.truncated).toBe(false);
  expect(page.markdown).toContain("Article Title");
  expect(page.markdown).toContain("First paragraph");
  expect(page.markdown).toContain(`[a link](${baseUrl}/relative)`);
  expect(page.markdown).not.toContain("SECRET_SCRIPT");
  expect(page.markdown).not.toContain("Menu");
  expect(lastUserAgent).toBe("felis");
  expect(lastAccept).toContain("text/markdown");
});

test("reads html without written html or body tags, in its declared charset", async () => {
  const page = await fetchPage(`${baseUrl}/bare`, { dispatcher });
  expect(page.title).toBe("Bare");
  expect(page.markdown).toContain("Café crème");
  const empty = await fetchPage(`${baseUrl}/empty`, { dispatcher });
  expect(empty.markdown).toBe("");
});

test("follows a redirect to the final url", async () => {
  const page = await fetchPage(`${baseUrl}/redirect`, { dispatcher });
  expect(page.url).toBe(`${baseUrl}/article?final=yes`);
  expect(page.markdown).toContain("Article Title");
});

test("refuses unsupported content types before checking size", async () => {
  await expect(
    fetchPage(`${baseUrl}/image`, { dispatcher }),
  ).rejects.toMatchObject({
    code: "WEB_FETCH_TYPE",
    params: { type: "image/png" },
  });
});

test("refuses text responses whose declared size exceeds 5 MB and redirect loops", async () => {
  await expect(
    fetchPage(`${baseUrl}/huge-text`, { dispatcher }),
  ).rejects.toMatchObject({ code: "WEB_FETCH_TOO_LARGE" });
  await expect(
    fetchPage(`${baseUrl}/loop`, { dispatcher }),
  ).rejects.toMatchObject({ code: "WEB_FETCH_FAILED" });
});

test("reports a non-2xx status with its url", async () => {
  await expect(
    fetchPage(`${baseUrl}/missing`, { dispatcher }),
  ).rejects.toMatchObject({
    code: "WEB_FETCH_STATUS",
    params: { status: 404, url: `${baseUrl}/missing` },
  });
});

test("refuses non-http schemes and credentials in the url", async () => {
  await expect(fetchPage("ftp://example.com/file")).rejects.toMatchObject({
    code: "WEB_FETCH_SCHEME",
  });
  await expect(
    fetchPage("http://a:b@example.com/", { dispatcher }),
  ).rejects.toMatchObject({ code: "WEB_FETCH_CREDENTIALS" });
});

test("cuts plain text at maxChars and marks it truncated", async () => {
  const page = await fetchPage(`${baseUrl}/long`, { dispatcher, maxChars: 10 });
  expect(page.markdown).toHaveLength(10);
  expect(page.truncated).toBe(true);
  expect(page.contentType).toBe("text/plain");
  expect(page.title).toBeUndefined();
});

test("compacts json bodies and keeps invalid json as sent", async () => {
  const api = await fetchPage(`${baseUrl}/api`, { dispatcher });
  expect(api.markdown).toBe('{"a":[1,2],"b":{"c":"d e"}}');
  const broken = await fetchPage(`${baseUrl}/broken-json`, { dispatcher });
  expect(broken.markdown).toBe("{ oops");
  expect(broken.contentType).toBe("application/problem+json");
});

test("keeps the private address refusal with the public dispatcher", async () => {
  await expect(fetchPage(`${baseUrl}/article`)).rejects.toMatchObject({
    code: "WEB_FETCH_PRIVATE",
    params: { host: "127.0.0.1" },
  });
});
