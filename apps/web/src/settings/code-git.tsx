import { branchPrefixSchema, newSessionBranchSchema } from "@felis/shared";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { Select } from "../ui/select.tsx";
import type { CodePartProps } from "./code-parts.ts";

function BranchPrefix({
  settings,
  disabled,
  onChange,
}: Pick<CodePartProps, "settings" | "disabled" | "onChange">) {
  const { t } = useTranslation("settings");
  const id = useId();
  const [text, setText] = useState(settings.branchPrefix);
  useEffect(() => {
    setText(settings.branchPrefix);
  }, [settings.branchPrefix]);
  const valid = branchPrefixSchema.safeParse(text).success;
  const commit = () => {
    if (valid && text !== settings.branchPrefix)
      onChange({ branchPrefix: text });
  };
  return (
    <>
      <FieldRow
        title={t("code.fields.prefix")}
        text={t("code.fields.prefixHint")}
        htmlFor={id}
      >
        <input
          id={id}
          value={text}
          disabled={disabled}
          aria-invalid={!valid}
          spellCheck={false}
          maxLength={60}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      </FieldRow>
      {valid ? null : (
        <p role="alert" className="m-err">
          {t("code.fields.prefixInvalid")}
        </p>
      )}
    </>
  );
}

/** Where a conversation's branch starts, and whether merging drops it. */
export function CodeGit({ settings, disabled, onChange }: CodePartProps) {
  const { t } = useTranslation("settings");
  return (
    <Box title={t("code.git.branches")}>
      <Row
        title={t("code.fields.newBranch")}
        text={t("code.fields.newBranchHint")}
        aside={
          <Select
            className="m-stsel"
            label={t("code.fields.newBranch")}
            value={settings.newSessionBranch}
            disabled={disabled}
            options={[
              { id: "own", label: t("code.fields.newBranchOwn") },
              { id: "current", label: t("code.fields.newBranchCurrent") },
            ]}
            onChange={(id) =>
              onChange({ newSessionBranch: newSessionBranchSchema.parse(id) })
            }
          />
        }
      />
      <BranchPrefix
        settings={settings}
        disabled={disabled}
        onChange={onChange}
      />
      <Row
        title={t("code.fields.dropBranch")}
        text={t("code.fields.dropBranchHint")}
        aside={
          <Switch
            label={t("code.fields.dropBranch")}
            checked={settings.dropBranchOnMerge}
            disabled={disabled}
            onChange={(dropBranchOnMerge) => onChange({ dropBranchOnMerge })}
          />
        }
      />
    </Box>
  );
}
