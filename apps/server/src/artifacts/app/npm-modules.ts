import type { Loader, OnLoadResult, OnResolveResult } from "esbuild";
import { z } from "zod";

/** Where npm packages come from, as modules ready to bundle (D-234). */
const host = "esm.sh";
const limits = { modules: 1500, bytes: 25_000_000, timeoutMs: 20_000 };

/** Always there, so that a simple app needs no package.json. */
const defaults: Record<string, string> = {
  react: "19.3.1",
  "react-dom": "19.3.1",
};

const manifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()).default({}),
});
const exactVersion = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const packageName = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;

/** The packages an app declares, each at an exact version. */
export function dependenciesOf(manifest: string | undefined): {
  versions: Record<string, string>;
  wrong: string[];
} {
  if (manifest === undefined) return { versions: defaults, wrong: [] };
  let data: unknown;
  try {
    data = JSON.parse(manifest);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { versions: defaults, wrong: [detail] };
  }
  const parsed = manifestSchema.safeParse(data);
  if (!parsed.success) {
    return { versions: defaults, wrong: [z.prettifyError(parsed.error)] };
  }
  const entries = Object.entries(parsed.data.dependencies);
  const wrong = entries
    .filter(
      ([name, version]) =>
        !packageName.test(name) || !exactVersion.test(version),
    )
    .map(([name, version]) => `${name}@${version}`);
  return { versions: { ...defaults, ...parsed.data.dependencies }, wrong };
}

const failed = (text: string): { errors: { text: string }[] } => ({
  errors: [{ text }],
});

/** The address of a package's module; React stays one and the same for all. */
export function resolvePackage(
  specifier: string,
  versions: Record<string, string>,
): OnResolveResult {
  const [, name = "", inside = ""] =
    /^(@[^/]+\/[^/]+|[^/]+)(\/.*)?$/.exec(specifier) ?? [];
  const version = Object.hasOwn(versions, name) ? versions[name] : undefined;
  if (version === undefined) {
    return failed(
      `"${name}" is not in package.json: add it to "dependencies" with an exact version`,
    );
  }
  const shared = ["react", "react-dom"].filter((each) => each !== name);
  const external = name === "react" ? "" : `&external=${shared.join(",")}`;
  return {
    path: `https://${host}/${name}@${version}${inside}?target=es2022${external}`,
    namespace: "npm",
  };
}

/** What a module already from npm imports: its own neighbours, or React. */
export function resolveInside(
  specifier: string,
  importer: string,
  versions: Record<string, string>,
): OnResolveResult {
  if (/^(data:|#)/.test(specifier)) return { path: specifier, external: true };
  if (!/^(https?:|\.{0,2}\/)/.test(specifier)) {
    return resolvePackage(specifier, versions);
  }
  const address = new URL(specifier, importer);
  return address.host === host && address.protocol === "https:"
    ? { path: address.href, namespace: "npm" }
    : failed(`${address.href} is outside ${host}`);
}

type Module = { contents: Uint8Array; loader: Loader };

/** Modules at exact versions never change: the latest used stay at hand. */
const kept = new Map<string, Module>();
const keptMax = 3000;

function loaderOf(type: string): Loader {
  if (type.includes("text/css")) return "css";
  if (type.includes("json")) return "json";
  return /^(image|font|audio)\//.test(type) ? "dataurl" : "js";
}

/** Loads the modules of one build, within its limits. */
export function moduleLoader(fetcher: typeof fetch = fetch) {
  let modules = 0;
  let bytes = 0;
  return async (address: string): Promise<OnLoadResult> => {
    modules += 1;
    if (modules > limits.modules) return failed("too many npm modules");
    let module = kept.get(address);
    if (module === undefined) {
      const response = await fetcher(address, {
        headers: { "user-agent": "felis" },
        signal: AbortSignal.timeout(limits.timeoutMs),
      });
      if (!response.ok) {
        return failed(`npm: ${response.status} for ${address}`);
      }
      if (response.url !== "" && new URL(response.url).host !== host) {
        return failed(`npm: ${address} leads outside ${host}`);
      }
      const contents = new Uint8Array(await response.arrayBuffer());
      const loader = loaderOf(response.headers.get("content-type") ?? "");
      module = { contents, loader };
      if (kept.size >= keptMax) kept.clear();
      kept.set(address, module);
    }
    bytes += module.contents.byteLength;
    return bytes > limits.bytes ? failed("npm packages too large") : module;
  };
}
