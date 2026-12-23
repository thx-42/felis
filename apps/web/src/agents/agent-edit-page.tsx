import type { AgentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { useDms, useOpenDm } from "../dms/queries.ts";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { AgentIdentity } from "./agent-identity.tsx";
import {
  PersonalLibraryPanel,
  PersonalMemoryPanel,
} from "./agent-personal-panels.tsx";
import { TabPanel } from "./agent-tab-panels.tsx";
import { type AgentTab, AgentTabStrip } from "./agent-tabs.tsx";
import { type AgentForm, buildUpdateInput } from "./form.ts";
import {
  parseUpdate,
  useAgent,
  useAgentBanner,
  useAgents,
  useUpdateAgent,
} from "./queries.ts";

function failureText(failure: unknown): string {
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("agents:edit.saveFailed");
}

function initialForm(detail: AgentDetail): AgentForm {
  const { header } = detail.file;
  return {
    name: header.name,
    title: header.title ?? "",
    // Older files could hold several lines; the profile shows one.
    description: header.description.replace(/\s*\n\s*/g, " "),
    provider: header.provider,
    model: header.model,
    body: detail.file.body,
    appearance: header.appearance,
    effort: header.effort ?? "",
    effortMax: header.effortMax ?? "high",
    idleReview: header.idleReview ?? "discreet",
  };
}

/** Opens the agent's private thread, as the profile card's send button does. */
function useSendDm(
  detail: AgentDetail,
  setError: (message: string | undefined) => void,
) {
  const navigate = useNavigate();
  const openDm = useOpenDm();
  const dms = useDms();
  async function sendDm() {
    setError(undefined);
    try {
      const result = await openDm.mutateAsync(detail.id);
      await dms.refetch();
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: {
          workspaceId: detail.workspaceId,
          threadId: result.threadId,
        },
      });
    } catch (failure) {
      setError(failureText(failure));
    }
  }

  return { sendDm, sending: openDm.isPending };
}

function AgentBanner({ agentId, hue }: { agentId: string; hue: number }) {
  const { t } = useTranslation("agents");
  const agent = useAgents().data?.agents.find((entry) => entry.id === agentId);
  const { upload, remove } = useAgentBanner(agentId);
  const busy = upload.isPending || remove.isPending;
  const error = upload.isError
    ? failureText(upload.error)
    : remove.isError
      ? failureText(remove.error)
      : undefined;
  return (
    <div className="relative">
      <ProfileBanner
        url={agent?.bannerUrl ?? null}
        hue={hue}
        className="h-52 rounded-md border-0"
      />
      <div className="absolute right-4 top-4 flex flex-wrap items-center gap-2">
        <label className="btn btn-sm cursor-pointer">
          {t("banner.choose")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = "";
            }}
          />
        </label>
        {agent?.bannerUrl == null ? null : (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => remove.mutate()}
          >
            {t("banner.remove")}
          </Button>
        )}
      </div>
      {error === undefined ? null : (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function AgentContent({
  detail,
  form,
  update,
  tab,
  note,
}: {
  detail: AgentDetail;
  form: AgentForm;
  update: (patch: Partial<AgentForm>) => void;
  tab: AgentTab;
  note: string | undefined;
}) {
  if (tab === "memory" && detail.personal !== undefined) {
    return <PersonalMemoryPanel key={detail.id} detail={detail} />;
  }
  if (tab === "library" && detail.personal !== undefined) {
    return (
      <PersonalLibraryPanel key={detail.id} agentId={detail.id} note={note} />
    );
  }
  if (tab === "appearance") {
    return (
      <CatStudio
        seed={detail.file.header.handle}
        kind="agent"
        appearance={form.appearance}
        onChange={(appearance) => update({ appearance })}
      />
    );
  }
  return (
    <div className="max-w-3xl">
      <TabPanel tab={tab} detail={detail} form={form} update={update} />
    </div>
  );
}

function AgentEditForm({
  detail,
  tab,
  note,
}: {
  detail: AgentDetail;
  tab: AgentTab;
  note: string | undefined;
}) {
  const [form, setForm] = useState<AgentForm>(() => initialForm(detail));
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(() => initialForm(detail));
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const mutation = useUpdateAgent(detail.id);
  const { sendDm, sending } = useSendDm(detail, setError);

  function update(patch: Partial<AgentForm>) {
    setError(undefined);
    setForm((current) => ({ ...current, ...patch }));
  }

  async function submit() {
    setError(undefined);
    const parsed = parseUpdate(buildUpdateInput(form));
    if (!parsed.success) {
      setError(i18n.t("agents:edit.invalid"));
      return;
    }
    try {
      await mutation.mutateAsync(parsed.data);
      setSaved(form);
    } catch (failure) {
      setError(failureText(failure));
    }
  }

  const shownTab =
    (tab === "memory" || tab === "library") && detail.personal === undefined
      ? "profile"
      : tab;
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-7 p-4 lg:p-8">
      <div className="flex flex-col">
        <AgentBanner agentId={detail.id} hue={form.appearance.hue} />
        <div className="-mt-14">
          <AgentIdentity
            detail={detail}
            onSendDm={() => void sendDm()}
            sending={sending}
          />
        </div>
      </div>
      <AgentTabStrip agentId={detail.id} tab={shownTab} />
      <AgentContent
        detail={detail}
        form={form}
        update={update}
        tab={shownTab}
        note={note}
      />
      <UnsavedBar
        dirty={dirty}
        saving={mutation.isPending}
        error={error}
        onReset={() => {
          setError(undefined);
          setForm(saved);
        }}
        onSave={() => void submit()}
        // Its tabs share one draft: moving between them keeps it.
        stays={(next) => next.pathname === `/agents/${detail.id}`}
      />
    </section>
  );
}

export function AgentEditPage({
  agentId,
  tab,
  note,
}: {
  agentId: string;
  tab: AgentTab;
  note?: string | undefined;
}) {
  const query = useAgent(agentId);
  const { t } = useTranslation(["agents", "common"]);
  if (query.isPending) {
    return <p className="t3 p-6 text-center text-sm">{t("common:loading")}</p>;
  }
  if (query.isError) {
    return (
      <p role="alert" className="p-6 text-center text-sm text-danger">
        {t("edit.notFound")}
      </p>
    );
  }
  return (
    <AgentEditForm
      key={query.data.id}
      detail={query.data}
      tab={tab}
      note={note}
    />
  );
}
