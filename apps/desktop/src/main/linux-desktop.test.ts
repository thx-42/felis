import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  desktopPlaces,
  installDesktopEntry,
  integrationState,
  linuxDisplay,
} from "./linux-desktop.ts";

test("a launcher is missing until installed, then follows a moved AppImage", async () => {
  const data = await mkdtemp(join(tmpdir(), "felis-icon-"));
  const { entry: file, icon } = desktopPlaces(data);
  const source = join(data, "mounted.png");
  const image = "/home/deck/Applications/Felis.AppImage";
  try {
    await writeFile(source, "image");
    expect(await integrationState(data, image, source)).toBe("missing");
    // A hand-made launcher without an icon is not enough.
    await mkdir(join(data, "applications"));
    await writeFile(file, `[Desktop Entry]\nName=Felis\nExec=${image} %U\n`);
    expect(await integrationState(data, image, source)).toBe("missing");
    expect(await installDesktopEntry(data, image, source)).toBe(true);
    expect(await integrationState(data, image, source)).toBe("installed");
    const moved = "/home/deck/My 100% Felis.AppImage";
    await rm(icon);
    expect(await integrationState(data, moved, source)).toBe("installed");
    const entry = await readFile(file, "utf8");
    expect(entry).toContain("Icon=felis\n");
    expect(entry).toContain("StartupWMClass=felis\n");
    expect(entry).toContain('Exec="/home/deck/My 100%% Felis.AppImage"');
    expect(entry).not.toContain("NoDisplay");
    expect(entry).toMatch(/^Comment=\S.+$/m);
    expect(entry).toMatch(/^Comment\[fr\]=\S.+$/m);
    expect(await readFile(icon, "utf8")).toBe("image");
  } finally {
    await rm(data, { recursive: true, force: true });
  }
});

test("selects the native session even when both display sockets are advertised", () => {
  const both = { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" };
  expect(linuxDisplay({ ...both, XDG_SESSION_TYPE: "wayland" })).toBe(
    "wayland",
  );
  expect(linuxDisplay({ ...both, XDG_SESSION_TYPE: "x11" })).toBe("x11");
  expect(linuxDisplay(both)).toBe("wayland");
  expect(linuxDisplay({ DISPLAY: ":0" })).toBe("x11");
  expect(linuxDisplay({})).toBeUndefined();
});
