import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { appImagePath } from "./update/appimage.ts";

export const linuxIcon = join(import.meta.dirname, "felis.png");

/** A Wayland session may also export DISPLAY for legacy applications. */
export function linuxDisplay(
  env: NodeJS.ProcessEnv,
): "wayland" | "x11" | undefined {
  const session = z.enum(["wayland", "x11"]).safeParse(env.XDG_SESSION_TYPE);
  if (session.success) return session.data;
  if (env.WAYLAND_DISPLAY || env.WAYLAND_SOCKET) return "wayland";
  return env.DISPLAY ? "x11" : undefined;
}

export function desktopExec(path: string): string {
  // Escape field codes and both layers of Desktop Entry quoting.
  const quoted = path
    .replaceAll("%", "%%")
    .replace(/["`$\\]/g, (c) => `\\${c}`)
    .replaceAll("\\", "\\\\");
  return `"${quoted}"`;
}

const marker = "X-Felis-AppImage=true";

/**
 * A portable AppImage's mount disappears. Install a menu entry and a themed icon
 * in the user's profile so the desktop, and KDE under Wayland, can find them.
 */
export async function registerLinuxIcon() {
  const image = appImagePath();
  if (!image) return;
  const data =
    z
      .string()
      .regex(/^\/[^\r\n]+$/)
      .safeParse(process.env.XDG_DATA_HOME).data ??
    join(homedir(), ".local", "share");
  if (await installDesktopEntry(data, image, linuxIcon))
    await refreshDesktopCaches(join(data, "applications"));
}

/** Ours, or a hand-made launcher for this same AppImage. */
function replaceable(previous: string, image: string): boolean {
  const lines = previous.split("\n");
  if (lines.includes(marker)) return true;
  const exec = lines.find((line) => line.startsWith("Exec="));
  const target = exec?.slice(5).match(/^"([^"]+)"|^(\S+)/);
  return (target?.[1] ?? target?.[2]) === image;
}

/** Returns true when the menu entry changed. */
export async function installDesktopEntry(
  data: string,
  image: string,
  source: string,
): Promise<boolean> {
  const apps = join(data, "applications");
  const file = join(apps, "felis.desktop");
  const icons = join(data, "icons", "hicolor", "512x512", "apps");
  const previous = await readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  });
  // Leave launchers for another copy or a package manager alone.
  if (previous !== undefined && !replaceable(previous, image)) return false;
  const contents = `[Desktop Entry]
Type=Application
Name=Felis
Icon=felis
Exec=${desktopExec(image)}
Terminal=false
Categories=Office;
StartupWMClass=felis
${marker}
`;
  await mkdir(icons, { recursive: true });
  await writeFile(join(icons, "felis.png"), await readFile(source));
  if (previous === contents) return false;
  await mkdir(apps, { recursive: true });
  await writeFile(file, contents);
  return true;
}

const run = promisify(execFile);

/** KDE reads launchers from a cache; without a rebuild the first window has no icon. */
async function refreshDesktopCaches(apps: string) {
  const commands: [string, string[]][] = [
    ["update-desktop-database", [apps]],
    ["kbuildsycoca6", []],
    ["kbuildsycoca5", []],
  ];
  for (const [command, args] of commands)
    await run(command, args, { timeout: 15_000 }).catch((error: unknown) => {
      // Each desktop ships only some of these tools.
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return;
      throw error;
    });
}
