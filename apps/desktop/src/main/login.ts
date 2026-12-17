import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app } from "electron";
import { z } from "zod";
import { desktopExec } from "./linux-desktop.ts";

const entry = () =>
  join(app.getPath("appData"), "autostart", "dev.felis.desktop");

export function opensAtLogin(): boolean {
  return process.platform === "linux"
    ? existsSync(entry())
    : app.getLoginItemSettings().openAtLogin;
}

export async function setOpenAtLogin(on: boolean): Promise<void> {
  if (process.platform !== "linux") {
    app.setLoginItemSettings({ openAtLogin: on });
    return;
  }
  if (!on) return rm(entry(), { force: true });
  const path = z
    .string()
    .regex(/^\/[^\r\n]+$/)
    .parse(process.env.APPIMAGE);
  await mkdir(join(app.getPath("appData"), "autostart"), { recursive: true });
  await writeFile(
    entry(),
    `[Desktop Entry]\nType=Application\nName=Felis\nExec=${desktopExec(path)} --hidden\n`,
    { mode: 0o600 },
  );
}
