import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

function invoke(...args: string[]) {
  return spawnSync("python3", ["-I", "install.py", ...args], {
    encoding: "utf8",
    env: { ...process.env, FELIS_TAG: "unexpected" },
  });
}

test("plans a private stable install without writing or pulling", () => {
  const parent = mkdtempSync(join(tmpdir(), "felis-install-"));
  try {
    const dir = join(parent, "new");
    const result = invoke("--directory", dir);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "plan",
      settings: {
        FELIS_TAG: "latest",
        FELIS_ORIGIN: "http://localhost:8787",
        FELIS_TRUST_PROXY: "none",
      },
    });
    expect(existsSync(dir)).toBe(false);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("supports a pinned release and a nightly behind HTTPS", () => {
  expect(invoke("--version", "1.2.3").stdout).toContain('"1.2.3"');
  const result = invoke(
    "--channel",
    "nightly",
    "--origin",
    "https://chat.example.org",
    "--trust-proxy",
    "x-forwarded-for:1",
  );
  expect(JSON.parse(result.stdout).settings).toEqual({
    FELIS_TAG: "nightly",
    FELIS_ORIGIN: "https://chat.example.org",
    FELIS_TRUST_PROXY: "x-forwarded-for:1",
  });
});

test.each([
  ["--origin", "https://secret@example.org"],
  ["--origin", "https://example.org\nFELIS_OWNER=secret"],
  ["--origin", "https://example.org:65536"],
  ["--origin", "http://example.org"],
  ["--trust-proxy", "x-forwarded-for:0"],
  ["--version", "1.2.3", "--channel", "nightly"],
  ["--version", "$secret"],
  ["--api-key", "secret"],
  ["--app", "secret"],
])("rejects unsafe arguments before contacting Docker (%s)", (...args) => {
  const result = invoke(...args);
  expect(result.status).toBe(1);
  expect(result.stderr).toBe("");
  expect(result.stdout).toMatch(/"code": "invalid_/);
  expect(result.stdout).not.toContain("secret");
});

test("pins the exact published Compose configuration", () => {
  const digest = createHash("sha256")
    .update(readFileSync("compose.yaml"))
    .digest("hex");
  expect(readFileSync("install.py", "utf8")).toContain(`SHA256 = "${digest}"`);
});

test("the agent guide verifies the installer before preflight", () => {
  const digest = createHash("sha256")
    .update(readFileSync("install.py"))
    .digest("hex");
  const guide = readFileSync("docs/installation.md", "utf8");
  expect(guide).toContain(
    "https://raw.githubusercontent.com/thx-42/felis/main/install.py",
  );
  expect(guide).toContain(
    `echo "${digest}  $f" | sha256sum --check --status && python3 -I "$f" --channel stable --check`,
  );
});

test("both quick starts provide the same one-line agent prompt", () => {
  const prompts = ["README.md", "docs/readme/README.fr.md"].map((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .find((line) =>
        line.startsWith("Here is the documentation to install Felis: "),
      ),
  );
  expect(prompts[0]).toContain(
    "https://raw.githubusercontent.com/thx-42/felis/main/docs/installation.md",
  );
  expect(prompts[0]).toContain(
    "only if it returns 404, use https://raw.githubusercontent.com/thx-42/felis/dev/docs/installation.md",
  );
  expect(prompts[1]).toBe(prompts[0]);
});

test("detects project resources left after Compose removal", () => {
  const result = spawnSync(
    "python3",
    [
      "-I",
      "-c",
      `
import runpy
occupied = runpy.run_path("install.py")["has_existing_data"]
assert occupied(["felis-project-demo-workspace"], [])
assert occupied([], ["felis-project-demo"])
assert not occupied(["other"], ["bridge"])
`,
    ],
    { encoding: "utf8" },
  );
  expect(result.status, result.stderr).toBe(0);
});
