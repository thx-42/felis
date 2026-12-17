import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import {
  CastCat,
  type CastHandle,
  PreviewWindow,
  useCastName,
  useViewer,
} from "./workspace-tour-cast.tsx";

type Task = {
  key: "followUp" | "quote" | "homepage" | "research";
  face: ReactNode;
  checklist?: readonly [done: number, total: number];
};

function TaskCard({ task }: { task: Task }) {
  const { t } = useTranslation("chat");
  const progress = task.checklist;
  return (
    <div className="card flex w-full flex-col items-start gap-2.5 rounded-md px-3.5 py-3">
      <span className="w-full text-sm leading-[1.35] font-medium">
        {t(`workspaceCard.demo.tasks.${task.key}`)}
      </span>
      {progress ? (
        <span className="flex w-full items-center gap-2">
          <span className="bar h-1 flex-1">
            <i style={{ width: `${(progress[0] / progress[1]) * 100}%` }} />
          </span>
          <span className="t3 num text-xs">
            {progress[0]}/{progress[1]}
          </span>
        </span>
      ) : null}
      <span className="flex min-h-[22px] items-center">{task.face}</span>
    </div>
  );
}

function Column({ name, tasks }: { name: string; tasks: Task[] }) {
  return (
    <section className="flex w-[206px] flex-none flex-col">
      <header className="flex items-center gap-2 px-1.5 pb-3">
        <span className="truncate font-semibold">{name}</span>
        <span className="t3 num text-[13px]">3</span>
        <span className="t3 ml-auto">
          <LineIcon d={icons.more} className="size-[15px]" />
        </span>
      </header>
      <div className="flex flex-col gap-2">
        {tasks.map((task) => (
          <TaskCard key={task.key} task={task} />
        ))}
      </div>
    </section>
  );
}

export function TasksPreview() {
  const { t } = useTranslation("chat");
  const viewer = useViewer();
  const cat = (handle: CastHandle) => <CastCat handle={handle} size={22} />;
  return (
    <PreviewWindow>
      <div className="flex gap-3 px-4 pt-4">
        <Column
          name={t("workspaceCard.demo.todo")}
          tasks={[
            { key: "followUp", face: viewer.face(22) },
            { key: "quote", face: cat("nox"), checklist: [0, 3] },
          ]}
        />
        <Column
          name={t("workspaceCard.demo.doing")}
          tasks={[
            { key: "homepage", face: cat("milo"), checklist: [1, 2] },
            { key: "research", face: cat("sora") },
          ]}
        />
      </div>
    </PreviewWindow>
  );
}

function OrgCard({ handle, chief }: { handle: CastHandle; chief?: boolean }) {
  const { t } = useTranslation("rooms");
  const name = useCastName();
  return (
    <div
      className={cn(
        "card relative flex h-[60px] w-44 items-center gap-2.5 px-3",
        chief && "border-[var(--group)]",
      )}
    >
      {chief ? (
        <span className="absolute -top-2.5 left-3.5 flex rounded-xs bg-bg px-0.5 text-warn">
          <LineIcon
            d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9zM5 20h14"
            className="size-3.5"
          />
        </span>
      ) : null}
      <CastCat handle={handle} size={36} />
      <span className="min-w-0 text-left">
        <strong className="block truncate text-sm font-semibold">
          {name(handle)}
        </strong>
        <small className="t3 block truncate text-xs">
          {t(chief ? "org.chief" : "org.agent")}
        </small>
      </span>
    </div>
  );
}

export function TeamPreview() {
  const { t } = useTranslation("chat");
  return (
    <PreviewWindow>
      <div className="org-canvas grid h-full place-items-center">
        <div className="org-blue relative">
          <section className="org-group relative grid min-w-60 justify-items-center gap-3 overflow-hidden rounded-lg border px-4 pt-11 pb-4">
            <span className="fade fade-corner o-15 [--fade:var(--group)]" />
            <span className="org-group-name absolute top-3.5 left-5 flex items-center gap-1.5 text-[13px] font-semibold">
              {t("workspaceCard.demo.group")}
              <small className="t3 num text-xs">3</small>
            </span>
            <OrgCard handle="ada" chief />
            <div className="org-group-crew relative flex justify-center gap-2 border-t border-dashed pt-3">
              <OrgCard handle="sora" />
              <OrgCard handle="milo" />
            </div>
          </section>
        </div>
      </div>
    </PreviewWindow>
  );
}
