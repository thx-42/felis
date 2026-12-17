import {
  type DevtoolsLive,
  devtoolsLiveSchema,
  type LiveRun,
} from "@felis/shared";
import { useEffect, useRef, useState } from "react";
import { speedSample } from "./live-model.ts";

const sampleLimit = 30;
const sampleIntervalMs = 1000;

/** GET /api/devtools/live: every run the administrator may see, pushed as a full snapshot. */
export function useLive(): { live: DevtoolsLive | undefined; failed: boolean } {
  const [live, setLive] = useState<DevtoolsLive | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const source = new EventSource("/api/devtools/live");
    source.onopen = () => setFailed(false);
    source.onerror = () => setFailed(true);
    source.onmessage = (message) => {
      let payload: unknown;
      try {
        payload = JSON.parse(message.data);
      } catch {
        setFailed(true);
        return;
      }
      const parsed = devtoolsLiveSchema.safeParse(payload);
      if (!parsed.success) {
        setFailed(true);
        return;
      }
      setLive(parsed.data);
      setFailed(false);
    };
    return () => source.close();
  }, []);
  return { live, failed };
}

/** Tokens per second sampled once a second, for the last thirty seconds of the current step. */
export function useSpeed(run: LiveRun | undefined): number[] {
  const [samples, setSamples] = useState<number[]>([]);
  const latest = useRef(run);
  latest.current = run;
  const key = run === undefined ? "" : `${run.runId}:${run.step}`;
  useEffect(() => {
    setSamples([]);
    const first = latest.current;
    if (key === "" || first === undefined) return;
    let previous = { at: Date.now(), tokens: first.outputTokens };
    const timer = setInterval(() => {
      const current = latest.current;
      if (current === undefined) return;
      const at = Date.now();
      const next = { at, tokens: current.outputTokens };
      const rate = speedSample(previous, next);
      previous = next;
      setSamples((old) => [...old, rate].slice(-sampleLimit));
    }, sampleIntervalMs);
    return () => clearInterval(timer);
  }, [key]);
  return samples;
}

/** The current time, refreshed once a second for clocks and durations. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
