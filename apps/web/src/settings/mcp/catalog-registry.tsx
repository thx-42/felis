import type { RegistryDraft, RegistryEntry } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../../kit/bits.tsx";
import { Row } from "../../kit/row.tsx";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import { GroupHead } from "../kit.tsx";
import { useRegistry, useRegistryDraft } from "./catalog-queries.ts";

type Unit = Intl.RelativeTimeFormatUnit;

/** "il y a 2 heures", or null before the first sync. */
function syncedLabel(syncedAt: string | null, locale: string): string | null {
  if (!syncedAt) return null;
  const diff = Date.parse(syncedAt) - Date.now();
  const abs = Math.abs(diff);
  const [unit, size]: [Unit, number] =
    abs < 60_000
      ? ["second", 1000]
      : abs < 3_600_000
        ? ["minute", 60_000]
        : abs < 86_400_000
          ? ["hour", 3_600_000]
          : ["day", 86_400_000];
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
    Math.round(diff / size),
    unit,
  );
}

function RegistryRow({
  entry,
  busy,
  onInstall,
}: {
  entry: RegistryEntry;
  busy: boolean;
  onInstall: () => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <Row
      title={
        <>
          {entry.title} <Pill tone="ask">{t("catalog.unverified")}</Pill>
        </>
      }
      text={[
        entry.description,
        entry.publisher,
        t(`catalog.installTypes.${entry.install}`),
      ]
        .filter(Boolean)
        .join(" · ")}
      aside={
        <Button size="sm" disabled={busy} onClick={onInstall}>
          {busy ? t("catalog.installing") : t("catalog.install")}
        </Button>
      }
    />
  );
}

/** The public MCP registry: search, sync date and one-click drafts. */
export function RegistrySection({
  workspaceId,
  query,
  onDraft,
}: {
  workspaceId: string;
  query: string;
  onDraft: (draft: RegistryDraft) => void;
}) {
  const { t, i18n } = useTranslation("mcp");
  const registry = useRegistry(workspaceId, query);
  const draft = useRegistryDraft(workspaceId);
  const sync = syncedLabel(registry.data?.syncedAt ?? null, i18n.language);
  const error = registry.error ?? draft.error;
  const meta = (
    <>
      <a
        className="underline"
        href="https://registry.modelcontextprotocol.io/"
        target="_blank"
        rel="noreferrer"
      >
        registry.modelcontextprotocol.io
      </a>{" "}
      · {sync ? t("catalog.synced", { when: sync }) : t("catalog.neverSynced")}
    </>
  );
  return (
    <section>
      <GroupHead title={t("catalog.registry")} meta={meta} />
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      {registry.data?.entries.length ? (
        <div className="m-box">
          {registry.data?.entries.map((entry) => (
            <RegistryRow
              key={entry.name}
              entry={entry}
              busy={draft.isPending && draft.variables === entry.name}
              onInstall={() => draft.mutate(entry.name, { onSuccess: onDraft })}
            />
          ))}
        </div>
      ) : null}
      {registry.data && registry.data.entries.length === 0 ? (
        <p className="m-none">{t("catalog.empty")}</p>
      ) : null}
      <p className="m-none">{t("catalog.unverifiedNote")}</p>
    </section>
  );
}
