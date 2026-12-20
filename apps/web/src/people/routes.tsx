import { type AnyRoute, createRoute, useParams } from "@tanstack/react-router";
import { PeoplePage } from "../lazy-pages.ts";
import { peopleSearchSchema } from "./search.ts";

function PeopleRoute() {
  const { workspaceId } = useParams({ strict: false });
  return workspaceId === undefined ? null : (
    <PeoplePage workspaceId={workspaceId} />
  );
}

/** `/w/…/people`: the cards by circle, or the one named in the search. */
export function peopleRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/w/$workspaceId/people",
    validateSearch: (search) => peopleSearchSchema.parse(search),
    component: PeopleRoute,
  });
}
