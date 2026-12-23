import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openStream } from "./event-stream.ts";

class FakeEventSource {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  readonly url: string;
  readyState = 1;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeEventSource.opened.push(this);
  }
  close() {
    this.readyState = FakeEventSource.CLOSED;
  }
  /** What a browser does on a 502: it stops there. */
  refuse() {
    this.close();
    this.onerror?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
  FakeEventSource.opened = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a stream refused while the server restarts is asked again, from where it was", () => {
  let cursor = 4;
  const heard: string[] = [];
  const onBack = vi.fn();
  const close = openStream(() => `/events?after=${cursor}`, {
    onMessage: (data) => heard.push(data),
    onBack,
    onRefused: vi.fn(),
  });
  const { opened } = FakeEventSource;
  opened[0]?.onopen?.();
  expect(onBack).not.toHaveBeenCalled();
  cursor = 9;
  opened[0]?.refuse();
  vi.advanceTimersByTime(1_000);
  opened[1]?.refuse();
  vi.advanceTimersByTime(1_000);
  expect(opened).toHaveLength(2);
  vi.advanceTimersByTime(1_000);
  expect(opened[2]?.url).toBe("/events?after=9");
  opened[2]?.onopen?.();
  opened[2]?.onmessage?.({ data: "hello" });
  expect(onBack).toHaveBeenCalledOnce();
  expect(heard).toEqual(["hello"]);
  opened[2]?.refuse();
  close();
  vi.advanceTimersByTime(60_000);
  expect(opened).toHaveLength(3);
});
