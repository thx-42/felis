import type { RegistryDraft, RegistryEntry } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import { GroupHead, SetCard } from "../kit.tsx";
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
    <tr className="border-t border-line">
      <th scope="row" className="p-2 text-left font-medium">
        <span className="flex flex-wrap items-center gap-2">
          {entry.title}
          <span className="rounded-sm border border-warn px-2 py-0.5 text-xs font-normal text-warn">
            {t("catalog.unverified")}
          </span>
        </span>
        <small className="block font-normal text-ink-3">
          {entry.description}
        </small>
      </th>
      <td className="p-2">{entry.publisher}</td>
      <td className="p-2">{t(`catalog.installTypes.${entry.install}`)}</td>
      <td className="p-2">
        <Button variant="secondary" disabled={busy} onClick={onInstall}>
          {busy ? t("catalog.installing") : t("catalog.install")}
        </Button>
      </td>
    </tr>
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
    <section className="flex flex-col">
      <GroupHead title={t("catalog.registry")} meta={meta} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <SetCard className="min-h-0 gap-0 overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-ink-3">
              <th className="p-2">{t("catalog.columns.name")}</th>
              <th className="p-2">{t("catalog.columns.publisher")}</th>
              <th className="p-2">{t("catalog.columns.install")}</th>
              <th className="p-2">{t("catalog.columns.action")}</th>
            </tr>
          </thead>
          <tbody>
            {registry.data?.entries.map((entry) => (
              <RegistryRow
                key={entry.name}
                entry={entry}
                busy={draft.isPending && draft.variables === entry.name}
                onInstall={() =>
                  draft.mutate(entry.name, { onSuccess: onDraft })
                }
              />
            ))}
          </tbody>
        </table>
      </SetCard>
      {registry.data && registry.data.entries.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">{t("catalog.empty")}</p>
      ) : null}
      <p className="mt-2 text-sm text-ink-3">{t("catalog.unverifiedNote")}</p>
    </section>
  );
}
