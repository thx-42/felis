import { execFile } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { deferImage, pendingImage, stageImage } from "./appimage.ts";
import { replaceScript } from "./replace-script.ts";

let dir: string;
const at = (name: string) => join(dir, name);
const digest = (body: string) =>
  `sha256:${createHash("sha256").update(body).digest("hex")}`;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-image-"));
  await mkdir(at("data"));
  await writeFile(at("data/db"), "original");
  await writeFile(at("My Felis"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a modified download is rejected before the app stops", async () => {
  await writeFile(at("download"), "changed");
  await expect(
    stageImage(at("My Felis"), at("download"), digest("expected")),
  ).rejects.toThrow("signed release");
  expect(
    (await readdir(dir)).some((name) => name.startsWith(".felis-update-")),
  ).toBe(false);
});

async function swap(script: string) {
  const app = at("My Felis");
  await writeFile(at("download"), script);
  const next = await stageImage(app, at("download"), digest(script));
  await promisify(execFile)(
    "/bin/sh",
    ["-c", replaceScript, "replace", "restart"],
    {
      env: {
        WORK: dir,
        DATA: at("data"),
        APP: app,
        NEXT: next,
        APPIMAGE_UPDATE: "yes",
        REOPEN: "hidden",
        OLD_PID: "999999",
        VERSION: "1.2.0",
        FROM: "1.1.0",
        PATIENCE: "20",
        TICK: "0.05",
        PATH: "/usr/bin:/bin",
      },
    },
  );
  expect(existsSync(at("data.before-update"))).toBe(false);
  return readFile(app, "utf8");
}

test("a renamed AppImage restarts hidden and confirms its upgrade", async () => {
  const script = '#!/bin/sh\n[ "$1" = --hidden ] && touch "$WORK/started"\n';
  expect(await swap(script)).toBe(script);
});

test("an AppImage that fails to start restores the previous executable and data", async () => {
  expect(
    await swap(
      '#!/bin/sh\necho changed > "$DATA/db"\necho 999999 > "$WORK/pid"\n',
    ),
  ).toBe("#!/bin/sh\nexit 0\n");
  expect(await readFile(at("data/db"), "utf8")).toBe("original");
});

test("automatic updates leave the old image on quit and verify again on launch", async () => {
  const app = at("My Felis");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const version = "1.2.0";
  const hash = digest("new");
  const manifest = JSON.stringify({
    version,
    linuxX64: hash,
    images: { felis: hash, computer: hash },
    highlights: [],
  });
  const signature = sign(
    null,
    createHash("sha256").update(manifest).digest(),
    privateKey,
  ).toString("base64");
  await mkdir(at(version));
  const file = join(dir, version, "felis.AppImage");
  await writeFile(file, "new");
  await deferImage(dir, app, { manifest, signature });
  expect(await readFile(app, "utf8")).toContain("exit 0");
  const pending = await pendingImage(dir, app, "1.1.0", pem);
  expect(await readFile(pending?.next ?? "", "utf8")).toBe("new");
  expect(await pendingImage(dir, app, "1.1.0", pem)).toBeUndefined();
  await deferImage(dir, app, { manifest, signature: "invalid" });
  await expect(pendingImage(dir, app, "1.1.0", pem)).rejects.toThrow(
    "not signed",
  );
  await deferImage(dir, app, { manifest, signature });
  await writeFile(file, "changed");
  await expect(pendingImage(dir, app, "1.1.0", pem)).rejects.toThrow(
    "signed release",
  );
  expect(await readFile(app, "utf8")).toContain("exit 0");
});
