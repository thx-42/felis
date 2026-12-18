import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Input } from "../ui/input.tsx";
import { useMachineNames } from "./machine-name.ts";
import { NewProjectCard } from "./new-project-card.tsx";
import { ProjectCard } from "./project-card.tsx";
import { type CardDialog, CardDialogs } from "./project-dialogs.tsx";
import {
  filterProjects,
  type ProjectFilter,
  projectFilters,
} from "./project-form.ts";
import { useMachines, useProjects } from "./queries.ts";

export function ProjectsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("projects");
  const projects = useProjects(workspaceId);
  const machines = useMachines().data ?? [];
  const names = useMachineNames();
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  const shown = filterProjects(projects.data?.projects ?? [], filter).filter(
    (project) => project.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-auto px-8 py-7">
      <header className="flex items-center gap-4">
        <h1 className="h1 mr-2">{t("title")}</h1>
        <div className="seg">
          {projectFilters.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={filter === name}
              className={cn(filter === name && "on")}
              onClick={() => setFilter(name)}
            >
              {t(`filters.${name}`)}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-60"
        />
      </header>
      {projects.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(projects.error)}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] items-stretch gap-4">
          {shown.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              workspaceId={workspaceId}
              onSettings={() => setDialog({ kind: "settings", project })}
              onArchive={() => setDialog({ kind: "archive", project })}
              onDelete={() => setDialog({ kind: "delete", project })}
              machineName={names.line(
                machines.find((machine) => machine.id === project.machineId),
              )}
            />
          ))}
          <NewProjectCard workspaceId={workspaceId} className="min-h-44" />
        </div>
      )}
      {dialog === null ? null : (
        <CardDialogs
          workspaceId={workspaceId}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </main>
  );
}
