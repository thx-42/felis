import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { resources } from "../i18n.ts";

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

/** Where the launcher and its icon live, under XDG_DATA_HOME. */
export function desktopPlaces(data: string) {
  const apps = join(data, "applications");
  return {
    apps,
    entry: join(apps, "felis.desktop"),
    iconDir: join(data, "icons", "hicolor", "512x512", "apps"),
    icon: join(data, "icons", "hicolor", "512x512", "apps", "felis.png"),
  };
}

export function userDataHome(): string {
  return (
    z
      .string()
      .regex(/^\/[^\r\n]+$/)
      .safeParse(process.env.XDG_DATA_HOME).data ??
    join(homedir(), ".local", "share")
  );
}

/** The menu's description, in every language of the app. */
function comments(): string {
  const lines = Object.entries(resources).map(
    ([locale, { desktop }]) =>
      `Comment[${locale}]=${desktop.integration.comment}`,
  );
  return [`Comment=${resources.en.desktop.integration.comment}`, ...lines].join(
    "\n",
  );
}

function entryFor(image: string): string {
  return `[Desktop Entry]
Type=Application
Name=Felis
${comments()}
Icon=felis
Exec=${desktopExec(image)}
Terminal=false
Categories=Office;
StartupWMClass=felis
${marker}
`;
}

async function readIfAny(file: string): Promise<string | undefined> {
  return readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  });
}

/**
 * Whether the desktop knows Felis: its launcher and icon. A launcher Felis made
 * for a copy that was moved is followed without asking; anything else waits for the person.
 */
export async function integrationState(
  data: string,
  image: string,
  source: string,
): Promise<"installed" | "missing"> {
  const places = desktopPlaces(data);
  const previous = await readIfAny(places.entry);
  if (previous === undefined || !previous.split("\n").includes(marker))
    return "missing";
  if (previous !== entryFor(image) || !existsSync(places.icon))
    await installDesktopEntry(data, image, source);
  return "installed";
}

/** Writes the launcher and its icon. Returns true when the launcher changed. */
export async function installDesktopEntry(
  data: string,
  image: string,
  source: string,
): Promise<boolean> {
  const places = desktopPlaces(data);
  const previous = await readIfAny(places.entry);
  const contents = entryFor(image);
  await mkdir(places.iconDir, { recursive: true });
  await writeFile(places.icon, await readFile(source));
  if (previous === contents) return false;
  await mkdir(places.apps, { recursive: true });
  await writeFile(places.entry, contents);
  return true;
}

const run = promisify(execFile);

/** KDE reads launchers from a cache; without a rebuild the first window has no icon. */
export async function refreshDesktopCaches(apps: string) {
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
