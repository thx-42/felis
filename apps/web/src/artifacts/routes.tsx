import { z } from "@felis/shared";
import {
  type AnyRoute,
  createRoute,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { ArtifactsPage } from "./artifacts-page.tsx";
import { MakingPage } from "./making-page.tsx";
import { PublicArtifactPage } from "./public-artifact-page.tsx";

function ArtifactsRoute() {
  const { workspaceId } = useParams({ strict: false });
  if (workspaceId === undefined) return null;
  return <ArtifactsPage workspaceId={workspaceId} />;
}

/** `artifact`: the one shown, when its conversation made several. */
const makingSearchSchema = z.object({
  artifact: z.string().optional().catch(undefined),
  version: z.number().int().positive().optional().catch(undefined),
});

function MakingRoute() {
  const { workspaceId, threadId } = useParams({ strict: false });
  const { artifact, version } = useSearch({ strict: false });
  if (workspaceId === undefined || threadId === undefined) return null;
  return (
    <MakingPage
      key={threadId}
      workspaceId={workspaceId}
      threadId={threadId}
      shown={artifact}
      version={version}
    />
  );
}

function PublicArtifactRoute() {
  const { slug } = useParams({ strict: false });
  if (slug === undefined) return null;
  return <PublicArtifactPage slug={slug} />;
}

/** The artifacts' list, inside the app: a session is required. */
export function artifactsRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/artifacts",
    component: ArtifactsRoute,
  });
}

/** Where an artifact is made, then used and changed (D-241). */
export function makingRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/artifacts/$threadId",
    validateSearch: (search) => makingSearchSchema.parse(search),
    component: MakingRoute,
  });
}

/** `/a/<slug>`: outside the app, since a public artifact needs no account. */
export function publicArtifactRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/a/$slug",
    component: PublicArtifactRoute,
  });
}
