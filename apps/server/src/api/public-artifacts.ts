import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { z } from "zod";
import { reachOf, readsAsMember } from "../artifacts/access.ts";
import { askBodySchema, askForArtifact } from "../artifacts/artifact-ask.ts";
import { runStorage, storageCallSchema } from "../artifacts/artifact-data.ts";
import { getArtifactBySlug } from "../artifacts/artifact-store.ts";
import type { Auth } from "../auth/auth.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { callArtifact, callBodySchema } from "./artifact-calls.ts";
import { contentUrl } from "./artifacts.ts";
import { jsonBody } from "./validate.ts";

const storageBodySchema = z.intersection(
  z.object({ scope: z.enum(["me", "shared"]) }),
  storageCallSchema,
);

/** Anyone reaches these routes: nothing larger is read, let alone parsed. */
const callLimit = bodyLimit({
  maxSize: 2 * 1024 * 1024,
  onError: () => {
    throw new AppError(
      "ARTIFACT_CALL_TOO_LARGE",
      "artifacts:errors.callTooLarge",
    );
  },
});

/** The signed-in user, if any: a public page opens without an account. */
export async function viewerOf(
  auth: Auth,
  headers: Headers,
): Promise<string | undefined> {
  const session = await auth.api.getSession({ headers });
  return session?.user.id;
}

type PublicDeps = {
  db: Database;
  auth: Auth;
  key: Buffer;
  origin: string;
  dataDir: string;
  /** Whose models answer `felis.ask`. */
  models: ToollessDeps;
};

/**
 * The artifact a page's call is about, who asks, and how far they reach;
 * any refusal says only that it cannot be found.
 */
async function reached(deps: PublicDeps, slug: string, headers: Headers) {
  const found = getArtifactBySlug(deps.db, slug);
  const userId = await viewerOf(deps.auth, headers);
  const reach = found ? reachOf(deps.db, found, userId) : "none";
  if (!found || reach === "none") {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return { found, userId, reach };
}

/** A page's calls through its bridge: storage (D-122), server (D-235), AI (D-124). */
function bridgeRoutes(deps: PublicDeps) {
  return new Hono()
    .post("/storage", jsonBody(storageBodySchema), async (context) => {
      const { found, userId, reach } = await reached(
        deps,
        context.req.param("slug") ?? "",
        context.req.raw.headers,
      );
      const { scope, ...call } = context.req.valid("json");
      const writes =
        call.method === "storage.set" || call.method === "storage.delete";
      // A visitor keeps their own data in their browser; shared data is the members'.
      if (
        scope === "me" ? userId === undefined : writes && reach !== "manage"
      ) {
        throw new AppError("UNAUTHENTICATED", "artifacts:errors.signInToSave");
      }
      const owner = scope === "me" ? (userId ?? "") : "shared";
      const value = runStorage(deps.db, { artifactId: found.id, owner }, call);
      return context.json({ value });
    })
    .post("/call", jsonBody(callBodySchema), async (context) => {
      const { found, userId } = await reached(
        deps,
        context.req.param("slug") ?? "",
        context.req.raw.headers,
      );
      const call = context.req.valid("json");
      return context.json(await callArtifact(deps, found, userId, call));
    })
    .post("/ask", jsonBody(askBodySchema), async (context) => {
      const { found, userId, reach } = await reached(
        deps,
        context.req.param("slug") ?? "",
        context.req.raw.headers,
      );
      // It spends the agent's credits: members only, never a visitor.
      if (reach !== "manage") {
        throw userId === undefined
          ? new AppError("UNAUTHENTICATED", "artifacts:errors.signInToAsk")
          : new AppError("FORBIDDEN", "artifacts:errors.askMembersOnly");
      }
      const { prompt } = context.req.valid("json");
      const signal = context.req.raw.signal;
      const text = await askForArtifact(
        deps.models,
        found,
        prompt,
        signal,
        userId,
      );
      return context.json({ text });
    });
}

/**
 * What `/a/<slug>` shows (D-120): anyone reaches a public artifact, members
 * the others. A members-only one asks an anonymous visitor to sign in; any
 * other refusal says only that it cannot be found.
 */
export function publicArtifactRoutes(deps: PublicDeps) {
  const { db, auth, key } = deps;
  return new Hono()
    .use("/api/public/artifacts/*", csrf({ origin: deps.origin }))
    .use("/api/public/artifacts/*", callLimit)
    .route("/api/public/artifacts/:slug", bridgeRoutes(deps))
    .get("/api/public/artifacts/:slug", async (context) => {
      const found = getArtifactBySlug(db, context.req.param("slug"));
      const userId = await viewerOf(auth, context.req.raw.headers);
      const reach = found ? reachOf(db, found, userId) : "none";
      if (!found || reach === "none") {
        if (
          userId === undefined &&
          (found?.visibility === "workspace" || found?.visibility === "room")
        ) {
          throw new AppError(
            "UNAUTHENTICATED",
            "common:errors.unauthenticated",
          );
        }
        throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
      }
      return context.json({
        artifact: {
          id: found.id,
          slug: found.slug,
          kind: found.kind,
          title: found.title,
          version: found.version,
          visibility: found.visibility,
        },
        signedIn: userId !== undefined,
        // Only a member learns where it was made, to open it in felis.
        place: readsAsMember(reach)
          ? { workspaceId: found.workspaceId, threadId: found.threadId }
          : null,
        // A visitor without rights keeps access only while it stays public.
        contentUrl: contentUrl(
          key,
          found,
          readsAsMember(reach) && userId !== undefined
            ? { userId }
            : { public: true },
        ),
      });
    });
}
