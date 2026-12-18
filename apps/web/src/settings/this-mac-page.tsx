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
import { Badge, CardTop, SetCard } from "./kit.tsx";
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
    <SetCard tint="var(--accent)" className="min-h-0">
      <CardTop
        face={
          <Badge color="var(--accent)" size={48}>
            F
          </Badge>
        }
        title={mac.computerName}
        subtitle={t("mac.appVersion", { version: mac.appVersion })}
        aside={
          <span className="chip">
            <i aria-hidden="true" className={cn("dot", dot)} />
            {t(`mac.node.${mac.node}`)}
          </span>
        }
      />
      <p className="relative t3 text-[13px]">
        {t("mac.system", {
          version: `${mac.system.platform === "linux" ? "Linux" : "macOS"} ${mac.system.version}`,
          arch: mac.system.arch,
          memory,
        })}
      </p>
    </SetCard>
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
    <SetCard tint="var(--accent)" className="min-h-0 gap-3">
      <p className="relative t3 text-sm">{t("mac.link.explanation")}</p>
      <div className="relative">
        <Button onClick={onLink} disabled={linking}>
          {linking ? t("mac.link.linking") : t("mac.link.button")}
        </Button>
      </div>
      {error === null ? null : (
        <p role="alert" className="relative text-danger text-sm">
          {error}
        </p>
      )}
    </SetCard>
  );
}

type PanelContentProps = ThisMacPanelProps & {
  mac: ThisMac;
  bridge: FelisDesktop;
  onChanged: (mac: ThisMac) => void;
};

function useLinkAction(
  bridge: FelisDesktop,
  onChanged: (mac: ThisMac) => void,
) {
  const { t } = useTranslation("settings");
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = async () => {
    setLinking(true);
    setError(null);
    try {
      onChanged(await bridge.link());
    } catch (failure) {
      const code =
        failure instanceof Error
          ? desktopErrorCodeSchema.safeParse(failure.message)
          : null;
      setError(
        code?.success && code.data === "not-admin"
          ? t("mac.link.notAdmin")
          : t("mac.link.failed"),
      );
    } finally {
      setLinking(false);
    }
  };
  return { linking, linkError: error, link };
}

function LinkedContent(props: PanelContentProps & { machineId: string }) {
  const { mac, bridge, machineId, onChanged } = props;
  const twoColumns = mac.system.platform !== "linux";
  return (
    <div
      className={cn(
        "grid grid-cols-1 items-start gap-x-7 gap-y-6",
        twoColumns && "xl:grid-cols-2",
      )}
    >
      <div className="flex flex-col gap-6">
        <ThisMacFolders
          mac={{ ...mac, machineId }}
          workspaceId={props.workspaceId}
          bridge={bridge}
          createProject={props.createProject}
          deleteProject={props.deleteProject}
          startProject={props.startProject}
          onChanged={onChanged}
          onOpenProject={props.onOpenProject}
        />
        <OpenAtLoginRow mac={mac} bridge={bridge} onChanged={onChanged} />
      </div>
      {mac.system.platform === "linux" ? null : (
        <ThisMacScreen mac={mac} bridge={bridge} />
      )}
    </div>
  );
}

function ThisMacContent(props: PanelContentProps) {
  const { t } = useTranslation("settings");
  const { mac, bridge, onChanged } = props;
  const { linking, linkError, link } = useLinkAction(bridge, onChanged);
  const machineId = mac.machineId;
  return (
    <div className="flex flex-col gap-7">
      <p className="-mt-3 text-sm text-ink-2">{t("mac.folders.intro")}</p>
      <MacCard mac={mac} />
      {machineId === null ? (
        <div className="flex max-w-[760px] flex-col gap-3.5">
          <OpenAtLoginRow mac={mac} bridge={bridge} onChanged={onChanged} />
          <LinkCard linking={linking} error={linkError} onLink={link} />
        </div>
      ) : (
        <LinkedContent {...props} machineId={machineId} />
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
