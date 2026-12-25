import {
  acceptedProjectCardSchema,
  type CreateProject,
  type ProjectCard,
  projectSizes,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { Choice } from "../projects/form-parts.tsx";
import { useMachineNames } from "../projects/machine-name.ts";
import {
  idleChoices,
  localMachineId,
  type MachineChoice,
  machineChoices,
  type ProjectDraft,
  projectBody,
} from "../projects/project-form.ts";
import { useMachines } from "../projects/queries.ts";
import { resourcesDraftOf } from "../projects/resources.ts";
import { ResourcesField } from "../projects/resources-field.tsx";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { CardError, CardPan } from "./card-pan.tsx";

type Props = { card: ProjectCard; workspaceId: string; messageId: string };

function useAccept(workspaceId: string, messageId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProject) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/project-cards/${encodeURIComponent(messageId)}`,
        acceptedProjectCardSchema,
        { body },
      ),
    // Even when it could not start, the project exists and the card is applied.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["projects", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["thread"] }),
      ]),
  });
}

/** The card as the agent proposed it, ready to change. */
function draftOf(card: ProjectCard): ProjectDraft {
  return {
    name: card.name,
    starter: "none",
    source: card.cloneUrl ? "clone" : "empty",
    url: card.cloneUrl ?? "",
    credential: "",
    machineId: localMachineId,
    vmKeyRef: "",
    resources: resourcesDraftOf(
      card.size,
      card.custom ??
        (card.size === "custom" ? undefined : projectSizes[card.size]),
    ),
    idleMinutes: card.idleMinutes,
  };
}

/** A simple list of machines: a boat VM of its own stays in the projects page. */
function MachineSelect({
  choices,
  value,
  onChange,
}: {
  choices: MachineChoice[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation("projects");
  const names = useMachineNames();
  return (
    <Select
      label={t("form.machine")}
      value={value}
      options={choices.map((machine) => ({
        id: machine.id,
        label: names.line(machine),
        disabled: !machine.online,
      }))}
      onChange={onChange}
    />
  );
}

function Proposal({ card, workspaceId, messageId }: Props) {
  const { t } = useTranslation(["chat", "projects"]);
  const accept = useAccept(workspaceId, messageId);
  const [draft, setDraft] = useState(() => draftOf(card));
  const set = (patch: Partial<ProjectDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const choices = machineChoices(useMachines().data ?? []);
  const machineId = choices.some((choice) => choice.id === draft.machineId)
    ? draft.machineId
    : (choices[0]?.id ?? localMachineId);
  const body = projectBody({ ...draft, machineId });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (body) accept.mutate(body);
  };
  return (
    <form onSubmit={submit}>
      <div className="grid gap-[13px] sm:grid-cols-2">
        <input
          aria-label={t("projects:form.name")}
          value={draft.name}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => set({ name: event.target.value })}
          className="m-fld"
        />
        <MachineSelect
          choices={choices}
          value={machineId}
          onChange={(machineId) => set({ machineId })}
        />
      </div>
      <ResourcesField
        value={draft.resources}
        onChange={(patch) =>
          set({ resources: { ...draft.resources, ...patch } })
        }
      />
      <div className="grid gap-[5px]">
        <span className="m-lb">{t("projects:form.idle")}</span>
        <Choice
          values={idleChoices}
          value={draft.idleMinutes}
          label={(minutes) => t(`projects:form.idles.${minutes ?? "never"}`)}
          onChange={(idleMinutes) => set({ idleMinutes })}
        />
      </div>
      <CardError error={accept.error} />
      <Button
        type="submit"
        variant="accent"
        className="justify-self-start"
        disabled={accept.isPending || body === undefined}
      >
        {accept.isPending ? t("projectCard.creating") : t("projectCard.create")}
      </Button>
    </form>
  );
}

/** A project an agent proposes, then a link to it once created. */
export function ProjectCardView(props: Props) {
  const { t } = useTranslation("chat");
  const { card, workspaceId } = props;
  return (
    <CardPan
      icon="code"
      title={t("projectCard.title", { name: card.name })}
      text={card.reason}
    >
      {card.applied ? (
        <p role="status" className="m-cdone m-0!">
          <span>{t("projectCard.created")}</span>
          <Link
            to="/w/$workspaceId/projects/$projectId"
            params={{ workspaceId, projectId: card.applied.projectId }}
          >
            {t("projectCard.open")}
          </Link>
        </p>
      ) : (
        <Proposal {...props} />
      )}
    </CardPan>
  );
}
