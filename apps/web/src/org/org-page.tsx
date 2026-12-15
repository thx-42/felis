import { groupColors, type Org, type SidebarMember } from "@felis/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { AgentPanel, ChangeHistory } from "./agent-panel.tsx";
import { type DropTarget, OrgChart } from "./org-chart.tsx";
import type { Dragged } from "./org-drag.ts";
import { useChangeOrg, useOrg } from "./org-queries.ts";
import { orgForest } from "./org-tree.ts";
import { useAgentChanges, useHierarchies } from "./queries.ts";

const empty: Org = { groups: [], places: [] };

/** What a drop means: a place for an agent, or a new chief for a group (D-131). */
function useDrops(workspaceId: string, org: Org) {
  const change = useChangeOrg(workspaceId);
  const placeOf = (id: string) => org.places.find((p) => p.memberId === id);
  const groupOf = (id: string) => org.groups.find((g) => g.id === id);
  const onDrop = (target: DropTarget, dragged: Dragged) => {
    if (dragged.kind === "agent") {
      if (target.kind === "member" && target.id === dragged.id) return;
      const body =
        target.kind === "member"
          ? { reportsTo: target.id, groupId: null }
          : target.kind === "group"
            ? {
                reportsTo: placeOf(dragged.id)?.reportsTo ?? null,
                groupId: target.id,
              }
            : { reportsTo: null, groupId: null };
      change.mutate({ kind: "place", memberId: dragged.id, body });
      return;
    }
    const boss =
      target.kind === "member"
        ? target.id
        : target.kind === "group"
          ? groupOf(target.id)?.chiefMemberId
          : undefined;
    if (!boss || (target.kind === "group" && target.id === dragged.id)) return;
    if (placeOf(boss)?.groupId === dragged.id) return;
    change.mutate({
      kind: "update",
      groupId: dragged.id,
      body: { reportsTo: boss },
    });
  };
  return { change, onDrop };
}

/** Whom a group's chief answers to, by name. */
function groupBoss(
  org: Org,
  members: readonly SidebarMember[],
  groupId: string,
) {
  const chief = org.groups.find((g) => g.id === groupId)?.chiefMemberId;
  const boss = org.places.find((p) => p.memberId === chief)?.reportsTo;
  return members.find((member) => member.id === boss)?.displayName;
}

/** « + Groupe »: a new group, named and coloured, its settings opened. */
function useAddGroup(
  workspaceId: string,
  org: Org,
  onOpen: (groupId: string | undefined) => void,
) {
  const { t } = useTranslation("rooms");
  const change = useChangeOrg(workspaceId);
  const run = () => {
    const name = freshName(t("org.newGroup"), org);
    const color = groupColors[org.groups.length % groupColors.length] ?? "blue";
    change.mutate(
      { kind: "create", body: { name, color } },
      {
        onSuccess: (next) =>
          onOpen(next.groups.find((g) => g.name === name)?.id),
      },
    );
  };
  return { run, error: change.error };
}

/** A name no group has yet: « Nouveau groupe », then « Nouveau groupe 2 »… */
function freshName(base: string, org: Org) {
  const taken = new Set(org.groups.map((g) => g.name.toLowerCase()));
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

function useZoom() {
  const [scale, setScale] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const by = (step: number) =>
    setScale((value) => Math.min(1.5, Math.max(0.4, value + step)));
  const fit = () => {
    const width = content.current?.scrollWidth ?? 0;
    const room = (frame.current?.clientWidth ?? 0) - 48;
    if (width > 0 && room > 0) setScale(Math.min(1, room / width));
  };
  return { scale, by, fit, frame, content };
}

/** The thin bar: add a group. */
function OrgBar({ onAdd, error }: { onAdd: () => void; error: Error | null }) {
  const { t } = useTranslation("rooms");
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 text-sm">
      <h1 className="sr-only">{t("org.title")}</h1>
      <Button onClick={onAdd}>{t("org.addGroup")}</Button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </header>
  );
}

/** Zoom, in the canvas's corner. */
function ZoomBar({ zoom }: { zoom: ReturnType<typeof useZoom> }) {
  const { t } = useTranslation("rooms");
  return (
    <div className="seg absolute right-5 bottom-5 z-10">
      <button
        type="button"
        aria-label={t("org.zoomOut")}
        onClick={() => zoom.by(-0.1)}
      >
        −
      </button>
      <span className="num t3 inline-flex min-w-12 items-center justify-center text-xs">
        {Math.round(zoom.scale * 100)} %
      </span>
      <button
        type="button"
        aria-label={t("org.zoomIn")}
        onClick={() => zoom.by(0.1)}
      >
        +
      </button>
      <button type="button" onClick={zoom.fit}>
        {t("org.fit")}
      </button>
    </div>
  );
}

/** The org chart: full width, settings over what they change (D-110, D-131). */
export function OrgPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const sidebar = useSidebar(workspaceId);
  const members: readonly SidebarMember[] = stillHere(
    sidebar.data?.members ?? [],
  );
  const org = useOrg(workspaceId).data ?? empty;
  const hierarchies = useHierarchies(
    members.flatMap((member) => (member.agentId ? [member.agentId] : [])),
  );
  const changes = useAgentChanges(workspaceId).data?.changes ?? [];
  const pending = changes.filter(
    (change) => change.kind === "create" && change.status === "pending",
  );
  const [selected, setSelected] = useState<string>();
  const [openGroup, setOpenGroup] = useState<string>();
  const { change, onDrop } = useDrops(workspaceId, org);
  const add = useAddGroup(workspaceId, org, setOpenGroup);
  const zoom = useZoom();
  if (!sidebar.data)
    return <p className="p-6 t3 text-sm">{t("common:loading")}</p>;
  const forest = orgForest({ members, org, hierarchies, pending });
  const open = members.find((member) => member.id === selected);
  const openHierarchy = open?.agentId
    ? hierarchies.get(open.agentId)
    : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <OrgBar onAdd={add.run} error={change.error ?? add.error} />
      <div className="relative min-h-0 flex-1">
        <div
          ref={zoom.frame}
          className="org-canvas absolute inset-0 overflow-auto p-6"
        >
          <div
            ref={zoom.content}
            className="mx-auto w-max origin-top"
            style={{ transform: `scale(${zoom.scale})` }}
          >
            <OrgChart
              workspaceId={workspaceId}
              forest={forest}
              selected={selected}
              onSelect={setSelected}
              openGroup={openGroup}
              onOpenGroup={setOpenGroup}
              bossOf={(groupId) => groupBoss(org, members, groupId)}
              onDrop={onDrop}
            />
            <div className="mt-4 max-w-3xl">
              <ChangeHistory workspaceId={workspaceId} changes={changes} />
            </div>
          </div>
        </div>
        <ZoomBar zoom={zoom} />
        {open && openHierarchy ? (
          <AgentPanel
            key={open.id}
            workspaceId={workspaceId}
            member={open}
            hierarchy={openHierarchy}
            org={org}
            members={members}
            changes={changes.filter(
              (entry) =>
                entry.chiefMemberId === open.id ||
                entry.agentId === open.agentId,
            )}
            onClose={() => setSelected(undefined)}
          />
        ) : null}
      </div>
    </div>
  );
}
