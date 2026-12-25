import type { AgentDetail } from "@felis/shared";
import { Trans, useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MemberMention } from "../avatar/member-mention.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { PictureRow } from "../settings/profile-header.tsx";
import { Face } from "../shell/faces.tsx";
import { Button } from "../ui/button.tsx";
import { useAgentBanner, useAgents } from "./queries.ts";
import { useSendAgentDm } from "./use-send-dm.ts";

const useBannerUrl = (agentId: string) =>
  useAgents().data?.agents.find(({ id }) => id === agentId)?.bannerUrl ?? null;

/** Whose personal agent it is. */
function Owner({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const owner = detail.personal?.owner;
  const members = useSidebar(detail.workspaceId).data?.members;
  if (owner === undefined) return null;
  const member = members?.find((entry) => entry.handle === owner.handle);
  return (
    <p title={owner.name}>
      <Trans
        t={t}
        i18nKey="identity.ownedBy"
        components={{
          owner: <MemberMention handle={owner.handle} member={member} />,
        }}
      />
    </p>
  );
}

/** The agent as the others see it, its banner behind, and the way to write to it. */
export function AgentHeader({ detail }: { detail: AgentDetail }) {
  const { t } = useTranslation("agents");
  const { header } = detail.file;
  const { hue } = header.appearance;
  const banner = useBannerUrl(detail.id);
  const dm = useSendAgentDm();
  return (
    <>
      <div className="m-pan m-flx m-prh" style={skin({ h: hue })}>
        {banner === null ? (
          <Dither />
        ) : (
          <ProfileBanner url={banner} hue={hue} />
        )}
        <Face size={64} who={header} />
        <span className="m-gr">
          <h3>{header.name}</h3>
          <p>
            {[header.title, `@${header.handle}`].filter(Boolean).join(" · ")}
          </p>
          <Owner detail={detail} />
        </span>
        <Button size="sm" disabled={dm.pending} onClick={() => dm.send(detail)}>
          {t(dm.pending ? "identity.opening" : "identity.sendDm")}
        </Button>
      </div>
      {dm.error === undefined ? null : (
        <p role="alert" className="m-err">
          {dm.error}
        </p>
      )}
    </>
  );
}

export function AgentBannerRow({ agentId }: { agentId: string }) {
  const { t } = useTranslation("agents");
  const url = useBannerUrl(agentId);
  const { upload, remove } = useAgentBanner(agentId);
  return (
    <PictureRow
      title={t("banner.line")}
      label={t("banner.choose")}
      remove={url === null ? undefined : t("banner.remove")}
      control={{
        busy: upload.isPending || remove.isPending,
        error: (upload.error ?? remove.error)?.message,
        onFile: (file) => upload.mutate(file),
        onRemove: () => remove.mutate(),
      }}
    />
  );
}
