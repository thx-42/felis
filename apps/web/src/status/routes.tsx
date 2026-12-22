import {
  type AnyRoute,
  createRoute,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { z } from "zod";
import { StatusPage } from "../lazy-pages.ts";

const statusSearchSchema = z.object({
  open: z.string().optional().catch(undefined),
});

function StatusRoute() {
  const { workspaceId } = useParams({ strict: false });
  const { open } = useSearch({ strict: false });
  if (workspaceId === undefined) return null;
  return <StatusPage workspaceId={workspaceId} openId={open} />;
}

/** `/w/<workspace>/status`: the instance and workspace health, in plain words. */
export function statusRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/status",
    validateSearch: (search) => statusSearchSchema.parse(search),
    component: StatusRoute,
  });
}
