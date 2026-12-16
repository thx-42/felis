import { runInNewContext } from "node:vm";
import { parse } from "acorn";
import { expect, test } from "vitest";
import { withEditor } from "./editor-script.ts";
import { span, timeline } from "./timeline-script.ts";

test("a timeline's round is the longest animation, one round when infinite", () => {
  expect(span([])).toBe(0);
  expect(
    span([
      { delay: 200, duration: 1000, iterations: 2 },
      { delay: 0, duration: 1500, iterations: 1 },
    ]),
  ).toBe(2200);
  expect(span([{ delay: 500, duration: 800, iterations: Infinity }])).toBe(
    1300,
  );
  expect(span([{ delay: 0, duration: 30000, iterations: 20 }])).toBe(60000);
});

test("the timeline browser script parses as a valid script", () => {
  expect(() =>
    parse(timeline, { ecmaVersion: "latest", sourceType: "script" }),
  ).not.toThrow();
});

test("a board carries the timeline script before </body>", () => {
  const page = withEditor("<html><body><p>x</p></body></html>");
  const at = page.indexOf('kind: "timeline"');
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(page.indexOf("</body>"));
});

test("pausing after the loop point resumes there on play, not at 0", () => {
  let clock = 0;
  const animation = {
    currentTime: 2800,
    effect: {
      getComputedTiming: () => ({
        delay: 0,
        duration: 2000,
        iterations: Infinity,
      }),
    },
    play: () => {},
    pause: () => {},
  };
  type BoardMessage = { kind?: string; t?: number; playing?: boolean };
  const sent: BoardMessage[] = [];
  const parent = { postMessage: (message: BoardMessage) => sent.push(message) };
  type Listener = (event: { source?: unknown; data?: unknown }) => void;
  const listeners = new Map<string, Listener[]>();
  const addEventListener = (type: string, listener: Listener) => {
    const list = listeners.get(type) ?? [];
    list.push(listener);
    listeners.set(type, list);
  };
  let frameId = 0;

  runInNewContext(timeline, {
    document: { readyState: "loading", getAnimations: () => [animation] },
    parent,
    performance: { now: () => clock },
    addEventListener,
    requestAnimationFrame: () => {
      frameId += 1;
      return frameId;
    },
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    location: { pathname: "/" },
  });

  clock = 2800;
  const post = (data: Record<string, unknown>) => {
    for (const listener of listeners.get("message") ?? []) {
      listener({ source: parent, data });
    }
  };
  post({ felis: "design", kind: "pause" });
  post({ felis: "design", kind: "play", loop: true });

  const times = sent.filter((message) => message.kind === "time");
  expect(times).toHaveLength(2);
  expect(times[1]).toMatchObject({ t: 800, playing: true });
  expect(animation.currentTime).toBe(800);
});
