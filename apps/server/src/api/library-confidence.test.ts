import { expect, test } from "vitest";
import { send } from "./people-testing.ts";
import { readerScene } from "./testing-people-docs.ts";

test("only managers set the inclusive confidence threshold for later readings", async () => {
  const scene = await readerScene();
  const { server, base, leaBrowser } = scene;
  const url = `${base}/confidence`;
  const save = (threshold: number) =>
    send(server.browser, url, "PUT", { threshold });
  try {
    expect(await (await server.browser.get(url)).json()).toEqual({
      threshold: 85,
    });
    expect((await send(leaBrowser, url, "PUT", { threshold: 1 })).status).toBe(
      403,
    );
    for (const invalid of [0, 101, 84.5])
      expect((await save(invalid)).status).toBe(400);
    expect((await save(100)).status).toBe(200);
    expect(await (await server.browser.get(url)).json()).toEqual({
      threshold: 100,
    });
  } finally {
    await server.cleanup();
  }
});
