import type { RegistryDraft } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/button.tsx";
import { errorText } from "../errors.ts";
import {
  type Change,
  DraftFields,
  LocalFields,
  NameTypeFields,
  RemoteFields,
} from "./custom-fields.tsx";
import type { CustomFormState } from "./custom-form.ts";
import { useCustomServerForm } from "./use-custom-server.ts";

export type CustomTabProps = {
  workspaceId: string;
  /** What the catalog prepared; absent for a blank form. */
  draft: RegistryDraft | undefined;
  onAdded: () => void;
};

function Actions({
  remote,
  oauth,
  ready,
  testing,
  busy,
  tools,
  onTest,
}: {
  remote: boolean;
  oauth: boolean;
  ready: boolean;
  testing: boolean;
  busy: boolean;
  tools: number | undefined;
  onTest: () => void;
}) {
  const { t } = useTranslation("mcp");
  return (
    <div className="flex flex-wrap items-center gap-[13px]">
      {remote && !oauth ? (
        <Button variant="secondary" disabled={testing} onClick={onTest}>
          {t("custom.test")}
        </Button>
      ) : null}
      <Button type="submit" disabled={!ready || busy}>
        {t("custom.add")}
      </Button>
      {tools === undefined ? null : (
        <span role="status" className="text-sm text-ok">
          {t("custom.found", { count: tools })}
        </span>
      )}
    </div>
  );
}

function Feedback({
  added,
  problem,
  error,
}: {
  added: string | undefined;
  problem: string | undefined;
  error: unknown;
}) {
  const { t } = useTranslation("mcp");
  return (
    <>
      {added ? (
        <p role="status" className="text-sm text-ok">
          {t("custom.added", { server: added })}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="m-err">
          {problem}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
    </>
  );
}

type FormBodyProps = {
  form: CustomFormState;
  name: string;
  change: Change;
  draft: RegistryDraft | undefined;
  fieldValues: Record<string, string>;
  setField: (key: string, value: string) => void;
  ready: boolean;
  oauth: boolean;
  testing: boolean;
  busy: boolean;
  tools: number | undefined;
  onTest: () => void;
  onSubmit: () => void;
  added: string | undefined;
  problem: string | undefined;
  error: unknown;
};

function FormBody({
  form,
  name,
  change,
  draft,
  fieldValues,
  setField,
  ready,
  oauth,
  testing,
  busy,
  tools,
  onTest,
  onSubmit,
  added,
  problem,
  error,
}: FormBodyProps) {
  return (
    <form
      className="flex flex-col gap-[13px]"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <NameTypeFields form={form} name={name} change={change} />
      {form.kind === "remote" ? (
        <RemoteFields form={form} change={change} />
      ) : (
        <LocalFields form={form} change={change} />
      )}
      {draft === undefined ? null : (
        <DraftFields draft={draft} values={fieldValues} change={setField} />
      )}
      <Actions
        remote={form.kind === "remote"}
        oauth={oauth}
        ready={ready}
        testing={testing}
        busy={busy}
        tools={tools}
        onTest={onTest}
      />
      <Feedback added={added} problem={problem} error={error} />
    </form>
  );
}

/** The mockup's "Personnalisé" tab: every field of a remote or local server. */
export function CustomTab({ workspaceId, draft, onAdded }: CustomTabProps) {
  const state = useCustomServerForm(workspaceId, draft, onAdded);
  return (
    <FormBody
      form={state.form}
      name={state.name}
      change={state.change}
      draft={draft}
      fieldValues={state.fieldValues}
      setField={state.setField}
      ready={state.ready}
      oauth={state.oauth}
      testing={state.test.isPending}
      busy={state.create.isPending}
      tools={state.test.data?.tools}
      onTest={state.runTest}
      onSubmit={state.submit}
      added={state.added}
      problem={state.problem}
      error={state.error}
    />
  );
}
