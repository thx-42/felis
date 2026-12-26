import { artifactPathSchema, artifactTypes } from "@felis/shared";
import type { HttpBindings } from "@hono/node-server";
import { Hono } from "hono";
import { reachOf, readsAsMember } from "../artifacts/access.ts";
import { buildOf } from "../artifacts/app/app-builds.ts";
import {
  appEntry,
  builtScript,
  builtStyle,
  compiledPage,
  isServerFile,
} from "../artifacts/app/app-source.ts";
import { getArtifact, readFile } from "../artifacts/artifact-store.ts";
import { markElements } from "../artifacts/design-dom.ts";
import { withEditor } from "../artifacts/editor-script.ts";
import { filesPolicy, withBridge } from "../artifacts/page.ts";
import { publicCanvas } from "../artifacts/public-canvas.ts";
import { type FileGrant, verifyFiles } from "../artifacts/token.ts";
import type { Database } from "../db/database.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { pageOrigin } from "../relay/tunnel.ts";

export const filesRoot = "/artifact-files";

function decoded(path: string): string | undefined {
  try {
    return decodeURIComponent(path);
  } catch {
    // A malformed escape names no file: the caller answers 404.
    return undefined;
  }
}

/** The address of a version's files, for the token that grants them. */
export function filesPrefix(origin: string, token: string): string {
  return `${origin}${filesRoot}/${token}/`;
}

/**
 * A file of a version, as a browser may have it: a compiled app's page,
 * script and style; never its sources nor its server (D-234, D-235).
 */
async function served(
  db: Database,
  grant: FileGrant,
  path: string,
): Promise<string | undefined> {
  const { artifactId, version } = grant;
  const found = getArtifact(db, artifactId);
  if (!found || found.kind === "design") {
    return readFile(db, artifactId, version, path);
  }
  if (isServerFile(path)) return undefined;
  if (readFile(db, artifactId, version, appEntry) === undefined) {
    return readFile(db, artifactId, version, path);
  }
  if (path === "index.html") {
    return compiledPage(found.title, workspaceLocale(db, found.workspaceId));
  }
  if (path === builtScript || path === builtStyle) {
    const build = await buildOf(db, artifactId, version);
    return (path === builtScript ? build?.script : build?.style) ?? undefined;
  }
  return path.startsWith("src/")
    ? undefined
    : readFile(db, artifactId, version, path);
}

/**
 * An artifact's files, for whoever holds a token (D-120). No session: the
 * frame is an opaque origin, and the token was handed out after the check.
 */
export function artifactFileRoutes(db: Database, key: Buffer, own: string) {
  const routes = new Hono<{ Bindings: Partial<HttpBindings> }>();
  return routes.get(`${filesRoot}/:token/*`, async (context) => {
    const origin = pageOrigin(context.env?.incoming, own);
    const token = context.req.param("token");
    const grant = verifyFiles(key, token);
    const rest = context.req.path.slice(filesRoot.length + token.length + 2);
    const path = artifactPathSchema.safeParse(
      rest === "" ? "index.html" : decoded(rest),
    );
    const found = grant ? getArtifact(db, grant.artifactId) : undefined;
    // Taking the public link back, moving an artifact out of reach, or
    // removing a member cuts the addresses they were handed.
    const allowed =
      grant !== undefined &&
      found !== undefined &&
      ("public" in grant
        ? found.visibility === "public"
        : readsAsMember(reachOf(db, found, grant.userId)));
    if (!grant || !found || !allowed || !path.success) {
      return context.text("", 404);
    }
    const content = await served(db, grant, path.data);
    if (content === undefined) return context.text("", 404);
    const extension = path.data.split(".").pop() ?? "";
    const html = extension === "html";
    // A design's boards can be picked apart in the editor (D-126).
    const design = found.kind === "design";
    const page = html && design ? withEditor(markElements(content)) : content;
    const hidden = design && "public" in grant && path.data === "canvas.json";
    const body = hidden ? publicCanvas(content.toString()) : page;
    return context.body(html ? withBridge(page, token, origin) : body, 200, {
      "content-type": artifactTypes[extension] ?? "text/plain; charset=utf-8",
      "content-security-policy": filesPolicy(
        filesPrefix(origin, token),
        design,
      ),
      "x-frame-options": "SAMEORIGIN",
      "referrer-policy": "no-referrer",
      // The page runs in an opaque origin: its own scripts, styles and data
      // are cross-origin requests to it. The token alone grants them.
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "*",
      "cache-control": "private, max-age=3600",
    });
  });
}
