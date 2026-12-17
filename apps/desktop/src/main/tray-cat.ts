import { join } from "node:path";
import { type NativeImage, nativeImage, type Tray } from "electron";

export type CatMood = "calm" | "working" | "asking";

/** The same shape in white: Linux panels have no template images and are dark. */
function white(image: NativeImage): NativeImage {
  const out = nativeImage.createEmpty();
  for (const scaleFactor of image.getScaleFactors()) {
    const buffer = Buffer.from(image.toBitmap({ scaleFactor }));
    // Every pixel's colour becomes white; only its alpha keeps the drawing.
    for (let at = 0; at < buffer.length; at += 4) buffer.fill(255, at, at + 3);
    const { width, height } = image.getSize(scaleFactor);
    out.addRepresentation({ scaleFactor, width, height, buffer });
  }
  return out;
}

function picture(name: string) {
  const image = nativeImage.createFromPath(
    join(import.meta.dirname, "..", "assets", name),
  );
  if (process.platform === "darwin") image.setTemplateImage(true);
  return process.platform === "linux" ? white(image) : image;
}

export const calmCat = () => picture("trayTemplate.png");

/** Pictures of `assets/<name><n>Template.png`, each shown for `ms`. */
function sequence(name: string, count: number, ms: number) {
  return Array.from({ length: count }, (_, n) => ({
    image: picture(`${name}${n}Template.png`),
    ms,
  }));
}

/**
 * The menu-bar cat's moods (D-253): still when nothing happens, it bobs and
 * looks around while agents work, and jumps with an exclamation mark while a
 * question waits.
 */
export function catPlayer(tray: Tray) {
  const calm = calmCat();
  const frames = {
    working: sequence("trayWork", 4, 300),
    asking: sequence("trayAsk", 2, 260),
  };
  let mood: CatMood = "calm";
  let timer: NodeJS.Timeout | undefined;
  const play = (list: typeof frames.working, at: number) => {
    const frame = list[at % list.length];
    if (frame === undefined || tray.isDestroyed()) return;
    tray.setImage(frame.image);
    timer = setTimeout(() => play(list, at + 1), frame.ms);
  };
  return {
    set(next: CatMood) {
      if (next === mood) return;
      mood = next;
      clearTimeout(timer);
      if (tray.isDestroyed()) return;
      if (next === "calm") tray.setImage(calm);
      else play(frames[next], 0);
    },
    stop() {
      clearTimeout(timer);
    },
  };
}
