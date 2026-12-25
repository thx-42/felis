import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { scriptWithValues } from "./script-values.ts";

const hostile = `'; echo "owned" #$(echo owned)\`echo owned\``;

/** What bash prints for a script given one value. */
const printed = (script: string, value: string) =>
  execFileSync(
    "bash",
    ["-c", scriptWithValues(script, new Map([["mail", { text: value }]]))],
    { encoding: "utf8" },
  );

test.each([
  ["double quotes", `printf %s "{{ mail.text }}"`],
  ["single quotes", `printf %s '{{ mail.text }}'`],
  ["quotes in a command", `printf %s "$(printf %s '{{ mail.text }}')"`],
  ["after a comment", `# don't\nprintf %s '{{ mail.text }}'`],
  ["a here-document", `cat <<END | tr -d '\\n'\n{{ mail.text }}\nEND`],
])("a value stays text in %s", (_, script) => {
  expect(printed(script, hostile)).toBe(hostile);
});

test("a bare value gives words, never commands", () => {
  expect(printed("for w in {{ mail.text }}; do echo $w; done", "a b")).toBe(
    "a\nb\n",
  );
  expect(printed("echo {{ mail.text }}", "a; echo owned")).toBe(
    "a; echo owned\n",
  );
});

test("a field nobody left is empty", () => {
  expect(printed(`printf '[%s]' "{{ gone.text }}"`, "")).toBe("[]");
});
