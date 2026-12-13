import type { Run } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { useRunMood } from "./run-mood.ts";

type Doing = Pick<Run, "status" | "doing"> | undefined;

function Probe({ run }: { run: Doing }) {
  return <>{useRunMood(run) ?? "own"}</>;
}

const moodOf = (run: Doing) => renderToStaticMarkup(<Probe run={run} />);

test("the cat follows what its run is doing", () => {
  expect(moodOf({ status: "running", doing: null })).toBe("focused");
  expect(moodOf({ status: "running", doing: "bash" })).toBe("focused");
  expect(moodOf({ status: "running", doing: "writing" })).toBe("own");
  expect(moodOf({ status: "waiting", doing: null })).toBe("surprised");
  expect(moodOf({ status: "error", doing: null })).toBe("sad");
  expect(moodOf({ status: "done", doing: null })).toBe("own");
  expect(moodOf(undefined)).toBe("own");
});
