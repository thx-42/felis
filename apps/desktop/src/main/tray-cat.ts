import { join } from "node:path";
import { nativeImage, type Tray } from "electron";

export type CatMood = "calm" | "working" | "asking";

function picture(name: string) {
  const image = nativeImage.createFromPath(
    join(import.meta.dirname, "..", "assets", name),
  );
  image.setTemplateImage(true);
  return image;
}

export const calmCat = () => picture("trayTemplate.png");

/**
 * The menu-bar cat's moods (D-252): still when nothing happens, a slow blink
 * while agents work, perked ears and squinting while a question waits.
 */
export function catPlayer(tray: Tray) {
  const calm = calmCat();
  const frames = {
    working: [
      { image: calm, ms: 1600 },
      { image: picture("trayBlinkTemplate.png"), ms: 140 },
    ],
    asking: [
      { image: picture("trayAlertTemplate.png"), ms: 500 },
      { image: calm, ms: 500 },
    ],
  };
  let mood: CatMood = "calm";
  let timer: NodeJS.Timeout | undefined;
  const play = (list: typeof frames.working, at: number) => {
    const frame = list[at % list.length];
    if (frame === undefined) return;
    tray.setImage(frame.image);
    timer = setTimeout(() => play(list, at + 1), frame.ms);
  };
  return (next: CatMood) => {
    if (next === mood) return;
    mood = next;
    clearTimeout(timer);
    if (next === "calm") tray.setImage(calm);
    else play(frames[next], 0);
  };
}
