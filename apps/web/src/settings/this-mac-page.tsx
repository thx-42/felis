import {
  type CreateProject,
  desktopErrorCodeSchema,
  type FelisDesktop,
  type Project,
  type ThisMac,
} from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { ApiError } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import {
  useCreateProject,
  useDeleteProject,
  useProjects,
  useStartProject,
} from "../projects/queries.ts";
import { Button } from "../ui/button.tsx";
import { ResetSection } from "../updates/reset-instance.tsx";
import { ThisMacFolders } from "./this-mac-folders.tsx";
import { OpenAtLoginRow } from "./this-mac-login.tsx";
import { ThisMacScreen } from "./this-mac-screen.tsx";

const thisMacKey = ["desktop", "thisMac"] as const;
const gibibyte = 1024 ** 3;

type ThisMacPanelProps = {
  workspaceId: string | undefined;
  createProject: (body: CreateProject) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
  startProject: (projectId: string) => Promise<void>;
  onOpenProject: (projectId: string) => void;
};

function MacCard({ mac }: { mac: ThisMac }) {
  const { t } = useTranslation("settings");
  const memory = Math.round(mac.system.memoryBytes / gibibyte);
  const dot =
    mac.node === "running"
      ? ""
      : mac.node === "starting"
        ? "busy"
        : mac.node === "failed"
          ? "err"
          : "off";
  return (
    <article className="card flex flex-wrap items-center gap-5 px-[22px] py-5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="h2">{mac.computerName}</h3>
        <p className="text-ink-3 text-sm">
          {t("mac.appVersion", { version: mac.appVersion })}
        </p>
        <p className="t3 text-sm">
          {t("mac.system", {
            version: `${mac.system.platform === "linux" ? "Linux" : "macOS"} ${mac.system.version}`,
            arch: mac.system.arch,
            memory,
          })}
        </p>
      </div>
      <span className="flex items-center gap-2 text-sm">
        <i className={cn("dot", dot)} />
        {t(`mac.node.${mac.node}`)}
      </span>
    </article>
  );
}

function LinkCard({
  linking,
  error,
  onLink,
}: {
  linking: boolean;
  error: string | null;
  onLink: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="card flex flex-col items-start gap-3 px-[22px] py-5">
      <p className="t3 text-sm">{t("mac.link.explanation")}</p>
      <Button onClick={onLink} disabled={linking}>
        {linking ? t("mac.link.linking") : t("mac.link.button")}
      </Button>
      {error === null ? null : (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

function ThisMacContent({
  mac,
  bridge,
  workspaceId,
  createProject,
  deleteProject,
  startProject,
  onOpenProject,
  onChanged,
}: ThisMacPanelProps & {
  mac: ThisMac;
  bridge: FelisDesktop;
  onChanged: (mac: ThisMac) => void;
}) {
  const { t } = useTranslation("settings");
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const machineId = mac.machineId;

  const link = async () => {
    setLinking(true);
    setLinkError(null);
    try {
      onChanged(await bridge.link());
    } catch (failure) {
      const code =
        failure instanceof Error
          ? desktopErrorCodeSchema.safeParse(failure.message)
          : null;
      setLinkError(
        code?.success && code.data === "not-admin"
          ? t("mac.link.notAdmin")
          : t("mac.link.failed"),
      );
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="h1">{t("sections.mac")}</h2>
        <p className="t3 text-sm">{t("mac.folders.intro")}</p>
      </div>
      <MacCard mac={mac} />
      <OpenAtLoginRow mac={mac} bridge={bridge} onChanged={onChanged} />
      {machineId === null ? (
        <LinkCard linking={linking} error={linkError} onLink={link} />
      ) : (
        <>
          <ThisMacFolders
            mac={{ ...mac, machineId }}
            workspaceId={workspaceId}
            bridge={bridge}
            createProject={createProject}
            deleteProject={deleteProject}
            startProject={startProject}
            onChanged={onChanged}
            onOpenProject={onOpenProject}
          />
          {mac.system.platform !== "linux" && (
            <ThisMacScreen mac={mac} bridge={bridge} />
          )}
        </>
      )}
      <ResetSection />
    </div>
  );
}

/** The Mac app's page: this Mac, whether it is linked, and the folders it gives. */
export function ThisMacPanel(props: ThisMacPanelProps) {
  const bridge = desktopBridge();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: thisMacKey,
    queryFn: async () => {
      if (bridge === undefined) throw new Error("desktop bridge missing");
      return bridge.thisMac();
    },
    enabled: bridge !== undefined,
  });
  useEffect(() => {
    if (bridge === undefined) return;
    return bridge.onChange((mac) => queryClient.setQueryData(thisMacKey, mac));
  }, [bridge, queryClient]);
  if (bridge === undefined || query.data === undefined) return null;
  return (
    <ThisMacContent
      {...props}
      mac={query.data}
      bridge={bridge}
      onChanged={(mac) => queryClient.setQueryData(thisMacKey, mac)}
    />
  );
}

/** The page reached from Settings › This Mac; it only exists in the Mac app. */
export function ThisMacPage() {
  const workspaceId = useMe().data?.workspaces[0]?.id;
  const createProject = useCreateProject(workspaceId ?? "");
  const removeProject = useDeleteProject(workspaceId ?? "");
  const start = useStartProject(workspaceId ?? "");
  const projects = useProjects(workspaceId ?? "").data?.projects;
  const navigate = useNavigate();
  /** A project already gone from the instance only needs forgetting here. */
  const deleteProject = async (projectId: string) => {
    const found = projects?.find((project) => project.id === projectId);
    if (found === undefined) return;
    try {
      await removeProject.mutateAsync(found);
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 404)) {
        throw failure;
      }
    }
  };
  const openProject = (projectId: string) => {
    if (workspaceId === undefined) return;
    void navigate({
      to: "/w/$workspaceId/code",
      params: { workspaceId },
      search: { project: projectId },
    });
  };
  return (
    <ThisMacPanel
      workspaceId={workspaceId}
      createProject={(body) => createProject.mutateAsync(body)}
      deleteProject={deleteProject}
      startProject={async (projectId) => {
        await start.mutateAsync(projectId);
      }}
      onOpenProject={openProject}
    />
  );
}
