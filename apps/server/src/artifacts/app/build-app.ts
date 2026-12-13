import { posix } from "node:path";
import type { ArtifactFile } from "@felis/shared";
import { build, type Loader, type Message, type Plugin } from "esbuild";
import { type Problem, storageNames } from "../script-check.ts";
import { appEntry, serverEntry } from "./app-source.ts";
import { compileStyle } from "./app-styles.ts";
import {
  dependenciesOf,
  moduleLoader,
  resolveInside,
  resolvePackage,
} from "./npm-modules.ts";

/** What a version's sources become; null where it has none. */
export type AppBuild = {
  script: string | null;
  style: string | null;
  server: string | null;
};
export type Built =
  | { ok: true; build: AppBuild }
  | { ok: false; problems: Problem[] };

const endings = ["", ".tsx", ".ts", ".jsx", ".js", ".css", ".json"];
const loaders: Record<string, Loader> = {
  tsx: "tsx",
  ts: "ts",
  jsx: "jsx",
  js: "js",
  mjs: "js",
  css: "css",
  json: "json",
  svg: "dataurl",
  md: "text",
  txt: "text",
  csv: "text",
  html: "text",
};

/** One of the app's files, as an import names it: `./app`, `@/lib/date`. */
function ownFile(
  specifier: string,
  importer: string,
  files: ReadonlyMap<string, string>,
): string | undefined {
  const path = specifier.startsWith("@/")
    ? posix.join("src", specifier.slice(2))
    : posix.join(posix.dirname(importer), specifier);
  return [
    ...endings.map((ending) => `${path}${ending}`),
    `${path}/index.tsx`,
    `${path}/index.ts`,
  ].find((name) => files.has(name));
}

/**
 * Every import resolved by felis, never by esbuild on the disk: the app's own
 * files, and npm packages at the versions it declares.
 */
function sources(
  files: ReadonlyMap<string, string>,
  versions: Record<string, string>,
  fetcher: typeof fetch | undefined,
): Plugin {
  const load = moduleLoader(fetcher);
  return {
    name: "felis",
    setup(on) {
      on.onResolve({ filter: /.*/ }, ({ path, importer, namespace, kind }) => {
        if (kind === "entry-point") return { path, namespace: "app" };
        if (namespace === "npm") return resolveInside(path, importer, versions);
        // Fonts and pictures a stylesheet names: the page's policy decides.
        if (/^(https?:|data:|#)/.test(path)) return { path, external: true };
        if (!/^(\.{1,2}\/|@\/)/.test(path))
          return resolvePackage(path, versions);
        const own = ownFile(path, importer, files);
        return own === undefined
          ? { errors: [{ text: `"${path}" is not a file of the app` }] }
          : { path: own, namespace: "app" };
      });
      on.onLoad({ filter: /.*/, namespace: "npm" }, ({ path }) => load(path));
      on.onLoad({ filter: /.*/, namespace: "app" }, async ({ path }) => {
        const content = files.get(path) ?? "";
        const loader = loaders[path.split(".").pop() ?? ""] ?? "text";
        return {
          loader,
          contents:
            loader === "css"
              ? await compileStyle(path, content, files)
              : content,
        };
      });
    },
  };
}

function problemOf(message: Message): Problem {
  const { location, text } = message;
  const where = location
    ? `${location.file.replace(/^app:/, "")}:${location.line}`
    : "app";
  return { key: "artifacts:check.build", params: { where, detail: text } };
}

/** What esbuild throws when sources do not compile. */
function messagesOf(error: unknown): Message[] | undefined {
  return error instanceof Error && "errors" in error
    ? (error.errors as Message[])
    : undefined;
}

async function bundle(entry: string, plugin: Plugin) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    outdir: "/out",
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    // Names are kept: an error met in the page stays readable for the agent.
    minifySyntax: true,
    minifyWhitespace: true,
    charset: "utf8",
    legalComments: "none",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [plugin],
    logLevel: "silent",
  });
  const text = (ending: string) =>
    outputFiles.find((file) => file.path.endsWith(ending))?.text ?? "";
  return { script: text(".js"), style: text(".css") };
}

function storageProblems(files: readonly ArtifactFile[]): Problem[] {
  return files.flatMap((file) => {
    const found = /\.(tsx?|jsx?)$/.test(file.path)
      ? storageNames.exec(file.content)
      : null;
    return found
      ? [
          {
            key: "artifacts:check.storage" as const,
            params: { where: file.path, name: found[1] ?? "" },
          },
        ]
      : [];
  });
}

/**
 * Compiles an app's sources (D-234): its page with everything it imports in
 * one script and one stylesheet, and its server apart. No code of the app or
 * of a package runs here.
 */
export async function buildApp(
  list: readonly ArtifactFile[],
  fetcher?: typeof fetch,
): Promise<Built> {
  const files = new Map(list.map((file) => [file.path, file.content]));
  const { versions, wrong } = dependenciesOf(files.get("package.json"));
  const problems: Problem[] = [
    ...wrong.map((detail) => ({
      key: "artifacts:check.dependency" as const,
      params: { detail },
    })),
    ...storageProblems(list),
  ];
  if (files.has(appEntry) && files.has("index.html")) {
    problems.push({ key: "artifacts:check.twoPages", params: {} });
  }
  if (problems.length > 0) return { ok: false, problems };
  const made: AppBuild = { script: null, style: null, server: null };
  for (const entry of [appEntry, serverEntry]) {
    if (!files.has(entry)) continue;
    try {
      const { script, style } = await bundle(
        entry,
        sources(files, versions, fetcher),
      );
      if (entry === serverEntry) made.server = script;
      else Object.assign(made, { script, style });
    } catch (error) {
      const messages = messagesOf(error);
      if (messages === undefined) throw error;
      problems.push(...messages.map(problemOf));
    }
  }
  return problems.length > 0
    ? { ok: false, problems }
    : { ok: true, build: made };
}
