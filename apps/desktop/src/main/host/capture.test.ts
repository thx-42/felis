import { beforeEach, expect, test, vi } from "vitest";

type Rect = { x: number; y: number; width: number; height: number };
type FakeImage = {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  crop(rect: Rect): FakeImage;
  resize(options: { width: number; quality: string }): FakeImage;
  toPNG(): Buffer;
};
type FakeSource = { display_id: string; thumbnail: FakeImage };
type FakeDisplay = {
  id: number;
  bounds: Rect;
  scaleFactor: number;
};

const state = vi.hoisted(() => ({
  display: {
    id: 1,
    bounds: { x: 0, y: 0, width: 1280, height: 800 },
    scaleFactor: 2,
  } as FakeDisplay,
  matching: undefined as FakeDisplay | undefined,
  sources: [] as FakeSource[],
  crops: [] as Rect[],
}));

vi.mock("electron", () => ({
  screen: {
    getPrimaryDisplay: () => state.display,
    getDisplayMatching: () => state.matching ?? state.display,
  },
  desktopCapturer: {
    getSources: async () => state.sources,
  },
}));

// Files share their modules: another test may have loaded it with its own electron.
vi.resetModules();
const { captureScreen } = await import("./capture.ts");

function fakeImage(width: number, height: number): FakeImage {
  return {
    isEmpty: () => width <= 0 || height <= 0,
    getSize: () => ({ width, height }),
    crop(rect) {
      state.crops.push(rect);
      if (rect.width <= 0 || rect.height <= 0) return fakeImage(0, 0);
      return fakeImage(rect.width, rect.height);
    },
    resize: ({ width: target }) => {
      if (width <= 0 || target <= 0) return fakeImage(0, 0);
      return fakeImage(target, Math.round((height * target) / width));
    },
    toPNG: () => Buffer.from("png"),
  };
}

function source(displayId: string, width: number, height: number): FakeSource {
  return { display_id: displayId, thumbnail: fakeImage(width, height) };
}

beforeEach(() => {
  state.display = {
    id: 1,
    bounds: { x: 0, y: 0, width: 1280, height: 800 },
    scaleFactor: 2,
  };
  state.matching = undefined;
  state.sources = [source("1", 2560, 1600)];
  state.crops = [];
});

test("an area outside every display is refused instead of scaling by zero", async () => {
  state.sources = [source("1", 2560, 1600)];
  await expect(
    captureScreen({ x: 5000, y: 5000, width: 100, height: 100 }),
  ).rejects.toThrow(/outside every screen|empty/);
});

test("an empty crop from a minimized window is refused", async () => {
  await expect(
    captureScreen({ x: 10, y: 10, width: 0, height: 0 }),
  ).rejects.toThrow(/outside every screen|empty/);
});

test("an area on a secondary display captures that display in its own coordinates", async () => {
  state.matching = {
    id: 2,
    bounds: { x: 1440, y: 0, width: 1000, height: 800 },
    scaleFactor: 1,
  };
  state.sources = [source("2", 1000, 800)];
  const shot = await captureScreen({
    x: 1500,
    y: 100,
    width: 200,
    height: 100,
  });
  expect(shot.width).toBe(200);
  expect(shot.height).toBe(100);
  expect(shot.frame).toEqual({
    x: 1500,
    y: 100,
    scale: 1,
    width: 200,
    height: 100,
  });
  expect(state.crops).toEqual([{ x: 60, y: 100, width: 200, height: 100 }]);
});

test("the screenshot frame carries its pixel bounds", async () => {
  const shot = await captureScreen({ x: 100, y: 50, width: 100, height: 50 });
  expect(shot.frame).toMatchObject({
    x: 100,
    y: 50,
    width: 200,
    height: 100,
    scale: 0.5,
  });
});

test("multi-display capture refuses an unmatched display instead of falling back", async () => {
  state.matching = {
    id: 99,
    bounds: { x: 1440, y: 0, width: 1000, height: 800 },
    scaleFactor: 1,
  };
  state.sources = [source("1", 2560, 1600), source("2", 1000, 800)];
  await expect(
    captureScreen({ x: 1500, y: 100, width: 200, height: 100 }),
  ).rejects.toThrow(/Screen Recording/);
});
