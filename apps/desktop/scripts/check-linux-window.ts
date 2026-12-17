// Test entry point for the unpacked Linux build only, after building the AppImage.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { app, BaseWindow, Menu, webContents } from "electron";

async function check() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const window = BaseWindow.getAllWindows().find((item) => item.isVisible());
    const strip = webContents
      .getAllWebContents()
      .find((page) => page.getURL().includes("/strip.html"));
    if (!window || !strip || strip.isLoading()) {
      await delay(100);
      continue;
    }
    const controls: unknown = await strip.executeJavaScript(`
      [...document.querySelectorAll("#controls button")]
        .filter(b => b.title && b.offsetWidth && b.offsetHeight)
        .map(b => b.id)
    `);
    assert.equal(Menu.getApplicationMenu(), null);
    assert.equal(window.isMenuBarVisible(), false);
    assert.deepEqual(controls, ["menu", "minimize", "zoom", "close"]);
    const data = process.env.XDG_DATA_HOME;
    assert.ok(data);
    const icon = join(data, "icons", "hicolor", "512x512", "apps", "felis.png");
    const entry = readFileSync(
      join(data, "applications", "felis.desktop"),
      "utf8",
    );
    assert.ok(entry.includes("Icon=felis\n"));
    assert.deepEqual(
      readFileSync(icon),
      readFileSync(
        join(process.resourcesPath, "felis.asar", "dist", "felis.png"),
      ),
    );
    if (process.env.XDG_SESSION_TYPE === "x11") checkX11(window);
    return;
  }
  throw new Error("The packaged Linux title bar did not load");
}

function checkX11(window: BaseWindow) {
  // The third Motif field requests zero window-manager decorations.
  const id = window.getNativeWindowHandle().readUInt32LE(0);
  const icon = execFileSync(
    "xprop",
    [
      "-len",
      "64",
      "-id",
      String(id),
      "-f",
      "_NET_WM_ICON",
      "32c",
      "_NET_WM_ICON",
    ],
    { encoding: "utf8" },
  );
  assert.match(icon, /_NET_WM_ICON\(CARDINAL\) = [1-9]\d*, [1-9]\d*,/);
  const hints = execFileSync("xprop", ["-id", String(id), "_MOTIF_WM_HINTS"], {
    encoding: "utf8",
  });
  assert.match(hints, /=\s*[^,]+,[^,]+,\s*(?:0x)?0+(?:,|$)/);
}

require(join(process.resourcesPath, "felis.asar", "dist", "main.cjs"));
app
  .whenReady()
  .then(check)
  .then(
    () => app.exit(0),
    (error: unknown) => {
      process.stderr.write(`${String(error)}\n`);
      app.exit(1);
    },
  );
