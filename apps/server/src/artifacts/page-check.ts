import { posix } from "node:path";
import type { ArtifactFile, Locale } from "@felis/shared";
import { Parser } from "htmlparser2";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { appEntry } from "./app/app-source.ts";
import {
  cdnHosts,
  checkScript,
  fontHosts,
  type Problem,
} from "./script-check.ts";

/** Enough to fix a page in one go, without drowning the model. */
const shown = 20;

/** A version refused for what its pages would do in a browser (D-125). */
export class PageProblems extends AppError {
  readonly problems: Problem[];

  constructor(problems: Problem[]) {
    super("ARTIFACT_PAGE_PROBLEMS", "artifacts:errors.pageProblems", {
      params: { count: problems.length },
    });
    this.problems = problems.slice(0, shown);
  }

  override messageIn(locale: Locale): string {
    const lines = this.problems.map(
      (problem) => `- ${translate(locale, problem.key, problem.params)}`,
    );
    return [super.messageIn(locale), ...lines].join("\n");
  }
}

type Reference = { address: string; tag: string; module: boolean };
type Html = {
  references: Reference[];
  inline: { code: string; module: boolean }[];
  styles: string[];
  mapped: string[];
  /** Elements or text in the body, besides scripts. */
  shows: boolean;
};

const runs = (type: string | undefined) =>
  type === undefined || type === "" || /javascript|module/i.test(type);

function mappedOf(json: string): string[] {
  try {
    const map = JSON.parse(json) as { imports?: Record<string, unknown> };
    return Object.keys(map.imports ?? {});
  } catch {
    // A broken import map maps nothing: the bare imports will say so.
    return [];
  }
}

function readHtml(content: string): Html {
  const html: Html = {
    references: [],
    inline: [],
    styles: [],
    mapped: [],
    shows: false,
  };
  let inBody = false;
  let open: { tag: string; type: string | undefined } | undefined;
  let text = "";
  const parser = new Parser(
    {
      onopentag(tag, attrs) {
        if (tag === "body") inBody = true;
        else if (inBody && tag !== "script") html.shows = true;
        const address = attrs.src ?? (tag === "link" ? attrs.href : undefined);
        const module = attrs.type === "module";
        if (address !== undefined && tag !== "a" && tag !== "iframe") {
          html.references.push({ address, tag, module });
        }
        if (tag === "script" || tag === "style") {
          open = { tag, type: attrs.type };
          text = "";
        }
      },
      ontext(data) {
        if (open) text += data;
        else if (inBody && data.trim() !== "") html.shows = true;
      },
      onclosetag(tag) {
        if (!open || tag !== open.tag) return;
        if (tag === "style") html.styles.push(text);
        else if (open.type === "importmap") html.mapped.push(...mappedOf(text));
        else if (runs(open.type) && text.trim() !== "") {
          html.inline.push({ code: text, module: open.type === "module" });
        }
        open = undefined;
      },
    },
    { decodeEntities: true },
  );
  parser.write(content);
  parser.end();
  return html;
}

/** The inline scripts of a page or a fragment of one, with its import map. */
export function inlineScripts(content: string) {
  const { inline, mapped } = readHtml(content);
  return { inline, mapped };
}

/** An address a page loads: an allowed host, or one of its own files. */
function checkAddress(
  where: string,
  address: string,
  hosts: string[],
  paths: Set<string>,
): Problem | undefined {
  if (/^(#|data:|blob:|mailto:|tel:|javascript:)/.test(address) || !address) {
    return undefined;
  }
  if (/^(https?:)?\/\//.test(address)) {
    const host = new URL(address, "https://x.invalid").host;
    return hosts.includes(host)
      ? undefined
      : { key: "artifacts:check.host", params: { where, address } };
  }
  if (address.startsWith("/")) {
    return { key: "artifacts:check.rootPath", params: { where, address } };
  }
  const path = posix.normalize(
    posix.join(posix.dirname(where), address.split(/[?#]/)[0] ?? ""),
  );
  return paths.has(path)
    ? undefined
    : { key: "artifacts:check.missing", params: { where, address } };
}

/** Hosts in a stylesheet's `@import` and `url()`. */
function checkStyle(where: string, css: string): Problem[] {
  const problems: Problem[] = [];
  for (const match of css.matchAll(
    /url\(\s*['"]?((?:https?:)?\/\/[^'")\s]+)/g,
  )) {
    const address = match[1] ?? "";
    const host = new URL(address, "https://x.invalid").host;
    if (![...cdnHosts, ...fontHosts].includes(host)) {
      problems.push({
        key: "artifacts:check.host",
        params: { where, address },
      });
    }
  }
  return problems;
}

function checkHtml(file: ArtifactFile, files: Map<string, string>) {
  const html = readHtml(file.content);
  const paths = new Set(files.keys());
  const problems: Problem[] = [];
  const modules = new Set<string>();
  for (const reference of html.references) {
    const hosts =
      reference.tag === "link" ? [...cdnHosts, ...fontHosts] : cdnHosts;
    const problem = checkAddress(file.path, reference.address, hosts, paths);
    if (problem) problems.push(problem);
    if (reference.module) {
      modules.add(posix.join(posix.dirname(file.path), reference.address));
    }
  }
  html.inline.forEach((script, index) => {
    problems.push(
      ...checkScript({
        where: `${file.path} <script> ${index + 1}`,
        code: script.code,
        module: script.module,
        mapped: html.mapped,
      }),
    );
  });
  for (const css of html.styles) problems.push(...checkStyle(file.path, css));
  if (file.path === "index.html" && !html.shows) {
    problems.push({ key: "artifacts:check.empty", params: {} });
  }
  return { problems, modules, mapped: html.mapped };
}

/**
 * Reads every page as a browser would before a version is published
 * (D-125): what cannot run is refused, with each reason, for the model to
 * fix before a human ever sees a broken page.
 */
export function checkPages(files: ArtifactFile[]): void {
  const byPath = new Map(files.map((file) => [file.path, file.content]));
  const problems: Problem[] = [];
  const modules = new Set<string>();
  const mapped: string[] = [];
  for (const file of files.filter((each) => each.path.endsWith(".html"))) {
    const found = checkHtml(file, byPath);
    problems.push(...found.problems);
    for (const path of found.modules) modules.add(path);
    mapped.push(...found.mapped);
  }
  const compiled = byPath.has(appEntry);
  for (const file of files) {
    // Compiled, they are checked by the compiler (D-234).
    if (compiled && file.path.startsWith("src/")) continue;
    if (/\.(m?js)$/.test(file.path)) {
      const module =
        file.path.endsWith(".mjs") ||
        modules.has(file.path) ||
        /^\s*(import|export)\s/m.test(file.content);
      const where = file.path;
      problems.push(
        ...checkScript({ where, code: file.content, module, mapped }),
      );
    } else if (file.path.endsWith(".css")) {
      problems.push(...checkStyle(file.path, file.content));
    } else if (file.path.endsWith(".json")) {
      try {
        JSON.parse(file.content);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        problems.push({
          key: "artifacts:check.json",
          params: { where: file.path, detail },
        });
      }
    }
  }
  if (problems.length > 0) throw new PageProblems(problems);
}
