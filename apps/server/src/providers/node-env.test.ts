import { expect, test } from "vitest";
import { nodeEnv } from "./node-env.ts";

test("asks Electron to behave as Node, and leaves Node alone", () => {
  const inElectron = { ...process.versions, electron: "45.0.0" };
  expect(nodeEnv(inElectron)).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
  expect(nodeEnv(process.versions)).toEqual({});
});
