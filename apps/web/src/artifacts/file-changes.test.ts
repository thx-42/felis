// The code tab says what each file gained and lost since the version before.
import { expect, test } from "vitest";
import { changedFiles, countLines } from "./file-changes.ts";

test("lines that came and went are counted like a diff", () => {
  expect(countLines("a\nb\nc", "a\nb\nc")).toEqual({ added: 0, removed: 0 });
  expect(countLines("a\nb\nc", "a\nB\nc\nd")).toEqual({ added: 2, removed: 1 });
  expect(countLines("a\nb\nc\nd", "a\nd")).toEqual({ added: 0, removed: 2 });
  expect(countLines("a\nc", "a\nb1\nb2\nc")).toEqual({ added: 2, removed: 0 });
});

test("a file is new, changed, gone or the same", () => {
  const before = [
    { path: "index.html", content: "<h1>A</h1>" },
    { path: "old.css", content: "a\nb" },
    { path: "same.js", content: "1" },
  ];
  const after = [
    { path: "app.js", content: "x\ny\nz" },
    { path: "index.html", content: "<h1>B</h1>" },
    { path: "same.js", content: "1" },
  ];
  expect(
    changedFiles(after, before).map(({ path, state, added, removed }) => [
      path,
      state,
      added,
      removed,
    ]),
  ).toEqual([
    ["app.js", "new", 3, 0],
    ["index.html", "changed", 1, 1],
    ["same.js", "same", 0, 0],
    ["old.css", "gone", 0, 2],
  ]);
});

test("nothing is marked at the first version", () => {
  const [only] = changedFiles(
    [{ path: "index.html", content: "a" }],
    undefined,
  );
  expect(only?.state).toBe("same");
});
