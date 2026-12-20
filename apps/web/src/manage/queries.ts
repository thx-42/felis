import {
  type AddPerson,
  addPersonSchema,
  type CreateRole,
  createRoleSchema,
  personCodeSchema,
  type RoleBook,
  roleBookSchema,
  type SidebarMember,
  type UpdateRole,
  updateRoleSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";

const rolesKey = (workspaceId: string) => ["roles", workspaceId];
const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/roles`;
const peopleBase = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/people`;

/** A person without an account joins the workspace, with a code to send the agent. */
export function useAddPerson(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (person: AddPerson) =>
      api(peopleBase(workspaceId), personCodeSchema, {
        method: "POST",
        body: addPersonSchema.parse(person),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sidebar", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: rolesKey(workspaceId) }),
      ]);
    },
  });
}

/** A fresh code for someone still without an account: the last one stops working. */
export function useNewPersonCode(workspaceId: string) {
  return useMutation({
    mutationFn: (memberId: string) =>
      api(
        `${peopleBase(workspaceId)}/${encodeURIComponent(memberId)}/code`,
        personCodeSchema,
        { method: "POST" },
      ),
  });
}

export function useRoleBook(workspaceId: string | undefined) {
  return useQuery({
    queryKey: rolesKey(workspaceId ?? ""),
    queryFn: () => api(base(workspaceId ?? ""), roleBookSchema),
    enabled: workspaceId !== undefined && workspaceId !== "",
    // Agents give roles too, and come and go without any click.
    refetchInterval: 10_000,
  });
}

export type RoleChange =
  | { kind: "create"; role: CreateRole }
  | { kind: "update"; roleId: string; role: UpdateRole }
  | { kind: "move"; roleId: string; beforeId: string | null }
  | { kind: "delete"; roleId: string }
  | { kind: "give" | "take"; roleId: string; memberId: string };

function request(workspaceId: string, change: RoleChange): Promise<RoleBook> {
  const root = base(workspaceId);
  const send = (path: string, method: string, body?: unknown) =>
    api(`${root}${path}`, roleBookSchema, { method, body });
  if (change.kind === "create") {
    return send("", "POST", createRoleSchema.parse(change.role));
  }
  const at = `/${encodeURIComponent(change.roleId)}`;
  switch (change.kind) {
    case "update":
      return send(at, "PATCH", updateRoleSchema.parse(change.role));
    case "move":
      return send(`${at}/move`, "POST", { beforeId: change.beforeId });
    case "delete":
      return send(at, "DELETE");
    default: {
      const member = `${at}/members/${encodeURIComponent(change.memberId)}`;
      return send(member, change.kind === "give" ? "PUT" : "DELETE");
    }
  }
}

/** Any change to the roles; the server answers with all of them. */
export function useChangeRoles(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: RoleChange) => request(workspaceId, change),
    onSuccess: async (book) => {
      queryClient.setQueryData(rolesKey(workspaceId), book);
      // A team is a frame of the chart, and a role opens rooms.
      await Promise.all(
        ["org", "sidebar"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key, workspaceId] }),
        ),
      );
    },
  });
}

/** The roles, who is there under their names, and which member one is. */
export type People = {
  book: RoleBook;
  members: SidebarMember[];
  /** One's own member id. */
  self: string;
  nameOf: (id: string | null) => string;
};

export function usePeople(workspaceId: string | undefined): People | undefined {
  const book = useRoleBook(workspaceId).data;
  const sidebar = useSidebar(workspaceId).data;
  const handle = useMe().data?.user.handle;
  if (!book || !sidebar || handle === undefined) return undefined;
  const members = stillHere(sidebar.members);
  const self = members.find((m) => m.kind === "human" && m.handle === handle);
  if (!self) return undefined;
  return {
    book,
    members,
    self: self.id,
    nameOf: (id) => members.find((m) => m.id === id)?.displayName ?? "",
  };
}
