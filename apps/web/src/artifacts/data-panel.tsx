import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useArtifactData } from "./queries.ts";

function shown(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? String(value);
}

/** What an app keeps with felis.storage, read-only, as a table. */
export function DataPanel({ artifactId }: { artifactId: string }) {
  const { t } = useTranslation("artifacts");
  const query = useArtifactData(artifactId);
  if (query.isError) {
    return (
      <p role="alert" className="m-err-text">
        {errorText(query.error)}
      </p>
    );
  }
  const rows = query.data?.rows;
  if (rows === undefined) {
    return <p className="m-hint2">{t("data.loading")}</p>;
  }
  return (
    <div className="m-data">
      <div className="m-flx m-datahead">
        <b>{t("data.rows", { total: rows.length })}</b>
      </div>
      {rows.length === 0 ? (
        <p className="m-emp">{t("data.empty")}</p>
      ) : (
        <div className="m-dtbwrap">
          <table className="m-dtb">
            <caption className="sr-only">{t("data.title")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("data.scope")}</th>
                <th scope="col">{t("data.key")}</th>
                <th scope="col">{t("data.value")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.scope}:${row.key}`}>
                  <td>
                    <span className="m-pc2">
                      {t(`data.scopes.${row.scope}`)}
                    </span>
                  </td>
                  <td>{row.key}</td>
                  <td>
                    <pre>{shown(row.value)}</pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
