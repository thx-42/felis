import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { installDesktopEntry, linuxDisplay } from "./linux-desktop.ts";

test("the desktop entry keeps its icon after unmounting and follows a moved AppImage", async () => {
  const data = await mkdtemp(join(tmpdir(), "felis-icon-"));
  const file = join(data, "applications", "felis.desktop");
  const source = join(data, "mounted.png");
  const icon = join(data, "felis", "felis.png");
  try {
    await writeFile(source, "image");
    await installDesktopEntry(data, "/home/deck/Felis.AppImage", source);
    await installDesktopEntry(
      data,
      "/home/deck/My 100% Felis.AppImage",
      source,
    );
    await rm(source);
    expect(await readFile(icon, "utf8")).toBe("image");
    const entry = await readFile(file, "utf8");
    expect(entry).toContain(`Icon=${icon}\n`);
    expect(entry).toContain("StartupWMClass=felis\n");
    expect(entry).toContain('Exec="/home/deck/My 100%% Felis.AppImage"');
    await writeFile(file, "custom launcher");
    await installDesktopEntry(data, "/home/deck/other", source);
    expect(await readFile(file, "utf8")).toBe("custom launcher");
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
