const item = /^\s*[-*+] \[([ xX])\] ?(.*)$/;

/** The `- [ ]` items of a description, in order, and what is written around them. */
export function stepsOf(description: string) {
  const steps: { key: string; text: string; done: boolean }[] = [];
  const rest: string[] = [];
  for (const line of description.split("\n")) {
    const found = item.exec(line);
    if (found)
      steps.push({
        key: `${steps.length}:${found[2]}`,
        text: found[2] ?? "",
        done: found[1] !== " ",
      });
    else rest.push(line);
  }
  return { steps, notes: rest.join("\n").trim() };
}

/** The description with one more step, after the last one when there are some. */
export function withStep(description: string, text: string): string {
  const lines = description.trimEnd().split("\n");
  const last = lines.findLastIndex((line) => item.test(line));
  const step = `- [ ] ${text}`;
  if (last >= 0) lines.splice(last + 1, 0, step);
  else if (description.trim() === "") return step;
  else lines.push("", step);
  return lines.join("\n");
}
