import { type Node, parse } from "acorn";
import type { TextKey, TextParams } from "../i18n/i18n.ts";

/** One thing wrong in a page, said to the model in its language. */
export type Problem = { key: TextKey; params: TextParams };

/** Where a page's scripts may come from, besides its own files (D-120). */
export const cdnHosts = [
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "unpkg.com",
];
/** Fonts: their stylesheet and files. */
export const fontHosts = ["fonts.googleapis.com", "fonts.gstatic.com"];

/** Browser storage throws in an artifact's opaque origin. */
export const storageNames = /\b(localStorage|sessionStorage|indexedDB)\b/;

type Script = {
  /** The file, and `<script> n` for an inline one. */
  where: string;
  code: string;
  module: boolean;
  /** Bare names an import map gives an address. */
  mapped: string[];
};

/** Every node under one, depth first: enough to find calls and imports. */
function* nodes(root: unknown): Generator<Node> {
  if (typeof root !== "object" || root === null) return;
  if (Array.isArray(root)) {
    for (const item of root) yield* nodes(item);
    return;
  }
  const node = root as Node & Record<string, unknown>;
  if (typeof node.type === "string") yield node;
  for (const [key, value] of Object.entries(node)) {
    if (key !== "type" && typeof value === "object") yield* nodes(value);
  }
}

const literal = (node: unknown): string | undefined => {
  const value = (node as { type?: string; value?: unknown } | undefined) ?? {};
  return value.type === "Literal" && typeof value.value === "string"
    ? value.value
    : undefined;
};

const isBare = (specifier: string) =>
  !/^(\.{0,2}\/|https?:|data:|blob:)/.test(specifier);

/** What a module imports: the source of each import and export-from. */
function imported(program: Node): string[] {
  const found: string[] = [];
  for (const node of nodes(program)) {
    const source = (node as { source?: unknown }).source;
    if (
      node.type === "ImportDeclaration" ||
      node.type === "ExportAllDeclaration" ||
      node.type === "ExportNamedDeclaration" ||
      node.type === "ImportExpression"
    ) {
      const name = literal(source);
      if (name !== undefined) found.push(name);
    }
  }
  return found;
}

/** Addresses given to fetch, WebSocket or EventSource as plain text. */
function called(program: Node): string[] {
  const found: string[] = [];
  for (const node of nodes(program)) {
    if (node.type !== "CallExpression" && node.type !== "NewExpression") {
      continue;
    }
    const { callee, arguments: args } = node as unknown as {
      callee: { type: string; name?: string };
      arguments: unknown[];
    };
    const name = callee.type === "Identifier" ? callee.name : undefined;
    if (!["fetch", "WebSocket", "EventSource"].includes(name ?? "")) continue;
    const address = literal(args[0]);
    if (address?.startsWith("http") || address?.startsWith("ws")) {
      found.push(address);
    }
  }
  return found;
}

function hostOf(address: string): string | undefined {
  try {
    return new URL(address).host;
  } catch {
    // Not an absolute address: nothing to check here.
    return undefined;
  }
}

/**
 * A script that cannot run says why before a human sees it: a syntax error,
 * a bare import with no address, a request no page may make, or browser
 * storage that throws in the frame.
 */
export function checkScript(script: Script): Problem[] {
  let program: Node;
  try {
    program = parse(script.code, {
      ecmaVersion: "latest",
      sourceType: script.module ? "module" : "script",
      allowHashBang: true,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return [
      {
        key: "artifacts:check.syntax",
        params: { where: script.where, detail },
      },
    ];
  }
  const problems: Problem[] = [];
  for (const name of imported(program)) {
    const mapped = script.mapped.some((key) =>
      key.endsWith("/") ? name.startsWith(key) : name === key,
    );
    if (isBare(name) && !mapped) {
      problems.push({
        key: "artifacts:check.bareImport",
        params: { where: script.where, name },
      });
    }
  }
  for (const address of called(program)) {
    const host = hostOf(address) ?? "";
    if (!cdnHosts.includes(host)) {
      problems.push({
        key: "artifacts:check.request",
        params: { where: script.where, address },
      });
    }
  }
  const storage = storageNames.exec(script.code);
  if (storage) {
    problems.push({
      key: "artifacts:check.storage",
      params: { where: script.where, name: storage[1] ?? "" },
    });
  }
  return problems;
}
