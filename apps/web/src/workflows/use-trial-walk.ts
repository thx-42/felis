import type { WorkflowTrial, WorkflowTrialStep } from "@felis/shared";
import { useEffect, useMemo, useState } from "react";
import type { StepState } from "./flow-model.ts";

/** A word lights every beat, as the mockup walks through the sentence. */
const beatMs = 900;

function stateOf(status: WorkflowTrialStep["status"]): StepState {
  switch (status) {
    case "failed":
      return "failed";
    case "skipped":
      return "skipped";
    case "done":
    case "would":
      return "done";
  }
}

/** Reveals a trial's steps one after the other, with the words lit so far. */
export function useTrialWalk() {
  const [result, setResult] = useState<WorkflowTrial>();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (result === undefined) return;
    const last = result.steps.length - 1;
    if (index >= last) return;
    const timer = setTimeout(
      () => setIndex((current) => Math.min(last, current + 1)),
      beatMs,
    );
    return () => clearTimeout(timer);
  }, [result, index]);
  const start = (next: WorkflowTrial) => {
    setResult(next);
    setIndex(0);
  };
  const clear = () => setResult(undefined);
  const step =
    result === undefined
      ? undefined
      : result.steps[Math.min(index, result.steps.length - 1)];
  const states = useMemo(() => {
    if (result === undefined) return undefined;
    const shown: Record<string, StepState> = {};
    for (const one of result.steps.slice(0, index + 1)) {
      shown[one.nodeId] = stateOf(one.status);
    }
    return shown;
  }, [result, index]);
  return { result, step, states, start, clear };
}
