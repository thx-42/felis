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
import { Box, IconTile, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { ApiError } from "../lib/api.ts";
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
  return (
    <Box>
      <Row
        lead={<IconTile name="screen" />}
        title={mac.computerName}
        text={`${t("mac.system", {
          version: `${mac.system.platform === "linux" ? "Linux" : "macOS"} ${mac.system.version}`,
          arch: mac.system.arch,
          memory,
        })} · ${t("mac.appVersion", { version: mac.appVersion })}`}
        aside={
          <Pill
            tone={
              mac.node === "running"
                ? "good"
                : mac.node === "failed"
                  ? "ask"
                  : "plain"
            }
          >
            {t(`mac.node.${mac.node}`)}
          </Pill>
        }
      />
    </Box>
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
    <div className="m-pan">
      <p className="m-shp">{t("mac.link.explanation")}</p>
      <Button onClick={onLink} disabled={linking}>
        {linking ? t("mac.link.linking") : t("mac.link.button")}
      </Button>
      {error === null ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
    </div>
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
  return (
    <>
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
      {mac.system.platform === "linux" ? null : (
        <ThisMacScreen mac={mac} bridge={bridge} />
      )}
    </>
  );
}

function ThisMacContent(props: PanelContentProps) {
  const { t } = useTranslation("settings");
  const { mac, bridge, onChanged } = props;
  const { linking, linkError, link } = useLinkAction(bridge, onChanged);
  const machineId = mac.machineId;
  return (
    <div>
      <p className="m-shp">{t("mac.folders.intro")}</p>
      <MacCard mac={mac} />
      {machineId === null ? (
        <>
          <LinkCard linking={linking} error={linkError} onLink={link} />
          <OpenAtLoginRow mac={mac} bridge={bridge} onChanged={onChanged} />
        </>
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
