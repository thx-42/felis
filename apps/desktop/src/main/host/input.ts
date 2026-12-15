import { createRequire } from "node:module";
import type { HostInput } from "@felis/shared";
import { type Frame, toScreen } from "./capture.ts";

type Robot = {
  moveMouse(x: number, y: number): void;
  mouseClick(button: string, double: boolean): void;
  typeString(text: string): void;
  keyTap(key: string, modifiers: string[]): void;
  scrollMouse(x: number, y: number): void;
};

let loaded: Robot | undefined;
/** Native, with its own macOS binary: loaded at run time (D-198). */
function robot(): Robot {
  loaded ??= createRequire(__filename)("@jitsi/robotjs") as Robot;
  return loaded;
}

const modifiers: Record<string, string> = {
  command: "command",
  cmd: "command",
  control: "control",
  ctrl: "control",
  alt: "alt",
  option: "alt",
  shift: "shift",
};

const named: Record<string, string> = {
  return: "enter",
  enter: "enter",
  esc: "escape",
  escape: "escape",
  tab: "tab",
  space: "space",
  backspace: "backspace",
  delete: "delete",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  home: "home",
  end: "end",
  pageup: "pageup",
  pagedown: "pagedown",
};

export class InputError extends Error {}

/** ["command", "s"] → robotjs' key and modifiers; anything unknown is refused. */
function keyOf(keys: string[]): { key: string; with: string[] } {
  const lower = keys.map((key) => key.toLowerCase());
  const last = lower.at(-1) ?? "";
  const key =
    named[last] ??
    (/^([a-z0-9]|f([1-9]|1[0-2]))$/.test(last) ? last : undefined);
  const held = lower.slice(0, -1).map((name) => modifiers[name]);
  if (key === undefined || held.some((name) => name === undefined)) {
    throw new InputError(
      `Unknown keys "${keys.join("+")}": use modifiers (command, control, alt, shift) then one key (a letter, a digit, enter, tab, escape…).`,
    );
  }
  return { key, with: held.filter((name) => name !== undefined) };
}

/** Coordinates stay inside the last screenshot: never another app or screen. */
function assertInFrame(frame: Frame, x: number, y: number): void {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= frame.width ||
    y >= frame.height
  ) {
    throw new InputError(
      `The point (${x}, ${y}) is outside the last screenshot (${frame.width}×${frame.height}): take a new screenshot and use coordinates inside it.`,
    );
  }
}

/** Does one action; coordinates come from the last screenshot's frame. */
export function perform(input: HostInput, frame: Frame): void {
  switch (input.kind) {
    case "click": {
      assertInFrame(frame, input.x, input.y);
      const point = toScreen(frame, input.x, input.y);
      robot().moveMouse(point.x, point.y);
      robot().mouseClick(input.button, input.double);
      return;
    }
    case "type":
      robot().typeString(input.text);
      return;
    case "key": {
      const { key, with: held } = keyOf(input.keys);
      robot().keyTap(key, held);
      return;
    }
    case "scroll": {
      assertInFrame(frame, input.x, input.y);
      const point = toScreen(frame, input.x, input.y);
      robot().moveMouse(point.x, point.y);
      robot().scrollMouse(0, input.dy);
      return;
    }
  }
}
