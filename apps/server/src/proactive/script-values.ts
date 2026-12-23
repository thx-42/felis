import { shellQuote } from "../projects/project-clone.ts";
import { type NodeValues, reference } from "./workflow-graph.ts";

type Place = "bare" | "double" | "single" | "comment";

/** Where each character of a script stands: a value is written differently in quotes. */
function* places(script: string): Generator<Place> {
  // `$(` opens a shell of its own inside double quotes, with its own quotes.
  const outer: { place: Place; depth: number }[] = [];
  let place: Place = "bare";
  let depth = 0;
  let escaped = false;
  for (let at = 0; at < script.length; at += 1) {
    const char = script[at];
    yield place;
    if (escaped) escaped = false;
    else if (place === "single") place = char === "'" ? "bare" : place;
    else if (place === "comment") place = char === "\n" ? "bare" : place;
    else if (char === "\\") escaped = true;
    else if (char === '"') place = place === "double" ? "bare" : "double";
    else if (char === "(" && place === "double" && script[at - 1] === "$") {
      outer.push({ place, depth });
      [place, depth] = ["bare", 0];
    } else if (place === "bare") {
      if (char === "'") place = "single";
      else if (char === "#" && /^$|\s/.test(script[at - 1] ?? "")) {
        place = "comment";
      } else if (char === "(") depth += 1;
      else if (char === ")" && depth > 0) depth -= 1;
      else if (char === ")") {
        const back = outer.pop();
        if (back) ({ place, depth } = back);
      }
    }
  }
}

/**
 * A script with what earlier nodes left. Their text may come from a mail or a
 * page anyone wrote: it is given to the shell as variables, never as code, so
 * a value that looks like a command stays a value.
 */
export function scriptWithValues(script: string, values: NodeValues): string {
  const names = new Map<string, string>();
  const place = [...places(script)];
  const body = script.replace(
    reference,
    (_, node: string, field: string, at: number) => {
      const key = `${node}.${field}`;
      const name = names.get(key) ?? `felis_value_${names.size + 1}`;
      names.set(key, name);
      // Inside single quotes nothing is read: they are closed for the value.
      return place[at] === "single" ? `'"\${${name}}"'` : `\${${name}}`;
    },
  );
  const given = [...names].map(([key, name]) => {
    const [node = "", ...field] = key.split(".");
    return `${name}=${shellQuote(values.get(node)?.[field.join(".")] ?? "")}\n`;
  });
  return given.join("") + body;
}
