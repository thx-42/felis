import type { DesignToken, Tweak } from "@felis/shared";
import postcss, {
  type ChildNode,
  type Comment,
  type Declaration,
  type Rule,
} from "postcss";
import { AppError } from "../errors.ts";

const tokenPattern = /@token\s+(color|length|font|number)\s+"([^"]*)"/;
const forbidden = /[\r\n;{}<>]/;

function refusedValue(): never {
  throw new AppError("ARTIFACT_BAD_VALUE", "artifacts:errors.badValue");
}

/** A value that stays one declaration of `:root`. */
function checkedValue(value: string): string {
  const clean = value.trim();
  if (forbidden.test(clean)) refusedValue();
  return clean;
}

function isRoot(rule: Rule): boolean {
  return rule.selector.trim() === ":root";
}

function tokenComment(
  nodes: readonly ChildNode[],
  index: number,
  declaration: Declaration,
): Comment | undefined {
  const before = nodes[index - 1];
  const after = nodes[index + 1];
  const lineOf = (node: ChildNode | undefined, edge: "start" | "end") =>
    node?.source?.[edge]?.line;
  // On the same line, after the value: this declaration's own.
  if (
    after?.type === "comment" &&
    lineOf(after, "start") === lineOf(declaration, "end")
  ) {
    return after;
  }
  // On the line above, unless it trails the declaration before it.
  const above = lineOf(before, "end");
  const start = lineOf(declaration, "start");
  const trails = lineOf(nodes[index - 2], "end") === lineOf(before, "start");
  if (
    before?.type === "comment" &&
    above !== undefined &&
    start !== undefined &&
    above < start &&
    !trails
  ) {
    return before;
  }
  return undefined;
}

/** Variables of :root that carry a `/* @token <type> "<Label>" *\/` comment, in order. */
export function readTokens(css: string): DesignToken[] {
  const tokens: DesignToken[] = [];
  postcss.parse(css).walkRules((rule) => {
    if (!isRoot(rule)) return;
    rule.nodes.forEach((node, index) => {
      if (node.type !== "decl") return;
      const comment = tokenComment(rule.nodes, index, node);
      const match = comment ? tokenPattern.exec(comment.text) : null;
      if (!match) return;
      const type = match[1];
      const label = match[2];
      if (type === undefined || label === undefined) return;
      tokens.push({
        name: node.prop,
        label,
        type: type as DesignToken["type"],
        value: node.value.trim(),
      });
    });
  });
  return tokens;
}

/** The sheet with one variable of :root set to a new value; comments and the rest kept. */
export function setToken(css: string, name: string, value: string): string {
  const clean = checkedValue(value);
  const root = postcss.parse(css);
  let found: Declaration | undefined;
  root.walkDecls((declaration) => {
    if (found) return;
    if (declaration.parent?.type === "rule" && isRoot(declaration.parent)) {
      if (declaration.prop === name) found = declaration;
    }
  });
  if (!found) {
    throw new AppError("ARTIFACT_NO_TOKEN", "artifacts:errors.noToken", {
      params: { name },
    });
  }
  found.value = clean;
  return root.toString();
}

const hexValue = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const colorFn = /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/i;

/** What kind of token a new variable is, read from its value. */
function kindOf(value: string): DesignToken["type"] {
  if (hexValue.test(value) || colorFn.test(value)) return "color";
  if (/^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|v[hw]|s|ms)$/.test(value)) {
    return "length";
  }
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) return "number";
  return "font";
}

/** Adds a declaration and its `@token` comment to `:root`, on their own lines. */
function appendToken(holder: Rule, name: string, value: string): void {
  const comment = postcss.comment({
    text: `@token ${kindOf(value)} "${name}"`,
  });
  comment.raws.before = "\n  ";
  const declaration = postcss.decl({ prop: name, value });
  declaration.raws.before = "\n  ";
  holder.append(comment, declaration);
}

/**
 * The sheet with one variable of :root set, or added to :root when no
 * declaration of that name exists yet.
 */
export function putToken(css: string, name: string, value: string): string {
  const clean = checkedValue(value);
  const root = postcss.parse(css);
  let found: Declaration | undefined;
  let holder: Rule | undefined;
  root.walkRules((rule) => {
    if (!isRoot(rule)) return;
    holder ??= rule;
  });
  root.walkDecls((declaration) => {
    if (found) return;
    if (declaration.parent?.type === "rule" && isRoot(declaration.parent)) {
      if (declaration.prop === name) found = declaration;
    }
  });
  if (found) {
    found.value = clean;
    return root.toString();
  }
  if (holder) {
    appendToken(holder, name, clean);
    return root.toString();
  }
  const rule = postcss.rule({ selector: ":root" });
  appendToken(rule, name, clean);
  root.append(rule);
  return root.toString();
}

/** The current value of each tweak's variable in :root (missing: ""). */
export function tweakValues(
  css: string,
  tweaks: Tweak[],
): Record<string, string> {
  const current = new Map<string, string>();
  postcss.parse(css).walkDecls((declaration) => {
    if (declaration.parent?.type === "rule" && isRoot(declaration.parent)) {
      current.set(declaration.prop, declaration.value.trim());
    }
  });
  return Object.fromEntries(
    tweaks.map((tweak) => [tweak.var, current.get(tweak.var) ?? ""]),
  );
}
