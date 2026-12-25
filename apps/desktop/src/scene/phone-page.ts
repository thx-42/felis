// The landscape of the phone app, in a web view behind its native screens.
// Built into apps/mobile by `node scripts/phone-scene.ts`.
import {
  type Bounds,
  type PhoneScreen,
  type PhoneState,
  phonePixel,
  phoneViews,
  setPhoneState,
  squaresOf,
} from "./phone-views.ts";
import { Scene } from "./scene.ts";

const canvas = document.querySelector("canvas");
if (canvas === null) throw new Error("This page has no canvas");

const scene = new Scene(canvas, {
  pixel: () => phonePixel,
  stride: 17,
  hills: 1.25,
  moon: { x: 0.8, y: 40 },
  onEntered: () => {
    setTimeout(() => scene.celebrate({ x: 203, up: 50 }, 120), 650);
  },
});

let shown: PhoneScreen | undefined;
const api = {
  show(screen: PhoneScreen, state: PhoneState): void {
    setPhoneState(state);
    if (screen === shown) return;
    const first = shown === undefined;
    shown = screen;
    if (first && screen === "work") scene.arrive(phoneViews.work);
    else scene.show(phoneViews[screen], first);
  },
  /** The code the camera read becomes the cat. */
  gather(bounds: Bounds): void {
    shown = "confirm";
    scene.gather(phoneViews.confirm, squaresOf(bounds));
  },
};
export type PhoneScene = typeof api;

Object.assign(window, { felisScene: api });
