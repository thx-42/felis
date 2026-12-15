import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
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

/** A portable AppImage's mount disappears. KDE needs a persistent desktop ID and icon. */
export async function registerLinuxIcon() {
  const image = appImagePath();
  if (!image) return;
  const data =
    z
      .string()
      .regex(/^\/[^\r\n]+$/)
      .safeParse(process.env.XDG_DATA_HOME).data ??
    join(homedir(), ".local", "share");
  await installDesktopEntry(data, image, linuxIcon);
}

export async function installDesktopEntry(
  data: string,
  image: string,
  source: string,
) {
  const apps = join(data, "applications");
  const file = join(apps, "felis.desktop");
  const icons = join(data, "felis");
  const icon = join(icons, "felis.png");
  const previous = await readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  });
  // Leave launchers made by the user or a package manager alone.
  if (previous !== undefined && !previous.split("\n").includes(marker)) return;
  const contents = `[Desktop Entry]
Type=Application
Name=Felis
NoDisplay=true
StartupWMClass=felis
Icon=${icon.replaceAll("\\", "\\\\")}
Exec=${desktopExec(image)}
${marker}
`;
  await mkdir(icons, { recursive: true });
  await writeFile(icon, await readFile(source));
  if (previous === contents) return;
  await mkdir(apps, { recursive: true });
  await writeFile(file, contents, {
    flag: previous === undefined ? "wx" : "w",
  });
}
