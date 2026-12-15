// Run under Xvfb against the same executable shipped in the AppImage.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { type ElectronApplication, _electron as electron } from "playwright";

async function check(client: ElectronApplication) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const state = await client.evaluate(
      async ({ BaseWindow, Menu, webContents }) => {
        const window = BaseWindow.getAllWindows().find((item) =>
          item.isVisible(),
        );
        const strip = webContents
          .getAllWebContents()
          .find((page) => page.getURL().includes("/strip.html"));
        if (!window || !strip || strip.isLoading()) return null;
        const controls: unknown = await strip.executeJavaScript(`
        [...document.querySelectorAll("#controls button")]
          .filter(b => b.title && b.offsetWidth && b.offsetHeight)
          .map(b => b.id)
      `);
        return {
          controls,
          menu: Menu.getApplicationMenu() !== null || window.isMenuBarVisible(),
          id: window.getNativeWindowHandle().readUInt32LE(0),
        };
      },
    );
    if (state) {
      assert.equal(state.menu, false);
      assert.deepEqual(state.controls, ["menu", "minimize", "zoom", "close"]);
      // X11's third Motif field requests zero window-manager decorations.
      const hints = execFileSync(
        "xprop",
        ["-id", String(state.id), "_MOTIF_WM_HINTS"],
        { encoding: "utf8" },
      );
      assert.match(hints, /=\s*[^,]+,[^,]+,\s*(?:0x)?0+(?:,|$)/);
      return;
    }
    await delay(100);
  }
  throw new Error("The packaged Linux title bar did not load");
}

const profile = await mkdtemp(join(tmpdir(), "felis-window-"));
try {
  const client = await electron.launch({
    executablePath: resolve("release/linux-unpacked/felis"),
    args: [`--user-data-dir=${profile}`, "--ozone-platform=x11"],
    timeout: 30000,
  });
  try {
    await check(client);
  } finally {
    await client.close();
  }
} finally {
  await rm(profile, { recursive: true, force: true });
}
