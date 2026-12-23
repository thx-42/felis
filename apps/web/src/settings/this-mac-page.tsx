import {
  desktopErrorCodeSchema,
  type FelisDesktop,
  type ThisMac,
} from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { ResetSection } from "../updates/reset-instance.tsx";
import { Badge, CardTop, SetCard } from "./kit.tsx";
import { ThisMacFolders } from "./this-mac-folders.tsx";
import { OpenAtLoginRow } from "./this-mac-login.tsx";
import { type MacProjects, useMacProjects } from "./this-mac-projects.ts";
import { ThisMacScreen } from "./this-mac-screen.tsx";

const thisMacKey = ["desktop", "thisMac"] as const;
const gibibyte = 1024 ** 3;

type ThisMacPanelProps = { projects: MacProjects };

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
          bridge={bridge}
          projects={props.projects}
          onChanged={onChanged}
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
  return <ThisMacPanel projects={useMacProjects()} />;
}
