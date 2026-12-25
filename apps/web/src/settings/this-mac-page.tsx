import {
  desktopErrorCodeSchema,
  type FelisDesktop,
  type ThisMac,
} from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { Box, IconTile, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { ResetSection } from "../updates/reset-instance.tsx";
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
        bridge={bridge}
        projects={props.projects}
        onChanged={onChanged}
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
  return <ThisMacPanel projects={useMacProjects()} />;
}
