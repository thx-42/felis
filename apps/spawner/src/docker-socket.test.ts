import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { dockerOptions } from "./docker-socket.ts";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "felis-docker-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function context(name: string, host: string): void {
  const dir = join(
    home,
    ".docker",
    "contexts",
    "meta",
    createHash("sha256").update(name).digest("hex"),
  );
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "meta.json"),
    JSON.stringify({ Name: name, Endpoints: { docker: { Host: host } } }),
  );
  writeFileSync(
    join(home, ".docker", "config.json"),
    JSON.stringify({ currentContext: name }),
  );
}

test("follows the current Docker context when the default socket is missing", () => {
  context("desktop-linux", `unix://${home}/.docker/run/docker.sock`);
  expect(dockerOptions({}, home, false)).toEqual({
    socketPath: `${home}/.docker/run/docker.sock`,
  });
});

test("leaves dockerode alone when DOCKER_HOST or the default socket exists", () => {
  context("desktop-linux", "unix:///elsewhere.sock");
  expect(dockerOptions({ DOCKER_HOST: "tcp://box:2375" }, home, false)).toEqual(
    {},
  );
  expect(dockerOptions({}, home, true)).toEqual({});
});

test("ignores a missing config and a remote context", () => {
  expect(dockerOptions({}, home, false)).toEqual({});
  context("remote", "ssh://me@box");
  expect(dockerOptions({}, home, false)).toEqual({});
});
