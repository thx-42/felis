/** The screens an app may be tried on; `fit` is the room there is here. */
export const appSizes = ["fit", "desktop", "tablet", "phone"] as const;
export type AppSize = (typeof appSizes)[number];

const screens = {
  desktop: { w: 1280, h: 800 },
  tablet: { w: 820, h: 1100 },
  phone: { w: 390, h: 844 },
} as const;

type Room = { w: number; h: number };

/**
 * The frame of an app in the room there is: never larger, so that nothing has
 * to be scrolled to. A screen wider than the room is shown smaller, whole.
 */
export function frameFor(size: AppSize, room: Room) {
  if (size === "fit") return { w: room.w, h: room.h, scale: 1 };
  const screen = screens[size];
  const scale = Math.min(1, room.w / screen.w);
  const h = Math.min(screen.h, room.h / scale);
  return { w: screen.w, h: Math.round(h), scale };
}
